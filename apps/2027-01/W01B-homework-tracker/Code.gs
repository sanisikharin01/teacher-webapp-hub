/**
 * ============================================================================
 * Code.gs — ระบบส่งงานออนไลน์และตรวจให้คะแนนเก็บ (APP-2027-02 • W01B)
 * โครงการ: KruHub — คลังเว็บแอพแจกครูฟรี
 * พัฒนาโดย: ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ (แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย)
 * ============================================================================
 * ไฟล์นี้รวมระบบ Core Auto-Setup + SettingsService + Homework & Grading API ครบในไฟล์เดียว
 */

const SETTINGS_SHEET_NAME = 'ตั้งค่า';
const STUDENTS_SHEET_NAME = 'รายชื่อนักเรียน';
const ASSIGNMENTS_SHEET_NAME = 'รายการชิ้นงาน';
const SUBMISSIONS_SHEET_NAME = 'บันทึกการส่งงานและคะแนน';

const SETTINGS_CACHE_KEY = 'W01B_HOMEWORK_CONFIG_V1';
const SETTINGS_CACHE_TTL_SEC = 300;

const SUBMISSION_STATUSES = ['ส่งแล้ว', 'ส่งช้า', 'ยังไม่ส่ง', 'ต้องแก้ไข'];
const ASSIGNMENT_STATUSES = ['เปิดรับส่ง', 'ปิดรับส่ง', 'ร่าง'];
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

const DEFAULT_FOOTER_TEXT =
  'KruHub • พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย';

/**
 * โครงสร้างชีต "ตั้งค่า" มาตรฐาน + คีย์เฉพาะระบบส่งงานและคะแนนเก็บ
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
    ALLOW_PUBLIC: ['TRUE', 'FALSE'],
    ALLOW_LATE_SUBMISSION: ['TRUE', 'FALSE']
  },
  defaultRows: [
    ['APP_TITLE', 'ชื่อเว็บแอพ', 'ระบบส่งงานออนไลน์และตรวจให้คะแนนเก็บ', 'ชื่อเว็บแอพที่แสดงบนแถบหัวเว็บ แท็บเบราว์เซอร์ และหัวเอกสารรายงาน'],
    ['SCHOOL_NAME', 'ชื่อโรงเรียน/สถานศึกษา', 'โรงเรียนตัวอย่างวิทยาคม', 'ชื่อโรงเรียนหรือสถานศึกษาที่แสดงในหน้าหลักและหัวรายงานพิมพ์'],
    ['LOGO_URL', 'ลิงก์รูปภาพโลโก้โรงเรียน', '', 'URL รูปโลโก้โรงเรียน (รองรับ PNG/JPG หรือลิงก์รูปภาพสาธารณะ หากเว้นว่างจะใช้ไอคอนเริ่มต้น)'],
    ['PRIMARY_COLOR', 'สีหลักของธีม (Hex)', '#0F766E', 'รหัสสีหลักแบบ Hex สำหรับปุ่ม แถบหัวเว็บ และไฮไลต์สำคัญ เช่น #0F766E หรือ #2563EB'],
    ['ACADEMIC_YEAR', 'ปีการศึกษา', '2570', 'ปีการศึกษาปัจจุบันในรูปแบบ พ.ศ. 4 หลัก เช่น 2570'],
    ['SEMESTER', 'ภาคเรียน', '1', 'ภาคเรียนปัจจุบันที่ใช้บันทึกข้อมูลและสรุปรายงาน (1, 2 หรือ ฤดูร้อน)'],
    ['TEACHER_NAME', 'ชื่อครูผู้รับผิดชอบ', 'คุณครูประจำวิชาวิทยาการคำนวณ', 'ชื่อ-นามสกุลครูผู้สอน สำหรับแสดงท้ายรายงานและหัวตารางคะแนนเก็บ'],
    ['FOOTER_TEXT', 'ข้อความส่วนท้ายเว็บ', DEFAULT_FOOTER_TEXT, 'ข้อความลิขสิทธิ์หรือข้อมูลติดต่อที่แสดงบริเวณด้านล่างของทุกหน้าเว็บแอพ'],
    ['ALLOW_PUBLIC', 'เปิดใช้งานแบบสาธารณะ', 'TRUE', 'กำหนดการเปิดใช้งานหน้าเว็บแอพ (TRUE = เปิดให้เข้าถึงได้, FALSE = ปิดชั่วคราว)'],
    ['SUBJECT_NAME', 'ชื่อรายวิชา', 'วิทยาการคำนวณ ม.1', 'ชื่อรายวิชาที่แสดงบนหัวเว็บแอพและเอกสารสรุปคะแนนเก็บ'],
    ['MAX_TOTAL_SCORE', 'คะแนนเก็บรวมสูงสุด', '100', 'คะแนนเก็บเต็มรวมตลอดภาคเรียนสำหรับคำนวณสัดส่วนและเป้าหมายคะแนน'],
    ['ALLOW_LATE_SUBMISSION', 'อนุญาตให้ส่งงานล่าช้า', 'TRUE', 'TRUE = รองรับการบันทึกสถานะส่งช้าและให้คะแนน, FALSE = แจ้งเตือนเมื่อเลยกำหนดส่ง']
  ]
};

/**
 * โครงสร้างชีตข้อมูลเฉพาะระบบส่งงานออนไลน์และตรวจให้คะแนนเก็บ (3 ชีตข้อมูล)
 */
const APP_SPECIFIC_SCHEMAS = [
  {
    name: STUDENTS_SHEET_NAME,
    headerBg: '#1E3A8A',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['student_id', 'prefix', 'full_name', 'classroom', 'number', 'status'],
    columnWidths: [120, 90, 220, 110, 80, 120],
    validations: [{ column: 6, values: STUDENT_STATUSES }],
    sampleRows: [
      ['67001', 'ด.ช.', 'ธนกฤต ใจดี', 'ม.1/1', 1, 'กำลังศึกษา'],
      ['67002', 'ด.ช.', 'ปวริศร์ รักเรียน', 'ม.1/1', 2, 'กำลังศึกษา'],
      ['67003', 'ด.ช.', 'ภูมิพัฒน์ สุขสันต์', 'ม.1/1', 3, 'กำลังศึกษา'],
      ['67004', 'ด.ญ.', 'ณัฐธิดา ศรีสวัสดิ์', 'ม.1/1', 4, 'กำลังศึกษา'],
      ['67005', 'ด.ญ.', 'พิมพ์ชนก มั่นคง', 'ม.1/1', 5, 'กำลังศึกษา'],
      ['67006', 'ด.ญ.', 'อริสรา แก้วใส', 'ม.1/1', 6, 'กำลังศึกษา']
    ]
  },
  {
    name: ASSIGNMENTS_SHEET_NAME,
    headerBg: '#0F766E',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['assignment_id', 'title', 'classroom', 'due_date', 'max_score', 'category', 'status', 'description'],
    columnWidths: [120, 240, 100, 115, 100, 140, 120, 300],
    validations: [{ column: 7, values: ASSIGNMENT_STATUSES }],
    sampleRows: [
      ['HW01', 'ใบงานที่ 1 ผังงานอัลกอริทึมเบื้องต้น', 'ม.1/1', '2027-01-12', 10, 'ใบงาน', 'เปิดรับส่ง', 'วาดผังงาน Flowchart แสดงลำดับขั้นตอนการแก้ปัญหาในชีวิตประจำวัน 1 สถานการณ์'],
      ['HW02', 'แบบฝึกหัดการเขียนโค้ด Python พื้นฐาน', 'ม.1/1', '2027-01-19', 20, 'ปฏิบัติ', 'เปิดรับส่ง', 'เขียนโปรแกรมรับค่าตัวเลขและคำนวณเกรดอย่างง่าย พร้อมแนบลิงก์ Colab หรือภาพผลลัพธ์'],
      ['HW03', 'โครงงานย่อย: ออกแบบสื่ออินโฟกราฟิกปลอดภัยไซเบอร์', 'ม.1/1', '2027-01-28', 20, 'ชิ้นงาน/โครงงาน', 'เปิดรับส่ง', 'ออกแบบอินโฟกราฟิก 1 หน้า เกี่ยวกับการป้องกันภัยคุกคามออนไลน์และมารยาทดิจิทัล']
    ]
  },
  {
    name: SUBMISSIONS_SHEET_NAME,
    headerBg: '#3730A3',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['submission_id', 'assignment_id', 'student_id', 'full_name', 'classroom', 'status', 'score', 'work_link', 'feedback', 'updated_at'],
    columnWidths: [170, 120, 110, 200, 100, 115, 90, 220, 220, 175],
    validations: [{ column: 6, values: SUBMISSION_STATUSES }],
    sampleRows: [
      ['SUB-HW01-67001', 'HW01', '67001', 'ด.ช.ธนกฤต ใจดี', 'ม.1/1', 'ส่งแล้ว', 9, 'https://drive.google.com/file/d/sample-hw01-1', 'เขียนผังงานชัดเจน สัญลักษณ์ถูกต้อง', '2027-01-10T09:15:00Z'],
      ['SUB-HW01-67002', 'HW01', '67002', 'ด.ช.ปวริศร์ รักเรียน', 'ม.1/1', 'ส่งแล้ว', 10, 'https://drive.google.com/file/d/sample-hw01-2', 'ยอดเยี่ยม ครบถ้วนทุกเงื่อนไข', '2027-01-10T09:20:00Z'],
      ['SUB-HW01-67003', 'HW01', '67003', 'ด.ช.ภูมิพัฒน์ สุขสันต์', 'ม.1/1', 'ยังไม่ส่ง', 0, '', 'แจ้งติดตามส่งงานในคาบถัดไป', '2027-01-12T16:00:00Z'],
      ['SUB-HW01-67004', 'HW01', '67004', 'ด.ญ.ณัฐธิดา ศรีสวัสดิ์', 'ม.1/1', 'ส่งแล้ว', 9.5, 'https://drive.google.com/file/d/sample-hw01-4', 'จัดรูปแบบสวยงาม อ่านง่าย', '2027-01-10T10:05:00Z'],
      ['SUB-HW01-67005', 'HW01', '67005', 'ด.ญ.พิมพ์ชนก มั่นคง', 'ม.1/1', 'ส่งช้า', 8, 'https://drive.google.com/file/d/sample-hw01-5', 'ส่งหลังกำหนด 1 วัน เนื้อหาครบดี', '2027-01-13T08:40:00Z'],
      ['SUB-HW01-67006', 'HW01', '67006', 'ด.ญ.อริสรา แก้วใส', 'ม.1/1', 'ต้องแก้ไข', 6, 'https://drive.google.com/file/d/sample-hw01-6', 'เพิ่มลูกศรทิศทางการตัดสินใจ (Decision)', '2027-01-11T14:30:00Z']
    ]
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
        'ตั้งค่าระบบส่งงานและคะแนนเก็บสำเร็จ',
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
 * PART 2: SETTINGS SERVICE (CACHED & DATE-SAFE FOR GAS SERIALIZATION)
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

function _safeString_(val) {
  if (val === null || val === undefined) return '';
  if (_isDateObject_(val)) return _formatSheetDateSetting_(val);
  return String(val).trim();
}

function _formatDateISO_(dateVal) {
  if (!dateVal) {
    const now = new Date();
    const bkk = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    return bkk.toISOString().slice(0, 10);
  }
  if (_isDateObject_(dateVal)) {
    if (isNaN(dateVal.getTime())) return '';
    const y = dateVal.getFullYear();
    const m = String(dateVal.getMonth() + 1).padStart(2, '0');
    const d = String(dateVal.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }
  return String(dateVal).trim().slice(0, 10);
}

function _formatTimestampISO_(val) {
  if (!val) return '';
  if (_isDateObject_(val)) {
    return isNaN(val.getTime()) ? '' : val.toISOString();
  }
  return String(val).trim();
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
      const k = _safeString_(r[0]);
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
      return _safeString_(r[0]) !== '';
    })
    .map(function (r) {
      return {
        key: _safeString_(r[0]),
        label: _safeString_(r[1] || r[0]),
        value: _serializeSettingValue_(r[2]),
        description: _safeString_(r[3])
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

  const allowLate =
    typeof config.ALLOW_LATE_SUBMISSION === 'boolean'
      ? config.ALLOW_LATE_SUBMISSION
      : String(config.ALLOW_LATE_SUBMISSION || 'TRUE').toUpperCase() !== 'FALSE';

  const result = {
    appTitle: String(config.APP_TITLE || 'ระบบส่งงานออนไลน์และตรวจให้คะแนนเก็บ'),
    schoolName: String(config.SCHOOL_NAME || 'โรงเรียนตัวอย่างวิทยาคม'),
    logoUrl: String(config.LOGO_URL || ''),
    primaryColor: String(config.PRIMARY_COLOR || '#0F766E'),
    academicYear: String(config.ACADEMIC_YEAR || '2570'),
    semester: String(config.SEMESTER || '1'),
    teacherName: String(config.TEACHER_NAME || 'คุณครูประจำวิชาวิทยาการคำนวณ'),
    footerText: String(config.FOOTER_TEXT || DEFAULT_FOOTER_TEXT),
    allowPublic: allowPublic,
    subjectName: String(config.SUBJECT_NAME || 'วิทยาการคำนวณ ม.1'),
    maxTotalScore: Number(config.MAX_TOTAL_SCORE) || 100,
    allowLateSubmission: allowLate,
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
        const k = _safeString_(r[0]);
        if (k) keyToRow[k] = idx + 2;
      });
  }

  const toAppend = [];
  entries.forEach(function (item) {
    const key = _safeString_(item.key);
    if (!key) return;
    const val = _serializeSettingValue_(item.value);
    if (keyToRow[key]) {
      sheet.getRange(keyToRow[key], 3, 1, 1).setValue(val);
    } else {
      toAppend.push([key, _safeString_(item.label || key), val, _safeString_(item.description || '')]);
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
 * PART 3: DATA READERS & WEB APP ENTRYPOINT
 * ============================================================================ */

function _ensureSheetsReady_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (
    !ss.getSheetByName(SETTINGS_SHEET_NAME) ||
    !ss.getSheetByName(STUDENTS_SHEET_NAME) ||
    !ss.getSheetByName(ASSIGNMENTS_SHEET_NAME) ||
    !ss.getSheetByName(SUBMISSIONS_SHEET_NAME)
  ) {
    setupAllSheets();
  }
}

function _readStudents_() {
  _ensureSheetsReady_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(STUDENTS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return [];

  return sheet
    .getRange(2, 1, sheet.getLastRow() - 1, 6)
    .getValues()
    .map(function (r, idx) {
      return {
        rowNumber: idx + 2,
        student_id: _safeString_(r[0]),
        prefix: _safeString_(r[1]),
        full_name: _safeString_(r[2]),
        classroom: _safeString_(r[3]),
        number: Number(r[4]) || idx + 1,
        status: _safeString_(r[5] || 'กำลังศึกษา')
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

function _readAssignments_() {
  _ensureSheetsReady_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(ASSIGNMENTS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return [];

  return sheet
    .getRange(2, 1, sheet.getLastRow() - 1, 8)
    .getValues()
    .map(function (r, idx) {
      return {
        rowNumber: idx + 2,
        assignment_id: _safeString_(r[0]),
        title: _safeString_(r[1]),
        classroom: _safeString_(r[2]),
        due_date: _formatDateISO_(r[3]),
        max_score: Number(r[4]) || 10,
        category: _safeString_(r[5] || 'ใบงาน'),
        status: _safeString_(r[6] || 'เปิดรับส่ง'),
        description: _safeString_(r[7])
      };
    })
    .filter(function (a) {
      return a.assignment_id !== '';
    });
}

function _readSubmissions_() {
  _ensureSheetsReady_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SUBMISSIONS_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return [];

  return sheet
    .getRange(2, 1, sheet.getLastRow() - 1, 10)
    .getValues()
    .map(function (r, idx) {
      const rawScore = r[6];
      const numScore = rawScore === '' || rawScore === null || rawScore === undefined ? 0 : Number(rawScore);
      return {
        rowNumber: idx + 2,
        submission_id: _safeString_(r[0]),
        assignment_id: _safeString_(r[1]),
        student_id: _safeString_(r[2]),
        full_name: _safeString_(r[3]),
        classroom: _safeString_(r[4]),
        status: _safeString_(r[5] || 'ยังไม่ส่ง'),
        score: isNaN(numScore) ? 0 : numScore,
        work_link: _safeString_(r[7]),
        feedback: _safeString_(r[8]),
        updated_at: _formatTimestampISO_(r[9])
      };
    })
    .filter(function (sub) {
      return sub.assignment_id !== '' && sub.student_id !== '';
    });
}

function doGet(e) {
  const publicConfig = getPublicConfig();
  const template = HtmlService.createTemplateFromFile('Index');
  template.initialConfig = JSON.stringify(publicConfig);
  return template
    .evaluate()
    .setTitle(publicConfig.appTitle || 'ระบบส่งงานออนไลน์และตรวจให้คะแนนเก็บ')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ============================================================================
 * PART 4: HOMEWORK & GRADING BACKEND API
 * ============================================================================ */

/**
 * ดึงข้อมูลเริ่มต้นทั้งหมดสำหรับเปิดหน้าเว็บแอพ
 */
function apiGetBootstrapData() {
  _ensureSheetsReady_();
  const config = getPublicConfig();
  const settingsList = getSettingsRows();
  const students = _readStudents_();
  const assignments = _readAssignments_();

  const classroomSet = {};
  students.forEach(function (s) {
    if (s.classroom) classroomSet[s.classroom] = true;
  });
  assignments.forEach(function (a) {
    if (a.classroom) classroomSet[a.classroom] = true;
  });
  if (Object.keys(classroomSet).length === 0) classroomSet['ม.1/1'] = true;

  const classrooms = Object.keys(classroomSet).sort(function (a, b) {
    return a.localeCompare(b, 'th');
  });

  const activeClassroom = classrooms[0] || 'ม.1/1';
  const activeAssignmentId = assignments.length > 0 ? assignments[0].assignment_id : '';
  const gradingData = activeAssignmentId
    ? apiGetScoresByAssignment(activeAssignmentId, activeClassroom)
    : { ok: true, assignment: null, classroom: activeClassroom, items: [] };
  const scoreboard = apiGetScoreboard(activeClassroom);

  return {
    ok: true,
    config: config,
    settingsList: settingsList,
    classrooms: classrooms,
    activeClassroom: activeClassroom,
    activeAssignmentId: activeAssignmentId,
    students: students,
    assignments: assignments,
    gradingData: gradingData,
    scoreboard: scoreboard,
    health: checkDatabaseHealth(),
    serverTime: new Date().toISOString()
  };
}

/**
 * ดึงรายชื่อนักเรียนพร้อมสถานะการส่งงานและคะแนนของชิ้นงานที่เลือก
 * @param {string} assignmentId
 * @param {string=} classroom
 */
function apiGetScoresByAssignment(assignmentId, classroom) {
  _ensureSheetsReady_();
  const targetAid = _safeString_(assignmentId);
  const assignments = _readAssignments_();
  const assignment = assignments.find(function (a) {
    return a.assignment_id === targetAid;
  }) || null;

  const targetClass = _safeString_(classroom || (assignment ? assignment.classroom : ''));
  const students = _readStudents_().filter(function (s) {
    const classOk = !targetClass || s.classroom === targetClass;
    return classOk && s.status !== 'ย้ายออก';
  });

  const submissions = _readSubmissions_().filter(function (sub) {
    return sub.assignment_id === targetAid && (!targetClass || sub.classroom === targetClass);
  });

  const subMap = {};
  submissions.forEach(function (sub) {
    subMap[sub.student_id] = sub;
  });

  const items = students.map(function (s) {
    const sub = subMap[s.student_id];
    const displayName = (s.prefix || '') + s.full_name;
    return {
      student_id: s.student_id,
      prefix: s.prefix,
      full_name: s.full_name,
      display_name: displayName,
      classroom: s.classroom,
      number: s.number,
      status: sub ? sub.status : 'ยังไม่ส่ง',
      score: sub ? sub.score : 0,
      work_link: sub ? sub.work_link : '',
      feedback: sub ? sub.feedback : '',
      updated_at: sub ? sub.updated_at : '',
      isSaved: !!sub
    };
  });

  return {
    ok: true,
    assignment: assignment,
    assignmentId: targetAid,
    classroom: targetClass,
    items: items
  };
}

/**
 * บันทึกสถานะการส่งงานและคะแนนเก็บแบบกลุ่ม (Upsert ต่อ assignment_id + student_id)
 * ตรวจสอบช่วงคะแนน 0 <= score <= max_score อัตโนมัติ
 * @param {{ assignment_id: string, classroom?: string, records: Array<{student_id: string, full_name?: string, status: string, score: number, work_link?: string, feedback?: string}> }} payload
 */
function apiSaveScoreBatch(payload) {
  _ensureSheetsReady_();
  if (!payload || !payload.assignment_id || !Array.isArray(payload.records) || payload.records.length === 0) {
    throw new Error('กรุณาระบุรหัสชิ้นงานและรายการคะแนนอย่างน้อย 1 รายการ');
  }

  const assignmentId = _safeString_(payload.assignment_id);
  const assignments = _readAssignments_();
  const assignment = assignments.find(function (a) {
    return a.assignment_id === assignmentId;
  });
  if (!assignment) {
    throw new Error('ไม่พบรหัสชิ้นงาน "' + assignmentId + '" ในระบบ');
  }

  const maxScore = Number(assignment.max_score) || 10;
  const classroom = _safeString_(payload.classroom || assignment.classroom || 'ม.1/1');
  const updatedAt = new Date().toISOString();

  const existingMap = {};
  _readSubmissions_().forEach(function (sub) {
    existingMap[sub.assignment_id + '|' + sub.student_id] = sub;
  });

  const studentNameMap = {};
  _readStudents_().forEach(function (s) {
    studentNameMap[s.student_id] = (s.prefix || '') + s.full_name;
  });

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SUBMISSIONS_SHEET_NAME);

  const rowsToAppend = [];
  let createdCount = 0;
  let updatedCount = 0;

  payload.records.forEach(function (item) {
    const studentId = _safeString_(item.student_id);
    if (!studentId) return;

    const status = _safeString_(item.status || 'ยังไม่ส่ง');
    if (SUBMISSION_STATUSES.indexOf(status) === -1) {
      throw new Error('สถานะการส่งงานไม่ถูกต้อง: ' + status);
    }

    const rawScore = item.score === '' || item.score === null || item.score === undefined ? 0 : Number(item.score);
    if (isNaN(rawScore) || rawScore < 0 || rawScore > maxScore) {
      throw new Error(
        'คะแนนของรหัส ' + studentId + ' (' + item.score + ') ต้องอยู่ระหว่าง 0 ถึง ' + maxScore
      );
    }

    const score = Math.round(rawScore * 100) / 100;
    const fullName = _safeString_(item.full_name || studentNameMap[studentId] || studentId);
    const workLink = _safeString_(item.work_link || '');
    const feedback = _safeString_(item.feedback || '');
    const key = assignmentId + '|' + studentId;
    const existing = existingMap[key];

    if (existing) {
      const updatedRow = [
        existing.submission_id || 'SUB-' + assignmentId + '-' + studentId,
        assignmentId,
        studentId,
        fullName,
        classroom,
        status,
        score,
        workLink,
        feedback,
        updatedAt
      ];
      sheet.getRange(existing.rowNumber, 1, 1, 10).setValues([updatedRow]);
      updatedCount++;
    } else {
      const submissionId = 'SUB-' + assignmentId + '-' + studentId;
      rowsToAppend.push([
        submissionId,
        assignmentId,
        studentId,
        fullName,
        classroom,
        status,
        score,
        workLink,
        feedback,
        updatedAt
      ]);
      createdCount++;
    }
  });

  if (rowsToAppend.length > 0) {
    const startRow = Math.max(sheet.getLastRow() + 1, 2);
    sheet.getRange(startRow, 1, rowsToAppend.length, 10).setValues(rowsToAppend);
  }

  return {
    ok: true,
    assignmentId: assignmentId,
    classroom: classroom,
    savedCount: createdCount + updatedCount,
    createdCount: createdCount,
    updatedCount: updatedCount,
    updatedAt: updatedAt,
    gradingData: apiGetScoresByAssignment(assignmentId, classroom),
    scoreboard: apiGetScoreboard(classroom)
  };
}

/**
 * สร้างชิ้นงาน/ภาระงานใหม่ลงในชีต "รายการชิ้นงาน"
 */
function apiCreateAssignment(assignment) {
  _ensureSheetsReady_();
  if (!assignment || !_safeString_(assignment.title)) {
    throw new Error('กรุณากรอกชื่อชิ้นงานให้ครบถ้วน');
  }

  const existing = _readAssignments_();
  let assignmentId = _safeString_(assignment.assignment_id);
  if (!assignmentId) {
    const nextNum = existing.length + 1;
    assignmentId = 'HW' + String(nextNum).padStart(2, '0');
    while (
      existing.some(function (a) {
        return a.assignment_id === assignmentId;
      })
    ) {
      assignmentId = 'HW' + String(Number(assignmentId.replace(/\D/g, '')) + 1).padStart(2, '0');
    }
  } else {
    const dup = existing.find(function (a) {
      return a.assignment_id === assignmentId;
    });
    if (dup) {
      throw new Error('พบรหัสชิ้นงาน "' + assignmentId + '" ซ้ำในระบบแล้ว');
    }
  }

  const title = _safeString_(assignment.title);
  const classroom = _safeString_(assignment.classroom || 'ม.1/1');
  const dueDate = _formatDateISO_(assignment.due_date);
  const maxScore = Number(assignment.max_score);
  if (isNaN(maxScore) || maxScore <= 0) {
    throw new Error('คะแนนเต็มต้องมากกว่า 0');
  }
  const category = _safeString_(assignment.category || 'ใบงาน');
  const status = _safeString_(assignment.status || 'เปิดรับส่ง');
  const description = _safeString_(assignment.description || '');

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(ASSIGNMENTS_SHEET_NAME);
  const nextRow = Math.max(sheet.getLastRow() + 1, 2);
  sheet
    .getRange(nextRow, 1, 1, 8)
    .setValues([[assignmentId, title, classroom, dueDate, maxScore, category, status, description]]);

  const updatedList = _readAssignments_();
  return {
    ok: true,
    assignment: {
      assignment_id: assignmentId,
      title: title,
      classroom: classroom,
      due_date: dueDate,
      max_score: maxScore,
      category: category,
      status: status,
      description: description
    },
    assignments: updatedList,
    scoreboard: apiGetScoreboard(classroom)
  };
}

/**
 * ลบชิ้นงานออกจากชีต "รายการชิ้นงาน"
 */
function apiDeleteAssignment(assignmentId) {
  _ensureSheetsReady_();
  const targetId = _safeString_(assignmentId);
  if (!targetId) throw new Error('กรุณาระบุรหัสชิ้นงานที่ต้องการลบ');

  const assignments = _readAssignments_();
  const match = assignments.find(function (a) {
    return a.assignment_id === targetId;
  });
  if (!match) {
    throw new Error('ไม่พบรหัสชิ้นงาน "' + targetId + '" ในระบบ');
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(ASSIGNMENTS_SHEET_NAME);
  sheet.deleteRow(match.rowNumber);

  return {
    ok: true,
    deletedAssignmentId: targetId,
    assignments: _readAssignments_(),
    scoreboard: apiGetScoreboard(match.classroom)
  };
}

/**
 * สรุปตารางคะแนนเก็บรายบุคคล คะแนนรวม ร้อยละ และแจ้งเตือนงานค้างส่ง
 * @param {string=} classroom
 */
function apiGetScoreboard(classroom) {
  _ensureSheetsReady_();
  const classFilter = _safeString_(classroom);
  const config = getPublicConfig();

  const students = _readStudents_().filter(function (s) {
    const classOk = !classFilter || s.classroom === classFilter;
    return classOk && s.status !== 'ย้ายออก';
  });

  const assignments = _readAssignments_().filter(function (a) {
    const classOk = !classFilter || a.classroom === classFilter;
    return classOk && a.status !== 'ร่าง';
  });

  const submissions = _readSubmissions_().filter(function (sub) {
    return !classFilter || sub.classroom === classFilter;
  });

  const subMap = {};
  submissions.forEach(function (sub) {
    subMap[sub.student_id + '|' + sub.assignment_id] = sub;
  });

  const totalAssignments = assignments.length;
  const totalAssignedMaxScore = assignments.reduce(function (acc, a) {
    return acc + (Number(a.max_score) || 0);
  }, 0);

  let sumScores = 0;
  let totalSubmittedSlots = 0;
  const totalExpectedSlots = students.length * totalAssignments;

  const studentRows = students.map(function (s) {
    let totalScore = 0;
    let submittedCount = 0;
    let lateCount = 0;
    let revisionCount = 0;
    let missingCount = 0;
    const missingAssignments = [];
    const scoresByAssignment = {};

    assignments.forEach(function (a) {
      const sub = subMap[s.student_id + '|' + a.assignment_id];
      if (!sub || sub.status === 'ยังไม่ส่ง') {
        missingCount++;
        missingAssignments.push({
          assignment_id: a.assignment_id,
          title: a.title,
          due_date: a.due_date,
          max_score: a.max_score
        });
        scoresByAssignment[a.assignment_id] = { status: 'ยังไม่ส่ง', score: 0 };
      } else {
        const sc = Number(sub.score) || 0;
        totalScore += sc;
        if (sub.status === 'ส่งแล้ว') {
          submittedCount++;
          totalSubmittedSlots++;
        } else if (sub.status === 'ส่งช้า') {
          submittedCount++;
          lateCount++;
          totalSubmittedSlots++;
        } else if (sub.status === 'ต้องแก้ไข') {
          revisionCount++;
          missingAssignments.push({
            assignment_id: a.assignment_id,
            title: a.title + ' (ต้องแก้ไข)',
            due_date: a.due_date,
            max_score: a.max_score
          });
        }
        scoresByAssignment[a.assignment_id] = { status: sub.status, score: sc };
      }
    });

    totalScore = Math.round(totalScore * 100) / 100;
    sumScores += totalScore;
    const percentage =
      totalAssignedMaxScore > 0 ? Math.round((totalScore / totalAssignedMaxScore) * 1000) / 10 : 0;

    return {
      student_id: s.student_id,
      number: s.number,
      prefix: s.prefix,
      full_name: s.full_name,
      display_name: (s.prefix || '') + s.full_name,
      classroom: s.classroom,
      submittedCount: submittedCount,
      lateCount: lateCount,
      revisionCount: revisionCount,
      missingCount: missingCount,
      totalAssignments: totalAssignments,
      totalScore: totalScore,
      totalMaxScore: totalAssignedMaxScore,
      percentage: percentage,
      hasMissingWork: missingCount > 0 || revisionCount > 0,
      missingAssignments: missingAssignments,
      scoresByAssignment: scoresByAssignment
    };
  });

  const missingWorkAlerts = studentRows
    .filter(function (r) {
      return r.hasMissingWork;
    })
    .map(function (r) {
      return {
        student_id: r.student_id,
        number: r.number,
        display_name: r.display_name,
        classroom: r.classroom,
        missingCount: r.missingCount,
        revisionCount: r.revisionCount,
        missingAssignments: r.missingAssignments.map(function (m) {
          return {
            assignment_id: m.assignment_id,
            title: m.title,
            due_date: m.due_date,
            max_score: m.max_score
          };
        })
      };
    });

  const averageScore =
    studentRows.length > 0 ? Math.round((sumScores / studentRows.length) * 10) / 10 : 0;
  const averagePercent =
    totalAssignedMaxScore > 0 && studentRows.length > 0
      ? Math.round((averageScore / totalAssignedMaxScore) * 1000) / 10
      : 0;
  const submissionRate =
    totalExpectedSlots > 0 ? Math.round((totalSubmittedSlots / totalExpectedSlots) * 1000) / 10 : 0;

  return {
    ok: true,
    classroom: classFilter,
    subjectName: config.subjectName,
    configuredMaxTotalScore: config.maxTotalScore,
    totalStudents: studentRows.length,
    totalAssignments: totalAssignments,
    totalMaxScore: totalAssignedMaxScore,
    averageScore: averageScore,
    averagePercent: averagePercent,
    submissionRate: submissionRate,
    studentsWithMissingCount: missingWorkAlerts.length,
    missingWorkAlerts: missingWorkAlerts,
    assignments: assignments,
    studentRows: studentRows
  };
}

/**
 * อัปเดตการตั้งค่าในชีต "ตั้งค่า" จากหน้าเว็บแอพ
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
 * รันระบบสร้างชีตและหัวตารางอัตโนมัติจากหน้าเว็บแอพ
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
    ASSIGNMENTS_SHEET_NAME: ASSIGNMENTS_SHEET_NAME,
    SUBMISSIONS_SHEET_NAME: SUBMISSIONS_SHEET_NAME,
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
    apiGetScoresByAssignment: apiGetScoresByAssignment,
    apiSaveScoreBatch: apiSaveScoreBatch,
    apiCreateAssignment: apiCreateAssignment,
    apiDeleteAssignment: apiDeleteAssignment,
    apiGetScoreboard: apiGetScoreboard,
    apiUpdateSettings: apiUpdateSettings,
    apiRunSetup: apiRunSetup
  };
}
