#!/usr/bin/env node
/**
 * sync_to_gdrive.mjs — Idempotent Google Drive synchronization for Teacher Web App Hub.
 *
 * Uses the pre-installed `gdrive` CLI via `execFileSync` (no shell interpolation):
 *  - Creates/reuses 00_Master_Control and 01_Monthly_Apps/<YYYY-MM>/<appFolder> inside
 *    the configured Google Drive root folder (`data/catalog.json` -> project.driveRootFolderId).
 *  - Generates styled .xlsx files via scripts/generate_xlsx.py and uploads them converted
 *    to native Google Spreadsheets (--mime-type application/vnd.google-apps.spreadsheet).
 *  - Uploads Apps Script source files (.gs, .html, appsscript.json) and README.md.
 *  - Does NOT modify sharing permissions (never calls `gdrive mutate share --type anyone`).
 *  - Captures real Drive Folder IDs, Spreadsheet File IDs, and `/copy` URLs, then updates
 *    `data/catalog.json` and `dashboard/public/catalog.json`.
 *
 * Usage:
 *   node scripts/sync_to_gdrive.mjs
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CATALOG_PATH = path.join(ROOT_DIR, 'data', 'catalog.json');
const SETTINGS_PATH = path.join(ROOT_DIR, 'data', 'settings-standard.json');
const DASHBOARD_PUBLIC_DIR = path.join(ROOT_DIR, 'dashboard', 'public');
const DASHBOARD_CATALOG_PATH = path.join(DASHBOARD_PUBLIC_DIR, 'catalog.json');
const MASTER_DIR = path.join(ROOT_DIR, 'templates', 'master-control');
const GENERATE_XLSX_SCRIPT = path.join(ROOT_DIR, 'scripts', 'generate_xlsx.py');

const GOOGLE_FOLDER_MIME = 'application/vnd.google-apps.folder';
const GOOGLE_SHEET_MIME = 'application/vnd.google-apps.spreadsheet';

function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4);
  const view = new Int32Array(sab);
  Atomics.wait(view, 0, 0, ms);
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

function runGdrive(args, { retries = 3, baseDelayMs = 3000 } = {}) {
  let lastErr = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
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
          `  ⚠️  Transient gdrive error (attempt ${attempt}/${retries}), retrying in ${waitMs}ms: ${stderr}`
        );
        sleepSync(waitMs);
        continue;
      }
      throw new Error(`gdrive ${args.join(' ')} failed: ${stderr}`);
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
  // Fallback regex for plain-text output (e.g. "ID: 1abc..." or "Created folder 1abc...")
  const match = String(raw || '').match(/\b([A-Za-z0-9_-]{20,})\b/);
  return match ? match[1] : '';
}

function listFolder(folderId) {
  const raw = runGdrive(['readonly', 'ls', folderId, '--json']);
  const parsed = parseJsonSafe(raw);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && Array.isArray(parsed.files)) return parsed.files;
  return [];
}

function ensureFolder(parentId, name) {
  const items = listFolder(parentId);
  const existing = items.find(
    (item) => item.mimeType === GOOGLE_FOLDER_MIME && item.name === name
  );
  if (existing) {
    console.log(`  📁 Reusing folder "${name}" (${existing.id})`);
    return existing.id;
  }

  const out = runGdrive(['mutate', 'mkdir', name, '--parent', parentId, '--json']);
  let createdId = extractIdFromOutput(out);
  if (!createdId) {
    const refreshed = listFolder(parentId);
    const found = refreshed.find(
      (item) => item.mimeType === GOOGLE_FOLDER_MIME && item.name === name
    );
    createdId = found ? found.id : '';
  }
  if (!createdId) {
    throw new Error(`Failed to resolve folder ID after creating "${name}" in parent ${parentId}`);
  }
  console.log(`  📁 Created folder "${name}" (${createdId})`);
  return createdId;
}

function generateTempXlsx(schemaPath, outPath) {
  execFileSync('python3', [GENERATE_XLSX_SCRIPT, schemaPath, outPath], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function upsertFile(parentId, localPath, targetName, mimeType, stagingDir) {
  if (!fs.existsSync(localPath)) {
    throw new Error(`Local file not found for upload: ${localPath}`);
  }

  const isSheetConversion = mimeType === GOOGLE_SHEET_MIME;
  const candidateNames = new Set([targetName]);
  if (isSheetConversion) {
    candidateNames.add(`${targetName}.xlsx`);
  }

  const items = listFolder(parentId);
  const existing = items.find(
    (item) => item.mimeType !== GOOGLE_FOLDER_MIME && candidateNames.has(item.name)
  );

  // Stage with exact upload filename so `gdrive mutate upload` sets the desired Drive filename
  const stagedBasename = isSheetConversion
    ? targetName.endsWith('.xlsx')
      ? targetName
      : `${targetName}.xlsx`
    : targetName;
  const stagedPath = path.join(stagingDir, `${Date.now()}_${Math.random().toString(16).slice(2, 8)}`, stagedBasename);
  fs.mkdirSync(path.dirname(stagedPath), { recursive: true });
  fs.copyFileSync(localPath, stagedPath);

  let fileId = '';
  let returnedName = '';

  if (existing) {
    const args = ['mutate', 'update', existing.id, stagedPath];
    if (mimeType) args.push('--mime-type', mimeType);
    args.push('--json');
    const out = runGdrive(args);
    const parsed = parseJsonSafe(out);
    fileId = (parsed && parsed.id) || existing.id;
    returnedName = (parsed && parsed.name) || existing.name;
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
      const refreshed = listFolder(parentId);
      const found = refreshed.find(
        (item) => item.mimeType !== GOOGLE_FOLDER_MIME && candidateNames.has(item.name)
      );
      fileId = found ? found.id : '';
      returnedName = found ? found.name : returnedName;
    }
    if (!fileId) {
      throw new Error(`Failed to resolve file ID after uploading "${targetName}" to ${parentId}`);
    }
    console.log(`  ⬆️  Uploaded "${targetName}" (${fileId})`);
  }

  // Ensure clean display name without trailing `.xlsx` for native Google Spreadsheets
  if (isSheetConversion && returnedName !== targetName) {
    runGdrive(['mutate', 'rename', fileId, targetName, '--json']);
    console.log(`  🏷️  Renamed Google Sheet to "${targetName}" (${fileId})`);
  }

  return fileId;
}

function getAppDriveFolderName(app) {
  const shortTitle = String(app.shortTitle || app.title || app.slug).trim();
  const normalized = shortTitle.startsWith('ระบบ') ? shortTitle : `ระบบ${shortTitle}`;
  return `${app.week}_${normalized}`;
}

function buildHydratedMasterSchema(masterSchemaPath, catalog, stagingDir) {
  const masterSchema = JSON.parse(fs.readFileSync(masterSchemaPath, 'utf8'));

  // 1. Hydrate "ตั้งค่า" sheet rows with live Drive IDs
  const settingsSheet = masterSchema.sheets.find((s) => s.name === 'ตั้งค่า');
  if (settingsSheet && Array.isArray(settingsSheet.rows)) {
    for (const row of settingsSheet.rows) {
      if (row[0] === 'DRIVE_ROOT_FOLDER_ID') row[2] = catalog.project.driveRootFolderId || '';
      if (row[0] === 'MASTER_FOLDER_ID') row[2] = catalog.project.masterFolderId || '';
      if (row[0] === 'TEMPLATE_SHEET_ID') row[2] = catalog.project.templateSheetId || '';
      if (row[0] === 'LIVE_JSON_API_URL') row[2] = catalog.project.liveJsonApiUrl || '';
    }
  }

  // 2. Hydrate "ปฏิทินพัฒนา" sheet rows with live month Drive folder IDs/URLs
  const monthsSheet = masterSchema.sheets.find((s) => s.name === 'ปฏิทินพัฒนา');
  if (monthsSheet && Array.isArray(monthsSheet.rows)) {
    const monthMap = new Map((catalog.months || []).map((m) => [m.id, m]));
    for (const row of monthsSheet.rows) {
      const m = monthMap.get(String(row[0] || '').trim());
      if (m) {
        row[8] = m.driveFolderId || '';
        row[9] = m.driveFolderUrl || '';
      }
    }
  }

  // 3. Hydrate "คลังเว็บแอพ" sheet rows with live app Drive folder IDs, sheet IDs & /copy URLs
  const appsSheet = masterSchema.sheets.find((s) => s.name === 'คลังเว็บแอพ');
  if (appsSheet && Array.isArray(appsSheet.rows)) {
    const appMap = new Map((catalog.apps || []).map((a) => [a.id, a]));
    for (const row of appsSheet.rows) {
      const app = appMap.get(String(row[0] || '').trim());
      if (app) {
        row[8] = app.status;
        row[9] = app.progress;
        row[17] = app.driveFolderId || '';
        row[18] = app.driveFolderUrl || '';
        row[19] = app.sheetFileId || '';
        row[20] = app.copyUrl || '';
      }
    }
  }

  const hydratedPath = path.join(stagingDir, 'hydrated_master_schema.json');
  fs.writeFileSync(hydratedPath, JSON.stringify(masterSchema, null, 2), 'utf8');
  return hydratedPath;
}

function main() {
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const rootFolderId = catalog.project?.driveRootFolderId;
  if (!rootFolderId) {
    throw new Error('data/catalog.json is missing project.driveRootFolderId');
  }

  console.log(`🚀 Starting live Google Drive sync -> root folder "${catalog.project.name}" (${rootFolderId})`);
  console.log('🔒 Permission safety: default Drive permissions preserved (no public sharing changes).');

  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teacher_hub_sync_'));
  const summary = {
    rootFolderId,
    masterFolderId: '',
    masterSheetId: '',
    masterCopyUrl: '',
    templateSheetId: '',
    templateCopyUrl: '',
    monthlyRootFolderId: '',
    syncedMonths: [],
    syncedApps: [],
  };

  try {
    // Step 1: Ensure 00_Master_Control and upload Template_Base_WebApp + Master source files
    console.log('\n📂 [1/3] Syncing 00_Master_Control...');
    const masterFolderId = ensureFolder(rootFolderId, '00_Master_Control');
    catalog.project.masterFolderId = masterFolderId;
    summary.masterFolderId = masterFolderId;

    // Generate & upload Template_Base_WebApp from data/settings-standard.json
    const templateXlsxPath = path.join(stagingDir, 'Template_Base_WebApp.xlsx');
    generateTempXlsx(SETTINGS_PATH, templateXlsxPath);
    const templateSheetId = upsertFile(
      masterFolderId,
      templateXlsxPath,
      'Template_Base_WebApp',
      GOOGLE_SHEET_MIME,
      stagingDir
    );
    catalog.project.templateSheetId = templateSheetId;
    summary.templateSheetId = templateSheetId;
    summary.templateCopyUrl = `https://docs.google.com/spreadsheets/d/${templateSheetId}/copy`;

    // Upload MasterAutomation.gs, appsscript.json (if exists), and README.md
    for (const fileName of ['MasterAutomation.gs', 'appsscript.json', 'README.md']) {
      const src = path.join(MASTER_DIR, fileName);
      if (fs.existsSync(src)) {
        upsertFile(masterFolderId, src, fileName, null, stagingDir);
      }
    }

    // Step 2: Ensure 01_Monthly_Apps -> <YYYY-MM> -> <AppFolder> for every app whose localPath exists
    console.log('\n📂 [2/3] Syncing 01_Monthly_Apps...');
    const monthlyRootId = ensureFolder(rootFolderId, '01_Monthly_Apps');
    summary.monthlyRootFolderId = monthlyRootId;

    const monthFolderCache = new Map();

    for (const app of catalog.apps) {
      const appLocalDir = app.localPath ? path.join(ROOT_DIR, app.localPath) : '';
      if (!appLocalDir || !fs.existsSync(appLocalDir)) {
        continue;
      }

      console.log(`\n  📦 Syncing app ${app.id} (${app.week}) from ${app.localPath}...`);

      // Ensure month folder (e.g. 2027-01)
      let monthFolderId = monthFolderCache.get(app.month);
      if (!monthFolderId) {
        monthFolderId = ensureFolder(monthlyRootId, app.month);
        monthFolderCache.set(app.month, monthFolderId);

        const monthObj = (catalog.months || []).find((m) => m.id === app.month);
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

      // Ensure app folder (e.g. W01_ระบบเช็คชื่อนักเรียน)
      const appFolderName = getAppDriveFolderName(app);
      const appFolderId = ensureFolder(monthFolderId, appFolderName);
      const appFolderUrl = `https://drive.google.com/drive/folders/${appFolderId}`;

      // Generate & upload Google Sheet from app schema.json
      const schemaPath = path.join(appLocalDir, 'schema.json');
      let sheetFileId = app.sheetFileId || '';
      let copyUrl = app.copyUrl || '';

      if (fs.existsSync(schemaPath)) {
        const schemaObj = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
        const sheetName = schemaObj.workbookName || appFolderName;
        const appXlsxPath = path.join(stagingDir, `${app.slug}.xlsx`);
        generateTempXlsx(schemaPath, appXlsxPath);

        sheetFileId = upsertFile(
          appFolderId,
          appXlsxPath,
          sheetName,
          GOOGLE_SHEET_MIME,
          stagingDir
        );
        copyUrl = `https://docs.google.com/spreadsheets/d/${sheetFileId}/copy`;
      }

      // Upload source files & README
      const uploadedFiles = [];
      for (const fileName of ['Code.gs', 'CoreSetup.gs', 'SettingsService.gs', 'Index.html', 'appsscript.json', 'README.md']) {
        const src = path.join(appLocalDir, fileName);
        if (fs.existsSync(src)) {
          const uploadedId = upsertFile(appFolderId, src, fileName, null, stagingDir);
          uploadedFiles.push({ name: fileName, id: uploadedId });
        }
      }

      // Upload real app preview screenshots (previews/*.png) if present
      const previewsDir = path.join(appLocalDir, 'previews');
      if (fs.existsSync(previewsDir)) {
        const pngFiles = fs.readdirSync(previewsDir).filter((f) => f.toLowerCase().endsWith('.png')).sort();
        if (pngFiles.length > 0) {
          const previewsDriveFolderId = ensureFolder(appFolderId, 'previews');
          for (const png of pngFiles) {
            const uploadedId = upsertFile(previewsDriveFolderId, path.join(previewsDir, png), png, null, stagingDir);
            uploadedFiles.push({ name: `previews/${png}`, id: uploadedId });
          }
        }
      }

      // Update catalog entry with live IDs & URLs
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

    // Step 3: Build hydrated Master Registry .xlsx (with live folder/sheet/copy URLs) & upload as Google Sheet
    console.log('\n📊 [3/3] Building & uploading hydrated Master Registry Google Sheet...');
    const masterSchemaPath = path.join(MASTER_DIR, 'schema.json');
    const hydratedMasterSchemaPath = buildHydratedMasterSchema(masterSchemaPath, catalog, stagingDir);
    const masterXlsxPath = path.join(stagingDir, 'Master_Registry.xlsx');
    generateTempXlsx(hydratedMasterSchemaPath, masterXlsxPath);

    const masterSheetId = upsertFile(
      masterFolderId,
      masterXlsxPath,
      'คลังเว็บแอพแจกครู - Master Registry',
      GOOGLE_SHEET_MIME,
      stagingDir
    );
    const masterCopyUrl = `https://docs.google.com/spreadsheets/d/${masterSheetId}/copy`;

    catalog.project.masterSheetId = masterSheetId;
    catalog.project.masterCopyUrl = masterCopyUrl;
    catalog.project.lastUpdated = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    summary.masterSheetId = masterSheetId;
    summary.masterCopyUrl = masterCopyUrl;

    // Persist updated data/catalog.json & sync to dashboard/public/catalog.json
    const serialized = `${JSON.stringify(catalog, null, 2)}\n`;
    fs.writeFileSync(CATALOG_PATH, serialized, 'utf8');
    fs.mkdirSync(DASHBOARD_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(DASHBOARD_CATALOG_PATH, serialized, 'utf8');
    if (fs.existsSync(SETTINGS_PATH)) {
      fs.copyFileSync(SETTINGS_PATH, path.join(DASHBOARD_PUBLIC_DIR, 'settings-standard.json'));
    }

    console.log('\n✅ Google Drive sync completed and catalog.json updated!');
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    fs.rmSync(stagingDir, { recursive: true, force: true });
  }
}

main();
