#!/usr/bin/env node
/**
 * ============================================================================
 * run_qa_all.mjs — Complete 6-Gate GAS Deployability & E2E QA Pipeline Runner
 * โครงการ: KruHub — คลังเว็บแอพแจกครู (Teacher Web App Hub)
 * ============================================================================
 *
 * Runs:
 *   - Gate 1: Contract Audit (Index.html ↔ Code.gs & onOpen menu)
 *   - Gate 2: GAS Serialization Trap Check (Real Date cells → API payloads)
 *   - Gate 3: V8 Runtime, Zero Node Globals & WebApp Manifest
 *   - Gate 4: Cold-Start Blank Sheet Copy Simulation ("ชีต1" → Setup → Edit → Re-Setup)
 *   - Gate 5: Full Browser E2E GAS Bridge (Playwright Chromium ↔ Live Code.gs VM)
 *   - Gate 6: Drive & Bound-Script Release Readiness Gate
 *
 * Outputs:
 *   - data/qa-report.json (and dashboard/public/qa-report.json if dashboard/public exists)
 *   - Updates app.qa summary inside data/catalog.json & syncs dashboard/public/catalog.json
 *
 * Usage:
 *   npm run qa:gas
 *   node scripts/run_qa_all.mjs APP-2027-01
 *   node scripts/run_qa_all.mjs APP-2027-01 --check-drive
 */

import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { auditApp, CATALOG_PATH, getTargetApps, ROOT_DIR } from './qa_gas_deployability.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const QA_REPORT_PATH = path.join(ROOT_DIR, 'data', 'qa-report.json');
const DASHBOARD_PUBLIC_DIR = path.join(ROOT_DIR, 'dashboard', 'public');
const DASHBOARD_CATALOG_PATH = path.join(DASHBOARD_PUBLIC_DIR, 'catalog.json');
const DASHBOARD_QA_REPORT_PATH = path.join(DASHBOARD_PUBLIC_DIR, 'qa-report.json');
const GATE5_SCRIPT = path.join(ROOT_DIR, 'scripts', 'qa_e2e_bridge.py');

function detectPlaywrightPython() {
  const candidates = ['python3', '/opt/pyenv/shims/python'];
  for (const bin of candidates) {
    const check = spawnSync(bin, ['-c', 'import playwright'], { stdio: 'ignore' });
    if (check.status === 0) return bin;
  }
  throw new Error('Playwright Python interpreter not found (checked python3 and /opt/pyenv/shims/python)');
}

function runGate5ForApp(pythonBin, appId) {
  const res = spawnSync(pythonBin, [GATE5_SCRIPT, '--app', appId, '--json'], {
    cwd: ROOT_DIR,
    encoding: 'utf8',
    timeout: 90000,
  });

  const stdout = (res.stdout || '').trim();
  const stderr = (res.stderr || '').trim();
  try {
    return JSON.parse(stdout);
  } catch {
    return {
      gate: 5,
      id: 'gate_5_browser_e2e_gas_bridge',
      name: 'Full Browser E2E GAS Bridge (Playwright Chromium ↔ Live Code.gs VM)',
      appId,
      passed: false,
      details: [],
      errors: [
        `Gate 5 failed to return valid JSON (exit ${res.status})`,
        ...(stderr ? [stderr] : []),
        ...(stdout ? [stdout.slice(0, 500)] : []),
      ],
      consoleErrors: [],
      pageErrors: [],
    };
  }
}

function formatGateSummary(g) {
  const status = g.passed ? 'passed' : g.gate === 6 && (!g.errors || g.errors.length === 0) ? 'pending' : 'failed';
  return {
    gate: g.gate,
    id: g.id,
    name: g.name,
    status,
    passed: Boolean(g.passed),
    errorCount: (g.errors || []).length,
    warningCount: (g.warnings || []).length,
  };
}

function main() {
  const argv = process.argv.slice(2);
  const checkDrive = argv.includes('--check-drive');
  const positional = argv.filter((a) => !a.startsWith('--'));
  const targetAppId = positional[0] || null;

  const targetApps = getTargetApps(targetAppId);
  if (targetApps.length === 0) {
    console.error(`❌ No completed apps found to audit${targetAppId ? ` (filter: ${targetAppId})` : ''}.`);
    process.exit(1);
  }

  const pythonBin = detectPlaywrightPython();
  const checkedAt = new Date().toISOString();
  const appReports = [];

  console.log(`\n🛡️  KruHub 6-Gate GAS Deployability & E2E QA Pipeline`);
  console.log(`    Targets: ${targetApps.map((a) => a.id).join(', ')} | Playwright: ${pythonBin}\n`);

  for (const app of targetApps) {
    console.log(`====================================================================`);
    console.log(`🧪 Auditing ${app.id} (${app.week}) — ${app.title}`);
    console.log(`====================================================================`);

    const baseAudit = auditApp(app, { checkDrive });
    const g1 = baseAudit.gates.find((g) => g.gate === 1);
    const g2 = baseAudit.gates.find((g) => g.gate === 2);
    const g3 = baseAudit.gates.find((g) => g.gate === 3);
    const g4 = baseAudit.gates.find((g) => g.gate === 4);
    const g6 = baseAudit.gates.find((g) => g.gate === 6);

    const g5 = runGate5ForApp(pythonBin, app.id);

    const codeQaPassed = Boolean(g1.passed && g2.passed && g3.passed && g4.passed && g5.passed);

    // Reconcile Gate 6 with full 5-gate codeQaPassed outcome
    g6.codeQaPassed = codeQaPassed;
    g6.passed = (g6.errors || []).length === 0 && codeQaPassed && g6.boundScriptInstalled && g6.driveSharedPublicly;
    if (!codeQaPassed || (g6.errors || []).length > 0) {
      g6.releaseState = 'needs_fix';
    } else if (g6.boundScriptInstalled && g6.driveSharedPublicly) {
      g6.releaseState = 'ready_for_public';
    } else if (!g6.boundScriptInstalled) {
      g6.releaseState = 'code_verified_pending_script_bind';
    } else {
      g6.releaseState = 'code_verified_pending_drive_share';
    }

    const orderedGates = [g1, g2, g3, g4, g5, g6];
    const codeGatesPassedCount = [g1, g2, g3, g4, g5].filter((g) => g.passed).length;
    const totalGatesPassedCount = orderedGates.filter((g) => g.passed).length;

    for (const g of orderedGates) {
      const icon = g.passed ? '✅ PASS' : g.gate === 6 && (g.errors || []).length === 0 ? '🟡 PENDING' : '❌ FAIL';
      console.log(`  [Gate ${g.gate}] ${icon} — ${g.name}`);
      for (const d of g.details || []) console.log(`      • ${d}`);
      for (const w of g.warnings || []) console.log(`      ⚠️  ${w}`);
      for (const e of g.errors || []) console.log(`      ❌ ${e}`);
    }

    console.log(
      `\n  📊 Result for ${app.id}: Code QA ${codeQaPassed ? 'PASSED' : 'FAILED'} (${codeGatesPassedCount}/5 code gates, ${totalGatesPassedCount}/6 total) | releaseState=${g6.releaseState}\n`
    );

    appReports.push({
      appId: app.id,
      week: app.week,
      title: app.title,
      localPath: app.localPath,
      checkedAt,
      codeQaStatus: codeQaPassed ? 'passed' : 'failed',
      codeQaPassed,
      codeGatesPassed: codeGatesPassedCount,
      codeGatesTotal: 5,
      gatesPassed: totalGatesPassedCount,
      gatesTotal: 6,
      boundScriptInstalled: g6.boundScriptInstalled,
      driveSharedPublicly: g6.driveSharedPublicly,
      releaseState: g6.releaseState,
      gates: orderedGates,
    });
  }

  // Write full structured QA report to data/qa-report.json
  const fullReport = {
    schemaVersion: '1.0.0',
    generatedAt: checkedAt,
    summary: {
      appsAudited: appReports.length,
      codeQaPassedCount: appReports.filter((r) => r.codeQaPassed).length,
      codeQaFailedCount: appReports.filter((r) => !r.codeQaPassed).length,
      readyForPublicCount: appReports.filter((r) => r.releaseState === 'ready_for_public').length,
    },
    apps: appReports,
  };

  const reportJson = JSON.stringify(fullReport, null, 2) + '\n';
  fs.writeFileSync(QA_REPORT_PATH, reportJson, 'utf8');
  if (fs.existsSync(DASHBOARD_PUBLIC_DIR)) {
    fs.writeFileSync(DASHBOARD_QA_REPORT_PATH, reportJson, 'utf8');
  }

  // Update each audited app's `qa` summary object inside data/catalog.json & sync dashboard/public/catalog.json
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  for (const rep of appReports) {
    const appEntry = catalog.apps.find((a) => a.id === rep.appId);
    if (!appEntry) continue;
    appEntry.qa = {
      codeQaStatus: rep.codeQaStatus,
      gatesPassed: rep.gatesPassed,
      gatesTotal: rep.gatesTotal,
      codeGatesPassed: rep.codeGatesPassed,
      codeGatesTotal: rep.codeGatesTotal,
      lastCheckedAt: rep.checkedAt,
      boundScriptInstalled: rep.boundScriptInstalled,
      driveSharedPublicly: rep.driveSharedPublicly,
      releaseState: rep.releaseState,
      gates: rep.gates.map(formatGateSummary),
    };
  }

  const catalogJson = JSON.stringify(catalog, null, 2) + '\n';
  fs.writeFileSync(CATALOG_PATH, catalogJson, 'utf8');
  if (fs.existsSync(DASHBOARD_PUBLIC_DIR)) {
    fs.writeFileSync(DASHBOARD_CATALOG_PATH, catalogJson, 'utf8');
  }

  console.log(`📝 Wrote QA report -> data/qa-report.json`);
  console.log(`🔄 Updated app.qa metadata in data/catalog.json & dashboard/public/catalog.json`);

  const allCodeQaPassed = appReports.every((r) => r.codeQaPassed);
  if (allCodeQaPassed) {
    console.log(`\n✅ ALL CODE QA GATES (Gates 1–5) PASSED for ${appReports.length} app(s)!\n`);
    process.exit(0);
  } else {
    console.error(`\n❌ QA FAILED: One or more apps failed Gates 1–5.\n`);
    process.exit(1);
  }
}

main();
