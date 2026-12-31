#!/usr/bin/env node
/**
 * auto_pipeline.mjs — Unified 11-Step Zero-Touch KruHub Autonomous Factory Pipeline.
 *
 * Usage:
 *   npm run auto:run
 *   npm run auto:full
 *   node scripts/auto_pipeline.mjs [--full-auto] [--ai-build] [--bind-gas] [--publish-drive]
 *                                  [--notify] [--deploy] [--skip-drive] [--promote-if-low]
 *                                  [--force-drive] [--app APP-2027-04]
 */

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const fullAuto = argv.includes('--full-auto');
  const opts = {
    fullAuto,
    aiBuild: fullAuto || argv.includes('--ai-build'),
    bindGas: fullAuto || argv.includes('--bind-gas'),
    publishDrive: fullAuto || argv.includes('--publish-drive'),
    notify: fullAuto || argv.includes('--notify'),
    deploy: fullAuto || argv.includes('--deploy'),
    skipDrive: argv.includes('--skip-drive'),
    promoteIfLow: fullAuto || argv.includes('--promote-if-low'),
    forceDrive: argv.includes('--force-drive'),
    appId: '',
    cfProject: process.env.CLOUDFLARE_PAGES_PROJECT || 'teacher-webapp-hub',
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--app' && argv[i + 1]) opts.appId = argv[++i].trim();
    else if (arg.startsWith('--app=')) opts.appId = arg.split('=')[1].trim();
    else if (arg.startsWith('--project-name=')) {
      opts.cfProject = arg.split('=')[1] || opts.cfProject;
    }
  }
  return opts;
}

function formatDuration(ms) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function runStep(stepNum, totalSteps, label, cmd, args, { skip = false, skipReason = '' } = {}) {
  const banner = `[${stepNum}/${totalSteps}] ${label}`;
  if (skip) {
    console.log(`\n⏭️  ${banner} — SKIPPED (${skipReason})`);
    return { stepNum, label, status: 'SKIP', durationMs: 0 };
  }

  console.log(`\n========================================================================`);
  console.log(`▶️  ${banner}`);
  console.log(`   $ ${cmd} ${args.join(' ')}`);
  console.log(`========================================================================`);

  const start = Date.now();
  const res = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
    env: process.env,
  });
  const durationMs = Date.now() - start;

  if (res.error) {
    console.error(`\n❌ ${banner} FAILED (${formatDuration(durationMs)}): ${res.error.message}`);
    return { stepNum, label, status: 'FAIL', durationMs, exitCode: 1, error: res.error.message };
  }

  if (res.status !== 0) {
    console.error(
      `\n❌ ${banner} FAILED with exit code ${res.status} (${formatDuration(durationMs)})`
    );
    return {
      stepNum,
      label,
      status: 'FAIL',
      durationMs,
      exitCode: res.status || 1,
      error: `Exit code ${res.status}`,
    };
  }

  console.log(`\n✅ ${banner} PASSED (${formatDuration(durationMs)})`);
  return { stepNum, label, status: 'PASS', durationMs, exitCode: 0 };
}

function printSummary(results, totalMs) {
  console.log('\n========================================================================');
  console.log('📊 KruHub 11-Step Zero-Touch Factory Pipeline — Summary');
  console.log('========================================================================');
  for (const r of results) {
    const icon = r.status === 'PASS' ? '✅' : r.status === 'SKIP' ? '⏭️ ' : '❌';
    console.log(
      `  ${icon} [${String(r.stepNum).padStart(2, '0')}] ${r.label.padEnd(46)} ${r.status.padEnd(5)} (${formatDuration(r.durationMs)})`
    );
  }
  console.log('------------------------------------------------------------------------');
  const failed = results.filter((r) => r.status === 'FAIL').length;
  const passed = results.filter((r) => r.status === 'PASS').length;
  const skipped = results.filter((r) => r.status === 'SKIP').length;
  console.log(
    `  Total: ${passed} passed, ${skipped} skipped, ${failed} failed | Elapsed: ${formatDuration(totalMs)}`
  );
  console.log('========================================================================\n');
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const pipelineStart = Date.now();
  const results = [];

  const hasGeminiKey = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim());
  const hasCfCreds = Boolean(process.env.CLOUDFLARE_API_TOKEN && process.env.CLOUDFLARE_ACCOUNT_ID);

  console.log('🚀 KruHub 11-Step Zero-Touch Autonomous Factory (2 apps/week: จันทร์ & พฤหัสบดี)');
  console.log(
    `   Mode: fullAuto=${opts.fullAuto} | aiBuild=${opts.aiBuild} | bindGas=${opts.bindGas} | publishDrive=${opts.publishDrive} | deploy=${opts.deploy} | notify=${opts.notify}`
  );

  // Step 1 args
  const step1Args = ['scripts/ideate_and_promote.mjs', '--check', '--sync'];
  if (opts.promoteIfLow) {
    step1Args.push('--promote', '2', '--min-runway', '4');
  }

  // Step 2 args (AI Auto-Builder)
  const step2Args = ['scripts/ai_build_next_app.mjs'];
  if (opts.appId) step2Args.push('--app', opts.appId);

  // Step 8 args (Apps Script Auto-Binder)
  const step8Args = ['scripts/bind_gas_to_sheet.mjs'];
  if (opts.appId) step8Args.push('--app', opts.appId);

  // Step 9 args (Auto-Share & Gate 6 Unlocker)
  const step9Args = ['scripts/publish_drive_sheet.mjs'];
  if (opts.appId) step9Args.push('--app', opts.appId);

  // Step 11b args (Notification)
  const notifySuccessArgs = ['scripts/notify_release.mjs', '--status', 'success'];
  if (opts.appId) notifySuccessArgs.push('--app', opts.appId);

  const steps = [
    {
      label: 'Idea Bank & Runway Check',
      cmd: 'node',
      args: step1Args,
    },
    {
      label: 'AI Auto-Builder + Self-Healing QA Loop',
      cmd: 'node',
      args: step2Args,
      skip: !opts.aiBuild || !hasGeminiKey,
      skipReason: !opts.aiBuild ? 'pass --ai-build or --full-auto' : 'GEMINI_API_KEY not set',
    },
    {
      label: 'Catalog & Schema Validation',
      cmd: 'node',
      args: ['scripts/validate_catalog.mjs', '--sync'],
    },
    {
      label: 'GAS Core & App Unit Tests',
      cmd: 'node',
      args: ['tests/test_gas_core.mjs'],
    },
    {
      label: '6-Gate GAS QA & Browser E2E Bridge',
      cmd: 'node',
      args: ['scripts/run_qa_all.mjs'],
    },
    {
      label: 'Real App Previews & Live Demos',
      cmd: 'npm',
      args: ['run', 'capture:previews'],
    },
    {
      label: 'Smart Incremental Google Drive Sync',
      cmd: 'node',
      args: opts.forceDrive
        ? ['scripts/sync_to_gdrive.mjs', '--force']
        : ['scripts/sync_to_gdrive.mjs'],
      skip: opts.skipDrive,
      skipReason: '--skip-drive passed',
    },
    {
      label: 'Apps Script Auto-Binder (GAS API)',
      cmd: 'node',
      args: step8Args,
      skip: !opts.bindGas || opts.skipDrive,
      skipReason: opts.skipDrive ? '--skip-drive passed' : 'pass --bind-gas or --full-auto',
    },
    {
      label: 'Auto-Share Viewer & Gate 6 Unlocker',
      cmd: 'node',
      args: step9Args,
      skip: !opts.publishDrive || opts.skipDrive,
      skipReason: opts.skipDrive ? '--skip-drive passed' : 'pass --publish-drive or --full-auto',
    },
    {
      label: 'KruHub Dashboard Production Build',
      cmd: 'npm',
      args: ['run', 'dashboard:build'],
    },
    {
      label: `Cloudflare Pages Deploy (${opts.cfProject})`,
      cmd: 'npx',
      args: ['wrangler', 'pages', 'deploy', 'dashboard/dist', `--project-name=${opts.cfProject}`],
      skip: !opts.deploy || (opts.fullAuto && !hasCfCreds),
      skipReason: !opts.deploy
        ? 'pass --deploy or --full-auto'
        : 'CLOUDFLARE_API_TOKEN/ACCOUNT_ID not set',
    },
  ];

  const totalSteps = steps.length;
  let exitCode = 0;
  let failedStep = null;

  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const outcome = runStep(i + 1, totalSteps, s.label, s.cmd, s.args, {
      skip: Boolean(s.skip),
      skipReason: s.skipReason || '',
    });
    results.push(outcome);
    if (outcome.status === 'FAIL') {
      exitCode = outcome.exitCode || 1;
      failedStep = outcome;
      break;
    }
  }

  // Send release/failure notification when --notify or --full-auto
  if (opts.notify) {
    const notifyArgs = failedStep
      ? [
          'scripts/notify_release.mjs',
          '--status',
          'failure',
          ...(opts.appId ? ['--app', opts.appId] : []),
          '--message',
          `Pipeline failed at Step ${failedStep.stepNum} (${failedStep.label}): ${failedStep.error || 'see logs'}`,
        ]
      : notifySuccessArgs;
    spawnSync('node', notifyArgs, { cwd: ROOT_DIR, stdio: 'inherit', env: process.env });
  }

  printSummary(results, Date.now() - pipelineStart);
  process.exit(exitCode);
}

main();
