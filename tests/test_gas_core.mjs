/**
 * Automated Unit Tests for Google Apps Script Core, Master Automation, and Week 1 Pilot App
 * Run with: node tests/test_gas_core.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

/* ============================================================================
 * IN-MEMORY GOOGLE APPS SCRIPT RUNTIME MOCKS
 * ============================================================================ */

class MockRange {
  constructor(sheet, row, col, numRows = 1, numCols = 1) {
    this.sheet = sheet;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
  }

  getValues() {
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const rowArr = [];
      const gridRow = this.sheet._grid[this.row - 1 + r] || [];
      for (let c = 0; c < this.numCols; c++) {
        const val = gridRow[this.col - 1 + c];
        rowArr.push(val === undefined ? '' : val);
      }
      out.push(rowArr);
    }
    return out;
  }

  setValues(values) {
    for (let r = 0; r < values.length; r++) {
      const rowIdx = this.row - 1 + r;
      if (!this.sheet._grid[rowIdx]) this.sheet._grid[rowIdx] = [];
      for (let c = 0; c < values[r].length; c++) {
        this.sheet._grid[rowIdx][this.col - 1 + c] = values[r][c];
      }
    }
    return this;
  }

  setValue(value) {
    return this.setValues([[value]]);
  }

  clearContent() {
    for (let r = 0; r < this.numRows; r++) {
      const rowIdx = this.row - 1 + r;
      if (!this.sheet._grid[rowIdx]) continue;
      for (let c = 0; c < this.numCols; c++) {
        this.sheet._grid[rowIdx][this.col - 1 + c] = '';
      }
    }
    this.sheet._trimTrailingEmptyRows();
    return this;
  }

  setBackground(color) {
    this.sheet._styles.background = color;
    return this;
  }

  setFontColor(color) {
    this.sheet._styles.fontColor = color;
    return this;
  }

  setFontWeight(weight) {
    this.sheet._styles.fontWeight = weight;
    return this;
  }

  setVerticalAlignment(align) {
    this.sheet._styles.verticalAlignment = align;
    return this;
  }

  setHorizontalAlignment(align) {
    this.sheet._styles.horizontalAlignment = align;
    return this;
  }

  setDataValidation(rule) {
    this.sheet._validations.push({
      row: this.row,
      col: this.col,
      numRows: this.numRows,
      numCols: this.numCols,
      rule
    });
    return this;
  }
}

class MockSheet {
  constructor(name) {
    this.name = name;
    this._grid = [];
    this._frozenRows = 0;
    this._columnWidths = {};
    this._rowHeights = {};
    this._styles = {};
    this._validations = [];
  }

  getName() {
    return this.name;
  }

  _trimTrailingEmptyRows() {
    while (
      this._grid.length > 0 &&
      this._grid[this._grid.length - 1].every((v) => v === '' || v === null || v === undefined)
    ) {
      this._grid.pop();
    }
  }

  getLastRow() {
    this._trimTrailingEmptyRows();
    return this._grid.length;
  }

  getLastColumn() {
    let max = 0;
    for (const row of this._grid) {
      if (row && row.length > max) max = row.length;
    }
    return max;
  }

  getRange(row, col, numRows = 1, numCols = 1) {
    return new MockRange(this, row, col, numRows, numCols);
  }

  deleteRow(rowNumber) {
    if (rowNumber >= 1 && rowNumber <= this._grid.length) {
      this._grid.splice(rowNumber - 1, 1);
    }
  }

  setFrozenRows(n) {
    this._frozenRows = n;
  }

  getFrozenRows() {
    return this._frozenRows;
  }

  setColumnWidth(col, width) {
    this._columnWidths[col] = width;
  }

  setRowHeight(row, height) {
    this._rowHeights[row] = height;
  }
}

class MockSpreadsheet {
  constructor(id = 'MOCK_SS_ID_001') {
    this.id = id;
    this._sheets = new Map();
    this._toasts = [];
  }

  getId() {
    return this.id;
  }

  getSheetByName(name) {
    return this._sheets.get(name) || null;
  }

  insertSheet(name) {
    if (this._sheets.has(name)) {
      throw new Error(`Sheet "${name}" already exists`);
    }
    const sheet = new MockSheet(name);
    this._sheets.set(name, sheet);
    return sheet;
  }

  deleteSheet(sheet) {
    this._sheets.delete(sheet.getName());
  }

  toast(msg, title) {
    this._toasts.push({ msg, title });
  }
}

function createMockEnv(options = {}) {
  const activeSpreadsheet = new MockSpreadsheet(options.spreadsheetId || 'MOCK_SS_001');
  const cacheStore = new Map();
  const menus = [];
  const triggers = [];
  let triggerCounter = 1;
  let driveIdCounter = 1;

  const foldersById = new Map();
  const filesById = new Map();

  class MockFolder {
    constructor(name, id) {
      this.name = name;
      this.id = id || `FOLDER_${driveIdCounter++}`;
      this.subFolders = [];
      this.files = [];
      foldersById.set(this.id, this);
    }
    getId() {
      return this.id;
    }
    getName() {
      return this.name;
    }
    getFoldersByName(name) {
      const matches = this.subFolders.filter((f) => f.name === name);
      let idx = 0;
      return {
        hasNext: () => idx < matches.length,
        next: () => matches[idx++]
      };
    }
    createFolder(name) {
      const f = new MockFolder(name);
      this.subFolders.push(f);
      return f;
    }
    addFile(file) {
      this.files.push(file);
    }
  }

  class MockFile {
    constructor(name, id, parentFolder = null) {
      this.name = name;
      this.id = id || `FILE_${driveIdCounter++}`;
      this.parentFolder = parentFolder;
      filesById.set(this.id, this);
    }
    getId() {
      return this.id;
    }
    getName() {
      return this.name;
    }
    makeCopy(newName, destFolder) {
      const copy = new MockFile(newName, `COPIED_SHEET_${driveIdCounter++}`, destFolder);
      if (destFolder) destFolder.files.push(copy);
      return copy;
    }
    moveTo(destFolder) {
      this.parentFolder = destFolder;
      if (destFolder) destFolder.files.push(this);
      return this;
    }
  }

  // Seed default project Drive root folder & a template file for MasterAutomation tests
  const rootFolder = new MockFolder('Teacher_WebApp_Hub', '1bfm-3Av_DmQmlX58plwtCOU5iahgk5mq');
  const templateFile = new MockFile('Template_Master_GAS', 'TEMPLATE_SHEET_999');

  const SpreadsheetApp = {
    getActiveSpreadsheet: () => activeSpreadsheet,
    create: (title) => {
      const created = new MockFile(title, `NEW_SS_${driveIdCounter++}`);
      return { getId: () => created.getId() };
    },
    getUi: () => ({
      createMenu: (title) => {
        const menu = { title, items: [] };
        const builder = {
          addItem: (label, fnName) => {
            menu.items.push({ label, fnName });
            return builder;
          },
          addSeparator: () => builder,
          addToUi: () => {
            menus.push(menu);
          }
        };
        return builder;
      }
    }),
    newDataValidation: () => {
      const rule = { values: [], showDropdown: true, allowInvalid: true };
      const builder = {
        requireValueInList: (values, showDropdown = true) => {
          rule.values = values.slice();
          rule.showDropdown = showDropdown;
          return builder;
        },
        setAllowInvalid: (allow) => {
          rule.allowInvalid = allow;
          return builder;
        },
        build: () => ({ ...rule })
      };
      return builder;
    }
  };

  const CacheService =
    options.disableCache === true
      ? undefined
      : {
          getScriptCache: () => ({
            get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
            put: (k, v) => cacheStore.set(k, String(v)),
            remove: (k) => cacheStore.delete(k)
          })
        };

  const HtmlService = {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL' },
    createTemplateFromFile: (filename) => {
      const tpl = {
        filename,
        evaluate: () => {
          const out = {
            _title: '',
            _xframe: '',
            _meta: [],
            setTitle(t) {
              this._title = t;
              return this;
            },
            addMetaTag(name, content) {
              this._meta.push({ name, content });
              return this;
            },
            setXFrameOptionsMode(mode) {
              this._xframe = mode;
              return this;
            },
            getTitle() {
              return this._title;
            }
          };
          return out;
        }
      };
      return tpl;
    }
  };

  const ContentService = {
    MimeType: { JSON: 'application/json' },
    createTextOutput: (content) => ({
      _content: content,
      _mimeType: 'text/plain',
      setMimeType(mt) {
        this._mimeType = mt;
        return this;
      },
      getContent() {
        return this._content;
      },
      getMimeType() {
        return this._mimeType;
      }
    })
  };

  const DriveApp = {
    getFolderById: (id) => {
      const folder = foldersById.get(id);
      if (!folder) throw new Error(`Folder not found: ${id}`);
      return folder;
    },
    getFileById: (id) => {
      const file = filesById.get(id);
      if (!file) throw new Error(`File not found: ${id}`);
      return file;
    }
  };

  const ScriptApp = {
    WeekDay: { MONDAY: 'MONDAY', THURSDAY: 'THURSDAY' },
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: (trig) => {
      const idx = triggers.indexOf(trig);
      if (idx !== -1) triggers.splice(idx, 1);
    },
    newTrigger: (handlerFn) => {
      const cfg = { handlerFn, weekDay: null, hour: null, id: `TRIG_${triggerCounter++}` };
      const builder = {
        timeBased: () => builder,
        onWeekDay: (day) => {
          cfg.weekDay = day;
          return builder;
        },
        atHour: (h) => {
          cfg.hour = h;
          return builder;
        },
        create: () => {
          const trig = {
            ...cfg,
            getHandlerFunction: () => cfg.handlerFn,
            getUniqueId: () => cfg.id
          };
          triggers.push(trig);
          return trig;
        }
      };
      return builder;
    }
  };

  const Logger = {
    logs: [],
    log(msg) {
      this.logs.push(String(msg));
    }
  };

  const context = vm.createContext({
    SpreadsheetApp,
    CacheService,
    HtmlService,
    ContentService,
    DriveApp,
    ScriptApp,
    Logger,
    console,
    Date,
    JSON,
    Math,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error
  });

  return {
    context,
    activeSpreadsheet,
    cacheStore,
    menus,
    triggers,
    rootFolder,
    templateFile,
    foldersById,
    filesById
  };
}

function loadGsFiles(context, relativePaths) {
  for (const relPath of relativePaths) {
    const absPath = path.join(ROOT_DIR, relPath);
    const code = fs.readFileSync(absPath, 'utf8');
    vm.runInContext(code, context, { filename: relPath });
  }
}

/* ============================================================================
 * TEST RUNNER
 * ============================================================================ */

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

/* ---------- SUITE 1: CORE GAS FRAMEWORK ---------- */

test('CoreSetup: setupAllSheets() creates "ตั้งค่า" + app sheets with styled headers & frozen row 1', () => {
  const env = createMockEnv();
  loadGsFiles(env.context, [
    'templates/gas-core/CoreSetup.gs',
    'templates/gas-core/SettingsService.gs',
    'templates/gas-core/Code.gs'
  ]);

  const result = env.context.setupAllSheets();
  assert.equal(result.ok, true);
  assert.deepEqual(Array.from(result.createdSheets), ['ตั้งค่า', 'ข้อมูลหลัก']);
  assert.equal(result.addedSettingsKeys.length, 9);

  const settingsSheet = env.activeSpreadsheet.getSheetByName('ตั้งค่า');
  assert.ok(settingsSheet, 'Settings sheet must exist');
  assert.equal(settingsSheet.getFrozenRows(), 1);
  assert.equal(settingsSheet._styles.background, '#1E3A8A');
  assert.equal(settingsSheet._styles.fontColor, '#FFFFFF');
  assert.equal(settingsSheet._styles.fontWeight, 'bold');
  assert.deepEqual(Array.from(settingsSheet.getRange(1, 1, 1, 4).getValues()[0]), [
    'key',
    'label',
    'value',
    'description'
  ]);
  assert.equal(settingsSheet.getLastRow(), 10); // 1 header + 9 standard keys

  const dataSheet = env.activeSpreadsheet.getSheetByName('ข้อมูลหลัก');
  assert.ok(dataSheet, 'App data sheet must exist');
  assert.equal(dataSheet.getFrozenRows(), 1);
  assert.equal(dataSheet.getLastRow(), 2); // 1 header + 1 sample row
  assert.ok(dataSheet._validations.length >= 1, 'Data validation should be applied');

  // Test onOpen menu creation
  env.context.onOpen();
  assert.equal(env.menus.length, 1);
  assert.equal(env.menus[0].title, '⚙️ ตั้งค่าระบบเว็บแอพ');
  assert.equal(env.menus[0].items.length, 3);
});

test('CoreSetup: re-running setupAllSheets() is idempotent — preserves teacher edits & syncs missing keys', () => {
  const env = createMockEnv();
  loadGsFiles(env.context, [
    'templates/gas-core/CoreSetup.gs',
    'templates/gas-core/SettingsService.gs',
    'templates/gas-core/Code.gs'
  ]);

  env.context.setupAllSheets();

  const settingsSheet = env.activeSpreadsheet.getSheetByName('ตั้งค่า');
  const dataSheet = env.activeSpreadsheet.getSheetByName('ข้อมูลหลัก');

  // Teacher edits SCHOOL_NAME (row 3, col 3) and adds a real row in dataSheet
  settingsSheet.getRange(3, 3, 1, 1).setValue('โรงเรียนบ้านหนองนาคำวิทยา');
  dataSheet.getRange(3, 1, 1, 6).setValues([['REC-002', 'ข้อมูลจริงของครู', 'วิชาการ', 'เปิดใช้งาน', '2027-01-05', 'ห้ามหาย']]);

  // Simulate an older version missing the last setting key (ALLOW_PUBLIC at row 10)
  settingsSheet.deleteRow(10);
  assert.equal(settingsSheet.getLastRow(), 9);

  // Re-run setupAllSheets()
  const res2 = env.context.setupAllSheets();
  assert.equal(res2.createdSheets.length, 0);
  assert.deepEqual(Array.from(res2.addedSettingsKeys), ['ALLOW_PUBLIC']);

  // Verify teacher-edited SCHOOL_NAME is preserved
  const cfg = env.context.getAppConfig(true);
  assert.equal(cfg.SCHOOL_NAME, 'โรงเรียนบ้านหนองนาคำวิทยา');
  assert.equal(cfg.ALLOW_PUBLIC, true);

  // Verify data sheet rows were NOT duplicated or overwritten
  assert.equal(dataSheet.getLastRow(), 3);
  assert.equal(dataSheet.getRange(3, 2, 1, 1).getValues()[0][0], 'ข้อมูลจริงของครู');

  // Database health check must be healthy
  const health = env.context.checkDatabaseHealth();
  assert.equal(health.healthy, true);
});

test('SettingsService: getAppConfig(), getPublicConfig(), caching, fallback & updateAppConfig()', () => {
  const env = createMockEnv();
  loadGsFiles(env.context, [
    'templates/gas-core/CoreSetup.gs',
    'templates/gas-core/SettingsService.gs',
    'templates/gas-core/Code.gs'
  ]);

  // Auto-calls setupAllSheets() if settings sheet is missing
  const config = env.context.getAppConfig();
  assert.equal(config.SCHOOL_NAME, 'โรงเรียนตัวอย่างวิทยาคม');
  assert.equal(config.ALLOW_PUBLIC, true);
  assert.equal(typeof config.ALLOW_PUBLIC, 'boolean');
  assert.equal(env.cacheStore.size, 1, 'Config should be cached in ScriptCache');

  // Add a secret key and a custom key directly via updateAppConfig
  const updated = env.context.updateAppConfig({
    SCHOOL_NAME: 'โรงเรียนสาธิตดิจิทัล',
    PRIMARY_COLOR: '#0F766E',
    ALLOW_PUBLIC: false,
    CUSTOM_NOTICE: 'เปิดเรียนวันจันทร์',
    ADMIN_SECRET_TOKEN: 'SUPER_SECRET_123'
  });

  assert.equal(updated.SCHOOL_NAME, 'โรงเรียนสาธิตดิจิทัล');
  assert.equal(updated.PRIMARY_COLOR, '#0F766E');
  assert.equal(updated.ALLOW_PUBLIC, false);
  assert.equal(updated.CUSTOM_NOTICE, 'เปิดเรียนวันจันทร์');

  // getPublicConfig must expose safe custom keys and strip sensitive keys
  const pub = env.context.getPublicConfig();
  assert.equal(pub.schoolName, 'โรงเรียนสาธิตดิจิทัล');
  assert.equal(pub.primaryColor, '#0F766E');
  assert.equal(pub.allowPublic, false);
  assert.equal(pub.custom.CUSTOM_NOTICE, 'เปิดเรียนวันจันทร์');
  assert.equal(pub.custom.ADMIN_SECRET_TOKEN, undefined, 'Sensitive key must be stripped from public config');

  // doGet should set page title from public config and ALLOWALL XFrame mode
  const htmlOut = env.context.doGet({});
  assert.equal(htmlOut.getTitle(), pub.appTitle);
  assert.equal(htmlOut._xframe, 'ALLOWALL');

  // Verify graceful fallback when CacheService is unavailable
  const noCacheEnv = createMockEnv({ disableCache: true });
  loadGsFiles(noCacheEnv.context, [
    'templates/gas-core/CoreSetup.gs',
    'templates/gas-core/SettingsService.gs'
  ]);
  const noCacheConfig = noCacheEnv.context.getAppConfig();
  assert.equal(noCacheConfig.PRIMARY_COLOR, '#2563EB');
});

/* ---------- SUITE 2: MASTER CONTROL AUTOMATION ---------- */

test('MasterAutomation: setupMasterSheets(5 sheets), Bi-Weekly triggers (Mon & Thu), doGet() with ideas & doPost() idea submission', () => {
  const env = createMockEnv({ spreadsheetId: 'MASTER_SHEET_ID_123' });
  loadGsFiles(env.context, ['templates/master-control/MasterAutomation.gs']);

  const setup = env.context.setupMasterSheets();
  assert.equal(setup.ok, true);
  assert.deepEqual(Array.from(setup.createdSheets), [
    'ตั้งค่า',
    'ปฏิทินพัฒนา',
    'คลังเว็บแอพ',
    'บันทึกการทำงาน',
    'คลังไอเดียแอพ'
  ]);

  // Configure TEMPLATE_SHEET_ID in master settings
  const settingsSheet = env.activeSpreadsheet.getSheetByName('ตั้งค่า');
  const rows = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 3).getValues();
  const tplIdx = rows.findIndex((r) => r[0] === 'TEMPLATE_SHEET_ID');
  assert.ok(tplIdx !== -1);
  settingsSheet.getRange(tplIdx + 2, 3, 1, 1).setValue('TEMPLATE_SHEET_999');

  // Run biWeeklyAutomationTrigger -> should pick APP-2027-03 (first planned app)
  const autoRes = env.context.biWeeklyAutomationTrigger(new Date('2027-01-09T00:00:00Z'));
  assert.equal(autoRes.ok, true);
  assert.equal(autoRes.appCode, 'APP-2027-03');
  assert.equal(autoRes.copiedFromTemplate, true);
  assert.equal(autoRes.status, 'in_progress');
  assert.match(autoRes.copyUrl, /^https:\/\/docs\.google\.com\/spreadsheets\/d\/COPIED_SHEET_\d+\/copy$/);

  // Verify nested Drive folder structure: root -> 01_Monthly_Apps -> 2027-01 -> W02A-classroom-gamification
  const monthlyFolder = env.rootFolder.subFolders.find((f) => f.name === '01_Monthly_Apps');
  assert.ok(monthlyFolder, '01_Monthly_Apps folder must be created');
  const janFolder = monthlyFolder.subFolders.find((f) => f.name === '2027-01');
  assert.ok(janFolder, '2027-01 month folder must be created');
  const appFolder = janFolder.subFolders.find((f) => f.name === 'W02A-classroom-gamification');
  assert.ok(appFolder, 'W02A-classroom-gamification folder must be created');
  assert.equal(appFolder.files.length, 1);

  // Verify installBiWeeklyTriggers creates 2 triggers (Monday 07:00 & Thursday 07:00)
  const t1 = env.context.installBiWeeklyTriggers();
  assert.equal(t1.ok, true);
  assert.equal(t1.triggerCount, 2);
  assert.equal(env.triggers.length, 2);
  assert.deepEqual(
    env.triggers.map((t) => `${t.weekDay}@${t.hour}:${t.handlerFn}`),
    ['MONDAY@7:biWeeklyAutomationTrigger', 'THURSDAY@7:biWeeklyAutomationTrigger']
  );

  // Verify installWeeklyTrigger alias deduplicates both old triggers cleanly
  const t2 = env.context.installWeeklyTrigger();
  assert.equal(t2.removedOldCount, 2);
  assert.equal(env.triggers.length, 2);

  // Verify doPost() appends a teacher idea proposal to "คลังไอเดียแอพ"
  const postOut = env.context.doPost({
    postData: {
      contents: JSON.stringify({
        title: 'ระบบสุ่มเลขที่ตอบคำถามพร้อมจับเวลา',
        category: 'กิจกรรมในชั้นเรียน',
        painPoint: 'อยากได้เครื่องมือสุ่มนักเรียนตอบคำถามพร้อมเก็บคะแนนการมีส่วนร่วม',
        suggestedBy: 'ครูสมชาย ใจดี'
      })
    }
  });
  assert.equal(postOut.getMimeType(), 'application/json');
  const postRes = JSON.parse(postOut.getContent());
  assert.equal(postRes.ok, true);
  assert.equal(postRes.idea.id, 'IDEA-2027-03');
  assert.equal(postRes.idea.title, 'ระบบสุ่มเลขที่ตอบคำถามพร้อมจับเวลา');

  // Verify doGet() JSON feed includes { project, months, apps, ideas } with KruHub bi-weekly metadata
  const feedOut = env.context.doGet({ parameter: {} });
  assert.equal(feedOut.getMimeType(), 'application/json');
  const parsed = JSON.parse(feedOut.getContent());
  assert.equal(parsed.project.name, 'KruHub');
  assert.equal(parsed.project.appsPerWeek, 2);
  assert.deepEqual(parsed.project.releaseDays, ['จันทร์', 'พฤหัสบดี']);
  assert.equal(parsed.project.masterSheetId, 'MASTER_SHEET_ID_123');
  assert.equal(parsed.months.length, 3);
  assert.equal(parsed.apps.length, 3);
  assert.equal(parsed.ideas.length, 3);
  const w03 = parsed.apps.find((a) => a.id === 'APP-2027-03');
  assert.equal(w03.status, 'in_progress');
  assert.equal(w03.copyUrl, autoRes.copyUrl);
});

/* ---------- SUITE 3: WEEK 1 PILOT APP (STUDENT ATTENDANCE) ---------- */

test('W01 Attendance: full end-to-end flow (auto-setup, students CRUD, batch upsert, monthly summary, at-risk alert)', () => {
  const env = createMockEnv();
  loadGsFiles(env.context, ['apps/2027-01/W01-student-attendance/Code.gs']);

  // 1. Bootstrap auto-creates all 4 sheets with 6 Thai sample students
  const boot = env.context.apiGetBootstrapData();
  assert.equal(boot.ok, true);
  assert.equal(boot.health.healthy, true);
  assert.equal(boot.students.length, 6);
  assert.equal(boot.config.appTitle, 'ระบบเช็คชื่อนักเรียนและสรุปสถิติการมาเรียน');
  assert.equal(boot.config.lateCutoffTime, '08:15');
  assert.equal(boot.config.defaultClassroom, 'ม.1/1');
  assert.equal(boot.config.attendanceAlertThreshold, 80);

  // 2. Add student & prevent duplicate student_id
  const addRes = env.context.apiAddStudent({
    student_id: '67007',
    prefix: 'ด.ช.',
    full_name: 'กิตติพงศ์ ใฝ่เรียน',
    classroom: 'ม.1/1',
    parent_phone: '089-111-2222'
  });
  assert.equal(addRes.ok, true);
  assert.equal(addRes.students.length, 7);
  assert.equal(addRes.student.number, 7);

  assert.throws(() => {
    env.context.apiAddStudent({ student_id: '67007', full_name: 'ซ้ำ' });
  }, /ซ้ำในระบบ/);

  // Delete student 67007
  const delRes = env.context.apiDeleteStudent('67007');
  assert.equal(delRes.ok, true);
  assert.equal(delRes.students.length, 6);

  // 3. Save daily attendance batch for 2027-01-04
  const saveDay1 = env.context.apiSaveAttendanceBatch({
    date: '2027-01-04',
    classroom: 'ม.1/1',
    records: [
      { student_id: '67001', status: 'มาเรียน', note: '' },
      { student_id: '67002', status: 'มาสาย', note: 'รถติด' },
      { student_id: '67003', status: 'ขาดเรียน', note: 'ไม่แจ้งล่วงหน้า' },
      { student_id: '67004', status: 'มาเรียน', note: '' },
      { student_id: '67005', status: 'ลาป่วย', note: 'มีไข้' },
      { student_id: '67006', status: 'มาเรียน', note: '' }
    ]
  });
  assert.equal(saveDay1.ok, true);
  assert.equal(saveDay1.createdCount, 6);
  assert.equal(saveDay1.updatedCount, 0);

  // 4. Re-save same date (2027-01-04) — must UPSERT instead of duplicating rows!
  const upsertDay1 = env.context.apiSaveAttendanceBatch({
    date: '2027-01-04',
    classroom: 'ม.1/1',
    records: [
      { student_id: '67005', status: 'มาเรียน', note: 'มาทันคาบแรก' }
    ]
  });
  assert.equal(upsertDay1.createdCount, 0);
  assert.equal(upsertDay1.updatedCount, 1);

  const attendanceSheet = env.activeSpreadsheet.getSheetByName('บันทึกเช็คชื่อ');
  assert.equal(attendanceSheet.getLastRow(), 7, 'Must still be 1 header + 6 records after upsert');

  // 5. Save Day 2 (2027-01-05): student 67003 is absent again (0% attendance -> at-risk!)
  env.context.apiSaveAttendanceBatch({
    date: '2027-01-05',
    classroom: 'ม.1/1',
    records: [
      { student_id: '67001', status: 'มาเรียน' },
      { student_id: '67002', status: 'มาเรียน' },
      { student_id: '67003', status: 'ขาดเรียน' },
      { student_id: '67004', status: 'มาเรียน' },
      { student_id: '67005', status: 'มาเรียน' },
      { student_id: '67006', status: 'ลากิจ' }
    ]
  });

  // 6. Verify summary statistics & at-risk detection
  const stats = env.context.apiGetSummaryStats({ monthKey: '2027-01', classroom: 'ม.1/1' });
  assert.equal(stats.totalStudents, 6);
  assert.equal(stats.totalDays, 2);
  assert.equal(stats.totalRecords, 12);
  assert.equal(stats.presentCount, 8);
  assert.equal(stats.lateCount, 1);
  assert.equal(stats.leaveCount, 1);
  assert.equal(stats.absentCount, 2);
  assert.equal(stats.overallAttendanceRate, 75); // (8 + 1) / 12 = 75%

  // Students 67003 (0%) and 67006 (50%) are below 80% threshold
  assert.equal(stats.atRiskCount, 2);
  const atRiskIds = stats.atRiskStudents.map((s) => s.student_id).sort();
  assert.deepEqual(atRiskIds, ['67003', '67006']);

  // Verify "สรุปรายเดือน" sheet was automatically populated
  const monthlySheet = env.activeSpreadsheet.getSheetByName('สรุปรายเดือน');
  assert.equal(monthlySheet.getLastRow(), 7); // 1 header + 6 students

  // 7. Update settings from UI API
  const setRes = env.context.apiUpdateSettings({
    SCHOOL_NAME: 'โรงเรียนมัธยมตัวอย่าง',
    PRIMARY_COLOR: '#7C3AED',
    ATTENDANCE_ALERT_THRESHOLD: '60'
  });
  assert.equal(setRes.config.schoolName, 'โรงเรียนมัธยมตัวอย่าง');
  assert.equal(setRes.config.primaryColor, '#7C3AED');
  assert.equal(setRes.config.attendanceAlertThreshold, 60);
});

/* ---------- SUITE 4: WEEK 1B HOMEWORK TRACKER (APP-2027-02) ---------- */

function assertNoDateObjects(value, pathStr = 'root') {
  if (value === null || value === undefined) return;
  if (value instanceof Date || Object.prototype.toString.call(value) === '[object Date]') {
    assert.fail(`Raw Date object leaked into GAS payload at ${pathStr}`);
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => assertNoDateObjects(item, `${pathStr}[${idx}]`));
  } else if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      assertNoDateObjects(v, `${pathStr}.${k}`);
    }
  }
}

test('W01B Homework Tracker: end-to-end CRUD, score upsert, scoreboard missing-work detection & zero Date leaks', () => {
  const env = createMockEnv();
  loadGsFiles(env.context, ['apps/2027-01/W01B-homework-tracker/Code.gs']);

  // 1. Auto-setup creates all 4 sheets
  const setupRes = env.context.setupAllSheets();
  assert.equal(setupRes.ok, true);
  assert.deepEqual(Array.from(setupRes.createdSheets), [
    'ตั้งค่า',
    'รายชื่อนักเรียน',
    'รายการชิ้นงาน',
    'บันทึกการส่งงานและคะแนน'
  ]);

  // Inject real Date objects into sheets (simulating Google Sheets auto-parsing date/time cells)
  const assignSheet = env.activeSpreadsheet.getSheetByName('รายการชิ้นงาน');
  assignSheet.getRange(2, 4, 1, 1).setValue(new Date('2027-01-12T00:00:00Z'));
  const subSheet = env.activeSpreadsheet.getSheetByName('บันทึกการส่งงานและคะแนน');
  subSheet.getRange(2, 10, 1, 1).setValue(new Date('2027-01-10T09:15:00Z'));

  // 2. Bootstrap must succeed with ZERO leaked Date objects
  const boot = env.context.apiGetBootstrapData();
  assertNoDateObjects(boot, 'bootstrap');
  assert.equal(boot.ok, true);
  assert.equal(boot.health.healthy, true);
  assert.equal(boot.students.length, 6);
  assert.equal(boot.assignments.length, 3);
  assert.equal(boot.config.subjectName, 'วิทยาการคำนวณ ม.1');
  assert.equal(boot.config.maxTotalScore, 100);
  assert.equal(boot.config.allowLateSubmission, true);

  // 3. Create new assignment & prevent duplicate assignment_id
  const createRes = env.context.apiCreateAssignment({
    assignment_id: 'HW04',
    title: 'แบบทดสอบย่อยเรื่องอัลกอริทึม',
    classroom: 'ม.1/1',
    due_date: '2027-02-02',
    max_score: 15,
    category: 'แบบทดสอบย่อย'
  });
  assertNoDateObjects(createRes, 'createAssignment');
  assert.equal(createRes.ok, true);
  assert.equal(createRes.assignments.length, 4);

  assert.throws(() => {
    env.context.apiCreateAssignment({ assignment_id: 'HW04', title: 'ซ้ำ', max_score: 10 });
  }, /ซ้ำในระบบ/);

  // Delete HW04 cleanly
  const delRes = env.context.apiDeleteAssignment('HW04');
  assert.equal(delRes.ok, true);
  assert.equal(delRes.assignments.length, 3);

  // 4. Score batch upsert & score range validation (0 <= score <= max_score)
  assert.throws(() => {
    env.context.apiSaveScoreBatch({
      assignment_id: 'HW01',
      classroom: 'ม.1/1',
      records: [{ student_id: '67001', status: 'ส่งแล้ว', score: 99 }]
    });
  }, /ต้องอยู่ระหว่าง 0 ถึง 10/);

  const beforeSubRows = subSheet.getLastRow();
  // Upsert HW01 for existing student 67003 (update from ยังไม่ส่ง -> ส่งแล้ว, 8.5)
  const upsertRes = env.context.apiSaveScoreBatch({
    assignment_id: 'HW01',
    classroom: 'ม.1/1',
    records: [
      { student_id: '67003', status: 'ส่งแล้ว', score: 8.5, feedback: 'ส่งตามหลังเรียบร้อย' }
    ]
  });
  assertNoDateObjects(upsertRes, 'saveScoreBatch');
  assert.equal(upsertRes.ok, true);
  assert.equal(upsertRes.createdCount, 0);
  assert.equal(upsertRes.updatedCount, 1);
  assert.equal(subSheet.getLastRow(), beforeSubRows, 'Upsert must not duplicate rows');

  // Save new submissions for HW02 (student 67001 & 67002 only; others remain missing!)
  const saveHw2 = env.context.apiSaveScoreBatch({
    assignment_id: 'HW02',
    classroom: 'ม.1/1',
    records: [
      { student_id: '67001', status: 'ส่งแล้ว', score: 18 },
      { student_id: '67002', status: 'ส่งแล้ว', score: 20 }
    ]
  });
  assert.equal(saveHw2.createdCount, 2);

  // 5. Verify scoreboard totals & missing-work alerts
  const sb = env.context.apiGetScoreboard('ม.1/1');
  assertNoDateObjects(sb, 'scoreboard');
  assert.equal(sb.ok, true);
  assert.equal(sb.totalStudents, 6);
  assert.equal(sb.totalAssignments, 3);
  assert.equal(sb.totalMaxScore, 50); // 10 + 20 + 20
  const st1 = sb.studentRows.find((r) => r.student_id === '67001');
  assert.equal(st1.totalScore, 27); // 9 + 18
  assert.equal(st1.submittedCount, 2);
  assert.equal(st1.missingCount, 1); // HW03 missing
  assert.equal(st1.hasMissingWork, true);
  assert.equal(sb.studentsWithMissingCount, 6); // all still missing HW03

  // 6. Update settings from UI API
  const updSettings = env.context.apiUpdateSettings({
    SUBJECT_NAME: 'วิทยาการคำนวณ ม.2',
    PRIMARY_COLOR: '#1D4ED8',
    MAX_TOTAL_SCORE: '80'
  });
  assertNoDateObjects(updSettings, 'updateSettings');
  assert.equal(updSettings.config.subjectName, 'วิทยาการคำนวณ ม.2');
  assert.equal(updSettings.config.primaryColor, '#1D4ED8');
  assert.equal(updSettings.config.maxTotalScore, 80);
});

/* ---------- SUITE 5: WEEK 2A CLASSROOM GAMIFICATION (APP-2027-03) ---------- */

test('W02A Classroom Gamification: auto-setup, points (single + group), balanced groups, addStudent, leaderboard badges & zero Date leaks', () => {
  const env = createMockEnv();
  loadGsFiles(env.context, ['apps/2027-01/W02A-classroom-gamification/Code.gs']);

  // 1. Auto-setup creates all 4 exact sheets
  const setupRes = env.context.setupAllSheets();
  assert.equal(setupRes.ok, true);
  assert.deepEqual(Array.from(setupRes.createdSheets), [
    'ตั้งค่า',
    'รายชื่อนักเรียน',
    'ประวัติแต้มความดี',
    'เกณฑ์รางวัลและเหรียญตรา'
  ]);

  // Inject real Date object into ประวัติแต้มความดี recorded_at column to verify zero Date leaks
  const logsSheet = env.activeSpreadsheet.getSheetByName('ประวัติแต้มความดี');
  logsSheet.getRange(2, 2, 1, 1).setValue(new Date('2027-01-04T09:10:00Z'));

  // 2. Bootstrap returns 8 students, 4 badge tiers, initial leaderboard with zero Date leaks
  const boot = env.context.apiGetBootstrapData();
  assertNoDateObjects(boot, 'w02a.bootstrap');
  assert.equal(boot.ok, true);
  assert.equal(boot.health.healthy, true);
  assert.equal(boot.students.length, 8);
  assert.equal(boot.badges.length, 4);
  assert.equal(boot.config.primaryColor, '#7C3AED');
  assert.equal(boot.config.defaultGroupSize, 4);
  assert.equal(boot.config.enableSoundFx, true);
  assert.equal(boot.config.pointsPerBadge, 10);

  // Top student initially is 67002 with 35 points -> เหรียญทอง (>= 30)
  assert.equal(boot.leaderboard.topThree[0].student_id, '67002');
  assert.equal(boot.leaderboard.topThree[0].totalPoints, 35);
  assert.equal(boot.leaderboard.topThree[0].badgeName, 'เหรียญทอง');

  // 3. apiAddPoints (single + group bonus)
  const addSingle = env.context.apiAddPoints({
    studentId: '67002',
    points: 20,
    category: 'จิตอาสา',
    reason: 'ช่วยจัดกิจกรรมห้องเรียน'
  });
  assertNoDateObjects(addSingle, 'w02a.addPointsSingle');
  assert.equal(addSingle.ok, true);
  assert.equal(addSingle.addedCount, 1);

  // Now 67002 has 35 + 20 = 55 points -> ดาวเด่นประจำห้อง (>= 50)!
  const topAfter = addSingle.leaderboard.rankings.find((r) => r.student_id === '67002');
  assert.equal(topAfter.totalPoints, 55);
  assert.equal(topAfter.badgeName, 'ดาวเด่นประจำห้อง');
  assert.equal(topAfter.badgeIcon, '🌟');

  const addGroup = env.context.apiAddPoints({
    studentIds: ['67003', '67006'],
    points: 5,
    category: 'ช่วยเหลืองานห้อง',
    reason: 'โบนัสกลุ่ม'
  });
  assertNoDateObjects(addGroup, 'w02a.addPointsGroup');
  assert.equal(addGroup.addedCount, 2);
  const st67003 = addGroup.leaderboard.rankings.find((r) => r.student_id === '67003');
  assert.equal(st67003.totalPoints, 5);
  assert.equal(st67003.badgeName, 'เหรียญทองแดง');

  // 4. apiSaveGroups persists balanced groups to รายชื่อนักเรียน
  const saveGroupsRes = env.context.apiSaveGroups({
    classroom: 'ม.1/1',
    groups: [
      { groupName: 'กลุ่ม A', studentIds: ['67001', '67002', '67003', '67004'] },
      { groupName: 'กลุ่ม B', studentIds: ['67005', '67006', '67007', '67008'] }
    ]
  });
  assertNoDateObjects(saveGroupsRes, 'w02a.saveGroups');
  assert.equal(saveGroupsRes.ok, true);
  assert.equal(saveGroupsRes.updatedCount, 8);
  assert.equal(saveGroupsRes.students.find((s) => s.student_id === '67001').group_name, 'กลุ่ม A');
  assert.equal(saveGroupsRes.students.find((s) => s.student_id === '67008').group_name, 'กลุ่ม B');

  // 5. apiAddStudent adds 9th student & prevents duplicate student_id
  const addStRes = env.context.apiAddStudent({
    student_id: '67009',
    prefix: 'ด.ช.',
    full_name: 'ณภัทร สร้างสรรค์',
    classroom: 'ม.1/1'
  });
  assertNoDateObjects(addStRes, 'w02a.addStudent');
  assert.equal(addStRes.ok, true);
  assert.equal(addStRes.students.length, 9);
  assert.equal(addStRes.student.number, 9);
  assert.throws(() => {
    env.context.apiAddStudent({ student_id: '67009', full_name: 'ซ้ำ' });
  }, /ซ้ำในระบบ/);

  // 6. apiGetLeaderboard & apiUpdateSettings
  const lb = env.context.apiGetLeaderboard('ม.1/1');
  assertNoDateObjects(lb, 'w02a.leaderboard');
  assert.equal(lb.totalStudents, 9);
  assert.equal(lb.rankings[0].student_id, '67002');

  const updSet = env.context.apiUpdateSettings({
    DEFAULT_GROUP_SIZE: '3',
    ENABLE_SOUND_FX: false,
    PRIMARY_COLOR: '#4F46E5'
  });
  assertNoDateObjects(updSet, 'w02a.updateSettings');
  assert.equal(updSet.config.defaultGroupSize, 3);
  assert.equal(updSet.config.enableSoundFx, false);
  assert.equal(updSet.config.primaryColor, '#4F46E5');
});

/* ============================================================================
 * EXECUTE ALL TESTS
 * ============================================================================ */

let passed = 0;
let failed = 0;

console.log('🧪 Running Google Apps Script Core, Master Automation, W01, W01B & W02A Unit Tests...\n');

for (const t of tests) {
  try {
    t.fn();
    console.log(`  ✅ PASS: ${t.name}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ FAIL: ${t.name}`);
    console.error(`     ${err.stack || err.message}\n`);
    failed++;
  }
}

console.log(`\n📊 Summary: ${passed} passed, ${failed} failed (total ${tests.length})`);
if (failed > 0) {
  process.exit(1);
}
