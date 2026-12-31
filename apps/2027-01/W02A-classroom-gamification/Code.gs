/**
 * ============================================================================
 * Code.gs — ระบบสุ่มชื่อ แบ่งกลุ่ม และสะสมแต้มความดี (APP-2027-03 • W02A)
 * โครงการ: KruHub — คลังเว็บแอพแจกครูฟรี
 * พัฒนาโดย: ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ (แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย)
 * ============================================================================
 * ไฟล์นี้รวมระบบ Core Auto-Setup + SettingsService + Classroom Gamification API ครบในไฟล์เดียว
 */

const SETTINGS_SHEET_NAME = 'ตั้งค่า';
const STUDENTS_SHEET_NAME = 'รายชื่อนักเรียน';
const POINTS_LOG_SHEET_NAME = 'ประวัติแต้มความดี';
const BADGES_SHEET_NAME = 'เกณฑ์รางวัลและเหรียญตรา';

const SETTINGS_CACHE_KEY = 'W02A_GAMIFICATION_CONFIG_V1';
const SETTINGS_CACHE_TTL_SEC = 300;

const STUDENT_STATUSES = ['กำลังศึกษา', 'ย้ายออก', 'พักการเรียน'];
const POINT_CATEGORIES = [
  'ช่วยเหลืองานห้อง',
  'ตอบคำถามดีเด่น',
  'ส่งงานตรงเวลา',
  'จิตอาสา',
  'หักคะแนนพฤติกรรม'
];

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
 * โครงสร้างชีต "ตั้งค่า" มาตรฐาน + คีย์เฉพาะระบบสุ่มชื่อ แบ่งกลุ่ม และสะสมแต้มความดี
 */
const STANDARD_SETTINGS_SCHEMA = {
  name: SETTINGS_SHEET_NAME,
  headerBg: '#5B21B6',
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
    ENABLE_SOUND_FX: ['TRUE', 'FALSE']
  },
  defaultRows: [
    ['APP_TITLE', 'ชื่อเว็บแอพ', 'ระบบสุ่มชื่อ แบ่งกลุ่ม และสะสมแต้มความดี', 'ชื่อเว็บแอพที่แสดงบนแถบหัวเว็บ แท็บเบราว์เซอร์ และหน้าจอโปรเจกเตอร์'],
    ['SCHOOL_NAME', 'ชื่อโรงเรียน/สถานศึกษา', 'โรงเรียนตัวอย่างวิทยาคม', 'ชื่อโรงเรียนหรือสถานศึกษาที่แสดงในหน้าหลักและกระดานผู้นำ'],
    ['LOGO_URL', 'ลิงก์รูปภาพโลโก้โรงเรียน', '', 'URL รูปโลโก้โรงเรียน (รองรับ PNG/JPG หรือลิงก์รูปภาพสาธารณะ หากเว้นว่างจะใช้ไอคอนเริ่มต้น)'],
    ['PRIMARY_COLOR', 'สีหลักของธีม (Hex)', '#7C3AED', 'รหัสสีหลักแบบ Hex สำหรับปุ่ม แถบหัวเว็บ และไฮไลต์สำคัญ เช่น #7C3AED หรือ #2563EB'],
    ['ACADEMIC_YEAR', 'ปีการศึกษา', '2570', 'ปีการศึกษาปัจจุบันในรูปแบบ พ.ศ. 4 หลัก เช่น 2570'],
    ['SEMESTER', 'ภาคเรียน', '1', 'ภาคเรียนปัจจุบันที่ใช้บันทึกข้อมูลและสรุปรายงาน (1, 2 หรือ ฤดูร้อน)'],
    ['TEACHER_NAME', 'ชื่อครูผู้รับผิดชอบ', 'คุณครูประจำชั้น ม.1/1', 'ชื่อ-นามสกุลครูผู้สอนหรือครูที่ปรึกษา สำหรับบันทึกผู้มอบแต้มความดี'],
    ['FOOTER_TEXT', 'ข้อความส่วนท้ายเว็บ', DEFAULT_FOOTER_TEXT, 'ข้อความลิขสิทธิ์หรือข้อมูลติดต่อที่แสดงบริเวณด้านล่างของทุกหน้าเว็บแอพ'],
    ['ALLOW_PUBLIC', 'เปิดใช้งานแบบสาธารณะ', 'TRUE', 'กำหนดการเปิดใช้งานหน้าเว็บแอพ (TRUE = เปิดให้เข้าถึงได้, FALSE = ปิดชั่วคราว)'],
    ['DEFAULT_GROUP_SIZE', 'ขนาดกลุ่มเริ่มต้น (คน/กลุ่ม)', '4', 'จำนวนนักเรียนต่อกลุ่มเริ่มต้นสำหรับเครื่องมือแบ่งกลุ่มอัตโนมัติ'],
    ['ENABLE_SOUND_FX', 'เปิดเสียงเอฟเฟกต์สุ่มชื่อ', 'TRUE', 'เปิด/ปิดเสียงเอฟเฟกต์ประกอบการสุ่มชื่อและมอบแต้มความดี (TRUE/FALSE)'],
    ['POINTS_PER_BADGE', 'แต้มต่อ 1 เหรียญตราความดี', '10', 'จำนวนแต้มมาตรฐานอ้างอิงต่อการเลื่อนระดับเหรียญตราหรือคำนวณดาวสะสม']
  ]
};

/**
 * โครงสร้างชีตข้อมูลเฉพาะระบบสุ่มชื่อ แบ่งกลุ่ม และสะสมแต้มความดี (3 ชีตข้อมูล)
 */
const APP_SPECIFIC_SCHEMAS = [
  {
    name: STUDENTS_SHEET_NAME,
    headerBg: '#5B21B6',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['student_id', 'prefix', 'full_name', 'classroom', 'number', 'group_name', 'status'],
    columnWidths: [120, 90, 220, 100, 80, 130, 120],
    validations: [{ column: 7, values: STUDENT_STATUSES }],
    sampleRows: [
      ['67001', 'ด.ช.', 'ธนกฤต ใจดี', 'ม.1/1', 1, 'กลุ่ม 1', 'กำลังศึกษา'],
      ['67002', 'ด.ช.', 'ปวริศร์ รักเรียน', 'ม.1/1', 2, 'กลุ่ม 1', 'กำลังศึกษา'],
      ['67003', 'ด.ช.', 'ภูมิพัฒน์ สุขสันต์', 'ม.1/1', 3, 'กลุ่ม 1', 'กำลังศึกษา'],
      ['67004', 'ด.ญ.', 'ณัฐธิดา ศรีสวัสดิ์', 'ม.1/1', 4, 'กลุ่ม 1', 'กำลังศึกษา'],
      ['67005', 'ด.ญ.', 'พิมพ์ชนก มั่นคง', 'ม.1/1', 5, 'กลุ่ม 2', 'กำลังศึกษา'],
      ['67006', 'ด.ญ.', 'อริสรา แก้วใส', 'ม.1/1', 6, 'กลุ่ม 2', 'กำลังศึกษา'],
      ['67007', 'ด.ช.', 'กิตติพงศ์ ใฝ่เรียน', 'ม.1/1', 7, 'กลุ่ม 2', 'กำลังศึกษา'],
      ['67008', 'ด.ญ.', 'ชญานิศ แสงทอง', 'ม.1/1', 8, 'กลุ่ม 2', 'กำลังศึกษา']
    ]
  },
  {
    name: POINTS_LOG_SHEET_NAME,
    headerBg: '#7C3AED',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['log_id', 'recorded_at', 'classroom', 'student_id', 'full_name', 'points', 'category', 'reason', 'recorded_by'],
    columnWidths: [165, 175, 100, 110, 210, 90, 175, 250, 175],
    validations: [{ column: 7, values: POINT_CATEGORIES }],
    sampleRows: [
      ['PTS-20270104-001', '2027-01-04T09:10:00Z', 'ม.1/1', '67002', 'ด.ช.ปวริศร์ รักเรียน', 20, 'ตอบคำถามดีเด่น', 'นำเสนอแนวคิดอัลกอริทึมหน้าชั้นเรียนอย่างชัดเจน', 'คุณครูประจำชั้น ม.1/1'],
      ['PTS-20270104-002', '2027-01-04T09:30:00Z', 'ม.1/1', '67004', 'ด.ญ.ณัฐธิดา ศรีสวัสดิ์', 15, 'ช่วยเหลืองานห้อง', 'ช่วยจัดเตรียมสื่อการสอนและดูแลความเป็นระเบียบ', 'คุณครูประจำชั้น ม.1/1'],
      ['PTS-20270105-003', '2027-01-05T10:15:00Z', 'ม.1/1', '67001', 'ด.ช.ธนกฤต ใจดี', 12, 'ส่งงานตรงเวลา', 'ส่งใบงานครบก่อนกำหนดและช่วยอธิบายเพื่อนในกลุ่ม', 'คุณครูประจำชั้น ม.1/1'],
      ['PTS-20270106-004', '2027-01-06T11:00:00Z', 'ม.1/1', '67005', 'ด.ญ.พิมพ์ชนก มั่นคง', 10, 'จิตอาสา', 'อาสาเก็บอุปกรณ์ห้องคอมพิวเตอร์หลังเลิกคาบ', 'คุณครูประจำชั้น ม.1/1'],
      ['PTS-20270107-005', '2027-01-07T13:20:00Z', 'ม.1/1', '67002', 'ด.ช.ปวริศร์ รักเรียน', 15, 'จิตอาสา', 'ช่วยเพื่อนติวข้อสอบและจัดบอร์ดหน้าห้อง', 'คุณครูประจำชั้น ม.1/1'],
      ['PTS-20270108-006', '2027-01-08T14:05:00Z', 'ม.1/1', '67008', 'ด.ญ.ชญานิศ แสงทอง', 8, 'ตอบคำถามดีเด่น', 'ตอบคำถามท้ายบทได้อย่างรวดเร็วและแม่นยำ', 'คุณครูประจำชั้น ม.1/1']
    ]
  },
  {
    name: BADGES_SHEET_NAME,
    headerBg: '#4C1D95',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['badge_id', 'badge_name', 'min_points', 'icon', 'reward_desc'],
    columnWidths: [110, 190, 110, 90, 320],
    validations: [],
    sampleRows: [
      ['BDG-01', 'เหรียญทองแดง', 5, '🥉', 'ผู้เริ่มต้นทำความดี — รับสติกเกอร์ดาวประจำสมุดบันทึก'],
      ['BDG-02', 'เหรียญเงิน', 15, '🥈', 'นักเรียนจิตอาสาดีเด่น — รับบัตรสิทธิ์เลือกที่นั่ง/กลุ่มก่อน'],
      ['BDG-03', 'เหรียญทอง', 30, '🥇', 'ต้นแบบความดีประจำห้อง — รับคะแนนจิตพิสัยพิเศษและเกียรติบัตรชมเชย'],
      ['BDG-04', 'ดาวเด่นประจำห้อง', 50, '🌟', 'สุดยอดผู้นำความดี — ประกาศเกียรติคุณหน้าเสาธงและรางวัลพิเศษจากครู']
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
    .setBackground(schema.headerBg || '#5B21B6')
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
        'ตั้งค่าระบบสุ่มชื่อและแต้มความดีสำเร็จ',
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

function _formatTimestampISO_(val) {
  if (!val) return '';
  if (_isDateObject_(val)) {
    return isNaN(val.getTime()) ? '' : val.toISOString();
  }
  return String(val).trim();
}

function _safeString_(val) {
  if (val === null || val === undefined) return '';
  if (_isDateObject_(val)) return _formatSheetDateSetting_(val);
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

  const enableSoundFx =
    typeof config.ENABLE_SOUND_FX === 'boolean'
      ? config.ENABLE_SOUND_FX
      : String(config.ENABLE_SOUND_FX || 'TRUE').toUpperCase() !== 'FALSE';

  const result = {
    appTitle: String(config.APP_TITLE || 'ระบบสุ่มชื่อ แบ่งกลุ่ม และสะสมแต้มความดี'),
    schoolName: String(config.SCHOOL_NAME || 'โรงเรียนตัวอย่างวิทยาคม'),
    logoUrl: String(config.LOGO_URL || ''),
    primaryColor: String(config.PRIMARY_COLOR || '#7C3AED'),
    academicYear: String(config.ACADEMIC_YEAR || '2570'),
    semester: String(config.SEMESTER || '1'),
    teacherName: String(config.TEACHER_NAME || 'คุณครูประจำชั้น ม.1/1'),
    footerText: String(config.FOOTER_TEXT || DEFAULT_FOOTER_TEXT),
    allowPublic: allowPublic,
    defaultGroupSize: Math.max(2, Number(config.DEFAULT_GROUP_SIZE) || 4),
    enableSoundFx: enableSoundFx,
    pointsPerBadge: Math.max(1, Number(config.POINTS_PER_BADGE) || 10),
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
    !ss.getSheetByName(POINTS_LOG_SHEET_NAME) ||
    !ss.getSheetByName(BADGES_SHEET_NAME)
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
    .getRange(2, 1, sheet.getLastRow() - 1, 7)
    .getValues()
    .map(function (r, idx) {
      const prefix = _safeString_(r[1]);
      const fullName = _safeString_(r[2]);
      return {
        rowNumber: idx + 2,
        student_id: _safeString_(r[0]),
        prefix: prefix,
        full_name: fullName,
        display_name: prefix + fullName,
        classroom: _safeString_(r[3]),
        number: Number(r[4]) || idx + 1,
        group_name: _safeString_(r[5]),
        status: _safeString_(r[6] || 'กำลังศึกษา')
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

function _readPointsLogs_() {
  _ensureSheetsReady_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(POINTS_LOG_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return [];

  return sheet
    .getRange(2, 1, sheet.getLastRow() - 1, 9)
    .getValues()
    .map(function (r, idx) {
      const pts = Number(r[5]);
      return {
        rowNumber: idx + 2,
        log_id: _safeString_(r[0]),
        recorded_at: _formatTimestampISO_(r[1]),
        classroom: _safeString_(r[2]),
        student_id: _safeString_(r[3]),
        full_name: _safeString_(r[4]),
        points: isNaN(pts) ? 0 : pts,
        category: _safeString_(r[6] || 'ช่วยเหลืองานห้อง'),
        reason: _safeString_(r[7]),
        recorded_by: _safeString_(r[8])
      };
    })
    .filter(function (l) {
      return l.student_id !== '';
    });
}

function _readBadges_() {
  _ensureSheetsReady_();
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(BADGES_SHEET_NAME);
  if (!sheet || sheet.getLastRow() < 2) return [];

  return sheet
    .getRange(2, 1, sheet.getLastRow() - 1, 5)
    .getValues()
    .map(function (r) {
      return {
        badge_id: _safeString_(r[0]),
        badge_name: _safeString_(r[1]),
        min_points: Number(r[2]) || 0,
        icon: _safeString_(r[3] || '⭐'),
        reward_desc: _safeString_(r[4])
      };
    })
    .filter(function (b) {
      return b.badge_name !== '';
    })
    .sort(function (a, b) {
      return a.min_points - b.min_points;
    });
}

function _resolveBadgeForPoints_(totalPoints, sortedBadges) {
  let current = null;
  let next = null;
  for (let i = 0; i < sortedBadges.length; i++) {
    if (totalPoints >= sortedBadges[i].min_points) {
      current = sortedBadges[i];
    } else if (!next) {
      next = sortedBadges[i];
    }
  }
  return {
    current: current
      ? {
          badge_id: current.badge_id,
          badge_name: current.badge_name,
          min_points: current.min_points,
          icon: current.icon,
          reward_desc: current.reward_desc
        }
      : {
          badge_id: 'NONE',
          badge_name: 'กำลังสะสมแต้ม',
          min_points: 0,
          icon: '🌱',
          reward_desc: 'เริ่มต้นสะสมแต้มความดีเพื่อปลดล็อกเหรียญแรก'
        },
    next: next
      ? {
          badge_id: next.badge_id,
          badge_name: next.badge_name,
          min_points: next.min_points,
          icon: next.icon
        }
      : null
  };
}

function doGet(e) {
  const publicConfig = getPublicConfig();
  const template = HtmlService.createTemplateFromFile('Index');
  template.initialConfig = JSON.stringify(publicConfig);
  return template
    .evaluate()
    .setTitle(publicConfig.appTitle || 'ระบบสุ่มชื่อ แบ่งกลุ่ม และสะสมแต้มความดี')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ============================================================================
 * PART 4: CLASSROOM GAMIFICATION BACKEND API
 * ============================================================================ */

/**
 * ดึงข้อมูลเริ่มต้นทั้งหมดสำหรับเปิดหน้าเว็บแอพ
 */
function apiGetBootstrapData() {
  _ensureSheetsReady_();
  const config = getPublicConfig();
  const settingsList = getSettingsRows();
  const students = _readStudents_().filter(function (s) {
    return s.status !== 'ย้ายออก';
  });
  const badges = _readBadges_();
  const allLogs = _readPointsLogs_();
  const recentLogs = allLogs.slice(-30).reverse();

  const classroomSet = {};
  students.forEach(function (s) {
    if (s.classroom) classroomSet[s.classroom] = true;
  });
  if (Object.keys(classroomSet).length === 0) classroomSet['ม.1/1'] = true;

  const classrooms = Object.keys(classroomSet).sort(function (a, b) {
    return a.localeCompare(b, 'th');
  });
  const activeClassroom = classrooms[0] || 'ม.1/1';
  const leaderboard = apiGetLeaderboard(activeClassroom);

  return {
    ok: true,
    config: config,
    settingsList: settingsList,
    classrooms: classrooms,
    activeClassroom: activeClassroom,
    students: students,
    recentLogs: recentLogs,
    badges: badges,
    categories: POINT_CATEGORIES.slice(),
    leaderboard: leaderboard,
    health: checkDatabaseHealth(),
    serverTime: new Date().toISOString()
  };
}

/**
 * บวก/ลดแต้มความดี (รองรับทั้งรายบุคคล studentId และแบบกลุ่ม/ทั้งห้อง studentIds[])
 * @param {{ studentId?: string, student_id?: string, studentIds?: Array<string>, points: number, category?: string, reason?: string, classroom?: string, recordedBy?: string }} payload
 */
function apiAddPoints(payload) {
  _ensureSheetsReady_();
  if (!payload || typeof payload !== 'object') {
    throw new Error('กรุณาระบุข้อมูลการให้แต้มความดี');
  }

  const pts = Number(payload.points);
  if (isNaN(pts) || pts === 0) {
    throw new Error('จำนวนแต้มต้องเป็นตัวเลขที่ไม่ใช่ 0');
  }

  let targetIds = [];
  if (Array.isArray(payload.studentIds) && payload.studentIds.length > 0) {
    targetIds = payload.studentIds.map(function (id) {
      return _safeString_(id);
    }).filter(Boolean);
  } else {
    const singleId = _safeString_(payload.studentId || payload.student_id);
    if (singleId) targetIds = [singleId];
  }

  if (targetIds.length === 0) {
    throw new Error('กรุณาเลือกนักเรียนอย่างน้อย 1 คน');
  }

  const students = _readStudents_();
  const studentMap = {};
  students.forEach(function (s) {
    studentMap[s.student_id] = s;
  });

  const config = getPublicConfig();
  const category = _safeString_(payload.category || (pts < 0 ? 'หักคะแนนพฤติกรรม' : 'ตอบคำถามดีเด่น'));
  const reason = _safeString_(payload.reason || (pts > 0 ? 'สะสมแต้มความดีในชั้นเรียน' : 'ปรับลดแต้มพฤติกรรม'));
  const recordedBy = _safeString_(payload.recordedBy || config.teacherName || 'คุณครูประจำชั้น');
  const recordedAt = new Date().toISOString();
  const dateCompact = recordedAt.slice(0, 10).replace(/-/g, '');

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(POINTS_LOG_SHEET_NAME);
  const baseCount = Math.max(sheet.getLastRow() - 1, 0);

  const rowsToAppend = [];
  const createdLogs = [];
  let resolvedClassroom = _safeString_(payload.classroom);

  targetIds.forEach(function (sid, idx) {
    const st = studentMap[sid];
    const fullName = st ? st.display_name : _safeString_(payload.full_name || sid);
    const classroom = st ? st.classroom : (resolvedClassroom || 'ม.1/1');
    if (!resolvedClassroom) resolvedClassroom = classroom;
    const logId = 'PTS-' + dateCompact + '-' + String(baseCount + idx + 1).padStart(3, '0');

    rowsToAppend.push([
      logId,
      recordedAt,
      classroom,
      sid,
      fullName,
      pts,
      category,
      reason,
      recordedBy
    ]);

    createdLogs.push({
      log_id: logId,
      recorded_at: recordedAt,
      classroom: classroom,
      student_id: sid,
      full_name: fullName,
      points: pts,
      category: category,
      reason: reason,
      recorded_by: recordedBy
    });
  });

  const startRow = Math.max(sheet.getLastRow() + 1, 2);
  sheet.getRange(startRow, 1, rowsToAppend.length, 9).setValues(rowsToAppend);

  const recentLogs = _readPointsLogs_().slice(-30).reverse();
  const leaderboard = apiGetLeaderboard(resolvedClassroom);

  return {
    ok: true,
    addedCount: createdLogs.length,
    logs: createdLogs,
    recentLogs: recentLogs,
    leaderboard: leaderboard
  };
}

/**
 * บันทึกผลการแบ่งกลุ่มอัตโนมัติลงคอลัมน์ group_name ในชีต "รายชื่อนักเรียน"
 * รองรับทั้ง { groups: [{ groupName, studentIds }] } และ { assignments: [{ student_id, group_name }] }
 */
function apiSaveGroups(payload) {
  _ensureSheetsReady_();
  if (!payload || typeof payload !== 'object') {
    throw new Error('กรุณาระบุข้อมูลกลุ่มนักเรียนที่ต้องการบันทึก');
  }

  const groupMap = {};
  if (Array.isArray(payload.groups)) {
    payload.groups.forEach(function (g) {
      const gName = _safeString_(g.groupName || g.group_name);
      const ids = Array.isArray(g.studentIds) ? g.studentIds : [];
      ids.forEach(function (sid) {
        const cleanId = _safeString_(sid);
        if (cleanId && gName) groupMap[cleanId] = gName;
      });
    });
  } else if (Array.isArray(payload.assignments)) {
    payload.assignments.forEach(function (a) {
      const cleanId = _safeString_(a.student_id || a.studentId);
      const gName = _safeString_(a.group_name || a.groupName);
      if (cleanId && gName) groupMap[cleanId] = gName;
    });
  }

  const targetCount = Object.keys(groupMap).length;
  if (targetCount === 0) {
    throw new Error('ไม่พบรายการจับคู่กลุ่มนักเรียนสำหรับบันทึก');
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(STUDENTS_SHEET_NAME);
  const students = _readStudents_();
  let updatedCount = 0;

  students.forEach(function (st) {
    if (Object.prototype.hasOwnProperty.call(groupMap, st.student_id)) {
      sheet.getRange(st.rowNumber, 6, 1, 1).setValue(groupMap[st.student_id]);
      updatedCount++;
    }
  });

  const refreshedStudents = _readStudents_().filter(function (s) {
    return s.status !== 'ย้ายออก';
  });
  const classroom = _safeString_(payload.classroom);

  return {
    ok: true,
    updatedCount: updatedCount,
    students: refreshedStudents,
    leaderboard: apiGetLeaderboard(classroom)
  };
}

/**
 * เพิ่มรายชื่อนักเรียนใหม่ลงในชีต "รายชื่อนักเรียน"
 */
function apiAddStudent(student) {
  _ensureSheetsReady_();
  if (!student || !_safeString_(student.student_id) || !_safeString_(student.full_name)) {
    throw new Error('กรุณากรอกรหัสนักเรียนและชื่อ-นามสกุลให้ครบถ้วน');
  }

  const studentId = _safeString_(student.student_id);
  const prefix = _safeString_(student.prefix || 'ด.ช.');
  const fullName = _safeString_(student.full_name);
  const classroom = _safeString_(student.classroom || 'ม.1/1');
  const groupName = _safeString_(student.group_name || '');
  const status = _safeString_(student.status || 'กำลังศึกษา');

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
    .setValues([[studentId, prefix, fullName, classroom, nextNumber, groupName, status]]);

  const updatedStudents = _readStudents_().filter(function (s) {
    return s.status !== 'ย้ายออก';
  });

  return {
    ok: true,
    student: {
      student_id: studentId,
      prefix: prefix,
      full_name: fullName,
      display_name: prefix + fullName,
      classroom: classroom,
      number: nextNumber,
      group_name: groupName,
      status: status
    },
    students: updatedStudents,
    leaderboard: apiGetLeaderboard(classroom)
  };
}

/**
 * คำนวณกระดานผู้นำ (Leaderboard) แต้มรวมรายบุคคล และเหรียญตราจากชีต "เกณฑ์รางวัลและเหรียญตรา"
 * @param {string=} classroom
 */
function apiGetLeaderboard(classroom) {
  _ensureSheetsReady_();
  const classFilter = _safeString_(classroom);
  const config = getPublicConfig();
  const badges = _readBadges_();

  const students = _readStudents_().filter(function (s) {
    const classOk = !classFilter || s.classroom === classFilter;
    return classOk && s.status !== 'ย้ายออก';
  });

  const logs = _readPointsLogs_().filter(function (l) {
    return !classFilter || l.classroom === classFilter;
  });

  const pointsByStudent = {};
  const positiveCountByStudent = {};
  let totalClassPoints = 0;

  logs.forEach(function (l) {
    if (!pointsByStudent[l.student_id]) pointsByStudent[l.student_id] = 0;
    if (!positiveCountByStudent[l.student_id]) positiveCountByStudent[l.student_id] = 0;
    pointsByStudent[l.student_id] += l.points;
    if (l.points > 0) positiveCountByStudent[l.student_id]++;
    totalClassPoints += l.points;
  });

  const rankings = students
    .map(function (s) {
      const totalPoints = pointsByStudent[s.student_id] || 0;
      const badgeInfo = _resolveBadgeForPoints_(totalPoints, badges);
      const nextMin = badgeInfo.next ? badgeInfo.next.min_points : Math.max(badgeInfo.current.min_points, 1);
      const progressPct = badgeInfo.next
        ? Math.max(0, Math.min(100, Math.round((totalPoints / nextMin) * 100)))
        : 100;
      const starBadgesCount = Math.max(0, Math.floor(totalPoints / (config.pointsPerBadge || 10)));

      return {
        student_id: s.student_id,
        number: s.number,
        prefix: s.prefix,
        full_name: s.full_name,
        display_name: s.display_name,
        classroom: s.classroom,
        group_name: s.group_name,
        totalPoints: totalPoints,
        positiveEvents: positiveCountByStudent[s.student_id] || 0,
        starBadgesCount: starBadgesCount,
        badgeName: badgeInfo.current.badge_name,
        badgeIcon: badgeInfo.current.icon,
        badgeReward: badgeInfo.current.reward_desc,
        nextBadgeName: badgeInfo.next ? badgeInfo.next.badge_name : 'ระดับสูงสุดแล้ว',
        nextBadgePoints: badgeInfo.next ? badgeInfo.next.min_points : totalPoints,
        progressPct: progressPct
      };
    })
    .sort(function (a, b) {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
      return a.number - b.number;
    })
    .map(function (item, idx) {
      item.rank = idx + 1;
      return item;
    });

  // คัดลอกเป็นออบเจ็กต์ใหม่สำหรับ Top 3 เพื่อไม่ให้มี shared reference ใน JSON payload
  const topThree = rankings.slice(0, 3).map(function (r) {
    return {
      rank: r.rank,
      student_id: r.student_id,
      display_name: r.display_name,
      classroom: r.classroom,
      group_name: r.group_name,
      totalPoints: r.totalPoints,
      badgeName: r.badgeName,
      badgeIcon: r.badgeIcon
    };
  });

  // สรุปแต้มรวมรายกลุ่ม
  const groupTotalsMap = {};
  rankings.forEach(function (r) {
    if (!r.group_name) return;
    if (!groupTotalsMap[r.group_name]) {
      groupTotalsMap[r.group_name] = { groupName: r.group_name, totalPoints: 0, memberCount: 0 };
    }
    groupTotalsMap[r.group_name].totalPoints += r.totalPoints;
    groupTotalsMap[r.group_name].memberCount++;
  });
  const groupRankings = Object.keys(groupTotalsMap)
    .map(function (k) {
      return groupTotalsMap[k];
    })
    .sort(function (a, b) {
      return b.totalPoints - a.totalPoints;
    });

  return {
    ok: true,
    classroom: classFilter,
    totalStudents: rankings.length,
    totalClassPoints: totalClassPoints,
    totalLogEvents: logs.length,
    topThree: topThree,
    rankings: rankings,
    groupRankings: groupRankings,
    badges: badges.map(function (b) {
      return {
        badge_id: b.badge_id,
        badge_name: b.badge_name,
        min_points: b.min_points,
        icon: b.icon,
        reward_desc: b.reward_desc
      };
    })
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
    POINTS_LOG_SHEET_NAME: POINTS_LOG_SHEET_NAME,
    BADGES_SHEET_NAME: BADGES_SHEET_NAME,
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
    apiAddPoints: apiAddPoints,
    apiSaveGroups: apiSaveGroups,
    apiAddStudent: apiAddStudent,
    apiGetLeaderboard: apiGetLeaderboard,
    apiUpdateSettings: apiUpdateSettings,
    apiRunSetup: apiRunSetup
  };
}
