#!/usr/bin/env node
/**
 * auto_pipeline.mjs — Unified Master Automation Pipeline for KruHub (2 apps/week: Mon & Thu).
 *
 * Usage:
 *   npm run auto:run
 *   node scripts/auto_pipeline.mjs [--skip-drive] [--deploy] [--promote-if-low] [--force-drive]
 */

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function parseArgs(argv) {
  const opts = {
    skipDrive: false,
    deploy: false,
    promoteIfLow: false,
    forceDrive: false,
    cfProject: process.env.CLOUDFLARE_PAGES_PROJECT || 'teacher-webapp-hub',
  };

  for (const arg of argv) {
    if (arg === '--skip-drive') opts.skipDrive = true;
    else if (arg === '--deploy') opts.deploy = true;
    else if (arg === '--promote-if-low') opts.promoteIfLow = true;
    else if (arg === '--force-drive') opts.forceDrive = true;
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
    return { stepNum, label, status: 'FAIL', durationMs, exitCode: 1 };
  }

  if (res.status !== 0) {
    console.error(`\n❌ ${banner} FAILED with exit code ${res.status} (${formatDuration(durationMs)})`);
    return { stepNum, label, status: 'FAIL', durationMs, exitCode: res.status || 1 };
  }

  console.log(`\n✅ ${banner} PASSED (${formatDuration(durationMs)})`);
  return { stepNum, label, status: 'PASS', durationMs, exitCode: 0 };
}

function printSummary(results, totalMs) {
  console.log('\n========================================================================');
  console.log('📊 KruHub Master Automation Pipeline — Summary');
  console.log('========================================================================');
  for (const r of results) {
    const icon = r.status === 'PASS' ? '✅' : r.status === 'SKIP' ? '⏭️ ' : '❌';
    console.log(
      `  ${icon} [${r.stepNum}] ${r.label.padEnd(46)} ${r.status.padEnd(5)} (${formatDuration(r.durationMs)})`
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
  const totalSteps = 8;
  const results = [];

  console.log('🚀 KruHub Master Automation Pipeline (2 apps/week: จันทร์ & พฤหัสบดี)');
  console.log(
    `   Options: skipDrive=${opts.skipDrive} | deploy=${opts.deploy} | promoteIfLow=${opts.promoteIfLow} | forceDrive=${opts.forceDrive}`
  );

  // Step 1: Idea Bank & Runway Check (+ optional auto-promote when runway < 4 slots)
  const step1Args = ['scripts/ideate_and_promote.mjs', '--check', '--sync'];
  if (opts.promoteIfLow) {
    step1Args.push('--promote', '2', '--min-runway', '4');
  }
  const steps = [
    {
      label: 'Idea Bank & Runway Check',
      cmd: 'node',
      args: step1Args,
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
      label: '6-Gate GAS Deployability & Browser E2E QA',
      cmd: 'node',
      args: ['scripts/run_qa_all.mjs'],
    },
    {
      label: 'Real App Preview & Live Demo Capture',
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
      label: 'KruHub Dashboard Production Build',
      cmd: 'npm',
      args: ['run', 'dashboard:build'],
    },
    {
      label: `Cloudflare Pages Deploy (${opts.cfProject})`,
      cmd: 'npx',
      args: ['wrangler', 'pages', 'deploy', 'dashboard/dist', `--project-name=${opts.cfProject}`],
      skip: !opts.deploy,
      skipReason: 'pass --deploy to publish',
    },
  ];

  let exitCode = 0;
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    const outcome = runStep(i + 1, totalSteps, s.label, s.cmd, s.args, {
      skip: Boolean(s.skip),
      skipReason: s.skipReason || '',
    });
    results.push(outcome);
    if (outcome.status === 'FAIL') {
      exitCode = outcome.exitCode || 1;
      break;
    }
  }

  printSummary(results, Date.now() - pipelineStart);
  process.exit(exitCode);
}

main();
