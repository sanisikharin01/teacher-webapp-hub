#!/usr/bin/env node
/**
 * test_automation_suite.mjs — End-to-End Automated Test Suite for KruHub Zero-Touch Factory.
 *
 * Uses built-in `node:http` local mock servers + `node:assert/strict` + isolated `/tmp`
 * workspaces (ZERO external API calls, ZERO mutations to repository data):
 *   Test 1: google_oauth.mjs token exchange, caching & Drive REST helpers
 *   Test 2: ai_build_next_app.mjs Self-Healing QA Loop (Attempt 1 fails QA -> Attempt 2 auto-repairs & passes!)
 *   Test 3: bind_gas_to_sheet.mjs against mock Apps Script API (create project, push files, version, deploy)
 *   Test 4: publish_drive_sheet.mjs Strict Safety Guard (refuses unbound -> allows bound & unlocks Gate 6)
 *   Test 5: notify_release.mjs against mock Telegram + LINE + Generic Webhook endpoints
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  clearGoogleTokenCache,
  driveCheckPublicViewer,
  driveCreateFolder,
  driveListFolder,
  driveShareAnyoneViewer,
  getGoogleAccessToken,
  hasGoogleOAuthEnv,
} from '../scripts/google_oauth.mjs';
import { runAiBuildNextApp } from '../scripts/ai_build_next_app.mjs';
import { bindGasToSheets } from '../scripts/bind_gas_to_sheet.mjs';
import { publishDriveSheets } from '../scripts/publish_drive_sheet.mjs';
import { sendReleaseNotifications } from '../scripts/notify_release.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}

function startMockServer(handler) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const body = await readBody(req);
        await handler(req, res, body);
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: { message: err.message } }));
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}

function buildValidMockAppBundle(app) {
  const schemaJson = {
    version: '1.0.0',
    appId: app.id,
    week: app.week,
    slug: app.slug,
    title: app.title,
    description: app.description,
    workbookName: `${app.week}_${app.shortTitle}`,
    previewTabs: [
      { id: 'main', label: 'หน้าหลัก', caption: 'หน้าหลักจัดการข้อมูล', tabSelector: '[data-tab="main"]' },
      { id: 'records', label: 'รายการ', caption: 'ตารางรายการทั้งหมด', tabSelector: '[data-tab="records"]' },
      { id: 'stats', label: 'สถิติ', caption: 'สรุปสถิติภาพรวม', tabSelector: '[data-tab="stats"]' },
      { id: 'settings', label: 'ตั้งค่า', caption: 'ตั้งค่าระบบจากชีตตั้งค่า', tabSelector: '[data-tab="settings"]' },
    ],
    sheets: [
      {
        name: 'ตั้งค่า',
        headerBg: '#1E3A8A',
        headerFontColor: '#FFFFFF',
        freezeRows: 1,
        headers: ['key', 'label', 'value', 'description'],
        columnWidths: [200, 220, 280, 360],
        validations: [],
        rows: [
          ['APP_TITLE', 'ชื่อเว็บแอพ', app.title, 'ชื่อเว็บแอพ'],
          ['SCHOOL_NAME', 'ชื่อโรงเรียน', 'โรงเรียนตัวอย่างวิทยาคม', 'ชื่อโรงเรียน'],
          ['LOGO_URL', 'โลโก้', '', 'URL โลโก้'],
          ['PRIMARY_COLOR', 'สีหลัก', '#2563EB', 'สีธีมหลัก'],
          ['ACADEMIC_YEAR', 'ปีการศึกษา', '2570', 'ปีการศึกษา พ.ศ.'],
          ['SEMESTER', 'ภาคเรียน', '1', 'ภาคเรียน'],
          ['TEACHER_NAME', 'ชื่อครูผู้รับผิดชอบ', 'ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ', 'ชื่อครู'],
          ['FOOTER_TEXT', 'ข้อความส่วนท้ายเว็บ', 'พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | KruHub คลังเว็บแอพแจกครูฟรี (แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย)', 'ส่วนท้าย'],
          ['ALLOW_PUBLIC', 'เปิดใช้งานสาธารณะ', 'TRUE', 'เปิด/ปิด'],
          ['CERT_PREFIX', 'คำนำหน้าเลขที่เกียรติบัตร', 'CERT-2570-', 'คำนำหน้าเลขที่'],
        ],
      },
      {
        name: 'รายการข้อมูล',
        headerBg: '#0F766E',
        headerFontColor: '#FFFFFF',
        freezeRows: 1,
        headers: ['record_id', 'full_name', 'date', 'status'],
        columnWidths: [140, 220, 120, 120],
        validations: [],
        rows: [['REC-001', 'ด.ช.ธนกฤต ใจดี', '2027-01-14', 'ออกแล้ว']],
      },
    ],
  };

  const codeGs = `
const SETTINGS_SHEET = 'ตั้งค่า';
const DATA_SHEET = 'รายการข้อมูล';

const DEFAULT_SETTINGS_ROWS = [
  ['APP_TITLE', 'ชื่อเว็บแอพ', '${app.title}', 'ชื่อเว็บแอพ'],
  ['SCHOOL_NAME', 'ชื่อโรงเรียน', 'โรงเรียนตัวอย่างวิทยาคม', 'ชื่อโรงเรียน'],
  ['LOGO_URL', 'โลโก้', '', 'URL โลโก้'],
  ['PRIMARY_COLOR', 'สีหลัก', '#2563EB', 'สีธีมหลัก'],
  ['ACADEMIC_YEAR', 'ปีการศึกษา', '2570', 'ปีการศึกษา พ.ศ.'],
  ['SEMESTER', 'ภาคเรียน', '1', 'ภาคเรียน'],
  ['TEACHER_NAME', 'ชื่อครูผู้รับผิดชอบ', 'ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ', 'ชื่อครู'],
  ['FOOTER_TEXT', 'ข้อความส่วนท้ายเว็บ', 'พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | KruHub คลังเว็บแอพแจกครูฟรี (แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย)', 'ส่วนท้าย'],
  ['ALLOW_PUBLIC', 'เปิดใช้งานสาธารณะ', 'TRUE', 'เปิด/ปิด'],
  ['CERT_PREFIX', 'คำนำหน้าเลขที่เกียรติบัตร', 'CERT-2570-', 'คำนำหน้าเลขที่']
];

function _formatSheetDateSetting_(val, key) {
  if (val instanceof Date && !isNaN(val.getTime())) {
    if (val.getFullYear() <= 1900) {
      return Utilities.formatDate(val, 'Asia/Bangkok', 'HH:mm');
    }
    return Utilities.formatDate(val, 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  return val === null || val === undefined ? '' : String(val);
}

function onOpen() {
  try {
    SpreadsheetApp.getUi()
      .createMenu('⚙️ ตั้งค่าระบบเว็บแอพ')
      .addItem('🚀 สร้างชีตและหัวตารางอัตโนมัติ', 'setupAllSheets')
      .addItem('🔄 ซิงค์คีย์ตั้งค่าที่ขาด', 'syncMissingSettings')
      .addItem('🔍 ตรวจสอบความพร้อมฐานข้อมูล', 'checkDatabaseHealth')
      .addToUi();
  } catch (e) {}
}

function setupAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const createdSheets = [];
  let sSheet = ss.getSheetByName(SETTINGS_SHEET);
  if (!sSheet) {
    sSheet = ss.insertSheet(SETTINGS_SHEET);
    createdSheets.push(SETTINGS_SHEET);
  }
  if (sSheet.getLastRow() === 0) {
    sSheet.getRange(1, 1, 1, 4).setValues([['key', 'label', 'value', 'description']]);
    sSheet.getRange(1, 1, 1, 4).setBackground('#1E3A8A').setFontColor('#FFFFFF').setFontWeight('bold');
    sSheet.setFrozenRows(1);
  }
  syncMissingSettings();

  let dSheet = ss.getSheetByName(DATA_SHEET);
  if (!dSheet) {
    dSheet = ss.insertSheet(DATA_SHEET);
    createdSheets.push(DATA_SHEET);
    dSheet.getRange(1, 1, 1, 4).setValues([['record_id', 'full_name', 'date', 'status']]);
    dSheet.getRange(1, 1, 1, 4).setBackground('#0F766E').setFontColor('#FFFFFF').setFontWeight('bold');
    dSheet.setFrozenRows(1);
    dSheet.getRange(2, 1, 1, 4).setValues([['REC-001', 'ด.ช.ธนกฤต ใจดี', '2027-01-14', 'ออกแล้ว']]);
  }
  return { ok: true, createdSheets: createdSheets };
}

function syncMissingSettings() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sSheet = ss.getSheetByName(SETTINGS_SHEET);
  if (!sSheet) {
    sSheet = ss.insertSheet(SETTINGS_SHEET);
    sSheet.getRange(1, 1, 1, 4).setValues([['key', 'label', 'value', 'description']]);
    sSheet.setFrozenRows(1);
  }
  const existing = {};
  if (sSheet.getLastRow() >= 2) {
    const vals = sSheet.getRange(2, 1, sSheet.getLastRow() - 1, 1).getValues();
    vals.forEach(function (r) { if (r[0]) existing[String(r[0]).trim()] = true; });
  }
  const toAdd = DEFAULT_SETTINGS_ROWS.filter(function (r) { return !existing[r[0]]; });
  if (toAdd.length > 0) {
    sSheet.getRange(Math.max(sSheet.getLastRow() + 1, 2), 1, toAdd.length, 4).setValues(toAdd);
  }
  return { ok: true, added: toAdd.length };
}

function checkDatabaseHealth() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hasS = Boolean(ss.getSheetByName(SETTINGS_SHEET));
  const hasD = Boolean(ss.getSheetByName(DATA_SHEET));
  return { healthy: hasS && hasD, missingSheets: [] };
}

function getAppConfig() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sSheet = ss.getSheetByName(SETTINGS_SHEET);
  if (!sSheet) {
    setupAllSheets();
    sSheet = ss.getSheetByName(SETTINGS_SHEET);
  }
  const cfg = {};
  if (sSheet.getLastRow() >= 2) {
    const rows = sSheet.getRange(2, 1, sSheet.getLastRow() - 1, 3).getValues();
    rows.forEach(function (r) {
      const k = String(r[0] || '').trim();
      if (k) cfg[k] = _formatSheetDateSetting_(r[2], k);
    });
  }
  return cfg;
}

function _getConfig_() {
  return getAppConfig();
}

function doGet(e) {
  const cfg = _getConfig_();
  const tmpl = HtmlService.createTemplateFromFile('Index');
  tmpl.initialConfig = JSON.stringify(cfg);
  return tmpl
    .evaluate()
    .setTitle(cfg.APP_TITLE || '${app.title}')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function apiGetBootstrapData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss.getSheetByName(SETTINGS_SHEET) || !ss.getSheetByName(DATA_SHEET)) {
    setupAllSheets();
  }
  const cfg = _getConfig_();
  const dSheet = ss.getSheetByName(DATA_SHEET);
  const records = [];
  if (dSheet && dSheet.getLastRow() >= 2) {
    const vals = dSheet.getRange(2, 1, dSheet.getLastRow() - 1, 4).getValues();
    vals.forEach(function (r) {
      records.push({
        recordId: String(r[0] || ''),
        fullName: String(r[1] || ''),
        date: _formatSheetDateSetting_(r[2], 'date'),
        status: String(r[3] || '')
      });
    });
  }
  return {
    ok: true,
    config: {
      appTitle: cfg.APP_TITLE || '${app.title}',
      schoolName: cfg.SCHOOL_NAME || 'โรงเรียนตัวอย่างวิทยาคม',
      primaryColor: cfg.PRIMARY_COLOR || '#2563EB',
      academicYear: cfg.ACADEMIC_YEAR || '2570',
      semester: cfg.SEMESTER || '1',
      footerText: cfg.FOOTER_TEXT || ''
    },
    records: records,
    health: checkDatabaseHealth()
  };
}

function apiRunSetup() {
  return { ok: true, setup: setupAllSheets(), health: checkDatabaseHealth() };
}

function apiUpdateSettings(updates) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sSheet = ss.getSheetByName(SETTINGS_SHEET);
  if (sSheet && updates && typeof updates === 'object' && sSheet.getLastRow() >= 2) {
    const rows = sSheet.getRange(2, 1, sSheet.getLastRow() - 1, 3).getValues();
    for (let i = 0; i < rows.length; i++) {
      const k = String(rows[i][0] || '').trim();
      if (Object.prototype.hasOwnProperty.call(updates, k)) {
        sSheet.getRange(i + 2, 3).setValue(String(updates[k]));
      }
    }
  }
  return apiGetBootstrapData();
}
`;

  const indexHtml = `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${app.title}</title>
</head>
<body>
  <main id="appMain">
    <h1 id="appTitle">${app.title}</h1>
    <p id="schoolMeta">กำลังโหลด...</p>
    <div id="recordsCount">0</div>
  </main>
  <script>
    window.appState = {
      isGasEnv: Boolean(window.google && window.google.script && window.google.script.run),
      config: {},
      records: []
    };
    function renderData(res) {
      if (!res || !res.ok) return;
      window.appState.config = res.config || {};
      window.appState.records = res.records || [];
      document.getElementById('appTitle').textContent = window.appState.config.appTitle || '${app.title}';
      document.getElementById('schoolMeta').textContent = window.appState.config.schoolName || '';
      document.getElementById('recordsCount').textContent = String(window.appState.records.length);
    }
    if (window.appState.isGasEnv) {
      google.script.run
        .withSuccessHandler(renderData)
        .withFailureHandler(function () {})
        .apiGetBootstrapData();
    } else {
      renderData({ ok: true, config: { appTitle: '${app.title}', schoolName: 'โหมดตัวอย่าง' }, records: [{ recordId: 'REC-001' }] });
    }
  </script>
</body>
</html>`;

  const appsscriptJson = {
    timeZone: 'Asia/Bangkok',
    dependencies: {},
    exceptionLogging: 'STACKDRIVER',
    runtimeVersion: 'V8',
    webapp: {
      executeAs: 'USER_DEPLOYING',
      access: 'ANYONE_ANONYMOUS',
    },
  };

  const readmeMd = `# ${app.title} (${app.id} • ${app.week})\n\nคู่มือติดตั้ง KruHub 3 ขั้นตอน\n`;

  return { schemaJson, codeGs, indexHtml, appsscriptJson, readmeMd };
}

async function test1GoogleOAuthAndDrive() {
  clearGoogleTokenCache();
  let tokenExchangeHits = 0;
  const driveCalls = [];

  const mock = await startMockServer(async (req, res, body) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'POST' && url.pathname === '/token') {
      tokenExchangeHits += 1;
      assert.ok(body.includes('grant_type=refresh_token'), 'Must send refresh_token grant');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ access_token: 'mock-access-token-xyz', expires_in: 3600 }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/drive/v3/files') {
      driveCalls.push('list');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ files: [{ id: 'FOLDER-1', name: '00_Master_Control', mimeType: 'application/vnd.google-apps.folder' }] }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/drive/v3/files') {
      driveCalls.push('createFolder');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'FOLDER-NEW-2', name: '2027-04', mimeType: 'application/vnd.google-apps.folder' }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/drive/v3/files/FILE-1/permissions') {
      driveCalls.push('share');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'anyoneWithLink', type: 'anyone', role: 'reader' }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/drive/v3/files/FILE-1/permissions') {
      driveCalls.push('checkPerms');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ permissions: [{ id: 'anyoneWithLink', type: 'anyone', role: 'reader' }] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    const testEnv = {
      GOOGLE_OAUTH_CLIENT_ID: 'client-123',
      GOOGLE_OAUTH_CLIENT_SECRET: 'secret-456',
      GOOGLE_OAUTH_REFRESH_TOKEN: 'refresh-789',
      GOOGLE_OAUTH_BASE_URL: mock.baseUrl,
      GOOGLE_DRIVE_API_BASE: mock.baseUrl,
    };

    assert.equal(hasGoogleOAuthEnv(testEnv), true);

    const t1 = await getGoogleAccessToken({ env: testEnv });
    const t2 = await getGoogleAccessToken({ env: testEnv });
    assert.equal(t1, 'mock-access-token-xyz');
    assert.equal(t2, 'mock-access-token-xyz');
    assert.equal(tokenExchangeHits, 1, 'Second token request must hit in-memory cache');

    const t3 = await getGoogleAccessToken({ forceRefresh: true, env: testEnv });
    assert.equal(t3, 'mock-access-token-xyz');
    assert.equal(tokenExchangeHits, 2, 'forceRefresh must trigger new OAuth token exchange');

    const listed = await driveListFolder('ROOT-1', { env: testEnv });
    assert.equal(listed.length, 1);
    const created = await driveCreateFolder('ROOT-1', '2027-04', { env: testEnv });
    assert.equal(created.id, 'FOLDER-NEW-2');
    await driveShareAnyoneViewer('FILE-1', { env: testEnv });
    const check = await driveCheckPublicViewer('FILE-1', { env: testEnv });
    assert.equal(check.isPublicViewer, true);
    assert.deepEqual(driveCalls, ['list', 'createFolder', 'share', 'checkPerms']);
  } finally {
    clearGoogleTokenCache();
    await mock.close();
  }
}

async function test2AiBuilderSelfHealingLoop() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kruhub_test_ai_'));
  fs.mkdirSync(path.join(tmpDir, 'data'), { recursive: true });

  const realCatalog = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'catalog.json'), 'utf8'));
  const targetApp = realCatalog.apps.find((a) => a.id === 'APP-2027-04');
  assert.ok(targetApp, 'APP-2027-04 must exist in catalog.json');
  targetApp.status = 'planned';
  targetApp.progress = 0;

  const tmpCatalogPath = path.join(tmpDir, 'data', 'catalog.json');
  fs.writeFileSync(tmpCatalogPath, JSON.stringify(realCatalog, null, 2), 'utf8');
  fs.copyFileSync(
    path.join(REPO_ROOT, 'data', 'settings-standard.json'),
    path.join(tmpDir, 'data', 'settings-standard.json')
  );

  const validBundle = buildValidMockAppBundle(targetApp);
  const brokenBundle = {
    ...validBundle,
    // Deliberately break Gate 1: Index.html invokes private underscore & non-existent GAS function
    indexHtml: validBundle.indexHtml.replace('apiGetBootstrapData()', 'apiBrokenPrivate_()'),
  };

  let geminiCalls = 0;
  let secondRequestHadFeedback = false;

  const mock = await startMockServer(async (req, res, body) => {
    geminiCalls += 1;
    const reqJson = JSON.parse(body);
    if (geminiCalls === 2) {
      const joined = JSON.stringify(reqJson.contents || []);
      secondRequestHadFeedback =
        joined.includes('QA Verification FAILED on attempt 1') &&
        joined.includes('apiBrokenPrivate_');
    }

    const chosen = geminiCalls === 1 ? brokenBundle : validBundle;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ text: JSON.stringify(chosen) }],
            },
          },
        ],
      })
    );
  });

  try {
    const testEnv = {
      ...process.env,
      KRUHUB_ROOT_DIR: tmpDir,
      KRUHUB_CATALOG_PATH: tmpCatalogPath,
      GEMINI_API_KEY: 'mock-gemini-key',
      GEMINI_API_BASE: mock.baseUrl,
    };

    const result = await runAiBuildNextApp(
      { appId: 'APP-2027-04', maxRetries: 3, dryRun: false, model: 'gemini-2.5-pro' },
      testEnv
    );

    assert.equal(result.ok, true);
    assert.equal(result.attempts, 2, 'Self-healing loop must fail attempt 1 and pass attempt 2');
    assert.equal(geminiCalls, 2, 'Mock Gemini must be called exactly twice');
    assert.equal(
      secondRequestHadFeedback,
      true,
      'Attempt 2 prompt must include exact QA failure details from attempt 1'
    );

    const updatedCatalog = JSON.parse(fs.readFileSync(tmpCatalogPath, 'utf8'));
    const updatedApp = updatedCatalog.apps.find((a) => a.id === 'APP-2027-04');
    assert.equal(updatedApp.status, 'completed');
    assert.equal(updatedApp.progress, 100);
    assert.equal(updatedApp.assignedAgent, 'ai-auto-builder + gas-qa-auditor');

    const nextApp = updatedCatalog.apps.find((a) => a.id === 'APP-2027-05');
    assert.equal(nextApp.status, 'in_progress', 'Next planned app must advance to in_progress');
    assert.equal(nextApp.progress, 25);
  } finally {
    await mock.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function test3BindGasToSheet() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kruhub_test_bind_'));
  const tmpCatalogPath = path.join(tmpDir, 'catalog.json');
  const tmpQaReportPath = path.join(tmpDir, 'qa-report.json');

  const catalog = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'catalog.json'), 'utf8'));
  const app1 = catalog.apps.find((a) => a.id === 'APP-2027-01');
  app1.sheetFileId = 'SHEET-MOCK-001';
  app1.scriptProjectId = '';
  app1.qa.boundScriptInstalled = false;
  app1.qa.driveSharedPublicly = false;
  app1.qa.codeQaStatus = 'passed';
  fs.writeFileSync(tmpCatalogPath, JSON.stringify(catalog, null, 2), 'utf8');
  fs.copyFileSync(path.join(REPO_ROOT, 'data', 'qa-report.json'), tmpQaReportPath);

  const calls = [];
  let pushedFileNames = [];

  const mock = await startMockServer(async (req, res, body) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const json = body ? JSON.parse(body) : {};
    calls.push(`${req.method} ${url.pathname}`);

    if (req.method === 'POST' && url.pathname === '/projects') {
      assert.equal(json.parentId, 'SHEET-MOCK-001');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ scriptId: 'SCRIPT-BOUND-999', title: json.title }));
      return;
    }
    if (req.method === 'PUT' && url.pathname === '/projects/SCRIPT-BOUND-999/content') {
      pushedFileNames = (json.files || []).map((f) => `${f.name}:${f.type}`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ scriptId: 'SCRIPT-BOUND-999', files: json.files }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/projects/SCRIPT-BOUND-999/versions') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ versionNumber: 1, description: json.description }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/projects/SCRIPT-BOUND-999/deployments') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ deploymentId: 'DEPLOY-MOCK-01' }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    const testEnv = {
      KRUHUB_ROOT_DIR: REPO_ROOT,
      KRUHUB_CATALOG_PATH: tmpCatalogPath,
      KRUHUB_QA_REPORT_PATH: tmpQaReportPath,
      GOOGLE_ACCESS_TOKEN: 'mock-token',
      GOOGLE_SCRIPT_API_BASE: mock.baseUrl,
    };

    const res = await bindGasToSheets({ appId: 'APP-2027-01', deployWebapp: true }, testEnv);
    assert.equal(res.ok, true);
    assert.equal(res.bound.length, 1);
    assert.equal(res.bound[0].scriptProjectId, 'SCRIPT-BOUND-999');
    assert.deepEqual(calls, [
      'POST /projects',
      'PUT /projects/SCRIPT-BOUND-999/content',
      'POST /projects/SCRIPT-BOUND-999/versions',
      'POST /projects/SCRIPT-BOUND-999/deployments',
    ]);
    assert.ok(pushedFileNames.includes('appsscript:JSON'));
    assert.ok(pushedFileNames.includes('Code:SERVER_JS'));
    assert.ok(pushedFileNames.includes('Index:HTML'));

    const updated = JSON.parse(fs.readFileSync(tmpCatalogPath, 'utf8'));
    const updatedApp = updated.apps.find((a) => a.id === 'APP-2027-01');
    assert.equal(updatedApp.scriptProjectId, 'SCRIPT-BOUND-999');
    assert.equal(updatedApp.qa.boundScriptInstalled, true);
    assert.equal(updatedApp.qa.releaseState, 'code_verified_pending_drive_share');
  } finally {
    await mock.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function test4PublishDriveSheetSafetyGuard() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kruhub_test_publish_'));
  const tmpCatalogPath = path.join(tmpDir, 'catalog.json');
  const tmpQaReportPath = path.join(tmpDir, 'qa-report.json');

  const catalog = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'data', 'catalog.json'), 'utf8'));
  const app1 = catalog.apps.find((a) => a.id === 'APP-2027-01');
  app1.sheetFileId = 'SHEET-PUB-001';
  app1.copyUrl = 'https://docs.google.com/spreadsheets/d/SHEET-PUB-001/copy';
  app1.qa.codeQaStatus = 'passed';
  app1.qa.boundScriptInstalled = false;
  app1.qa.driveSharedPublicly = false;
  app1.qa.gatesPassed = 5;
  fs.writeFileSync(tmpCatalogPath, JSON.stringify(catalog, null, 2), 'utf8');
  fs.copyFileSync(path.join(REPO_ROOT, 'data', 'qa-report.json'), tmpQaReportPath);

  let shareWriteCount = 0;
  let isShared = false;

  const mock = await startMockServer(async (req, res, body) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (req.method === 'POST' && url.pathname === '/drive/v3/files/SHEET-PUB-001/permissions') {
      const payload = JSON.parse(body);
      assert.equal(payload.type, 'anyone');
      assert.equal(payload.role, 'reader');
      shareWriteCount += 1;
      isShared = true;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'anyoneWithLink', type: 'anyone', role: 'reader' }));
      return;
    }
    if (req.method === 'GET' && url.pathname === '/drive/v3/files/SHEET-PUB-001/permissions') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          permissions: isShared ? [{ id: 'anyoneWithLink', type: 'anyone', role: 'reader' }] : [],
        })
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    const testEnv = {
      KRUHUB_ROOT_DIR: REPO_ROOT,
      KRUHUB_CATALOG_PATH: tmpCatalogPath,
      KRUHUB_QA_REPORT_PATH: tmpQaReportPath,
      GOOGLE_ACCESS_TOKEN: 'mock-token',
      GOOGLE_DRIVE_API_BASE: mock.baseUrl,
    };

    // Part A: Must REFUSE when boundScriptInstalled === false
    await assert.rejects(
      () => publishDriveSheets({ appId: 'APP-2027-01' }, testEnv),
      /Safety guard refused.*boundScriptInstalled/,
      'Must refuse to share when boundScriptInstalled is false'
    );
    assert.equal(shareWriteCount, 0, 'Must NOT call Drive share API when safety guard refuses');

    // Part B: Now mark boundScriptInstalled = true -> must ALLOW & unlock Gate 6!
    app1.qa.boundScriptInstalled = true;
    fs.writeFileSync(tmpCatalogPath, JSON.stringify(catalog, null, 2), 'utf8');

    const res = await publishDriveSheets({ appId: 'APP-2027-01' }, testEnv);
    assert.equal(res.ok, true);
    assert.equal(res.published.length, 1);
    assert.equal(shareWriteCount, 1);

    const updatedCatalog = JSON.parse(fs.readFileSync(tmpCatalogPath, 'utf8'));
    const updatedApp = updatedCatalog.apps.find((a) => a.id === 'APP-2027-01');
    assert.equal(updatedApp.qa.driveSharedPublicly, true);
    assert.equal(updatedApp.qa.gatesPassed, 6);
    assert.equal(updatedApp.qa.releaseState, 'ready_for_teachers');
    const g6 = updatedApp.qa.gates.find((g) => g.gate === 6);
    assert.equal(g6.status, 'passed');
    assert.equal(g6.passed, true);

    const updatedQaReport = JSON.parse(fs.readFileSync(tmpQaReportPath, 'utf8'));
    const rep1 = updatedQaReport.apps.find((a) => a.appId === 'APP-2027-01');
    assert.equal(rep1.driveSharedPublicly, true);
    assert.equal(rep1.gatesPassed, 6);
    assert.equal(rep1.releaseState, 'ready_for_teachers');
    assert.ok(updatedQaReport.summary.readyForPublicCount >= 1);
  } finally {
    await mock.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function test5NotifyReleaseAllChannels() {
  const received = { telegram: null, line: null, webhook: null };

  const mock = await startMockServer(async (req, res, body) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const payload = JSON.parse(body || '{}');

    if (req.method === 'POST' && url.pathname === '/botTG_TEST_TOKEN/sendMessage') {
      received.telegram = payload;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/v2/bot/message/push') {
      assert.equal(req.headers.authorization, 'Bearer LINE_TEST_TOKEN');
      received.line = payload;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({}));
      return;
    }
    if (req.method === 'POST' && url.pathname === '/webhook') {
      received.webhook = payload;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ received: true }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  try {
    const testEnv = {
      KRUHUB_ROOT_DIR: REPO_ROOT,
      TELEGRAM_BOT_TOKEN: 'TG_TEST_TOKEN',
      TELEGRAM_CHAT_ID: '-100123456',
      TELEGRAM_API_BASE: mock.baseUrl,
      LINE_CHANNEL_ACCESS_TOKEN: 'LINE_TEST_TOKEN',
      LINE_USER_ID: 'U1234567890',
      LINE_API_BASE: mock.baseUrl,
      RELEASE_WEBHOOK_URL: `${mock.baseUrl}/webhook`,
    };

    const res = await sendReleaseNotifications({ appId: 'APP-2027-03', status: 'success' }, testEnv);
    assert.deepEqual(res.sent, ['telegram', 'line', 'webhook']);

    assert.equal(received.telegram.chat_id, '-100123456');
    assert.ok(received.telegram.text.includes('KruHub'));
    assert.ok(received.telegram.text.includes('APP-2027-03'));
    assert.ok(received.telegram.text.includes('https://teacher-webapp-hub.pages.dev'));

    assert.equal(received.line.to, 'U1234567890');
    assert.equal(received.line.messages[0].type, 'text');
    assert.ok(received.line.messages[0].text.includes('APP-2027-03'));

    assert.equal(received.webhook.event, 'kruhub.release.success');
    assert.equal(received.webhook.project, 'KruHub');
    assert.equal(received.webhook.app.id, 'APP-2027-03');
  } finally {
    await mock.close();
  }
}

async function main() {
  console.log('\n🤖 Running KruHub Zero-Touch Autonomous Factory Test Suite (5 tests)...\n');
  const tests = [
    ['Test 1: google_oauth.mjs token exchange, caching & Drive REST helpers', test1GoogleOAuthAndDrive],
    ['Test 2: ai_build_next_app.mjs Self-Healing QA Loop (broken -> auto-repaired -> PASS)', test2AiBuilderSelfHealingLoop],
    ['Test 3: bind_gas_to_sheet.mjs mock Apps Script API (create/push/version/deploy)', test3BindGasToSheet],
    ['Test 4: publish_drive_sheet.mjs Safety Guard refusal + Gate 6 unlock (ready_for_teachers)', test4PublishDriveSheetSafetyGuard],
    ['Test 5: notify_release.mjs Telegram + LINE Messaging API + Webhook Thai payloads', test5NotifyReleaseAllChannels],
  ];

  let passed = 0;
  let failed = 0;

  for (const [name, fn] of tests) {
    try {
      await fn();
      console.log(`  ✅ PASS: ${name}`);
      passed += 1;
    } catch (err) {
      console.error(`  ❌ FAIL: ${name}`);
      console.error(`     ${err.stack || err.message}`);
      failed += 1;
    }
  }

  console.log(`\n📊 Automation Suite Summary: ${passed} passed, ${failed} failed (total ${tests.length})\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main();
