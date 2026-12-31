#!/usr/bin/env node
/**
 * bind_gas_to_sheet.mjs — Google Apps Script API Auto-Binder for KruHub.
 *
 * Automatically creates a container-bound Apps Script project attached to each app's
 * Google Sheet (`parentId = app.sheetFileId`), pushes `Code.gs`, `Index.html`, and
 * `appsscript.json`, creates a version (and optional Web App deployment), and records
 * `app.scriptProjectId` + `app.qa.boundScriptInstalled = true` in catalog.json.
 *
 * Usage:
 *   node scripts/bind_gas_to_sheet.mjs [--app APP-2027-01] [--deploy-webapp] [--dry-run] [--force] [--require-auth]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { getGoogleAccessToken, hasGoogleOAuthEnv } from './google_oauth.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT_DIR = path.resolve(__dirname, '..');

function getPaths(env = process.env) {
  const rootDir = env.KRUHUB_ROOT_DIR ? path.resolve(env.KRUHUB_ROOT_DIR) : DEFAULT_ROOT_DIR;
  const catalogPath = env.KRUHUB_CATALOG_PATH
    ? path.resolve(env.KRUHUB_CATALOG_PATH)
    : path.join(rootDir, 'data', 'catalog.json');
  const qaReportPath = env.KRUHUB_QA_REPORT_PATH
    ? path.resolve(env.KRUHUB_QA_REPORT_PATH)
    : path.join(rootDir, 'data', 'qa-report.json');
  const dashboardPublicDir = path.join(rootDir, 'dashboard', 'public');
  return { rootDir, catalogPath, qaReportPath, dashboardPublicDir };
}

function parseArgs(argv) {
  const opts = {
    appId: '',
    deployWebapp: false,
    dryRun: false,
    force: false,
    requireAuth: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--deploy-webapp') opts.deployWebapp = true;
    else if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--require-auth') opts.requireAuth = true;
    else if (a === '--app' && argv[i + 1]) {
      opts.appId = argv[++i].trim();
    } else if (a.startsWith('--app=')) {
      opts.appId = a.split('=')[1].trim();
    } else if (!a.startsWith('-') && !opts.appId) {
      opts.appId = a.trim();
    }
  }
  return opts;
}

async function scriptApiFetch(url, { method = 'GET', accessToken, body = null }) {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
  };
  const init = { method, headers };
  if (body !== null) {
    headers['Content-Type'] = 'application/json; charset=utf-8';
    init.body = JSON.stringify(body);
  }

  const resp = await fetch(url, init);
  const raw = await resp.text();
  let parsed = null;
  try {
    parsed = raw ? JSON.parse(raw) : {};
  } catch {
    parsed = null;
  }
  if (!resp.ok) {
    const detail = parsed?.error?.message || raw.slice(0, 400);
    throw new Error(`Apps Script API ${method} ${url} failed (HTTP ${resp.status}): ${detail}`);
  }
  return parsed ?? {};
}

function collectGasFiles(appDir) {
  const files = [];
  const manifestPath = path.join(appDir, 'appsscript.json');
  const codePath = path.join(appDir, 'Code.gs');
  const indexPath = path.join(appDir, 'Index.html');

  if (!fs.existsSync(manifestPath)) throw new Error(`Missing appsscript.json in ${appDir}`);
  if (!fs.existsSync(codePath)) throw new Error(`Missing Code.gs in ${appDir}`);
  if (!fs.existsSync(indexPath)) throw new Error(`Missing Index.html in ${appDir}`);

  files.push({
    name: 'appsscript',
    type: 'JSON',
    source: fs.readFileSync(manifestPath, 'utf8'),
  });
  files.push({
    name: 'Code',
    type: 'SERVER_JS',
    source: fs.readFileSync(codePath, 'utf8'),
  });
  files.push({
    name: 'Index',
    type: 'HTML',
    source: fs.readFileSync(indexPath, 'utf8'),
  });

  // Include optional split GAS modules if present alongside Code.gs
  for (const extraName of ['CoreSetup.gs', 'SettingsService.gs']) {
    const extraPath = path.join(appDir, extraName);
    if (fs.existsSync(extraPath)) {
      files.push({
        name: extraName.replace(/\.gs$/, ''),
        type: 'SERVER_JS',
        source: fs.readFileSync(extraPath, 'utf8'),
      });
    }
  }

  return files;
}

function reconcileQaAfterBind(app) {
  const nowIso = new Date().toISOString();
  if (!app.qa || typeof app.qa !== 'object') {
    app.qa = {
      codeQaStatus: 'pending',
      gatesPassed: 0,
      gatesTotal: 6,
      codeGatesPassed: 0,
      codeGatesTotal: 5,
      lastCheckedAt: nowIso,
      boundScriptInstalled: true,
      driveSharedPublicly: false,
      releaseState: 'needs_fix',
      gates: [],
    };
  }

  app.qa.boundScriptInstalled = true;
  app.qa.lastCheckedAt = nowIso;

  const codePassed = app.qa.codeQaStatus === 'passed';
  const shared = Boolean(app.qa.driveSharedPublicly);
  const codeGatesPassed =
    typeof app.qa.codeGatesPassed === 'number' ? app.qa.codeGatesPassed : codePassed ? 5 : 0;

  if (codePassed && shared) {
    app.qa.gatesPassed = 6;
    app.qa.releaseState = 'ready_for_teachers';
  } else if (codePassed) {
    app.qa.gatesPassed = codeGatesPassed;
    app.qa.releaseState = 'code_verified_pending_drive_share';
  } else {
    app.qa.gatesPassed = codeGatesPassed;
    app.qa.releaseState = 'needs_fix';
  }

  if (Array.isArray(app.qa.gates)) {
    const g6 = app.qa.gates.find((g) => g.gate === 6);
    if (g6) {
      g6.passed = codePassed && shared;
      g6.status = g6.passed ? 'passed' : 'pending';
      g6.warningCount = shared ? 0 : 1;
    }
  }
}

export async function bindGasToSheets(opts = {}, env = process.env) {
  const { rootDir, catalogPath, qaReportPath, dashboardPublicDir } = getPaths(env);
  const scriptBase = String(
    env.GOOGLE_SCRIPT_API_BASE || 'https://script.googleapis.com/v1'
  ).replace(/\/+$/, '');

  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

  const targets = (catalog.apps || []).filter((app) => {
    if (opts.appId && app.id !== opts.appId) return false;
    if (app.status !== 'completed') return false;
    if (!app.sheetFileId) return false;
    if (!opts.force && app.qa?.boundScriptInstalled === true && app.scriptProjectId) return false;
    return true;
  });

  if (targets.length === 0) {
    console.log(
      `ℹ️  No eligible completed apps need Apps Script binding${opts.appId ? ` (filter: ${opts.appId})` : ''}.`
    );
    return { ok: true, skipped: true, bound: [] };
  }

  if (!opts.dryRun && !hasGoogleOAuthEnv(env)) {
    console.warn(
      '⚠️  Google OAuth2 credentials not configured — skipping live Google Apps Script binding.'
    );
    console.warn('   Run `node scripts/google_oauth.mjs --auth-help` for 1-time setup.');
    if (opts.requireAuth) {
      throw new Error('Google OAuth2 credentials required (--require-auth).');
    }
    return { ok: true, skipped: true, reason: 'missing_oauth_env', bound: [] };
  }

  const accessToken = opts.dryRun ? '' : await getGoogleAccessToken({ env });
  const boundResults = [];

  for (const app of targets) {
    const appDir = path.join(rootDir, app.localPath);
    const gasFiles = collectGasFiles(appDir);

    console.log(
      `\n🔗 Binding Apps Script -> ${app.id} (${app.week}) "${app.title}" [Sheet: ${app.sheetFileId}]`
    );

    if (opts.dryRun) {
      console.log(
        `   🧪 [DRY-RUN] Would ${app.scriptProjectId ? `update existing project ${app.scriptProjectId}` : `create bound project on sheet ${app.sheetFileId}`}, push ${gasFiles.length} file(s) (${gasFiles.map((f) => f.name).join(', ')}), and create version${opts.deployWebapp ? ' + Web App deployment' : ''}.`
      );
      boundResults.push({
        appId: app.id,
        sheetFileId: app.sheetFileId,
        scriptProjectId: app.scriptProjectId || '(dry-run)',
        filesPushed: gasFiles.length,
        dryRun: true,
      });
      continue;
    }

    // (a) Create container-bound Apps Script project if not yet bound
    let scriptId = app.scriptProjectId || '';
    if (!scriptId) {
      const created = await scriptApiFetch(`${scriptBase}/projects`, {
        method: 'POST',
        accessToken,
        body: {
          title: app.title,
          parentId: app.sheetFileId,
        },
      });
      scriptId = created.scriptId;
      if (!scriptId) {
        throw new Error(`Apps Script API POST /projects did not return scriptId for ${app.id}`);
      }
      console.log(`   ✅ Created bound Apps Script project: ${scriptId}`);
    } else {
      console.log(`   ♻️  Reusing existing bound Apps Script project: ${scriptId}`);
    }

    // (b) Push Code.gs, Index.html, appsscript.json via PUT /projects/{scriptId}/content
    await scriptApiFetch(`${scriptBase}/projects/${encodeURIComponent(scriptId)}/content`, {
      method: 'PUT',
      accessToken,
      body: { files: gasFiles },
    });
    console.log(
      `   ⬆️  Pushed ${gasFiles.length} file(s): ${gasFiles.map((f) => `${f.name} (${f.type})`).join(', ')}`
    );

    // (c) Create immutable version
    const versionDesc = `KruHub Auto-Bind ${app.id} (${app.week}) ${new Date().toISOString()}`;
    const versionRes = await scriptApiFetch(
      `${scriptBase}/projects/${encodeURIComponent(scriptId)}/versions`,
      {
        method: 'POST',
        accessToken,
        body: { description: versionDesc },
      }
    );
    const versionNumber = versionRes.versionNumber || 1;
    console.log(`   🏷️  Created script version v${versionNumber}`);

    // (d) Optional Web App deployment
    let deploymentId = '';
    if (opts.deployWebapp) {
      const deployRes = await scriptApiFetch(
        `${scriptBase}/projects/${encodeURIComponent(scriptId)}/deployments`,
        {
          method: 'POST',
          accessToken,
          body: {
            versionNumber,
            manifestFileName: 'appsscript',
            description: `KruHub WebApp ${app.id} v${versionNumber}`,
          },
        }
      );
      deploymentId = deployRes.deploymentId || '';
      console.log(`   🚀 Created Web App deployment: ${deploymentId || '(ok)'}`);
    }

    // (e) Update catalog metadata
    app.scriptProjectId = scriptId;
    reconcileQaAfterBind(app);

    boundResults.push({
      appId: app.id,
      sheetFileId: app.sheetFileId,
      scriptProjectId: scriptId,
      versionNumber,
      deploymentId,
      filesPushed: gasFiles.length,
    });
  }

  if (!opts.dryRun && boundResults.length > 0) {
    catalog.project.lastUpdated = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    const serialized = `${JSON.stringify(catalog, null, 2)}\n`;
    fs.writeFileSync(catalogPath, serialized, 'utf8');

    // Sync to dashboard/public/catalog.json when operating on main repo catalog
    if (!env.KRUHUB_CATALOG_PATH && fs.existsSync(dashboardPublicDir)) {
      fs.writeFileSync(path.join(dashboardPublicDir, 'catalog.json'), serialized, 'utf8');
    }

    // Keep data/qa-report.json in sync if present
    if (fs.existsSync(qaReportPath)) {
      try {
        const qaReport = JSON.parse(fs.readFileSync(qaReportPath, 'utf8'));
        for (const r of boundResults) {
          const appObj = catalog.apps.find((a) => a.id === r.appId);
          const repEntry = (qaReport.apps || []).find((a) => a.appId === r.appId);
          if (appObj && repEntry) {
            repEntry.boundScriptInstalled = true;
            repEntry.gatesPassed = appObj.qa.gatesPassed;
            repEntry.releaseState = appObj.qa.releaseState;
            const g6 = (repEntry.gates || []).find((g) => g.gate === 6);
            if (g6) {
              g6.boundScriptInstalled = true;
              g6.releaseState = appObj.qa.releaseState;
              g6.passed = appObj.qa.gatesPassed === 6;
            }
          }
        }
        const repJson = `${JSON.stringify(qaReport, null, 2)}\n`;
        fs.writeFileSync(qaReportPath, repJson, 'utf8');
        if (!env.KRUHUB_QA_REPORT_PATH && fs.existsSync(dashboardPublicDir)) {
          fs.writeFileSync(path.join(dashboardPublicDir, 'qa-report.json'), repJson, 'utf8');
        }
      } catch {
        // non-fatal
      }
    }

    console.log(`\n✅ Bound ${boundResults.length} app(s) and updated catalog metadata.`);
  }

  return { ok: true, skipped: false, bound: boundResults };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  try {
    await bindGasToSheets(opts, process.env);
  } catch (err) {
    console.error(`❌ bind_gas_to_sheet failed: ${err.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
