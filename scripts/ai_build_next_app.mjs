#!/usr/bin/env node
/**
 * ai_build_next_app.mjs — KruHub Zero-Touch AI Auto-Builder + Self-Healing QA Loop.
 *
 * Automatically:
 *  1. Checks schedule runway (< 4 planned slots -> promotes 2 ideas via ideate_and_promote.mjs).
 *  2. Picks --app or the next in_progress / earliest planned app lacking Code.gs + Index.html.
 *  3. Builds a comprehensive GAS + KruHub standards prompt and calls Gemini API for structured JSON:
 *     { schemaJson, codeGs, indexHtml, appsscriptJson, readmeMd }.
 *  4. Runs a Self-Healing QA Loop (up to --max-retries, default 3):
 *     (a) python3 scripts/generate_xlsx.py --verify <schema.json>
 *     (b) node scripts/qa_gas_deployability.mjs <APP_ID> --no-write
 *     (c) Gate 5 Browser E2E Bridge (qa_e2e_bridge.py --app <APP_ID> --json)
 *     On any failure, feeds exact error logs back to Gemini to auto-repair and re-verify.
 *  5. On PASS: marks app completed (100%), advances next planned app to in_progress (25%),
 *     and persists data/catalog.json + dashboard/public/catalog.json.
 *  6. On final FAIL: cleans up failed output, writes /tmp/kruhub_ai_build_failure.json, exits 1.
 *
 * Usage:
 *   node scripts/ai_build_next_app.mjs [--app APP-2027-04] [--max-retries 3] [--dry-run] [--model gemini-2.5-pro]
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const FAILURE_REPORT_PATH = '/tmp/kruhub_ai_build_failure.json';

function getPaths(env = process.env) {
  const rootDir = env.KRUHUB_ROOT_DIR ? path.resolve(env.KRUHUB_ROOT_DIR) : REPO_ROOT;
  const catalogPath = env.KRUHUB_CATALOG_PATH
    ? path.resolve(env.KRUHUB_CATALOG_PATH)
    : path.join(rootDir, 'data', 'catalog.json');
  const settingsPath = fs.existsSync(path.join(rootDir, 'data', 'settings-standard.json'))
    ? path.join(rootDir, 'data', 'settings-standard.json')
    : path.join(REPO_ROOT, 'data', 'settings-standard.json');
  const dashboardPublicDir = path.join(rootDir, 'dashboard', 'public');
  return { rootDir, catalogPath, settingsPath, dashboardPublicDir };
}

function parseArgs(argv) {
  const opts = {
    appId: '',
    maxRetries: 3,
    dryRun: false,
    model: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--app' && argv[i + 1]) opts.appId = argv[++i].trim();
    else if (a.startsWith('--app=')) opts.appId = a.split('=')[1].trim();
    else if (a === '--max-retries' && argv[i + 1]) {
      opts.maxRetries = Math.max(1, Number.parseInt(argv[++i], 10) || 3);
    } else if (a.startsWith('--max-retries=')) {
      opts.maxRetries = Math.max(1, Number.parseInt(a.split('=')[1], 10) || 3);
    } else if (a === '--model' && argv[i + 1]) opts.model = argv[++i].trim();
    else if (a.startsWith('--model=')) opts.model = a.split('=')[1].trim();
    else if (!a.startsWith('-') && !opts.appId) opts.appId = a.trim();
  }
  return opts;
}

function detectPlaywrightPython() {
  for (const bin of ['python3', '/opt/pyenv/shims/python']) {
    const check = spawnSync(bin, ['-c', 'import playwright'], { stdio: 'ignore' });
    if (check.status === 0) return bin;
  }
  return 'python3';
}

function selectTargetApp(catalog, rootDir, requestedAppId = '') {
  const apps = catalog.apps || [];
  if (requestedAppId) {
    const exact = apps.find((a) => a.id === requestedAppId);
    if (!exact) {
      throw new Error(`Requested app "${requestedAppId}" not found in catalog.json`);
    }
    return exact;
  }

  const lacksSource = (app) => {
    if (!app.localPath) return true;
    const dir = path.join(rootDir, app.localPath);
    return !(fs.existsSync(path.join(dir, 'Code.gs')) && fs.existsSync(path.join(dir, 'Index.html')));
  };

  // Prefer in_progress app lacking source, else earliest planned app lacking source
  const inProgress = apps.find((a) => a.status === 'in_progress' && lacksSource(a));
  if (inProgress) return inProgress;

  const planned = apps.find((a) => a.status === 'planned' && lacksSource(a));
  if (planned) return planned;

  return null;
}

function buildAutoBuilderPrompt(app, settingsStandard, coreSetupExcerpt, settingsServiceExcerpt) {
  const standardKeysList = (settingsStandard.fields || [])
    .map((f) => `  - ${f.key} (${f.label}): default="${f.defaultValue}"`)
    .join('\n');

  return `You are KruHub's Principal Google Apps Script Architect building a production-ready Thai teacher web application for Google Sheets + Apps Script (V8 runtime).

=== TARGET APP SPECIFICATION ===
${JSON.stringify(
  {
    id: app.id,
    week: app.week,
    month: app.month,
    slug: app.slug,
    title: app.title,
    shortTitle: app.shortTitle,
    category: app.category,
    description: app.description,
    features: app.features,
    sheets: app.sheets,
    customSettingsKeys: app.customSettingsKeys,
  },
  null,
  2
)}

=== MANDATORY SETTINGS STANDARD (data/settings-standard.json) ===
Sheet 1 MUST be named "ตั้งค่า" with headers ["key", "label", "value", "description"] and ALL 9 standard keys plus app custom keys:
${standardKeysList}
Mandatory Footer Default:
  FOOTER_TEXT = "พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | KruHub คลังเว็บแอพแจกครูฟรี (แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย)"

=== CRITICAL GAS DEPLOYABILITY & 6-GATE QA RULES ===
1. **Zero Date Serialization Traps (Gate 2)**:
   - Google Sheets auto-converts "YYYY-MM-DD", "HH:MM", "YYYY-MM" cells into JS Date objects!
   - Implement a helper \`_formatSheetDateSetting_(val, key)\` and \`_serializeValue_(val)\` so NO \`Date\` instance EVER escapes any \`api*()\` function returned to \`google.script.run\`! Convert Dates to \`YYYY-MM-DD\`, \`HH:MM\`, or ISO string.
2. **Contract Audit (Gate 1)**:
   - Every \`google.script.run...apiXxx()\` call in \`Index.html\` MUST exist as a top-level public function (NOT ending with \`_\`) in \`Code.gs\`.
    - Every menu item callback registered in \`onOpen()\` MUST exist as a top-level public function in \`Code.gs\`. Always use \`SpreadsheetApp.getUi().createMenu('⚙️ ตั้งค่าระบบเว็บแอพ').addItem(...).addToUi()\`.
    - Must expose at minimum: \`onOpen\`, \`doGet\`, \`setupAllSheets\`, \`syncMissingSettings\`, \`checkDatabaseHealth\`, \`getAppConfig\`, \`apiGetBootstrapData\`, \`apiRunSetup\`, \`apiUpdateSettings\`, plus domain CRUD APIs for this app.
    - \`setupAllSheets()\` MUST return \`{ ok: true, createdSheets: [...] }\` containing ONLY newly created sheet names (empty array \`[]\` on second run!).
3. **V8 Runtime & Manifest (Gate 3)**:
   - Zero unguarded Node.js globals (\`require\`, \`process\`, \`Buffer\`, \`fs\`) in \`Code.gs\`. (Optional \`if (typeof module !== 'undefined' && module.exports)\` guard at bottom is allowed.)
   - \`doGet(e)\` MUST use \`HtmlService.createTemplateFromFile('Index').evaluate().setTitle(...).addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)\`.
   - \`appsscript.json\` MUST have \`timeZone: "Asia/Bangkok"\`, \`runtimeVersion: "V8"\`, \`webapp: { executeAs: "USER_DEPLOYING", access: "ANYONE_ANONYMOUS" }\`.
4. **Cold-Start & Idempotency (Gate 4)**:
   - Starting from a blank spreadsheet containing only "ชีต1", \`setupAllSheets()\` creates "ตั้งค่า" + all app sheets with styled headers, frozen row 1, and realistic Thai sample data.
   - Re-running \`setupAllSheets()\` NEVER overwrites teacher edits in "ตั้งค่า" (e.g. modified \`SCHOOL_NAME\`) or existing data rows.
5. **Browser E2E Bridge & Demo Mode (Gate 5 — CRITICAL)**:
   - **NEVER put GAS template scriptlets** (\`<?= ... ?>\` or \`<?!= ... ?>\`) inside \`<script>\` or anywhere in \`Index.html\`! Load all config & data asynchronously via \`apiGetBootstrapData()\` so \`Index.html\` works identically in BOTH live Google Apps Script Web App AND standalone Demo HTML with ZERO SyntaxErrors or console errors!
   - At the very top of \`<script>\` in \`Index.html\`, ALWAYS initialize \`window.appState\` using this exact pattern:
     \`\`\`js
     window.appState = {
       isGasEnv: Boolean(window.google && window.google.script && window.google.script.run),
       config: {},
       data: {}
     };
     \`\`\`
   - On \`DOMContentLoaded\`, if \`window.appState.isGasEnv === true\`, immediately call:
     \`google.script.run.withSuccessHandler(handleBootstrap).withFailureHandler(handleError).apiGetBootstrapData();\`
     and render \`#appMain\` (removing \`hidden\` class if any) with ZERO console errors and ZERO uncaught page errors.
   - When \`window.appState.isGasEnv === false\`, gracefully run an interactive demo mode with realistic Thai sample data.
   - Settings tab MUST have button \`id="tabBtn-settings"\`, input \`data-setting-key="SCHOOL_NAME"\` (or \`id="settingInput-SCHOOL_NAME"\`), and save button \`id="btnSaveSettings"\` that calls \`apiUpdateSettings(...)\` and updates the displayed school name in the UI.
   - Include clean Thai UI (Prompt/Sarabun font fallback, responsive layout, 4 tabs matching \`previewTabs\`, KruHub credit footer).
   - **GAS Sandbox Compatibility**: NEVER call \`DriveApp\`, \`SlidesApp\`, \`DocumentApp\`, or \`GmailApp\` inside \`setupAllSheets()\`, \`apiGetBootstrapData()\`, or \`apiUpdateSettings()\`. If an action optionally exports PDF/Drive files, guard it with \`typeof DriveApp !== 'undefined'\` and provide a complete browser-ready print/SVG/PDF fallback so it works smoothly both inside Google Sheets and in QA verification.
6. **schema.json Format (STRICT — follow this exact structure)**:
   - \`sheets\` MUST be an array of OBJECTS (NEVER strings).
   - \`validations\` inside each sheet MUST be an array of OBJECTS \`[{ "column": 5, "values": ["ตัวเลือก1", "ตัวเลือก2"] }]\` or \`[]\` (NEVER plain strings).
   - \`previewTabs\` MUST be an array of 4 objects using keys \`key\`, \`selector\`, \`label\`, \`caption\` (first tab has \`"selector": null\`, tabs 2-4 have CSS button selectors like \`"#tabBtn-..."\` that exist in \`Index.html\` and switch views when clicked!).
   - Example \`schemaJson\` skeleton:
     {
       "version": "1.0.0",
       "appId": "${app.id}",
       "week": "${app.week}",
       "slug": "${app.slug}",
       "title": "${app.title}",
       "description": "${app.description}",
       "workbookName": "${app.week}_${app.slug}",
       "previewTabs": [
         { "key": "main", "selector": null, "label": "หน้าหลัก", "caption": "..." },
         { "key": "tab2", "selector": "#tabBtn-tab2", "label": "...", "caption": "..." },
         { "key": "tab3", "selector": "#tabBtn-tab3", "label": "...", "caption": "..." },
         { "key": "settings", "selector": "#tabBtn-settings", "label": "ตั้งค่าระบบ", "caption": "..." }
       ],
       "sheets": [
         {
           "name": "ตั้งค่า",
           "headerBg": "#1E3A8A",
           "headerFontColor": "#FFFFFF",
           "freezeRows": 1,
           "headers": ["key", "label", "value", "description"],
           "columnWidths": [200, 220, 280, 360],
           "validations": [],
           "rows": [["APP_TITLE", "ชื่อเว็บแอพ", "${app.title}", "..."]]
         }
       ]
     }

=== REFERENCE CORE PATTERNS (CoreSetup.gs / SettingsService.gs excerpts) ===
${coreSetupExcerpt}
---
${settingsServiceExcerpt}

=== REQUIRED OUTPUT FORMAT ===
Return ONLY a valid JSON object with EXACTLY these 5 keys:
{
  "schemaJson": { ...object matching schema.json... },
  "codeGs": "...complete standalone Code.gs string...",
  "indexHtml": "...complete standalone Index.html string...",
  "appsscriptJson": { "timeZone": "Asia/Bangkok", "dependencies": {}, "exceptionLogging": "STACKDRIVER", "runtimeVersion": "V8", "webapp": { "executeAs": "USER_DEPLOYING", "access": "ANYONE_ANONYMOUS" } },
  "readmeMd": "...complete Thai README.md string with 3-step teacher setup guide..."
}`;
}

function parseGeminiResponseJson(apiResponse) {
  const parts = apiResponse?.candidates?.[0]?.content?.parts || [];
  const rawText = parts.map((p) => p.text || '').join('\n').trim();
  if (!rawText) {
    throw new Error('Gemini API returned empty content parts');
  }

  let cleaned = rawText;
  const fenceMatch = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    throw new Error(`Failed to parse Gemini JSON output: ${err.message}\nRaw snippet: ${cleaned.slice(0, 400)}`);
  }

  for (const key of ['schemaJson', 'codeGs', 'indexHtml', 'appsscriptJson', 'readmeMd']) {
    if (parsed[key] === undefined || parsed[key] === null) {
      throw new Error(`Gemini JSON missing required key "${key}"`);
    }
  }

  const schemaObj =
    typeof parsed.schemaJson === 'string' ? JSON.parse(parsed.schemaJson) : parsed.schemaJson;
  const manifestObj =
    typeof parsed.appsscriptJson === 'string'
      ? JSON.parse(parsed.appsscriptJson)
      : parsed.appsscriptJson;

  return {
    schemaJson: schemaObj,
    codeGs: String(parsed.codeGs),
    indexHtml: String(parsed.indexHtml),
    appsscriptJson: manifestObj,
    readmeMd: String(parsed.readmeMd),
  };
}

async function callGemini(contents, { model, apiKey, apiBase }) {
  const candidates = Array.from(
    new Set([model, 'gemini-3.5-flash-lite', 'gemini-3.8-flash'].filter(Boolean))
  );
  let lastErr = null;

  for (let i = 0; i < candidates.length; i++) {
    const currentModel = candidates[i];
    const url = `${apiBase.replace(/\/+$/, '')}/v1beta/models/${encodeURIComponent(
      currentModel
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const useThinkingBudget = !/^gemini-2\.0-/i.test(currentModel);
    for (const includeThinking of useThinkingBudget ? [true, false] : [false]) {
      const generationConfig = {
        responseMimeType: 'application/json',
        temperature: 0.2,
        maxOutputTokens: 32768,
      };
      if (includeThinking) {
        generationConfig.thinkingConfig = { thinkingBudget: 1024 };
      }

      const startedAt = Date.now();
      let resp;
      let text = '';
      let data = null;
      let networkErr = null;
      const maxTransientRetries = 2;

      for (let transientTry = 0; transientTry <= maxTransientRetries; transientTry++) {
        networkErr = null;
        try {
          resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
            signal: AbortSignal.timeout(240_000),
            body: JSON.stringify({
              contents,
              generationConfig,
            }),
          });
        } catch (netErr) {
          networkErr = netErr;
          break;
        }

        text = await resp.text();
        data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = null;
        }

        if ((resp.status === 503 || resp.status === 429) && transientTry < maxTransientRetries) {
          const waitSec = (transientTry + 1) * 8;
          console.warn(
            `   ⏳ Gemini "${currentModel}" returned HTTP ${resp.status} (high demand) — waiting ${waitSec}s before retry...`
          );
          await new Promise((r) => setTimeout(r, waitSec * 1000));
          continue;
        }
        break;
      }

      const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
      if (networkErr) {
        lastErr = new Error(`Gemini request error on ${currentModel} after ${elapsed}s: ${networkErr.message}`);
        if (i < candidates.length - 1) {
          console.warn(`   ⚠️  ${lastErr.message} — trying fallback "${candidates[i + 1]}"...`);
          break;
        }
        throw lastErr;
      }

      if (resp.ok) {
        if (currentModel !== model) {
          console.log(`   ℹ️  Switched Gemini model automatically -> ${currentModel} (${elapsed}s)`);
        } else {
          console.log(`   ⚡ Gemini ${currentModel} responded in ${elapsed}s`);
        }
        return data;
      }

      const detail = data?.error?.message || text.slice(0, 400);
      lastErr = new Error(`Gemini API failed (HTTP ${resp.status}): ${detail}`);

      if (resp.status === 400 && includeThinking && /thinking/i.test(detail)) {
        console.warn(`   ℹ️  Model "${currentModel}" rejected thinkingConfig — retrying without thinkingConfig...`);
        continue;
      }

      if (resp.status === 404 || resp.status === 503 || resp.status === 429) {
        if (resp.status === 404) {
          const suggested = detail.match(/models\/([a-z0-9.-]+)/gi);
          if (suggested) {
            for (const match of suggested) {
              const name = match.replace(/^models\//i, '');
              if (name && name !== currentModel && !candidates.includes(name)) {
                candidates.push(name);
              }
            }
          }
        }
        if (i < candidates.length - 1) {
          console.warn(`   ⚠️  Model "${currentModel}" unavailable (HTTP ${resp.status}), trying fallback "${candidates[i + 1]}"...`);
          break;
        }
      }
      throw lastErr;
    }
  }

  throw lastErr;
}

function writeGeneratedAppFiles(appDir, bundle) {
  fs.mkdirSync(appDir, { recursive: true });
  fs.writeFileSync(
    path.join(appDir, 'schema.json'),
    `${JSON.stringify(bundle.schemaJson, null, 2)}\n`,
    'utf8'
  );
  fs.writeFileSync(path.join(appDir, 'Code.gs'), bundle.codeGs, 'utf8');
  fs.writeFileSync(path.join(appDir, 'Index.html'), bundle.indexHtml, 'utf8');
  fs.writeFileSync(
    path.join(appDir, 'appsscript.json'),
    `${JSON.stringify(bundle.appsscriptJson, null, 2)}\n`,
    'utf8'
  );
  fs.writeFileSync(path.join(appDir, 'README.md'), bundle.readmeMd, 'utf8');
}

function runVerificationGates(appId, appDir, env) {
  const failures = [];
  const schemaPath = path.join(appDir, 'schema.json');
  const pythonBin = detectPlaywrightPython();

  // (a) Verify styled .xlsx generation
  const xlsxRes = spawnSync(
    'python3',
    [path.join(REPO_ROOT, 'scripts', 'generate_xlsx.py'), '--verify', schemaPath],
    { cwd: REPO_ROOT, encoding: 'utf8', env }
  );
  if (xlsxRes.status !== 0) {
    failures.push({
      check: 'generate_xlsx --verify',
      output: `${xlsxRes.stdout || ''}\n${xlsxRes.stderr || ''}`.trim(),
    });
  }

  // (b) Gates 1-4 GAS Deployability QA
  const qaRes = spawnSync(
    'node',
    [path.join(REPO_ROOT, 'scripts', 'qa_gas_deployability.mjs'), appId, '--no-write', '--json'],
    { cwd: REPO_ROOT, encoding: 'utf8', env }
  );
  if (qaRes.status !== 0) {
    let detail = `${qaRes.stdout || ''}\n${qaRes.stderr || ''}`.trim();
    try {
      const parsed = JSON.parse((qaRes.stdout || '').trim());
      const failedGates = (parsed.results?.[0]?.gates || []).filter((g) => g.gate !== 6 && !g.passed);
      if (failedGates.length > 0) {
        detail = failedGates
          .map((g) => `[Gate ${g.gate} ${g.name}] Errors: ${(g.errors || []).join(' | ')}`)
          .join('\n');
      }
    } catch {
      // keep raw detail
    }
    failures.push({ check: 'qa_gas_deployability (Gates 1-4)', output: detail });
  }

  // (c) Gate 5 Browser E2E Bridge (only run if Gates 1-4 didn't crash syntax completely, or always verify)
  const gate5Res = spawnSync(
    pythonBin,
    [path.join(REPO_ROOT, 'scripts', 'qa_e2e_bridge.py'), '--app', appId, '--json'],
    { cwd: REPO_ROOT, encoding: 'utf8', env, timeout: 90000 }
  );
  if (gate5Res.status !== 0) {
    let detail = `${gate5Res.stdout || ''}\n${gate5Res.stderr || ''}`.trim();
    try {
      const parsed = JSON.parse((gate5Res.stdout || '').trim());
      detail = `[Gate 5 Browser E2E] Errors: ${(parsed.errors || []).join(' | ')} | ConsoleErrors: ${(parsed.consoleErrors || []).join(' | ')} | PageErrors: ${(parsed.pageErrors || []).join(' | ')}`;
    } catch {
      // keep raw detail
    }
    failures.push({ check: 'qa_e2e_bridge (Gate 5)', output: detail });
  }

  return { passed: failures.length === 0, failures };
}

export async function runAiBuildNextApp(opts = {}, env = process.env) {
  const { rootDir, catalogPath, settingsPath, dashboardPublicDir } = getPaths(env);
  let catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));

  // Step 1: Runway check (< 4 planned slots -> promote 2 ideas)
  const plannedCount = (catalog.apps || []).filter((a) => a.status === 'planned').length;
  console.log(`🤖 KruHub AI Auto-Builder | Model: ${opts.model} | Max Retries: ${opts.maxRetries}`);
  console.log(`   Runway check: ${plannedCount} planned slot(s) remaining.`);
  if (plannedCount < 4) {
    if (opts.dryRun) {
      console.log('   🧪 [DRY-RUN] Runway < 4 -> would invoke ideate_and_promote.mjs --promote 2');
    } else if (!env.KRUHUB_CATALOG_PATH) {
      console.log('   🚀 Runway < 4 -> auto-promoting 2 ideas from Idea Bank...');
      const promo = spawnSync(
        'node',
        [path.join(REPO_ROOT, 'scripts', 'ideate_and_promote.mjs'), '--promote', '2'],
        { cwd: REPO_ROOT, stdio: 'inherit', env }
      );
      if (promo.status === 0) {
        catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
      }
    }
  }

  // Step 2: Select target app
  const targetApp = selectTargetApp(catalog, rootDir, opts.appId);
  if (!targetApp) {
    console.log('✅ All scheduled apps already have source code — nothing to build.');
    return { ok: true, skipped: true };
  }

  const settingsStandard = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
  const coreSetupExcerpt = fs
    .readFileSync(path.join(REPO_ROOT, 'templates', 'gas-core', 'CoreSetup.gs'), 'utf8')
    .slice(0, 2600);
  const settingsServiceExcerpt = fs
    .readFileSync(path.join(REPO_ROOT, 'templates', 'gas-core', 'SettingsService.gs'), 'utf8')
    .slice(0, 2000);

  const initialPrompt = buildAutoBuilderPrompt(
    targetApp,
    settingsStandard,
    coreSetupExcerpt,
    settingsServiceExcerpt
  );

  const apiKey = String(env.GEMINI_API_KEY || '').trim();
  const apiBase = String(env.GEMINI_API_BASE || 'https://generativelanguage.googleapis.com');

  console.log(`   Target App: ${targetApp.id} (${targetApp.week}) — ${targetApp.title}`);
  console.log(`   Output Dir: ${targetApp.localPath}`);
  console.log(`   Prompt Size: ${initialPrompt.length} chars`);
  console.log(`   GEMINI_API_KEY: ${apiKey ? 'configured ✅' : 'NOT SET ⚠️'}`);

  if (opts.dryRun) {
    console.log('✅ Dry-run complete (no external API call made, no files modified).');
    return {
      ok: true,
      dryRun: true,
      appId: targetApp.id,
      promptSize: initialPrompt.length,
      hasApiKey: Boolean(apiKey),
    };
  }

  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY environment variable. Set GEMINI_API_KEY to run AI Auto-Builder.');
  }

  const appDir = path.join(rootDir, targetApp.localPath);
  const existedBefore = fs.existsSync(appDir);
  const backupSnapshot = new Map();
  if (existedBefore) {
    for (const f of ['schema.json', 'Code.gs', 'Index.html', 'appsscript.json', 'README.md']) {
      const p = path.join(appDir, f);
      if (fs.existsSync(p)) backupSnapshot.set(p, fs.readFileSync(p));
    }
  }

  let contents = [{ role: 'user', parts: [{ text: initialPrompt }] }];
  const attemptHistory = [];

  for (let attempt = 1; attempt <= opts.maxRetries; attempt++) {
    console.log(`\n🧠 [Attempt ${attempt}/${opts.maxRetries}] Calling Gemini (${opts.model})...`);
    let bundle;
    let rawModelText = '';
    try {
      const rawResp = await callGemini(contents, { model: opts.model, apiKey, apiBase });
      rawModelText = (rawResp?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || '')
        .join('\n');
      bundle = parseGeminiResponseJson(rawResp);
    } catch (err) {
      console.error(`   ❌ Generation/Parse error on attempt ${attempt}: ${err.message}`);
      attemptHistory.push({ attempt, phase: 'generate', error: err.message });
      if (attempt < opts.maxRetries) {
        contents = [
          { role: 'user', parts: [{ text: initialPrompt }] },
          {
            role: 'user',
            parts: [
              {
                text: `Previous attempt failed with error: ${err.message}\nReturn ONLY valid JSON with keys: schemaJson, codeGs, indexHtml, appsscriptJson, readmeMd.`,
              },
            ],
          },
        ];
      }
      continue;
    }

    writeGeneratedAppFiles(appDir, bundle);
    console.log(`   📝 Wrote 5 files into ${targetApp.localPath}/ — running 3 verification checks...`);

    const verifyEnv = {
      ...env,
      KRUHUB_ROOT_DIR: rootDir,
      KRUHUB_CATALOG_PATH: catalogPath,
    };
    const qa = runVerificationGates(targetApp.id, appDir, verifyEnv);

    if (qa.passed) {
      console.log(`   ✅ Attempt ${attempt} PASSED all verification gates (XLSX + Gates 1–4 + Gate 5 E2E)!`);

      // Update catalog: mark target app completed + advance next planned app to in_progress
      targetApp.status = 'completed';
      targetApp.progress = 100;
      targetApp.assignedAgent = 'ai-auto-builder + gas-qa-auditor';

      const nextPlanned = (catalog.apps || []).find(
        (a) => a.id !== targetApp.id && a.status === 'planned'
      );
      if (nextPlanned) {
        nextPlanned.status = 'in_progress';
        nextPlanned.progress = Math.max(nextPlanned.progress || 0, 25);
      }

      catalog.project.lastUpdated = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
      const serialized = `${JSON.stringify(catalog, null, 2)}\n`;
      fs.writeFileSync(catalogPath, serialized, 'utf8');
      if (!env.KRUHUB_CATALOG_PATH && fs.existsSync(dashboardPublicDir)) {
        fs.writeFileSync(path.join(dashboardPublicDir, 'catalog.json'), serialized, 'utf8');
      }

      console.log(
        `\n🎉 AI Auto-Builder succeeded for ${targetApp.id} on attempt ${attempt}/${opts.maxRetries}!`
      );
      return {
        ok: true,
        appId: targetApp.id,
        attempts: attempt,
        nextInProgressAppId: nextPlanned ? nextPlanned.id : '',
      };
    }

    const errorReportText = qa.failures
      .map((f) => `### Failed Check: ${f.check}\n${f.output}`)
      .join('\n\n');
    console.warn(`   ⚠️  Attempt ${attempt} failed QA (${qa.failures.length} check(s)):`);
    for (const f of qa.failures) {
      console.warn(`      - ${f.check}: ${f.output.slice(0, 240)}`);
    }
    attemptHistory.push({ attempt, phase: 'qa', failures: qa.failures });

    if (attempt < opts.maxRetries) {
      contents = [
        { role: 'user', parts: [{ text: initialPrompt }] },
        { role: 'model', parts: [{ text: rawModelText.slice(0, 48000) }] },
        {
          role: 'user',
          parts: [
            {
              text: `QA Verification FAILED on attempt ${attempt}. Fix EVERY issue below and return the complete corrected JSON object { schemaJson, codeGs, indexHtml, appsscriptJson, readmeMd }:\n\n${errorReportText}`,
            },
          ],
        },
      ];
    }
  }

  // Final FAIL after maxRetries -> restore/clean up & write failure report
  if (!existedBefore) {
    fs.rmSync(appDir, { recursive: true, force: true });
  } else {
    for (const [filePath, buf] of backupSnapshot.entries()) {
      fs.writeFileSync(filePath, buf);
    }
  }

  const failureReport = {
    appId: targetApp.id,
    week: targetApp.week,
    title: targetApp.title,
    model: opts.model,
    maxRetries: opts.maxRetries,
    failedAt: new Date().toISOString(),
    attempts: attemptHistory,
  };
  fs.writeFileSync(FAILURE_REPORT_PATH, `${JSON.stringify(failureReport, null, 2)}\n`, 'utf8');
  throw new Error(
    `AI Auto-Builder failed for ${targetApp.id} after ${opts.maxRetries} attempt(s). Report saved to ${FAILURE_REPORT_PATH}`
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  try {
    await runAiBuildNextApp(opts, process.env);
  } catch (err) {
    console.error(`❌ ai_build_next_app failed: ${err.message}`);
    process.exit(1);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
