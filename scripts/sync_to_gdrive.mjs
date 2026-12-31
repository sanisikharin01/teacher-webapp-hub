#!/usr/bin/env node
/**
 * sync_to_gdrive.mjs — Smart Incremental & Idempotent Google Drive Sync for KruHub.
 *
 * Cloud CI & Local Dual-Mode:
 *  - Auto-detects local `gdrive` CLI; when unavailable (e.g. GitHub Actions CI) and
 *    Google OAuth2 env vars are configured, seamlessly uses `google_oauth.mjs` Drive REST API!
 *  - Per-run in-memory folder listing cache (lists each Drive folder at most ONCE per run).
 *  - SHA-256 content hash manifest saved at `.drive-sync-cache.json` (gitignored).
 *    Skips unchanged files (`⏭️ Unchanged, skipped`) unless `--force` is passed.
 *  - Reuses existing `app.driveFolderId` directly so already-synced apps never create duplicate folders.
 *  - Hydrates Master Registry Google Sheet with live Drive IDs, all catalog apps/months,
 *    and `"คลังไอเดียแอพ"` rows from `data/idea-bank.json` when present in master schema.
 *  - Never changes public sharing permissions here (public sharing is strictly gated in publish_drive_sheet.mjs).
 *
 * Usage:
 *   node scripts/sync_to_gdrive.mjs [--force]
 */

import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  driveCreateFolder,
  driveListFolder,
  driveUploadOrUpdateFile,
  GOOGLE_FOLDER_MIME,
  GOOGLE_SHEET_MIME,
  hasGoogleOAuthEnv,
  isCrossAppOwnership403,
} from './google_oauth.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CATALOG_PATH = path.join(ROOT_DIR, 'data', 'catalog.json');
const SETTINGS_PATH = path.join(ROOT_DIR, 'data', 'settings-standard.json');
const IDEA_BANK_PATH = path.join(ROOT_DIR, 'data', 'idea-bank.json');
const SYNC_CACHE_PATH = path.join(ROOT_DIR, '.drive-sync-cache.json');
const DASHBOARD_PUBLIC_DIR = path.join(ROOT_DIR, 'dashboard', 'public');
const DASHBOARD_CATALOG_PATH = path.join(DASHBOARD_PUBLIC_DIR, 'catalog.json');
const DASHBOARD_IDEA_BANK_PATH = path.join(DASHBOARD_PUBLIC_DIR, 'idea-bank.json');
const MASTER_DIR = path.join(ROOT_DIR, 'templates', 'master-control');
const GENERATE_XLSX_SCRIPT = path.join(ROOT_DIR, 'scripts', 'generate_xlsx.py');

const CLI_ARGS = new Set(process.argv.slice(2));
const FORCE_SYNC = CLI_ARGS.has('--force');

// Per-run Drive folder listing cache: folderId -> Array<{ id, name, mimeType }>
const folderListCache = new Map();

// Stats for summary reporting
const syncStats = {
  backend: 'gdrive_cli',
  apiCalls: 0,
  folderCacheHits: 0,
  uploaded: 0,
  updated: 0,
  skippedUnchanged: 0,
};

function hasGdriveCli() {
  if (process.env.KRUHUB_FORCE_DRIVE_REST === '1') return false;
  try {
    execFileSync('gdrive', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4);
  const view = new Int32Array(sab);
  Atomics.wait(view, 0, 0, ms);
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function loadSyncCache() {
  if (!fs.existsSync(SYNC_CACHE_PATH)) {
    return { version: 1, updatedAt: '', files: {} };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(SYNC_CACHE_PATH, 'utf8'));
    if (parsed && typeof parsed === 'object' && parsed.files && typeof parsed.files === 'object') {
      return parsed;
    }
  } catch {
    // Ignore corrupted cache and rebuild cleanly
  }
  return { version: 1, updatedAt: '', files: {} };
}

function saveSyncCache(cache) {
  cache.updatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  fs.writeFileSync(SYNC_CACHE_PATH, `${JSON.stringify(cache, null, 2)}\n`, 'utf8');
}

function isTransientDriveError(errMsg) {
  const lower = String(errMsg || '').toLowerCase();
  return (
    lower.includes('429') ||
    lower.includes('rate limit') ||
    lower.includes('userratelimitexceeded') ||
    lower.includes('quota') ||
    lower.includes('500') ||
    lower.includes('502') ||
    lower.includes('503') ||
    lower.includes('504') ||
    lower.includes('timeout') ||
    lower.includes('econnreset')
  );
}

function runGdrive(args, { retries = 4, baseDelayMs = 3000 } = {}) {
  let lastErr = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      syncStats.apiCalls += 1;
      const stdout = execFileSync('gdrive', args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      return stdout.trim();
    } catch (err) {
      lastErr = err;
      const stderr = err.stderr ? String(err.stderr).trim() : err.message;
      if (attempt < retries && isTransientDriveError(stderr)) {
        const waitMs = baseDelayMs * attempt;
        console.warn(
          `  ⚠️  Transient gdrive error (attempt ${attempt}/${retries}), retrying in ${waitMs}ms...`
        );
        sleepSync(waitMs);
        continue;
      }
      throw new Error(`gdrive ${args.join(' ')} failed: ${stderr}`);
    }
  }
  throw lastErr;
}

const SHEETS_ONLY = process.argv.includes('--sheets-only');

async function runRestWithRetry(fn, { retries = 4, baseDelayMs = 4000 } = {}) {
  let lastErr = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      syncStats.apiCalls += 1;
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < retries && isTransientDriveError(err.message)) {
        const isMinuteQuota = /total query cost|units per minute|per minute/i.test(err.message);
        const waitMs = isMinuteQuota ? [15000, 35000, 65000][attempt - 1] || 65000 : baseDelayMs * attempt;
        console.warn(
          `  ⚠️  Transient Drive REST error (attempt ${attempt}/${retries}), retrying in ${Math.round(waitMs / 1000)}s...`
        );
        sleepSync(waitMs);
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

function parseJsonSafe(raw) {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function extractIdFromOutput(raw) {
  const parsed = parseJsonSafe(raw);
  if (parsed && typeof parsed === 'object') {
    if (typeof parsed.id === 'string' && parsed.id) return parsed.id;
    if (parsed.file && typeof parsed.file.id === 'string') return parsed.file.id;
  }
  const match = String(raw || '').match(/\b([A-Za-z0-9_-]{20,})\b/);
  return match ? match[1] : '';
}

async function listFolder(folderId, { forceRefresh = false, useRest = false } = {}) {
  if (!forceRefresh && folderListCache.has(folderId)) {
    syncStats.folderCacheHits += 1;
    return folderListCache.get(folderId);
  }

  let items;
  if (useRest) {
    items = await runRestWithRetry(() => driveListFolder(folderId));
  } else {
    const raw = runGdrive(['readonly', 'ls', folderId, '--json']);
    const parsed = parseJsonSafe(raw);
    items = Array.isArray(parsed)
      ? parsed
      : parsed && Array.isArray(parsed.files)
        ? parsed.files
        : [];
  }

  folderListCache.set(folderId, items);
  return items;
}

function recordInFolderCache(parentId, entry) {
  const items = folderListCache.get(parentId);
  if (!items) return;
  const idx = items.findIndex((i) => i.id === entry.id);
  if (idx >= 0) {
    items[idx] = { ...items[idx], ...entry };
  } else {
    items.push(entry);
  }
}

async function ensureFolder(parentId, name, { useRest = false } = {}) {
  const items = await listFolder(parentId, { useRest });
  const existing = items.find(
    (item) => item.mimeType === GOOGLE_FOLDER_MIME && item.name === name
  );
  if (existing) {
    console.log(`  📁 Reusing folder "${name}" (${existing.id})`);
    return existing.id;
  }

  let createdId = '';
  if (useRest) {
    const created = await runRestWithRetry(() => driveCreateFolder(parentId, name));
    createdId = created?.id || '';
  } else {
    const out = runGdrive(['mutate', 'mkdir', name, '--parent', parentId, '--json']);
    createdId = extractIdFromOutput(out);
    if (!createdId) {
      const refreshed = await listFolder(parentId, { forceRefresh: true, useRest: false });
      const found = refreshed.find(
        (item) => item.mimeType === GOOGLE_FOLDER_MIME && item.name === name
      );
      createdId = found ? found.id : '';
    }
  }

  if (!createdId) {
    throw new Error(`Failed to resolve folder ID after creating "${name}" in parent ${parentId}`);
  }
  recordInFolderCache(parentId, {
    id: createdId,
    name,
    mimeType: GOOGLE_FOLDER_MIME,
  });
  folderListCache.set(createdId, []);
  console.log(`  📁 Created folder "${name}" (${createdId})`);
  return createdId;
}

function generateTempXlsx(schemaPath, outPath) {
  execFileSync('python3', [GENERATE_XLSX_SCRIPT, schemaPath, outPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

async function upsertFile(
  parentId,
  localPath,
  targetName,
  mimeType,
  stagingDir,
  syncCache,
  hashSourcePath = null,
  { useRest = false, knownFileId = '' } = {}
) {
  if (!fs.existsSync(localPath)) {
    throw new Error(`Local file not found for upload: ${localPath}`);
  }

  const isSheetConversion = mimeType === GOOGLE_SHEET_MIME;
  const candidateNames = new Set([targetName]);
  if (isSheetConversion) {
    candidateNames.add(`${targetName}.xlsx`);
  }

  const contentHash = sha256File(hashSourcePath || localPath);
  const cacheKey = `${parentId}/${targetName}`;
  const cached = syncCache.files[cacheKey];

  let existing = null;
  if (useRest && knownFileId) {
    existing = { id: knownFileId, name: targetName, mimeType: mimeType || '' };
  } else {
    const items = await listFolder(parentId, { useRest });
    const matchingItems = items.filter(
      (item) => item.mimeType !== GOOGLE_FOLDER_MIME && candidateNames.has(item.name)
    );
    existing =
      (cached && matchingItems.find((item) => item.id === cached.fileId)) ||
      matchingItems[matchingItems.length - 1] ||
      null;
  }

  if (
    !FORCE_SYNC &&
    existing &&
    cached &&
    cached.fileId === existing.id &&
    cached.sha256 === contentHash
  ) {
    syncStats.skippedUnchanged += 1;
    console.log(`  ⏭️  Unchanged, skipped "${targetName}" (${existing.id})`);
    return existing.id;
  }

  let fileId = '';
  let returnedName = targetName;

  if (useRest) {
    let res;
    let wasUpdated = Boolean(existing);
    try {
      res = await runRestWithRetry(() =>
        driveUploadOrUpdateFile({
          parentId,
          existingFileId: existing ? existing.id : '',
          localPath,
          targetName,
          targetMimeType: mimeType || null,
        })
      );
    } catch (err) {
      if (existing && isCrossAppOwnership403(err)) {
        console.log(
          `  ℹ️  "${targetName}" (${existing.id}) belongs to another OAuth app (drive.file scope) — creating OAuth-owned copy...`
        );
        wasUpdated = false;
        res = await runRestWithRetry(() =>
          driveUploadOrUpdateFile({
            parentId,
            existingFileId: '',
            localPath,
            targetName,
            targetMimeType: mimeType || null,
          })
        );
      } else {
        throw err;
      }
    }
    fileId = res.id || (existing ? existing.id : '');
    returnedName = res.name || targetName;
    if (wasUpdated) {
      syncStats.updated += 1;
      console.log(`  🔄 Updated "${targetName}" via Drive REST (${fileId})`);
    } else {
      syncStats.uploaded += 1;
      console.log(`  ⬆️  Uploaded "${targetName}" via Drive REST (${fileId})`);
    }
  } else {
    const stagedBasename = isSheetConversion
      ? targetName.endsWith('.xlsx')
        ? targetName
        : `${targetName}.xlsx`
      : targetName;
    const stagedPath = path.join(
      stagingDir,
      `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`,
      stagedBasename
    );
    fs.mkdirSync(path.dirname(stagedPath), { recursive: true });
    fs.copyFileSync(localPath, stagedPath);

    if (existing) {
      const args = ['mutate', 'update', existing.id, stagedPath];
      if (mimeType) args.push('--mime-type', mimeType);
      args.push('--json');
      const out = runGdrive(args);
      const parsed = parseJsonSafe(out);
      fileId = (parsed && parsed.id) || existing.id;
      returnedName = (parsed && parsed.name) || existing.name;
      syncStats.updated += 1;
      console.log(`  🔄 Updated "${targetName}" (${fileId})`);
    } else {
      const args = ['mutate', 'upload', stagedPath, '--parent', parentId];
      if (mimeType) args.push('--mime-type', mimeType);
      args.push('--json');
      const out = runGdrive(args);
      const parsed = parseJsonSafe(out);
      fileId = extractIdFromOutput(out);
      returnedName = (parsed && parsed.name) || stagedBasename;
      if (!fileId) {
        const refreshed = await listFolder(parentId, { forceRefresh: true, useRest: false });
        const found = refreshed.find(
          (item) => item.mimeType !== GOOGLE_FOLDER_MIME && candidateNames.has(item.name)
        );
        fileId = found ? found.id : '';
        returnedName = found ? found.name : returnedName;
      }
      if (!fileId) {
        throw new Error(`Failed to resolve file ID after uploading "${targetName}" to ${parentId}`);
      }
      syncStats.uploaded += 1;
      console.log(`  ⬆️  Uploaded "${targetName}" (${fileId})`);
    }

    if (isSheetConversion && returnedName !== targetName) {
      runGdrive(['mutate', 'rename', fileId, targetName, '--json']);
      returnedName = targetName;
      console.log(`  🏷️  Renamed Google Sheet to "${targetName}" (${fileId})`);
    }
  }

  recordInFolderCache(parentId, {
    id: fileId,
    name: returnedName || targetName,
    mimeType: mimeType || 'application/octet-stream',
  });

  syncCache.files[cacheKey] = {
    fileId,
    sha256: contentHash,
    mimeType: mimeType || 'auto',
    updatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
  };

  return fileId;
}

function getAppDriveFolderName(app) {
  const shortTitle = String(app.shortTitle || app.title || app.slug).trim();
  const normalized = shortTitle.startsWith('ระบบ') ? shortTitle : `ระบบ${shortTitle}`;
  return `${app.week}_${normalized}`;
}

function mapIdeaToMasterRow(idea, headers) {
  const fieldLookup = {
    id: idea.id || '',
    idea_id: idea.id || '',
    title: idea.title || '',
    short_title: idea.shortTitle || '',
    shortTitle: idea.shortTitle || '',
    category: idea.category || '',
    target_quarter: idea.targetQuarter || '',
    targetQuarter: idea.targetQuarter || '',
    status: idea.status || '',
    impact: idea.scores?.impact ?? '',
    score_impact: idea.scores?.impact ?? '',
    demand: idea.scores?.demand ?? '',
    score_demand: idea.scores?.demand ?? '',
    feasibility: idea.scores?.feasibility ?? '',
    score_feasibility: idea.scores?.feasibility ?? '',
    total_score: idea.scores?.total ?? '',
    score_total: idea.scores?.total ?? '',
    scores_total: idea.scores?.total ?? '',
    complexity: idea.complexity || '',
    pain_point: idea.painPoint || '',
    painPoint: idea.painPoint || '',
    solution_summary: idea.solutionSummary || '',
    solutionSummary: idea.solutionSummary || '',
    target_users: idea.targetUsers || '',
    targetUsers: idea.targetUsers || '',
    proposed_sheets: (idea.proposedSheets || []).join(','),
    proposed_sheets_csv: (idea.proposedSheets || []).join(','),
    proposed_settings_keys: (idea.proposedSettingsKeys || []).join(','),
    proposed_settings_csv: (idea.proposedSettingsKeys || []).join(','),
    key_features_json: JSON.stringify(idea.keyFeatures || []),
    suggested_by: idea.suggestedBy || '',
    promoted_to_app_id: idea.promotedToAppId || '',
    promotedToAppId: idea.promotedToAppId || '',
  };

  return headers.map((h) => {
    const key = String(h || '').trim();
    return Object.prototype.hasOwnProperty.call(fieldLookup, key) ? fieldLookup[key] : '';
  });
}

function buildHydratedMasterSchema(masterSchemaPath, catalog, ideaBank, stagingDir) {
  const masterSchema = JSON.parse(fs.readFileSync(masterSchemaPath, 'utf8'));

  const settingsSheet = masterSchema.sheets.find((s) => s.name === 'ตั้งค่า');
  if (settingsSheet && Array.isArray(settingsSheet.rows)) {
    for (const row of settingsSheet.rows) {
      if (row[0] === 'PROJECT_NAME' && catalog.project.name) row[2] = catalog.project.name;
      if (row[0] === 'PROJECT_SUBTITLE' && catalog.project.subtitle) row[2] = catalog.project.subtitle;
      if (row[0] === 'CADENCE' && catalog.project.cadence) row[2] = catalog.project.cadence;
      if (row[0] === 'DRIVE_ROOT_FOLDER_ID') row[2] = catalog.project.driveRootFolderId || '';
      if (row[0] === 'MASTER_FOLDER_ID') row[2] = catalog.project.masterFolderId || '';
      if (row[0] === 'TEMPLATE_SHEET_ID') row[2] = catalog.project.templateSheetId || '';
      if (row[0] === 'LIVE_JSON_API_URL') row[2] = catalog.project.liveJsonApiUrl || '';
    }
  }

  const monthsSheet = masterSchema.sheets.find((s) => s.name === 'ปฏิทินพัฒนา');
  if (monthsSheet && Array.isArray(catalog.months)) {
    monthsSheet.rows = catalog.months.map((m) => [
      m.id,
      m.label,
      m.shortLabel,
      m.yearBE,
      m.yearCE,
      m.monthNumber,
      m.theme,
      (m.appIds || []).join(','),
      m.driveFolderId || '',
      m.driveFolderUrl || '',
    ]);
  }

  const appsSheet = masterSchema.sheets.find((s) => s.name === 'คลังเว็บแอพ');
  if (appsSheet && Array.isArray(catalog.apps)) {
    appsSheet.rows = catalog.apps.map((app) => [
      app.id,
      app.week,
      app.month,
      app.releaseDate,
      app.releaseDateTh,
      app.title,
      app.shortTitle,
      app.category,
      app.status,
      app.progress,
      app.slug,
      app.localPath,
      app.description,
      JSON.stringify(app.features || []),
      (app.sheets || []).join(','),
      (app.customSettingsKeys || []).join(','),
      app.assignedAgent || '',
      app.driveFolderId || '',
      app.driveFolderUrl || '',
      app.sheetFileId || '',
      app.copyUrl || '',
      JSON.stringify(app.setupSteps || []),
    ]);
  }

  const ideaSheet = masterSchema.sheets.find((s) => s.name === 'คลังไอเดียแอพ');
  if (ideaSheet && ideaBank && Array.isArray(ideaBank.ideas)) {
    const headers = Array.isArray(ideaSheet.headers) ? ideaSheet.headers : [];
    ideaSheet.rows = ideaBank.ideas.map((idea) => mapIdeaToMasterRow(idea, headers));
  }

  const hydratedPath = path.join(stagingDir, 'hydrated_master_schema.json');
  fs.writeFileSync(hydratedPath, JSON.stringify(masterSchema, null, 2), 'utf8');
  return hydratedPath;
}

async function main() {
  const cliAvailable = hasGdriveCli();
  const useRest = !cliAvailable;

  if (useRest && !hasGoogleOAuthEnv()) {
    console.error(
      '❌ Neither `gdrive` CLI nor Google OAuth2 env vars (GOOGLE_OAUTH_CLIENT_ID / SECRET / REFRESH_TOKEN) are available.'
    );
    console.error('   Run `node scripts/google_oauth.mjs --auth-help` for setup instructions.');
    process.exit(1);
  }

  syncStats.backend = useRest ? 'google_drive_rest_api' : 'gdrive_cli';

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const ideaBank = fs.existsSync(IDEA_BANK_PATH)
    ? JSON.parse(fs.readFileSync(IDEA_BANK_PATH, 'utf8'))
    : null;
  const rootFolderId = catalog.project?.driveRootFolderId;
  if (!rootFolderId) {
    throw new Error('data/catalog.json is missing project.driveRootFolderId');
  }

  const syncCache = loadSyncCache();
  console.log(
    `🚀 Starting smart incremental Google Drive sync [${syncStats.backend}] -> "${catalog.project.name}" (${rootFolderId})${FORCE_SYNC ? ' [FORCE]' : ''}`
  );
  console.log('🔒 Permission safety: default Drive permissions preserved (use publish_drive_sheet.mjs for gated sharing).');

  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teacher_hub_sync_'));
  const summary = {
    backend: syncStats.backend,
    rootFolderId,
    masterFolderId: '',
    masterSheetId: '',
    masterCopyUrl: '',
    templateSheetId: '',
    templateCopyUrl: '',
    monthlyRootFolderId: '',
    syncedMonths: [],
    syncedApps: [],
    stats: syncStats,
  };

  try {
    // Step 1: Ensure 00_Master_Control and sync Template_Base_WebApp + Master source files
    console.log('\n📂 [1/3] Syncing 00_Master_Control...');
    const masterFolderId =
      catalog.project.masterFolderId || (await ensureFolder(rootFolderId, '00_Master_Control', { useRest }));
    if (catalog.project.masterFolderId) {
      console.log(`  📁 Reusing 00_Master_Control from catalog (${masterFolderId})`);
    }
    catalog.project.masterFolderId = masterFolderId;
    summary.masterFolderId = masterFolderId;

    const templateXlsxPath = path.join(stagingDir, 'Template_Base_WebApp.xlsx');
    generateTempXlsx(SETTINGS_PATH, templateXlsxPath);
    const templateSheetId = await upsertFile(
      masterFolderId,
      templateXlsxPath,
      'Template_Base_WebApp',
      GOOGLE_SHEET_MIME,
      stagingDir,
      syncCache,
      SETTINGS_PATH,
      { useRest, knownFileId: catalog.project.templateSheetId || '' }
    );
    catalog.project.templateSheetId = templateSheetId;
    summary.templateSheetId = templateSheetId;
    summary.templateCopyUrl = `https://docs.google.com/spreadsheets/d/${templateSheetId}/copy`;

    if (!SHEETS_ONLY) {
      for (const fileName of ['MasterAutomation.gs', 'appsscript.json', 'README.md']) {
        const src = path.join(MASTER_DIR, fileName);
        if (fs.existsSync(src)) {
          await upsertFile(masterFolderId, src, fileName, null, stagingDir, syncCache, null, { useRest });
        }
      }
    }

    // Step 2: Sync 01_Monthly_Apps -> <YYYY-MM> -> <AppFolder> for every app whose localPath exists
    console.log('\n📂 [2/3] Syncing 01_Monthly_Apps...');
    const anyMissingMonthFolder = catalog.apps.some((app) => {
      const appLocalDir = app.localPath ? path.join(ROOT_DIR, app.localPath) : '';
      if (!appLocalDir || !fs.existsSync(appLocalDir)) return false;
      const monthObj = (catalog.months || []).find((m) => m.id === app.month);
      return !(monthObj && monthObj.driveFolderId);
    });
    const monthlyRootId = anyMissingMonthFolder
      ? await ensureFolder(rootFolderId, '01_Monthly_Apps', { useRest })
      : '';
    summary.monthlyRootFolderId = monthlyRootId;

    const monthFolderCache = new Map();

    for (const app of catalog.apps) {
      const appLocalDir = app.localPath ? path.join(ROOT_DIR, app.localPath) : '';
      if (!appLocalDir || !fs.existsSync(appLocalDir)) {
        continue;
      }

      console.log(`\n  📦 Syncing app ${app.id} (${app.week}) from ${app.localPath}...`);

      const monthObj = (catalog.months || []).find((m) => m.id === app.month);
      let monthFolderId = monthFolderCache.get(app.month);
      if (!monthFolderId) {
        if (monthObj && monthObj.driveFolderId) {
          monthFolderId = monthObj.driveFolderId;
          console.log(`  📁 Reusing month folder "${app.month}" from catalog (${monthFolderId})`);
        } else {
          monthFolderId = await ensureFolder(monthlyRootId, app.month, { useRest });
        }
        monthFolderCache.set(app.month, monthFolderId);

        if (monthObj) {
          monthObj.driveFolderId = monthFolderId;
          monthObj.driveFolderUrl = `https://drive.google.com/drive/folders/${monthFolderId}`;
        }
        summary.syncedMonths.push({
          month: app.month,
          folderId: monthFolderId,
          folderUrl: `https://drive.google.com/drive/folders/${monthFolderId}`,
        });
      }

      const appFolderName = getAppDriveFolderName(app);
      let appFolderId;
      if (app.driveFolderId) {
        appFolderId = app.driveFolderId;
        console.log(
          `  📁 Reusing existing Drive folder for ${app.id} from catalog (${appFolderId})`
        );
      } else {
        appFolderId = await ensureFolder(monthFolderId, appFolderName, { useRest });
      }
      const appFolderUrl = `https://drive.google.com/drive/folders/${appFolderId}`;

      const schemaPath = path.join(appLocalDir, 'schema.json');
      let sheetFileId = app.sheetFileId || '';
      let copyUrl = app.copyUrl || '';

      if (fs.existsSync(schemaPath)) {
        const schemaObj = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
        const sheetName = schemaObj.workbookName || appFolderName;
        const appXlsxPath = path.join(stagingDir, `${app.slug}.xlsx`);
        generateTempXlsx(schemaPath, appXlsxPath);

        sheetFileId = await upsertFile(
          appFolderId,
          appXlsxPath,
          sheetName,
          GOOGLE_SHEET_MIME,
          stagingDir,
          syncCache,
          schemaPath,
          { useRest, knownFileId: app.sheetFileId || '' }
        );
        copyUrl = `https://docs.google.com/spreadsheets/d/${sheetFileId}/copy`;
      }

      const uploadedFiles = [];
      if (!SHEETS_ONLY) {
        for (const fileName of [
          'Code.gs',
          'CoreSetup.gs',
          'SettingsService.gs',
          'Index.html',
          'appsscript.json',
          'README.md',
        ]) {
          const src = path.join(appLocalDir, fileName);
          if (fs.existsSync(src)) {
            const uploadedId = await upsertFile(
              appFolderId,
              src,
              fileName,
              null,
              stagingDir,
              syncCache,
              null,
              { useRest }
            );
            uploadedFiles.push({ name: fileName, id: uploadedId });
          }
        }

        const previewsDir = path.join(appLocalDir, 'previews');
        if (fs.existsSync(previewsDir)) {
          const pngFiles = fs
            .readdirSync(previewsDir)
            .filter((f) => f.toLowerCase().endsWith('.png'))
            .sort();
          if (pngFiles.length > 0) {
            const previewsDriveFolderId = await ensureFolder(appFolderId, 'previews', { useRest });
            for (const png of pngFiles) {
              const uploadedId = await upsertFile(
                previewsDriveFolderId,
                path.join(previewsDir, png),
                png,
                null,
                stagingDir,
                syncCache,
                null,
                { useRest }
              );
              uploadedFiles.push({ name: `previews/${png}`, id: uploadedId });
            }
          }
        }
      }

      app.driveFolderId = appFolderId;
      app.driveFolderUrl = appFolderUrl;
      app.sheetFileId = sheetFileId;
      app.copyUrl = copyUrl;

      summary.syncedApps.push({
        id: app.id,
        week: app.week,
        folderName: appFolderName,
        driveFolderId: appFolderId,
        driveFolderUrl: appFolderUrl,
        sheetFileId,
        copyUrl,
        uploadedFiles,
      });
    }

    // Step 3: Build hydrated Master Registry .xlsx & sync as Google Sheet
    console.log('\n📊 [3/3] Building & syncing hydrated Master Registry Google Sheet...');
    const masterSchemaPath = path.join(MASTER_DIR, 'schema.json');
    const hydratedMasterSchemaPath = buildHydratedMasterSchema(
      masterSchemaPath,
      catalog,
      ideaBank,
      stagingDir
    );
    const masterXlsxPath = path.join(stagingDir, 'Master_Registry.xlsx');
    generateTempXlsx(hydratedMasterSchemaPath, masterXlsxPath);

    const masterSheetId = await upsertFile(
      masterFolderId,
      masterXlsxPath,
      'คลังเว็บแอพแจกครู - Master Registry',
      GOOGLE_SHEET_MIME,
      stagingDir,
      syncCache,
      hydratedMasterSchemaPath,
      { useRest, knownFileId: catalog.project.masterSheetId || '' }
    );
    const masterCopyUrl = `https://docs.google.com/spreadsheets/d/${masterSheetId}/copy`;

    catalog.project.masterSheetId = masterSheetId;
    catalog.project.masterCopyUrl = masterCopyUrl;
    catalog.project.lastUpdated = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    summary.masterSheetId = masterSheetId;
    summary.masterCopyUrl = masterCopyUrl;

    const serialized = `${JSON.stringify(catalog, null, 2)}\n`;
    fs.writeFileSync(CATALOG_PATH, serialized, 'utf8');
    fs.mkdirSync(DASHBOARD_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(DASHBOARD_CATALOG_PATH, serialized, 'utf8');
    if (fs.existsSync(SETTINGS_PATH)) {
      fs.copyFileSync(SETTINGS_PATH, path.join(DASHBOARD_PUBLIC_DIR, 'settings-standard.json'));
    }
    if (fs.existsSync(IDEA_BANK_PATH)) {
      fs.copyFileSync(IDEA_BANK_PATH, DASHBOARD_IDEA_BANK_PATH);
    }

    console.log('\n✅ Smart Google Drive sync completed!');
    console.log(
      `   Stats [${syncStats.backend}]: ${syncStats.apiCalls} API calls | ${syncStats.folderCacheHits} folder cache hits | ${syncStats.uploaded} uploaded | ${syncStats.updated} updated | ${syncStats.skippedUnchanged} skipped unchanged`
    );
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    saveSyncCache(syncCache);
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

async function bootstrapOAuthOwnedRoot(catalog) {
  console.log('\n🔄 Detected cross-app Drive folder ownership under drive.file scope — switching to OAuth-owned Drive root...');
  folderListCache.clear();
  const rootName = 'คลังเว็บแอพ - KruHub';
  const rootItems = await listFolder('root', { forceRefresh: true, useRest: true });
  const existingRoot = rootItems.find(
    (item) => item.mimeType === GOOGLE_FOLDER_MIME && item.name === rootName
  );
  let newRootId = existingRoot ? existingRoot.id : '';
  if (!newRootId) {
    const created = await runRestWithRetry(() => driveCreateFolder('root', rootName));
    newRootId = created?.id || '';
  }
  if (!newRootId) {
    throw new Error('Failed to create or locate OAuth-owned Drive root folder');
  }
  console.log(`  📁 Using OAuth-owned root folder "${rootName}" (${newRootId})`);
  catalog.project.driveRootFolderId = newRootId;
  catalog.project.driveRootUrl = `https://drive.google.com/drive/folders/${newRootId}`;
  catalog.project.masterFolderId = '';
  catalog.project.masterSheetId = '';
  catalog.project.masterCopyUrl = '';
  catalog.project.templateSheetId = '';
  for (const m of catalog.months || []) {
    m.driveFolderId = '';
    m.driveFolderUrl = '';
  }
  for (const app of catalog.apps || []) {
    app.driveFolderId = '';
    app.driveFolderUrl = '';
    app.sheetFileId = '';
    app.copyUrl = '';
    app.scriptProjectId = '';
  }
  fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
}

main().catch(async (err) => {
  if (!hasGdriveCli() && isCrossAppOwnership403(err) && !process.env.__KRUHUB_OAUTH_ROOT_RETRIED) {
    try {
      const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
      await bootstrapOAuthOwnedRoot(catalog);
      process.env.__KRUHUB_OAUTH_ROOT_RETRIED = '1';
      await main();
      return;
    } catch (retryErr) {
      console.error(`❌ sync_to_gdrive failed after OAuth-owned root fallback: ${retryErr.message}`);
      process.exit(1);
    }
  }
  console.error(`❌ sync_to_gdrive failed: ${err.message}`);
  process.exit(1);
});
