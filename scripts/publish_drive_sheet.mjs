#!/usr/bin/env node
/**
 * publish_drive_sheet.mjs — Auto-Share Viewer & Gate 6 Unlocker for KruHub.
 *
 * STRICT SAFETY GUARD:
 *   Refuses to share any app's Google Sheet unless ALL 3 conditions hold:
 *     1. app.sheetFileId exists
 *     2. app.qa?.codeQaStatus === 'passed'
 *     3. app.qa?.boundScriptInstalled === true
 *
 * Uses Google Drive REST API (via google_oauth.mjs) when OAuth env vars are present
 * (works inside GitHub Actions CI), or falls back to local `gdrive` CLI.
 *
 * Usage:
 *   node scripts/publish_drive_sheet.mjs [--app APP-2027-01] [--dry-run] [--force]
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  driveCheckPublicViewer,
  driveShareAnyoneViewer,
  hasGoogleOAuthEnv,
} from './google_oauth.mjs';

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
    dryRun: false,
    force: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--force') opts.force = true;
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

export function checkSafetyGuard(app) {
  const reasons = [];
  if (!app.sheetFileId) {
    reasons.push('missing sheetFileId (not synced to Google Drive)');
  }
  if (app.qa?.codeQaStatus !== 'passed') {
    reasons.push(`codeQaStatus is "${app.qa?.codeQaStatus || 'unknown'}" (must be "passed")`);
  }
  if (app.qa?.boundScriptInstalled !== true) {
    reasons.push('boundScriptInstalled is not true (bind Apps Script first)');
  }
  return { allowed: reasons.length === 0, reasons };
}

function hasGdriveCli() {
  try {
    execFileSync('gdrive', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

async function withQuotaRetry(fn, { retries = 4 } = {}) {
  let lastErr = null;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '').toLowerCase();
      const isQuota =
        msg.includes('quota') ||
        msg.includes('429') ||
        msg.includes('rate limit') ||
        msg.includes('per minute') ||
        msg.includes('503');
      if (attempt < retries && isQuota) {
        const waitMs = [15000, 35000, 65000][attempt - 1] || 65000;
        console.warn(`  ⚠️  Drive quota hit (attempt ${attempt}/${retries}), waiting ${Math.round(waitMs / 1000)}s...`);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

async function shareAndVerifyViewer(sheetFileId, env = process.env) {
  if (hasGoogleOAuthEnv(env)) {
    const before = await withQuotaRetry(() => driveCheckPublicViewer(sheetFileId, { env }));
    if (!before.isPublicViewer) {
      await withQuotaRetry(() => driveShareAnyoneViewer(sheetFileId, { env }));
      const after = await withQuotaRetry(() => driveCheckPublicViewer(sheetFileId, { env }));
      if (!after.isPublicViewer) {
        throw new Error(`Drive permission verification failed after sharing ${sheetFileId}`);
      }
    }
    return { method: 'drive_rest_api', verified: true };
  }

  if (!hasGdriveCli()) {
    throw new Error(
      'Neither Google OAuth2 env vars nor local `gdrive` CLI is available to share Drive files.'
    );
  }

  execFileSync(
    'gdrive',
    ['mutate', 'share', sheetFileId, '--type', 'anyone', '--role', 'reader'],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  );

  const permRaw = execFileSync('gdrive', ['readonly', 'permissions', sheetFileId, '--json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let perms = [];
  try {
    const parsed = JSON.parse(permRaw);
    perms = Array.isArray(parsed) ? parsed : parsed.permissions || [];
  } catch {
    perms = [];
  }
  const verified = perms.some(
    (p) =>
      p.type === 'anyone' &&
      (p.role === 'reader' || p.role === 'commenter' || p.role === 'writer')
  );
  if (!verified) {
    throw new Error(`Local gdrive CLI permission verification failed for ${sheetFileId}`);
  }
  return { method: 'gdrive_cli', verified: true };
}

function unlockGate6(app, nowIso) {
  app.qa.driveSharedPublicly = true;
  app.qa.gatesPassed = 6;
  app.qa.gatesTotal = 6;
  app.qa.releaseState = 'ready_for_teachers';
  app.qa.lastCheckedAt = nowIso;

  if (!Array.isArray(app.qa.gates)) app.qa.gates = [];
  let g6 = app.qa.gates.find((g) => g.gate === 6);
  if (!g6) {
    g6 = {
      gate: 6,
      id: 'gate_6_release_readiness',
      name: 'Drive & Bound-Script Release Readiness Gate',
    };
    app.qa.gates.push(g6);
  }
  g6.status = 'passed';
  g6.passed = true;
  g6.errorCount = 0;
  g6.warningCount = 0;
}

export async function publishDriveSheets(opts = {}, env = process.env) {
  const { catalogPath, qaReportPath, dashboardPublicDir } = getPaths(env);
  const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

  const candidates = opts.appId
    ? (catalog.apps || []).filter((a) => a.id === opts.appId)
    : (catalog.apps || []).filter((a) => a.status === 'completed');

  if (candidates.length === 0) {
    throw new Error(`No matching app found${opts.appId ? ` for "${opts.appId}"` : ''}.`);
  }

  const published = [];
  const refused = [];
  const skipped = [];
  const nowIso = new Date().toISOString();

  for (const app of candidates) {
    const guard = checkSafetyGuard(app);
    if (!guard.allowed) {
      const msg = `🛡️  REFUSED to publish ${app.id}: ${guard.reasons.join('; ')}`;
      console.warn(msg);
      refused.push({ appId: app.id, reasons: guard.reasons });
      continue;
    }

    if (!opts.force && app.qa?.driveSharedPublicly === true && app.qa?.releaseState === 'ready_for_teachers') {
      console.log(`⏭️  Already published & Gate 6 passed: ${app.id} (${app.sheetFileId})`);
      skipped.push({ appId: app.id, sheetFileId: app.sheetFileId });
      continue;
    }

    if (opts.dryRun) {
      console.log(
        `🧪 [DRY-RUN] Would share ${app.id} sheet (${app.sheetFileId}) as Anyone with the link -> Viewer & unlock Gate 6 (ready_for_teachers).`
      );
      published.push({ appId: app.id, sheetFileId: app.sheetFileId, dryRun: true });
      continue;
    }

    console.log(`🌍 Sharing ${app.id} (${app.sheetFileId}) as Anyone with the link → Viewer...`);
    const shareRes = await shareAndVerifyViewer(app.sheetFileId, env);
    unlockGate6(app, nowIso);
    console.log(
      `   ✅ Verified public viewer (${shareRes.method}) -> Gate 6 PASSED (6/6, releaseState=ready_for_teachers)`
    );
    published.push({
      appId: app.id,
      sheetFileId: app.sheetFileId,
      copyUrl: app.copyUrl,
      method: shareRes.method,
    });
  }

  // If caller targeted a specific app and safety guard refused it, fail hard!
  if (opts.appId && refused.length > 0) {
    throw new Error(
      `Safety guard refused to publish ${opts.appId}: ${refused[0].reasons.join('; ')}`
    );
  }

  if (!opts.dryRun && published.length > 0) {
    catalog.project.lastUpdated = nowIso.replace(/\.\d{3}Z$/, 'Z');
    const serialized = `${JSON.stringify(catalog, null, 2)}\n`;
    fs.writeFileSync(catalogPath, serialized, 'utf8');
    if (!env.KRUHUB_CATALOG_PATH && fs.existsSync(dashboardPublicDir)) {
      fs.writeFileSync(path.join(dashboardPublicDir, 'catalog.json'), serialized, 'utf8');
    }

    // Update data/qa-report.json (+ dashboard/public/qa-report.json)
    if (fs.existsSync(qaReportPath)) {
      const qaReport = JSON.parse(fs.readFileSync(qaReportPath, 'utf8'));
      for (const pub of published) {
        const repApp = (qaReport.apps || []).find((a) => a.appId === pub.appId);
        if (repApp) {
          repApp.driveSharedPublicly = true;
          repApp.gatesPassed = 6;
          repApp.gatesTotal = 6;
          repApp.releaseState = 'ready_for_teachers';
          repApp.checkedAt = nowIso;
          const g6 = (repApp.gates || []).find((g) => g.gate === 6);
          if (g6) {
            g6.passed = true;
            g6.status = 'passed';
            g6.driveSharedPublicly = true;
            g6.releaseState = 'ready_for_teachers';
            g6.warnings = [];
            g6.errors = [];
          }
        }
      }
      if (qaReport.summary && Array.isArray(qaReport.apps)) {
        qaReport.summary.readyForPublicCount = qaReport.apps.filter(
          (a) => a.releaseState === 'ready_for_teachers' || a.releaseState === 'ready_for_public'
        ).length;
      }
      qaReport.generatedAt = nowIso;
      const repJson = `${JSON.stringify(qaReport, null, 2)}\n`;
      fs.writeFileSync(qaReportPath, repJson, 'utf8');
      if (!env.KRUHUB_QA_REPORT_PATH && fs.existsSync(dashboardPublicDir)) {
        fs.writeFileSync(path.join(dashboardPublicDir, 'qa-report.json'), repJson, 'utf8');
      }
    }

    console.log(
      `\n✅ Published ${published.length} app(s) and unlocked Gate 6 in catalog.json & qa-report.json!`
    );
  }

  return { ok: true, published, refused, skipped };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  try {
    await publishDriveSheets(opts, process.env);
  } catch (err) {
    console.error(`❌ publish_drive_sheet failed: ${err.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
