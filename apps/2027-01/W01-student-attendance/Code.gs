/**
 * ============================================================================
 * Code.gs — ระบบเช็คชื่อนักเรียนและสรุปสถิติการมาเรียน (APP-2027-01 • W01)
 * โครงการ: คลังเว็บแอพแจกครู (Teacher Web App Hub)
 * ============================================================================
 * ไฟล์นี้รวมระบบ Core Auto-Setup + SettingsService + Backend API ครบในไฟล์เดียว
 * ครูสามารถคัดลอกไฟล์ Google Sheet แล้วกดเมนู "⚙️ ตั้งค่าระบบเว็บแอพ" ใช้งานได้ทันที
 */

const SETTINGS_SHEET_NAME = 'ตั้งค่า';
const STUDENTS_SHEET_NAME = 'รายชื่อนักเรียน';
const ATTENDANCE_SHEET_NAME = 'บันทึกเช็คชื่อ';
const MONTHLY_SUMMARY_SHEET_NAME = 'สรุปรายเดือน';

const SETTINGS_CACHE_KEY = 'W01_ATTENDANCE_CONFIG_V1';
const SETTINGS_CACHE_TTL_SEC = 300;

const ATTENDANCE_STATUSES = ['มาเรียน', 'มาสาย', 'ลาป่วย', 'ลากิจ', 'ขาดเรียน'];
const STUDENT_STATUSES = ['กำลังศึกษา', 'ย้ายออก', 'พักการเรียน'];

const STANDARD_CONFIG_KEYS = [
  'APP_TITLE',
  'SCHOOL_NAME',
  'LOGO_URL',
  'PRIMARY_COLOR',
  'ACADEMIC_YEAR',
  'SEMESTER',
  'TEACHER_NAME',
  'FOOTER_TEXT',
  'ALLOW_PUBLIC'
];
const SENSITIVE_KEY_PATTERN = /(SECRET|TOKEN|PASSWORD|PASSCODE|PIN|PRIVATE|API_KEY)/i;

/**
 * โครงสร้างชีต "ตั้งค่า" มาตรฐาน + คีย์เฉพาะระบบเช็คชื่อ
 */
const STANDARD_SETTINGS_SCHEMA = {
  name: SETTINGS_SHEET_NAME,
  headerBg: '#1E3A8A',
  headerFontColor: '#FFFFFF',
  freezeRows: 1,
  headers: ['key', 'label', 'value', 'description'],
  columnWidths: [210, 230, 280, 380],
  requiredKeys: [
    'APP_TITLE',
    'SCHOOL_NAME',
    'PRIMARY_COLOR',
    'ACADEMIC_YEAR',
    'SEMESTER',
    'TEACHER_NAME',
    'ALLOW_PUBLIC'
  ],
  rowValidations: {
    SEMESTER: ['1', '2', 'ฤดูร้อน'],
    ALLOW_PUBLIC: ['TRUE', 'FALSE']
  },
  defaultRows: [
    ['APP_TITLE', 'ชื่อเว็บแอพ', 'ระบบเช็คชื่อนักเรียนและสรุปสถิติการมาเรียน', 'ชื่อเว็บแอพที่แสดงบนแถบหัวเว็บ แท็บเบราว์เซอร์ และหัวเอกสารรายงาน'],
    ['SCHOOL_NAME', 'ชื่อโรงเรียน/สถานศึกษา', 'โรงเรียนตัวอย่างวิทยาคม', 'ชื่อโรงเรียนหรือสถานศึกษาที่แสดงในหน้าหลักและหัวรายงานพิมพ์'],
    ['LOGO_URL', 'ลิงก์รูปภาพโลโก้โรงเรียน', '', 'URL รูปโลโก้โรงเรียน (รองรับ PNG/JPG หรือลิงก์รูปภาพสาธารณะ หากเว้นว่างจะใช้ไอคอนเริ่มต้น)'],
    ['PRIMARY_COLOR', 'สีหลักของธีม (Hex)', '#2563EB', 'รหัสสีหลักแบบ Hex สำหรับปุ่ม แถบหัวเว็บ และไฮไลต์สำคัญ เช่น #2563EB หรือ #0F766E'],
    ['ACADEMIC_YEAR', 'ปีการศึกษา', '2570', 'ปีการศึกษาปัจจุบันในรูปแบบ พ.ศ. 4 หลัก เช่น 2570'],
    ['SEMESTER', 'ภาคเรียน', '1', 'ภาคเรียนปัจจุบันที่ใช้บันทึกข้อมูลและสรุปรายงาน (1, 2 หรือ ฤดูร้อน)'],
    ['TEACHER_NAME', 'ชื่อครูผู้รับผิดชอบ', 'คุณครูประจำชั้น ม.1/1', 'ชื่อ-นามสกุลครูผู้สอนหรือครูที่ปรึกษา สำหรับแสดงท้ายรายงานและบันทึกผู้เช็คชื่อ'],
    ['FOOTER_TEXT', 'ข้อความส่วนท้ายเว็บ', 'KruHub • พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย', 'ข้อความลิขสิทธิ์หรือข้อมูลติดต่อที่แสดงบริเวณด้านล่างของทุกหน้าเว็บแอพ'],
    ['ALLOW_PUBLIC', 'เปิดใช้งานแบบสาธารณะ', 'TRUE', 'กำหนดการเปิดใช้งานหน้าเว็บแอพ (TRUE = เปิดให้เข้าถึงได้, FALSE = ปิดชั่วคราว)'],
    ['LATE_CUTOFF_TIME', 'เวลาตัดมาสาย', '08:15', 'เวลาที่เริ่มนับว่านักเรียนมาสาย (รูปแบบ HH:MM เช่น 08:15)'],
    ['DEFAULT_CLASSROOM', 'ห้องเรียนเริ่มต้น', 'ม.1/1', 'ชื่อห้องเรียนที่จะถูกเลือกเป็นค่าเริ่มต้นเมื่อเปิดหน้าเช็คชื่อรายวัน'],
    ['ATTENDANCE_ALERT_THRESHOLD', 'เกณฑ์แจ้งเตือนร้อยละการมาเรียน (%)', '80', 'หากนักเรียนมีร้อยละการมาเรียนต่ำกว่าค่านี้ ระบบจะแสดงแถบแจ้งเตือนกลุ่มเสี่ยงอัตโนมัติ']
  ]
};

/**
 * โครงสร้างชีตข้อมูลเฉพาะระบบเช็คชื่อ (3 ชีตข้อมูล)
 */
const APP_SPECIFIC_SCHEMAS = [
  {
    name: STUDENTS_SHEET_NAME,
    headerBg: '#1E3A8A',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['student_id', 'prefix', 'full_name', 'classroom', 'number', 'parent_phone', 'status'],
    columnWidths: [120, 90, 220, 110, 80, 140, 120],
    validations: [{ column: 7, values: STUDENT_STATUSES }],
    sampleRows: [
      ['67001', 'ด.ช.', 'ธนกฤต ใจดี', 'ม.1/1', 1, '081-234-5601', 'กำลังศึกษา'],
      ['67002', 'ด.ช.', 'ปวริศร์ รักเรียน', 'ม.1/1', 2, '081-234-5602', 'กำลังศึกษา'],
      ['67003', 'ด.ช.', 'ภูมิพัฒน์ สุขสันต์', 'ม.1/1', 3, '081-234-5603', 'กำลังศึกษา'],
      ['67004', 'ด.ญ.', 'ณัฐธิดา ศรีสวัสดิ์', 'ม.1/1', 4, '081-234-5604', 'กำลังศึกษา'],
      ['67005', 'ด.ญ.', 'พิมพ์ชนก มั่นคง', 'ม.1/1', 5, '081-234-5605', 'กำลังศึกษา'],
      ['67006', 'ด.ญ.', 'อริสรา แก้วใส', 'ม.1/1', 6, '081-234-5606', 'กำลังศึกษา']
    ]
  },
  {
    name: ATTENDANCE_SHEET_NAME,
    headerBg: '#0F766E',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['record_id', 'date', 'classroom', 'student_id', 'full_name', 'status', 'note', 'recorded_at', 'recorded_by'],
    columnWidths: [170, 115, 100, 110, 210, 120, 220, 180, 170],
    validations: [{ column: 6, values: ATTENDANCE_STATUSES }],
    sampleRows: []
  },
  {
    name: MONTHLY_SUMMARY_SHEET_NAME,
    headerBg: '#3730A3',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['month_key', 'classroom', 'student_id', 'full_name', 'present_days', 'late_days', 'leave_days', 'absent_days', 'attendance_rate'],
    columnWidths: [110, 100, 110, 210, 115, 100, 105, 110, 130],
    validations: [],
    sampleRows: []
  }
];

/* ============================================================================
 * PART 1: CORE AUTO-SETUP ENGINE (IDEMPOTENT)
 * ============================================================================ */

function onOpen() {
  try {
    const ui = SpreadsheetApp.getUi();
    ui.createMenu('⚙️ ตั้งค่าระบบเว็บแอพ')
      .addItem('🚀 สร้างชีตและหัวตารางอัตโนมัติ', 'setupAllSheets')
      .addItem('🔄 ซิงค์คีย์ชีตตั้งค่าที่ขาด', 'syncMissingSettings')
      .addItem('📊 คำนวณสรุปรายเดือนใหม่', 'apiRecalculateMonthlySummary')
      .addSeparator()
      .addItem('🔍 ตรวจสอบความพร้อมของฐานข้อมูล', 'checkDatabaseHealth')
      .addToUi();
  } catch (err) {
    if (typeof Logger !== 'undefined') Logger.log('onOpen skipped UI: ' + err.message);
  }
}

function _isHeaderRowEmpty_(sheet, numCols) {
  if (!sheet || numCols <= 0 || sheet.getLastRow() === 0) return true;
  const row1 = sheet.getRange(1, 1, 1, numCols).getValues()[0];
  return row1.every(function (v) {
    return v === '' || v === null || v === undefined;
  });
}

function _applySheetFormatting_(sheet, schema) {
  const headers = schema.headers || [];
  const numCols = headers.length;
  if (numCols === 0) return;

  if (_isHeaderRowEmpty_(sheet, numCols)) {
    sheet.getRange(1, 1, 1, numCols).setValues([headers]);
  }

  const headerRange = sheet.getRange(1, 1, 1, numCols);
  headerRange
    .setBackground(schema.headerBg || '#1E3A8A')
    .setFontColor(schema.headerFontColor || '#FFFFFF')
    .setFontWeight('bold')
    .setVerticalAlignment('middle');

  if (typeof headerRange.setHorizontalAlignment === 'function') {
    headerRange.setHorizontalAlignment('center');
  }
  if (typeof sheet.setRowHeight === 'function') {
    sheet.setRowHeight(1, 34);
  }
  if (typeof sheet.setFrozenRows === 'function') {
    sheet.setFrozenRows(typeof schema.freezeRows === 'number' ? schema.freezeRows : 1);
  }
  if (Array.isArray(schema.columnWidths) && typeof sheet.setColumnWidth === 'function') {
    schema.columnWidths.forEach(function (w, idx) {
      if (w && idx < numCols) sheet.setColumnWidth(idx + 1, w);
    });
  }
  if (Array.isArray(schema.validations) && typeof SpreadsheetApp.newDataValidation === 'function') {
    schema.validations.forEach(function (ruleDef) {
      const col = ruleDef.column || ruleDef.colIndex;
      const values = ruleDef.values || ruleDef.list;
      if (!col || !Array.isArray(values) || values.length === 0) return;
      const rule = SpreadsheetApp.newDataValidation()
        .requireValueInList(values, true)
        .setAllowInvalid(false)
        .build();
      sheet.getRange(ruleDef.startRow || 2, col, ruleDef.numRows || 500, 1).setDataValidation(rule);
    });
  }
}

function _applySettingsRowValidations_(settingsSheet, rowValidations) {
  if (!rowValidations || typeof SpreadsheetApp.newDataValidation !== 'function') return;
  const lastRow = settingsSheet.getLastRow();
  if (lastRow < 2) return;
  const keys = settingsSheet.getRange(2, 1, lastRow - 1, 1).getValues();
  keys.forEach(function (row, idx) {
    const key = String(row[0] || '').trim();
    const options = rowValidations[key];
    if (Array.isArray(options) && options.length > 0) {
      const rule = SpreadsheetApp.newDataValidation()
        .requireValueInList(options, true)
        .setAllowInvalid(false)
        .build();
      settingsSheet.getRange(idx + 2, 3, 1, 1).setDataValidation(rule);
    }
  });
}

function setupAllSheets(customSchemas) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('ไม่พบ Google Spreadsheet ที่กำลังเปิดใช้งาน');

  const extra = Array.isArray(customSchemas) ? customSchemas : [];
  const allSchemas = [STANDARD_SETTINGS_SCHEMA].concat(APP_SPECIFIC_SCHEMAS).concat(extra);
  const createdSheets = [];
  const existingSheets = [];

  allSchemas.forEach(function (schema) {
    let sheet = ss.getSheetByName(schema.name);
    let isNew = false;
    if (!sheet) {
      sheet = ss.insertSheet(schema.name);
      isNew = true;
      createdSheets.push(schema.name);
    } else {
      existingSheets.push(schema.name);
    }

    _applySheetFormatting_(sheet, schema);

    if (
      isNew &&
      schema.name !== SETTINGS_SHEET_NAME &&
      Array.isArray(schema.sampleRows) &&
      schema.sampleRows.length > 0
    ) {
      sheet.getRange(2, 1, schema.sampleRows.length, schema.headers.length).setValues(schema.sampleRows);
    }
  });

  const syncRes = syncMissingSettings();
  clearConfigCache();

  try {
    if (typeof ss.toast === 'function') {
      ss.toast(
        'สร้างชีตใหม่ ' + createdSheets.length + ' ชีต • เพิ่มคีย์ตั้งค่า ' + syncRes.addedKeys.length + ' รายการ',
        'ตั้งค่าระบบเช็คชื่อสำเร็จ',
        5
      );
    }
  } catch (e) {}

  return {
    ok: true,
    createdSheets: createdSheets,
    existingSheets: existingSheets,
    addedSettingsKeys: syncRes.addedKeys,
    totalSheets: allSchemas.length
  };
}

function syncMissingSettings() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let settingsSheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!settingsSheet) {
    settingsSheet = ss.insertSheet(SETTINGS_SHEET_NAME);
  }
  _applySheetFormatting_(settingsSheet, STANDARD_SETTINGS_SCHEMA);

  const existingKeys = {};
  if (settingsSheet.getLastRow() >= 2) {
    settingsSheet
      .getRange(2, 1, settingsSheet.getLastRow() - 1, 1)
      .getValues()
      .forEach(function (r) {
        const k = String(r[0] || '').trim();
        if (k) existingKeys[k] = true;
      });
  }

  const rowsToAppend = [];
  const addedKeys = [];
  STANDARD_SETTINGS_SCHEMA.defaultRows.forEach(function (row) {
    const k = String(row[0]).trim();
    if (!existingKeys[k]) {
      existingKeys[k] = true;
      addedKeys.push(k);
      rowsToAppend.push(row.slice());
    }
  });

  if (rowsToAppend.length > 0) {
    const startRow = Math.max(settingsSheet.getLastRow() + 1, 2);
    settingsSheet.getRange(startRow, 1, rowsToAppend.length, 4).setValues(rowsToAppend);
  }

  _applySettingsRowValidations_(settingsSheet, STANDARD_SETTINGS_SCHEMA.rowValidations);
  clearConfigCache();

  return { ok: true, addedKeys: addedKeys };
}

function checkDatabaseHealth() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const allSchemas = [STANDARD_SETTINGS_SCHEMA].concat(APP_SPECIFIC_SCHEMAS);
  const missingSheets = [];
  const headerIssues = [];
  const missingSettingsKeys = [];

  allSchemas.forEach(function (schema) {
    const sheet = ss.getSheetByName(schema.name);
    if (!sheet) {
      missingSheets.push(schema.name);
      return;
    }
    const actual =
      sheet.getLastRow() > 0
        ? sheet.getRange(1, 1, 1, schema.headers.length).getValues()[0].map(function (v) {
            return String(v || '').trim();
          })
        : [];
    const mismatch = schema.headers.some(function (h, i) {
      return actual[i] !== h;
    });
    if (mismatch) headerIssues.push({ sheet: schema.name, expected: schema.headers, actual: actual });
  });

  const settingsSheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (settingsSheet && settingsSheet.getLastRow() >= 2) {
    const keys = {};
    settingsSheet
      .getRange(2, 1, settingsSheet.getLastRow() - 1, 1)
      .getValues()
      .forEach(function (r) {
        const k = String(r[0] || '').trim();
        if (k) keys[k] = true;
      });
    STANDARD_SETTINGS_SCHEMA.defaultRows.forEach(function (r) {
      if (!keys[r[0]]) missingSettingsKeys.push(r[0]);
    });
  } else {
    STANDARD_SETTINGS_SCHEMA.defaultRows.forEach(function (r) {
      missingSettingsKeys.push(r[0]);
    });
  }

  return {
    healthy: missingSheets.length === 0 && headerIssues.length === 0 && missingSettingsKeys.length === 0,
    missingSheets: missingSheets,
    headerIssues: headerIssues,
    missingSettingsKeys: missingSettingsKeys,
    checkedAt: new Date().toISOString()
  };
}

/* ============================================================================
 * PART 2: SETTINGS SERVICE (CACHED)
 * ============================================================================ */

function _isDateObject_(val) {
  return val instanceof Date || Object.prototype.toString.call(val) === '[object Date]';
}

function _formatSheetDateSetting_(dateVal) {
  if (!_isDateObject_(dateVal) || isNaN(dateVal.getTime())) return '';
  const tz =
    typeof Session !== 'undefined' && Session && typeof Session.getScriptTimeZone === 'function'
      ? Session.getScriptTimeZone()
      : 'Asia/Bangkok';
  const y = dateVal.getFullYear();
  // Google Sheets parses time-only cells like "08:15" using epoch year 1899/1900
  if (y <= 1900) {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      return Utilities.formatDate(dateVal, tz, 'HH:mm');
    }
    const hh = String(dateVal.getHours()).padStart(2, '0');
    const mm = String(dateVal.getMinutes()).padStart(2, '0');
    return hh + ':' + mm;
  }
  if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
    const hasTime = dateVal.getHours() !== 0 || dateVal.getMinutes() !== 0 || dateVal.getSeconds() !== 0;
    return Utilities.formatDate(dateVal, tz, hasTime ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
  }
  const yyyy = String(y);
  const mo = String(dateVal.getMonth() + 1).padStart(2, '0');
  const dd = String(dateVal.getDate()).padStart(2, '0');
  return yyyy + '-' + mo + '-' + dd;
}

function _parseSettingValue_(raw) {
  if (typeof raw === 'boolean') return raw;
  if (raw === null || raw === undefined) return '';
  if (_isDateObject_(raw)) return _formatSheetDateSetting_(raw);
  const str = String(raw).trim();
  const upper = str.toUpperCase();
  if (upper === 'TRUE') return true;
  if (upper === 'FALSE') return false;
  return str;
}

function _serializeSettingValue_(val) {
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (val === null || val === undefined) return '';
  if (_isDateObject_(val)) return _formatSheetDateSetting_(val);
  return String(val).trim();
}

function _getSafeCache_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      return CacheService.getScriptCache();
    }
  } catch (e) {}
  return null;
}

function clearConfigCache() {
  try {
    const cache = _getSafeCache_();
    if (cache) cache.remove(SETTINGS_CACHE_KEY);
  } catch (e) {}
}

function getAppConfig(forceRefresh) {
  const cache = _getSafeCache_();
  if (!forceRefresh && cache) {
    try {
      const cached = cache.get(SETTINGS_CACHE_KEY);
      if (cached) return JSON.parse(cached);
    } catch (e) {}
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sheet) {
    setupAllSheets();
    sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  }

  const config = {};
  if (sheet && sheet.getLastRow() >= 2) {
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
    rows.forEach(function (r) {
      const k = String(r[0] || '').trim();
      if (k) config[k] = _parseSettingValue_(r[2]);
    });
  }

  if (cache) {
    try {
      cache.put(SETTINGS_CACHE_KEY, JSON.stringify(config), SETTINGS_CACHE_TTL_SEC);
    } catch (e) {}
  }
  return config;
}

function getSettingsRows() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sheet) {
    setupAllSheets();
    sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  }
  if (!sheet || sheet.getLastRow() < 2) return [];

  return sheet
    .getRange(2, 1, sheet.getLastRow() - 1, 4)
    .getValues()
    .filter(function (r) {
      return String(r[0] || '').trim() !== '';
    })
    .map(function (r) {
      return {
        key: String(r[0]).trim(),
        label: String(r[1] || r[0]).trim(),
        value: _serializeSettingValue_(r[2]),
        description: String(r[3] || '').trim()
      };
    });
}

function getPublicConfig(forceRefresh) {
  const config = getAppConfig(forceRefresh);
  const custom = {};
  Object.keys(config).forEach(function (k) {
    if (STANDARD_CONFIG_KEYS.indexOf(k) === -1 && !SENSITIVE_KEY_PATTERN.test(k)) {
      custom[k] = config[k];
    }
  });

  const allowPublic =
    typeof config.ALLOW_PUBLIC === 'boolean'
      ? config.ALLOW_PUBLIC
      : String(config.ALLOW_PUBLIC || 'TRUE').toUpperCase() !== 'FALSE';

  const result = {
    appTitle: String(config.APP_TITLE || 'ระบบเช็คชื่อนักเรียนและสรุปสถิติการมาเรียน'),
    schoolName: String(config.SCHOOL_NAME || 'โรงเรียนตัวอย่างวิทยาคม'),
    logoUrl: String(config.LOGO_URL || ''),
    primaryColor: String(config.PRIMARY_COLOR || '#2563EB'),
    academicYear: String(config.ACADEMIC_YEAR || '2570'),
    semester: String(config.SEMESTER || '1'),
    teacherName: String(config.TEACHER_NAME || 'คุณครูประจำชั้น'),
    footerText: String(config.FOOTER_TEXT || 'KruHub • พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย'),
    allowPublic: allowPublic,
    lateCutoffTime: String(config.LATE_CUTOFF_TIME || '08:15'),
    defaultClassroom: String(config.DEFAULT_CLASSROOM || 'ม.1/1'),
    attendanceAlertThreshold: Number(config.ATTENDANCE_ALERT_THRESHOLD) || 80,
    custom: custom
  };

  Object.keys(custom).forEach(function (k) {
    if (!Object.prototype.hasOwnProperty.call(result, k)) result[k] = custom[k];
  });
  return result;
}

function updateAppConfig(updates) {
  if (!updates || typeof updates !== 'object') {
    throw new Error('ข้อมูลการตั้งค่าไม่ถูกต้อง');
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sheet) {
    setupAllSheets();
    sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  }

  const entries = Array.isArray(updates)
    ? updates.filter(function (i) {
        return i && i.key;
      })
    : Object.keys(updates).map(function (k) {
        return { key: k, value: updates[k] };
      });

  const keyToRow = {};
  if (sheet.getLastRow() >= 2) {
    sheet
      .getRange(2, 1, sheet.getLastRow() - 1, 1)
      .getValues()
      .forEach(function (r, idx) {
        const k = String(r[0] || '').trim();
        if (k) keyToRow[k] = idx + 2;
      });
  }

  const toAppend = [];
  entries.forEach(function (item) {
    const key = String(item.key).trim();
    if (!key) return;
    const val = _serializeSettingValue_(item.value);
    if (keyToRow[key]) {
      sheet.getRange(keyToRow[key], 3, 1, 1).setValue(val);
    } else {
      toAppend.push([key, item.label || key, val, item.description || '']);
      keyToRow[key] = sheet.getLastRow() + toAppend.length;
    }
  });

  if (toAppend.length > 0) {
    const startRow = Math.max(sheet.getLastRow() + 1, 2);
    sheet.getRange(startRow, 1, toAppend.length, 4).setValues(toAppend);
  }

  clearConfigCache();
  return getAppConfig(true);
}

/* ============================================================================
 * PART 3: HELPERS & WEB APP ENTRYPOINT
 * ============================================================================ */

function _formatDateISO_(dateVal) {
  if (!dateVal) {
    const now = new Date();
    const tzOffsetMs = 7 * 60 * 60 * 1000; // Asia/Bangkok UTC+7
    const bkk = new Date(now.getTime() + tzOffsetMs);
    return bkk.toISOString().slice(0, 10);
  }
  if (_isDateObject_(dateVal) && !isNaN(dateVal.getTime())) {
    if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
      const tz =
        typeof Session !== 'undefined' && Session && typeof Session.getScriptTimeZone === 'function'
          ? Session.getScriptTimeZone()
          : 'Asia/Bangkok';
      return Utilities.formatDate(dateVal, tz, 'yyyy-MM-dd');
    }
    const y = dateVal.getFullYear();
    const m = String(dateVal.getMonth() + 1).padStart(2, '0');
    const d = String(dateVal.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }
  return String(dateVal).trim().slice(0, 10);
}

function _formatTimestampISO_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (_isDateObject_(val) && !isNaN(val.getTime())) {
    return val.toISOString();
  }
  return String(val).trim();
}

function _formatMonthKey_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (_isDateObject_(val) && !isNaN(val.getTime())) {
    return _formatDateISO_(val).slice(0, 7);
  }
  return String(val).trim().slice(0, 7);
}

function _ensureSheetsReady_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (
    !ss.getSheetByName(SETTINGS_SHEET_NAME) ||
    !ss.getSheetByName(STUDENTS_SHEET_NAME) ||
    !ss.getSheetByName(ATTENDANCE_SHEET_NAME) ||
    !ss.getSheetByName(MONTHLY_SUMMARY_SHEET_NAME)
  ) {
    setupAllSheets();
  }
}

function _readStudents_() {
  _ensureSheetsReady_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(STUDENTS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return [];

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues();
  return rows
    .map(function (r, idx) {
      return {
        rowNumber: idx + 2,
        student_id: String(r[0] || '').trim(),
        prefix: String(r[1] || '').trim(),
        full_name: String(r[2] || '').trim(),
        classroom: String(r[3] || '').trim(),
        number: Number(r[4]) || idx + 1,
        parent_phone: String(r[5] || '').trim(),
        status: String(r[6] || 'กำลังศึกษา').trim()
      };
    })
    .filter(function (s) {
      return s.student_id !== '';
    })
    .sort(function (a, b) {
      if (a.classroom !== b.classroom) return a.classroom.localeCompare(b.classroom, 'th');
      return a.number - b.number;
    });
}

function _readAttendanceRecords_() {
  _ensureSheetsReady_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(ATTENDANCE_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return [];

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 9).getValues();
  return rows
    .map(function (r, idx) {
      return {
        rowNumber: idx + 2,
        record_id: String(r[0] || '').trim(),
        date: _formatDateISO_(r[1]),
        classroom: String(r[2] || '').trim(),
        student_id: String(r[3] || '').trim(),
        full_name: String(r[4] || '').trim(),
        status: String(r[5] || '').trim(),
        note: String(r[6] || '').trim(),
        recorded_at: _formatTimestampISO_(r[7]),
        recorded_by: String(r[8] || '').trim()
      };
    })
    .filter(function (rec) {
      return rec.student_id !== '' && rec.date !== '';
    });
}

function doGet(e) {
  const publicConfig = getPublicConfig();
  const template = HtmlService.createTemplateFromFile('Index');
  template.initialConfig = JSON.stringify(publicConfig);
  return template
    .evaluate()
    .setTitle(publicConfig.appTitle || 'ระบบเช็คชื่อนักเรียนและสรุปสถิติการมาเรียน')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ============================================================================
 * PART 4: ATTENDANCE BACKEND API
 * ============================================================================ */

/**
 * ดึงข้อมูลเริ่มต้นทั้งหมดสำหรับเปิดหน้าเว็บแอพ
 */
function apiGetBootstrapData() {
  _ensureSheetsReady_();
  const config = getPublicConfig();
  const settingsList = getSettingsRows();
  const students = _readStudents_();

  const classroomSet = {};
  students.forEach(function (s) {
    if (s.classroom) classroomSet[s.classroom] = true;
  });
  if (config.defaultClassroom) classroomSet[config.defaultClassroom] = true;
  const classrooms = Object.keys(classroomSet).sort(function (a, b) {
    return a.localeCompare(b, 'th');
  });

  const activeClassroom =
    classrooms.indexOf(config.defaultClassroom) !== -1
      ? config.defaultClassroom
      : classrooms[0] || 'ม.1/1';
  const todayDate = _formatDateISO_();
  const todayAttendance = apiGetAttendanceByDate(todayDate, activeClassroom);
  const summary = apiGetSummaryStats({ monthKey: todayDate.slice(0, 7), classroom: '' });

  return {
    ok: true,
    config: config,
    settingsList: settingsList,
    classrooms: classrooms,
    activeClassroom: activeClassroom,
    students: students,
    todayDate: todayDate,
    todayAttendance: todayAttendance,
    summary: summary,
    health: checkDatabaseHealth()
  };
}

/**
 * ดึงรายชื่อนักเรียนพร้อมสถานะการเช็คชื่อของวันที่และห้องเรียนที่เลือก
 * @param {string} date รูปแบบ YYYY-MM-DD
 * @param {string} classroom ชื่อห้องเรียน เช่น "ม.1/1"
 */
function apiGetAttendanceByDate(date, classroom) {
  _ensureSheetsReady_();
  const targetDate = _formatDateISO_(date);
  const targetClass = String(classroom || '').trim();

  const students = _readStudents_().filter(function (s) {
    const classMatch = !targetClass || s.classroom === targetClass;
    const isActive = s.status !== 'ย้ายออก';
    return classMatch && isActive;
  });

  const records = _readAttendanceRecords_().filter(function (r) {
    const dateMatch = r.date === targetDate;
    const classMatch = !targetClass || r.classroom === targetClass;
    return dateMatch && classMatch;
  });

  const recordMap = {};
  records.forEach(function (r) {
    recordMap[r.student_id] = r;
  });

  const items = students.map(function (s) {
    const rec = recordMap[s.student_id];
    const displayName = (s.prefix ? s.prefix : '') + s.full_name;
    return {
      student_id: s.student_id,
      prefix: s.prefix,
      full_name: s.full_name,
      display_name: displayName,
      classroom: s.classroom,
      number: s.number,
      status: rec ? rec.status : '',
      note: rec ? rec.note : '',
      recorded_at: rec ? rec.recorded_at : '',
      isSaved: !!rec
    };
  });

  return {
    ok: true,
    date: targetDate,
    classroom: targetClass,
    hasSavedRecords: records.length > 0,
    items: items
  };
}

/**
 * บันทึกผลการเช็คชื่อแบบกลุ่ม (Upsert: หากเช็ควันเดิมและนักเรียนคนเดิมจะอัปเดตแถวเดิมไม่ซ้ำซ้อน)
 * @param {{ date: string, classroom: string, records: Array<{student_id: string, full_name?: string, status: string, note?: string}>, recordedBy?: string }} payload
 */
function apiSaveAttendanceBatch(payload) {
  _ensureSheetsReady_();
  if (!payload || !Array.isArray(payload.records) || payload.records.length === 0) {
    throw new Error('กรุณาระบุข้อมูลการเช็คชื่ออย่างน้อย 1 รายการ');
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(ATTENDANCE_SHEET_NAME);
  const config = getPublicConfig();

  const targetDate = _formatDateISO_(payload.date);
  const targetClassroom = String(payload.classroom || config.defaultClassroom || 'ม.1/1').trim();
  const recordedBy = String(payload.recordedBy || config.teacherName || 'คุณครูผู้ดูแลระบบ').trim();
  const recordedAt = new Date().toISOString();

  // สร้างแผนที่แถวที่มีอยู่เดิม (key = date|student_id)
  const existingMap = {};
  const existingRecords = _readAttendanceRecords_();
  existingRecords.forEach(function (rec) {
    existingMap[rec.date + '|' + rec.student_id] = rec;
  });

  // แผนที่ชื่อนักเรียนจากชีตรายชื่อ (กรณีไม่ได้ส่ง full_name มา)
  const studentNameMap = {};
  _readStudents_().forEach(function (s) {
    studentNameMap[s.student_id] = (s.prefix || '') + s.full_name;
  });

  const rowsToAppend = [];
  let updatedCount = 0;
  let createdCount = 0;

  payload.records.forEach(function (item) {
    const studentId = String(item.student_id || '').trim();
    const status = String(item.status || '').trim();
    if (!studentId || !status) return;
    if (ATTENDANCE_STATUSES.indexOf(status) === -1) {
      throw new Error('สถานะการเช็คชื่อไม่ถูกต้อง: ' + status);
    }

    const fullName = String(item.full_name || studentNameMap[studentId] || studentId).trim();
    const note = String(item.note || '').trim();
    const key = targetDate + '|' + studentId;
    const existing = existingMap[key];

    if (existing) {
      const updatedRow = [
        existing.record_id || 'ATT-' + targetDate.replace(/-/g, '') + '-' + studentId,
        targetDate,
        targetClassroom,
        studentId,
        fullName,
        status,
        note,
        recordedAt,
        recordedBy
      ];
      sheet.getRange(existing.rowNumber, 1, 1, 9).setValues([updatedRow]);
      updatedCount++;
    } else {
      const recordId = 'ATT-' + targetDate.replace(/-/g, '') + '-' + studentId;
      rowsToAppend.push([
        recordId,
        targetDate,
        targetClassroom,
        studentId,
        fullName,
        status,
        note,
        recordedAt,
        recordedBy
      ]);
      createdCount++;
    }
  });

  if (rowsToAppend.length > 0) {
    const startRow = Math.max(sheet.getLastRow() + 1, 2);
    sheet.getRange(startRow, 1, rowsToAppend.length, 9).setValues(rowsToAppend);
  }

  const monthKey = targetDate.slice(0, 7);
  apiRecalculateMonthlySummary(monthKey);

  return {
    ok: true,
    date: targetDate,
    classroom: targetClassroom,
    savedCount: createdCount + updatedCount,
    createdCount: createdCount,
    updatedCount: updatedCount,
    attendance: apiGetAttendanceByDate(targetDate, targetClassroom),
    summary: apiGetSummaryStats({ monthKey: monthKey, classroom: '' })
  };
}

/**
 * เพิ่มรายชื่อนักเรียนใหม่ลงในชีต "รายชื่อนักเรียน"
 */
function apiAddStudent(student) {
  _ensureSheetsReady_();
  if (!student || !student.student_id || !student.full_name) {
    throw new Error('กรุณากรอกรหัสนักเรียนและชื่อ-นามสกุลให้ครบถ้วน');
  }

  const studentId = String(student.student_id).trim();
  const prefix = String(student.prefix || 'ด.ช.').trim();
  const fullName = String(student.full_name).trim();
  const classroom = String(student.classroom || getPublicConfig().defaultClassroom || 'ม.1/1').trim();
  const parentPhone = String(student.parent_phone || '').trim();
  const status = String(student.status || 'กำลังศึกษา').trim();

  const existing = _readStudents_();
  const dup = existing.find(function (s) {
    return s.student_id === studentId;
  });
  if (dup) {
    throw new Error('พบรหัสนักเรียน "' + studentId + '" ซ้ำในระบบแล้ว');
  }

  const sameClass = existing.filter(function (s) {
    return s.classroom === classroom;
  });
  const nextNumber =
    Number(student.number) > 0
      ? Number(student.number)
      : sameClass.reduce(function (max, s) {
          return Math.max(max, Number(s.number) || 0);
        }, 0) + 1;

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(STUDENTS_SHEET_NAME);
  const nextRow = Math.max(sheet.getLastRow() + 1, 2);
  sheet
    .getRange(nextRow, 1, 1, 7)
    .setValues([[studentId, prefix, fullName, classroom, nextNumber, parentPhone, status]]);

  const updatedList = _readStudents_();
  return {
    ok: true,
    student: {
      student_id: studentId,
      prefix: prefix,
      full_name: fullName,
      classroom: classroom,
      number: nextNumber,
      parent_phone: parentPhone,
      status: status
    },
    students: updatedList
  };
}

/**
 * ลบรายชื่อนักเรียนออกจากชีต "รายชื่อนักเรียน" ตาม student_id
 */
function apiDeleteStudent(studentId) {
  _ensureSheetsReady_();
  const targetId = String(studentId || '').trim();
  if (!targetId) throw new Error('กรุณาระบุรหัสนักเรียนที่ต้องการลบ');

  const students = _readStudents_();
  const match = students.find(function (s) {
    return s.student_id === targetId;
  });
  if (!match) {
    throw new Error('ไม่พบรหัสนักเรียน "' + targetId + '" ในระบบ');
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(STUDENTS_SHEET_NAME);
  sheet.deleteRow(match.rowNumber);

  return {
    ok: true,
    deletedStudentId: targetId,
    students: _readStudents_()
  };
}

/**
 * คำนวณสถิติการมาเรียนและรายชื่อนักเรียนกลุ่มเสี่ยง
 * @param {{ monthKey?: string, classroom?: string }=} options
 */
function apiGetSummaryStats(options) {
  _ensureSheetsReady_();
  const opts = options || {};
  const monthKey = String(opts.monthKey || '').trim(); // เช่น "2027-01" หรือ "" (ทั้งหมด)
  const classroomFilter = String(opts.classroom || '').trim();

  const config = getPublicConfig();
  const alertThreshold = Number(config.attendanceAlertThreshold) || 80;

  const students = _readStudents_().filter(function (s) {
    const classOk = !classroomFilter || s.classroom === classroomFilter;
    return classOk && s.status !== 'ย้ายออก';
  });

  const allRecords = _readAttendanceRecords_();
  const filteredRecords = allRecords.filter(function (r) {
    const monthOk = !monthKey || r.date.indexOf(monthKey) === 0;
    const classOk = !classroomFilter || r.classroom === classroomFilter;
    return monthOk && classOk;
  });

  let presentCount = 0;
  let lateCount = 0;
  let leaveCount = 0;
  let absentCount = 0;

  const dailyMap = {};
  const studentMap = {};

  students.forEach(function (s) {
    studentMap[s.student_id] = {
      student_id: s.student_id,
      number: s.number,
      prefix: s.prefix,
      full_name: s.full_name,
      display_name: (s.prefix || '') + s.full_name,
      classroom: s.classroom,
      present_days: 0,
      late_days: 0,
      leave_days: 0,
      absent_days: 0,
      total_days: 0,
      attendance_rate: 100,
      isAtRisk: false
    };
  });

  filteredRecords.forEach(function (rec) {
    if (!dailyMap[rec.date]) {
      dailyMap[rec.date] = { date: rec.date, present: 0, late: 0, leave: 0, absent: 0, total: 0, rate: 0 };
    }
    const dayBucket = dailyMap[rec.date];
    dayBucket.total++;

    if (!studentMap[rec.student_id]) {
      studentMap[rec.student_id] = {
        student_id: rec.student_id,
        number: 999,
        prefix: '',
        full_name: rec.full_name,
        display_name: rec.full_name,
        classroom: rec.classroom,
        present_days: 0,
        late_days: 0,
        leave_days: 0,
        absent_days: 0,
        total_days: 0,
        attendance_rate: 100,
        isAtRisk: false
      };
    }
    const stBucket = studentMap[rec.student_id];
    stBucket.total_days++;

    if (rec.status === 'มาเรียน') {
      presentCount++;
      dayBucket.present++;
      stBucket.present_days++;
    } else if (rec.status === 'มาสาย') {
      lateCount++;
      dayBucket.late++;
      stBucket.late_days++;
    } else if (rec.status === 'ลาป่วย' || rec.status === 'ลากิจ') {
      leaveCount++;
      dayBucket.leave++;
      stBucket.leave_days++;
    } else if (rec.status === 'ขาดเรียน') {
      absentCount++;
      dayBucket.absent++;
      stBucket.absent_days++;
    }
  });

  const dailyStats = Object.keys(dailyMap)
    .sort()
    .map(function (d) {
      const b = dailyMap[d];
      const attended = b.present + b.late;
      b.rate = b.total > 0 ? Math.round((attended / b.total) * 1000) / 10 : 0;
      return b;
    });

  const studentStats = Object.keys(studentMap)
    .map(function (id) {
      const st = studentMap[id];
      if (st.total_days > 0) {
        const attended = st.present_days + st.late_days;
        st.attendance_rate = Math.round((attended / st.total_days) * 1000) / 10;
        st.isAtRisk = st.attendance_rate < alertThreshold;
      } else {
        st.attendance_rate = null;
        st.isAtRisk = false;
      }
      return st;
    })
    .sort(function (a, b) {
      if (a.classroom !== b.classroom) return a.classroom.localeCompare(b.classroom, 'th');
      return a.number - b.number;
    });

  const atRiskStudents = studentStats.filter(function (s) {
    return s.isAtRisk;
  });

  const totalRecords = filteredRecords.length;
  const overallAttendanceRate =
    totalRecords > 0
      ? Math.round(((presentCount + lateCount) / totalRecords) * 1000) / 10
      : 0;

  // รวบรวมเดือนที่มีบันทึกทั้งหมดเพื่อใช้ในตัวกรองหน้าเว็บ
  const monthSet = {};
  allRecords.forEach(function (r) {
    if (r.date.length >= 7) monthSet[r.date.slice(0, 7)] = true;
  });
  monthSet[_formatDateISO_().slice(0, 7)] = true;
  const availableMonths = Object.keys(monthSet).sort().reverse();

  return {
    ok: true,
    monthKey: monthKey,
    classroom: classroomFilter,
    alertThreshold: alertThreshold,
    totalStudents: students.length,
    totalDays: dailyStats.length,
    totalRecords: totalRecords,
    presentCount: presentCount,
    lateCount: lateCount,
    leaveCount: leaveCount,
    absentCount: absentCount,
    overallAttendanceRate: overallAttendanceRate,
    atRiskCount: atRiskStudents.length,
    atRiskStudents: atRiskStudents,
    dailyStats: dailyStats,
    studentStats: studentStats,
    availableMonths: availableMonths
  };
}

/**
 * คำนวณและอัปเดตชีต "สรุปรายเดือน" จากข้อมูลใน "บันทึกเช็คชื่อ"
 * @param {string=} targetMonthKey รูปแบบ YYYY-MM (หากไม่ระบุจะคำนวณทุกเดือนที่มีบันทึก)
 */
function apiRecalculateMonthlySummary(targetMonthKey) {
  _ensureSheetsReady_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const summarySheet = ss.getSheetByName(MONTHLY_SUMMARY_SHEET_NAME);
  const allRecords = _readAttendanceRecords_();

  const monthFilter = typeof targetMonthKey === 'string' ? targetMonthKey.trim() : '';

  // รวมสถิติตาม month_key|classroom|student_id
  const aggMap = {};
  allRecords.forEach(function (rec) {
    const mKey = rec.date.slice(0, 7);
    if (monthFilter && mKey !== monthFilter) return;
    const key = mKey + '|' + rec.classroom + '|' + rec.student_id;
    if (!aggMap[key]) {
      aggMap[key] = {
        month_key: mKey,
        classroom: rec.classroom,
        student_id: rec.student_id,
        full_name: rec.full_name,
        present_days: 0,
        late_days: 0,
        leave_days: 0,
        absent_days: 0,
        total_days: 0
      };
    }
    const bucket = aggMap[key];
    bucket.total_days++;
    if (rec.status === 'มาเรียน') bucket.present_days++;
    else if (rec.status === 'มาสาย') bucket.late_days++;
    else if (rec.status === 'ลาป่วย' || rec.status === 'ลากิจ') bucket.leave_days++;
    else if (rec.status === 'ขาดเรียน') bucket.absent_days++;
  });

  // เก็บแถวเดิมของเดือนอื่นไว้กรณีคำนวณเฉพาะเดือนเดียว
  const preservedRows = [];
  if (monthFilter && summarySheet.getLastRow() >= 2) {
    const existing = summarySheet.getRange(2, 1, summarySheet.getLastRow() - 1, 9).getValues();
    existing.forEach(function (r) {
      const existingMonthKey = _formatMonthKey_(r[0]);
      if (existingMonthKey !== monthFilter && existingMonthKey !== '') {
        const normalizedRow = r.slice();
        normalizedRow[0] = existingMonthKey;
        preservedRows.push(normalizedRow);
      }
    });
  }

  const newRows = Object.keys(aggMap)
    .sort()
    .map(function (k) {
      const b = aggMap[k];
      const rate =
        b.total_days > 0 ? Math.round(((b.present_days + b.late_days) / b.total_days) * 1000) / 10 : 0;
      return [
        b.month_key,
        b.classroom,
        b.student_id,
        b.full_name,
        b.present_days,
        b.late_days,
        b.leave_days,
        b.absent_days,
        rate
      ];
    });

  const finalRows = preservedRows.concat(newRows);

  // ล้างข้อมูลเดิมตั้งแต่แถว 2 แล้วเขียนผลสรุปล่าสุด
  if (summarySheet.getLastRow() >= 2) {
    summarySheet.getRange(2, 1, summarySheet.getLastRow() - 1, 9).clearContent();
  }
  if (finalRows.length > 0) {
    summarySheet.getRange(2, 1, finalRows.length, 9).setValues(finalRows);
  }

  return {
    ok: true,
    monthKey: monthFilter || 'ALL',
    rowsWritten: finalRows.length
  };
}

/**
 * อัปเดตการตั้งค่าจากหน้าเว็บแอพ
 */
function apiUpdateSettings(updates) {
  updateAppConfig(updates);
  return {
    ok: true,
    config: getPublicConfig(true),
    settingsList: getSettingsRows()
  };
}

/**
 * รันระบบสร้างชีตอัตโนมัติจากหน้าเว็บแอพ
 */
function apiRunSetup() {
  const setup = setupAllSheets();
  return {
    ok: true,
    setup: setup,
    bootstrap: apiGetBootstrapData()
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SETTINGS_SHEET_NAME: SETTINGS_SHEET_NAME,
    STUDENTS_SHEET_NAME: STUDENTS_SHEET_NAME,
    ATTENDANCE_SHEET_NAME: ATTENDANCE_SHEET_NAME,
    MONTHLY_SUMMARY_SHEET_NAME: MONTHLY_SUMMARY_SHEET_NAME,
    STANDARD_SETTINGS_SCHEMA: STANDARD_SETTINGS_SCHEMA,
    APP_SPECIFIC_SCHEMAS: APP_SPECIFIC_SCHEMAS,
    onOpen: onOpen,
    setupAllSheets: setupAllSheets,
    syncMissingSettings: syncMissingSettings,
    checkDatabaseHealth: checkDatabaseHealth,
    getAppConfig: getAppConfig,
    getPublicConfig: getPublicConfig,
    getSettingsRows: getSettingsRows,
    updateAppConfig: updateAppConfig,
    clearConfigCache: clearConfigCache,
    doGet: doGet,
    apiGetBootstrapData: apiGetBootstrapData,
    apiGetAttendanceByDate: apiGetAttendanceByDate,
    apiSaveAttendanceBatch: apiSaveAttendanceBatch,
    apiAddStudent: apiAddStudent,
    apiDeleteStudent: apiDeleteStudent,
    apiGetSummaryStats: apiGetSummaryStats,
    apiRecalculateMonthlySummary: apiRecalculateMonthlySummary,
    apiUpdateSettings: apiUpdateSettings,
    apiRunSetup: apiRunSetup
  };
}
