#!/usr/bin/env node
/**
 * validate_catalog.mjs — Validates data/catalog.json, settings-standard.json,
 * completed app directories, /copy URLs, and dashboard/public sync status.
 *
 * Usage:
 *   node scripts/validate_catalog.mjs
 *   node scripts/validate_catalog.mjs --sync   (syncs data/*.json -> dashboard/public/ before validating)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CATALOG_PATH = path.join(ROOT_DIR, 'data', 'catalog.json');
const SETTINGS_PATH = path.join(ROOT_DIR, 'data', 'settings-standard.json');
const DASHBOARD_PUBLIC_DIR = path.join(ROOT_DIR, 'dashboard', 'public');
const DASHBOARD_CATALOG_PATH = path.join(DASHBOARD_PUBLIC_DIR, 'catalog.json');
const DASHBOARD_SETTINGS_PATH = path.join(DASHBOARD_PUBLIC_DIR, 'settings-standard.json');

const VALID_STATUSES = new Set(['completed', 'in_progress', 'planned']);
const REQUIRED_APP_FILES = ['schema.json', 'Code.gs', 'Index.html', 'README.md'];

const args = new Set(process.argv.slice(2));
const shouldSync = args.has('--sync');

const errors = [];
const warnings = [];

function fail(msg) {
  errors.push(msg);
}

function warn(msg) {
  warnings.push(msg);
}

function readJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    fail(`Missing required file: ${label} (${path.relative(ROOT_DIR, filePath)})`);
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    fail(`Invalid JSON in ${label}: ${err.message}`);
    return null;
  }
}

function isValidUrl(str) {
  try {
    const parsed = new URL(str);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function syncPublicFiles() {
  fs.mkdirSync(DASHBOARD_PUBLIC_DIR, { recursive: true });
  fs.copyFileSync(CATALOG_PATH, DASHBOARD_CATALOG_PATH);
  fs.copyFileSync(SETTINGS_PATH, DASHBOARD_SETTINGS_PATH);
  console.log('🔄 Synced data/catalog.json & data/settings-standard.json -> dashboard/public/');
}

function main() {
  console.log('🔎 Validating Teacher Web App Hub catalog & workspace...');

  if (shouldSync) {
    if (fs.existsSync(CATALOG_PATH) && fs.existsSync(SETTINGS_PATH)) {
      syncPublicFiles();
    } else {
      fail('Cannot --sync because data/catalog.json or data/settings-standard.json is missing');
    }
  }

  const catalog = readJson(CATALOG_PATH, 'data/catalog.json');
  const settingsStd = readJson(SETTINGS_PATH, 'data/settings-standard.json');

  if (!catalog || !settingsStd) {
    reportAndExit();
    return;
  }

  // 1. Validate settings-standard.json
  const standardKeys = [];
  if (settingsStd.sheetName !== 'ตั้งค่า') {
    fail(`data/settings-standard.json: sheetName must be "ตั้งค่า", got "${settingsStd.sheetName}"`);
  }
  if (!Array.isArray(settingsStd.fields) || settingsStd.fields.length === 0) {
    fail('data/settings-standard.json: fields must be a non-empty array');
  } else {
    for (const f of settingsStd.fields) {
      if (!f.key) fail('data/settings-standard.json: found field without key');
      else standardKeys.push(f.key);
    }
  }

  // 2. Validate project metadata
  const project = catalog.project;
  if (!project || typeof project !== 'object') {
    fail('project object is required');
  } else {
    if (!project.name || typeof project.name !== 'string') {
      fail('project.name must be a non-empty string');
    }
    if (!project.driveRootFolderId || typeof project.driveRootFolderId !== 'string') {
      fail('project.driveRootFolderId must be a non-empty string');
    }
    if (!project.driveRootUrl || !isValidUrl(project.driveRootUrl)) {
      fail('project.driveRootUrl must be a valid URL');
    }
    if (project.masterSheetId) {
      const expectedMasterCopy = `https://docs.google.com/spreadsheets/d/${project.masterSheetId}/copy`;
      if (project.masterCopyUrl !== expectedMasterCopy) {
        fail(
          `project.masterCopyUrl mismatch: expected "${expectedMasterCopy}", got "${project.masterCopyUrl}"`
        );
      }
    }
  }

  // 3. Validate months
  const monthIds = new Set();
  if (!Array.isArray(catalog.months) || catalog.months.length === 0) {
    fail('months must be a non-empty array');
  } else {
    for (const m of catalog.months) {
      if (!m.id || !/^\d{4}-\d{2}$/.test(m.id)) {
        fail(`months[].id invalid format (expected YYYY-MM): "${m.id}"`);
      } else if (monthIds.has(m.id)) {
        fail(`Duplicate month id: "${m.id}"`);
      } else {
        monthIds.add(m.id);
      }
      if (!m.label || typeof m.label !== 'string') {
        fail(`Month "${m.id}" missing Thai label`);
      }
      if (!m.shortLabel || typeof m.shortLabel !== 'string') {
        fail(`Month "${m.id}" missing Thai shortLabel`);
      }
      if (m.driveFolderId) {
        const expectedFolderUrl = `https://drive.google.com/drive/folders/${m.driveFolderId}`;
        if (m.driveFolderUrl !== expectedFolderUrl) {
          fail(
            `Month "${m.id}" driveFolderUrl mismatch: expected "${expectedFolderUrl}", got "${m.driveFolderUrl}"`
          );
        }
      }
    }
  }

  // 4. Validate apps
  const seenIds = new Set();
  const seenWeeks = new Set();
  const seenSlugs = new Set();

  if (!Array.isArray(catalog.apps) || catalog.apps.length === 0) {
    fail('apps must be a non-empty array');
  } else {
    for (const app of catalog.apps) {
      const tag = app.id || '(unknown app)';

      // Unique id, week, slug
      if (!app.id || !/^APP-\d{4}-\d{2}$/.test(app.id)) {
        fail(`App "${tag}": invalid id format (expected APP-YYYY-NN)`);
      } else if (seenIds.has(app.id)) {
        fail(`Duplicate app id: "${app.id}"`);
      } else {
        seenIds.add(app.id);
      }

      if (!app.week || !/^W\d{2}[ABS]?$/.test(app.week)) {
        fail(`App "${tag}": invalid week format (expected WNN or WNNA/WNNB/WNNS), got "${app.week}"`);
      } else if (seenWeeks.has(app.week)) {
        fail(`Duplicate app week: "${app.week}"`);
      } else {
        seenWeeks.add(app.week);
      }

      if (!app.slug || !/^W\d{2}[ABS]?-[a-z0-9-]+$/.test(app.slug)) {
        fail(`App "${tag}": invalid slug format, got "${app.slug}"`);
      } else if (seenSlugs.has(app.slug)) {
        fail(`Duplicate app slug: "${app.slug}"`);
      } else {
        seenSlugs.add(app.slug);
      }

      // Status & progress
      if (!VALID_STATUSES.has(app.status)) {
        fail(`App "${tag}": invalid status "${app.status}" (allowed: completed, in_progress, planned)`);
      }
      if (typeof app.progress !== 'number' || app.progress < 0 || app.progress > 100) {
        fail(`App "${tag}": progress must be a number between 0 and 100`);
      }

      // Month & releaseDate alignment
      if (!monthIds.has(app.month)) {
        fail(`App "${tag}": month "${app.month}" does not exist in months[]`);
      }
      if (!app.releaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(app.releaseDate)) {
        fail(`App "${tag}": releaseDate must be YYYY-MM-DD, got "${app.releaseDate}"`);
      } else if (app.month && !app.releaseDate.startsWith(`${app.month}-`)) {
        fail(
          `App "${tag}": releaseDate "${app.releaseDate}" does not match month "${app.month}"`
        );
      }

      // Sheets standard compliance
      if (!Array.isArray(app.sheets) || app.sheets.length < 2) {
        fail(`App "${tag}": sheets must be an array with at least 2 sheets`);
      } else if (app.sheets[0] !== 'ตั้งค่า') {
        fail(`App "${tag}": sheets[0] must be "ตั้งค่า", got "${app.sheets[0]}"`);
      }

      // Drive URL / Copy URL checks
      if (app.driveFolderId) {
        const expectedFolderUrl = `https://drive.google.com/drive/folders/${app.driveFolderId}`;
        if (app.driveFolderUrl !== expectedFolderUrl) {
          fail(
            `App "${tag}": driveFolderUrl mismatch: expected "${expectedFolderUrl}", got "${app.driveFolderUrl}"`
          );
        }
      }
      if (app.sheetFileId) {
        const expectedCopyUrl = `https://docs.google.com/spreadsheets/d/${app.sheetFileId}/copy`;
        if (app.copyUrl !== expectedCopyUrl) {
          fail(
            `App "${tag}": copyUrl mismatch: expected "${expectedCopyUrl}", got "${app.copyUrl}"`
          );
        }
      } else if (app.copyUrl) {
        fail(`App "${tag}": copyUrl is set ("${app.copyUrl}") but sheetFileId is empty`);
      }

      // Completed app filesystem & schema compliance
      const appDir = app.localPath ? path.join(ROOT_DIR, app.localPath) : null;
      if (app.status === 'completed') {
        if (!appDir || !fs.existsSync(appDir)) {
          fail(`App "${tag}" is marked completed but localPath does not exist: ${app.localPath}`);
        } else {
          for (const requiredFile of REQUIRED_APP_FILES) {
            const fullPath = path.join(appDir, requiredFile);
            if (!fs.existsSync(fullPath)) {
              fail(`App "${tag}" (${app.localPath}) missing required file: ${requiredFile}`);
            }
          }

          const schemaPath = path.join(appDir, 'schema.json');
          if (fs.existsSync(schemaPath)) {
            const appSchema = readJson(schemaPath, `${app.localPath}/schema.json`);
            if (appSchema) {
              if (!Array.isArray(appSchema.sheets) || appSchema.sheets.length === 0) {
                fail(`App "${tag}" schema.json must contain a non-empty sheets array`);
              } else {
                const settingsSheet = appSchema.sheets[0];
                if (settingsSheet.name !== 'ตั้งค่า') {
                  fail(`App "${tag}" schema.json first sheet must be "ตั้งค่า"`);
                } else {
                  const rows = settingsSheet.rows || settingsSheet.defaultRows || [];
                  const presentKeys = new Set(rows.map((r) => String(r[0] || '').trim()));
                  for (const stdKey of standardKeys) {
                    if (!presentKeys.has(stdKey)) {
                      fail(
                        `App "${tag}" schema.json "ตั้งค่า" sheet is missing standard key: ${stdKey}`
                      );
                    }
                  }
                }
              }
            }
          }
        }
      }
    }

    // Verify months[].appIds match apps[]
    for (const m of catalog.months || []) {
      for (const appId of m.appIds || []) {
        if (!seenIds.has(appId)) {
          fail(`Month "${m.id}" references unknown appId "${appId}"`);
        }
      }
    }
  }

  // 5. Check dashboard/public sync
  if (!fs.existsSync(DASHBOARD_CATALOG_PATH)) {
    fail('dashboard/public/catalog.json is missing (run with --sync to copy)');
  } else {
    const srcRaw = fs.readFileSync(CATALOG_PATH, 'utf8').trim();
    const dstRaw = fs.readFileSync(DASHBOARD_CATALOG_PATH, 'utf8').trim();
    if (srcRaw !== dstRaw) {
      fail(
        'dashboard/public/catalog.json is out of sync with data/catalog.json (run `node scripts/validate_catalog.mjs --sync`)'
      );
    }
  }

  if (!fs.existsSync(DASHBOARD_SETTINGS_PATH)) {
    warn('dashboard/public/settings-standard.json is missing (run with --sync to copy)');
  } else {
    const srcSettings = fs.readFileSync(SETTINGS_PATH, 'utf8').trim();
    const dstSettings = fs.readFileSync(DASHBOARD_SETTINGS_PATH, 'utf8').trim();
    if (srcSettings !== dstSettings) {
      warn('dashboard/public/settings-standard.json differs from data/settings-standard.json');
    }
  }

  reportAndExit(catalog);
}

function reportAndExit(catalog) {
  if (warnings.length > 0) {
    console.log('\n⚠️  Warnings:');
    for (const w of warnings) console.log(`  - ${w}`);
  }

  if (errors.length > 0) {
    console.error(`\n❌ Validation FAILED with ${errors.length} error(s):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  const syncedApps = (catalog?.apps || []).filter((a) => Boolean(a.sheetFileId)).length;
  console.log(
    `✅ Catalog validation PASSED (${catalog.apps.length} apps across ${catalog.months.length} months, ${syncedApps} synced to Google Drive)`
  );
}

main();
