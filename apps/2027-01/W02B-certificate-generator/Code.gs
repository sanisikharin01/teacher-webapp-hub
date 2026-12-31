/**
 * ============================================================================
 * Code.gs — ระบบออกเกียรติบัตรออนไลน์อัตโนมัติ (PDF)
 * โครงการ: KruHub คลังเว็บแอพแจกครู (Teacher Web App Hub)
 * ============================================================================
 */

const SETTINGS_SHEET_NAME = 'ตั้งค่า';
const SETTINGS_CACHE_KEY = 'TEACHER_WEBAPP_CONFIG_V1';
const SETTINGS_CACHE_TTL_SEC = 300;

const STANDARD_CONFIG_KEYS = [
  'APP_TITLE',
  'SCHOOL_NAME',
  'LOGO_URL',
  'PRIMARY_COLOR',
  'ACADEMIC_YEAR',
  'SEMESTER',
  'TEACHER_NAME',
  'FOOTER_TEXT',
  'ALLOW_PUBLIC',
  'CERT_PREFIX',
  'DIRECTOR_NAME',
  'SLIDE_TEMPLATE_ID',
  'OUTPUT_FOLDER_ID'
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('⚙️ ตั้งค่าระบบเว็บแอพ')
    .addItem('🚀 ติดตั้งชีตและตั้งค่าเริ่มต้น', 'setupAllSheets')
    .addItem('🔍 ตรวจสอบความสมบูรณ์ฐานข้อมูล', 'checkDatabaseHealth')
    .addToUi();
}

function doGet(e) {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('ระบบออกเกียรติบัตรออนไลน์อัตโนมัติ (PDF)')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function _isDateObject_(val) {
  return val instanceof Date || Object.prototype.toString.call(val) === '[object Date]';
}

function _formatSheetDateSetting_(dateVal) {
  if (!_isDateObject_(dateVal) || isNaN(dateVal.getTime())) return '';
  const tz = (typeof Session !== 'undefined' && Session.getScriptTimeZone) ? Session.getScriptTimeZone() : 'Asia/Bangkok';
  if (typeof Utilities !== 'undefined' && Utilities.formatDate) {
    return Utilities.formatDate(dateVal, tz, 'yyyy-MM-dd HH:mm:ss');
  }
  return dateVal.toISOString();
}

function _serializeValue_(val) {
  if (val === null || val === undefined) return '';
  if (_isDateObject_(val)) return _formatSheetDateSetting_(val);
  return String(val);
}

function getAppConfig() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  const config = {};
  STANDARD_CONFIG_KEYS.forEach(k => { config[k] = ''; });
  
  if (!sheet) return config;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const k = String(row[0] || '').trim();
    if (k) {
      config[k] = _serializeValue_(row[2]);
    }
  }
  return config;
}

function apiGetBootstrapData() {
  const config = getAppConfig();
  const recipients = [];
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = ss.getSheetByName('รายชื่อผู้รับเกียรติบัตร');
    if (sheet) {
      const rows = sheet.getDataRange().getValues();
      const headers = rows[0];
      for (let i = 1; i < rows.length; i++) {
        const obj = {};
        for (let j = 0; j < headers.length; j++) {
          obj[headers[j]] = _serializeValue_(rows[i][j]);
        }
        recipients.push(obj);
      }
    }
  } catch (err) {
    console.error(err);
  }
  return {
    ok: true,
    config: config,
    recipients: recipients
  };
}

function apiUpdateSettings(settingsObj) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!sheet) {
    setupAllSheets();
    sheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  }
  const data = sheet.getDataRange().getValues();
  const keyMap = {};
  for (let i = 1; i < data.length; i++) {
    keyMap[String(data[i][0]).trim()] = i + 1; // 1-based row index
  }
  
  for (const key in settingsObj) {
    if (keyMap[key]) {
      sheet.getRange(keyMap[key], 3).setValue(settingsObj[key]);
    } else {
      sheet.appendRow([key, key, settingsObj[key], 'Added dynamically']);
    }
  }
  return { ok: true };
}

function setupAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const createdSheets = [];
  
  const sheetSpecs = [
    {
      name: 'ตั้งค่า',
      headers: ['key', 'label', 'value', 'description'],
      rows: [
        ['APP_TITLE', 'ชื่อเว็บแอพ', 'ระบบออกเกียรติบัตรออนไลน์อัตโนมัติ (PDF)', 'ชื่อเว็บแอพ'],
        ['SCHOOL_NAME', 'ชื่อโรงเรียน/สถานศึกษา', 'โรงเรียนตัวอย่างวิทยาคม', 'ชื่อโรงเรียน'],
        ['LOGO_URL', 'ลิงก์รูปภาพโลโก้โรงเรียน', '', 'URL โลโก้'],
        ['PRIMARY_COLOR', 'สีหลักของธีม (Hex)', '#2563EB', 'สีหลัก'],
        ['ACADEMIC_YEAR', 'ปีการศึกษา', '2570', 'ปีการศึกษา'],
        ['SEMESTER', 'ภาคเรียน', '1', 'ภาคเรียน'],
        ['TEACHER_NAME', 'ชื่อครูผู้รับผิดชอบ', 'คุณครูผู้ดูแลระบบ', 'ชื่อครู'],
        ['FOOTER_TEXT', 'ข้อความส่วนท้ายเว็บ', 'พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | KruHub', 'ฟุตเตอร์'],
        ['ALLOW_PUBLIC', 'เปิดใช้งานแบบสาธารณะ', 'TRUE', 'สาธารณะ'],
        ['CERT_PREFIX', 'เลขนำหน้าเกียรติบัตร', 'CERT-2570-', 'prefix'],
        ['DIRECTOR_NAME', 'ชื่อผู้อำนวยการสถานศึกษา', 'ดร.ตัวอย่าง ผู้อำนวยการโรงเรียน', 'ผู้อำนวยการ'],
        ['SLIDE_TEMPLATE_ID', 'Google Slides Template ID', '', 'ID สไลด์'],
        ['OUTPUT_FOLDER_ID', 'Google Drive Folder ID', '', 'ID โฟลเดอร์']
      ]
    },
    {
      name: 'เทมเพลตเกียรติบัตร',
      headers: ['field_name', 'placeholder', 'description', 'example_value'],
      rows: [
        ['ชื่อ-นามสกุล', '{{fullname}}', 'ชื่อและนามสกุล', 'นายสมชาย ใจดี'],
        ['รายการอบรม', '{{coursename}}', 'ชื่อหลักสูตร', 'อบรม Google Apps Script'],
        ['วันที่ออก', '{{date}}', 'วันที่ออก', '15 มกราคม 2570'],
        ['เลขที่เกียรติบัตร', '{{certno}}', 'เลขที่', 'CERT-2570-001']
      ]
    },
    {
      name: 'รายชื่อผู้รับเกียรติบัตร',
      headers: ['student_id', 'fullname', 'email', 'coursename', 'score', 'status', 'pdf_url', 'issue_date'],
      rows: [
        ['67001', 'นายสมชาย ใจดี', 'somchai@example.com', 'อบรม Google Apps Script ขั้นพื้นฐาน', '95', 'สร้างแล้ว', '', '2027-01-15']
      ]
    },
    {
      name: 'ประวัติการออกเลขที่',
      headers: ['cert_no', 'recipient_name', 'coursename', 'created_at', 'file_id'],
      rows: [
        ['CERT-2570-001', 'นายสมชาย ใจดี', 'อบรม Google Apps Script ขั้นพื้นฐาน', '2027-01-15 10:30:00', '1ABC']
      ]
    }
  ];

  sheetSpecs.forEach(spec => {
    let sheet = ss.getSheetByName(spec.name);
    if (!sheet) {
      sheet = ss.insertSheet(spec.name);
      sheet.appendRow(spec.headers);
      if (spec.rows && spec.rows.length > 0) {
        sheet.getRange(2, 1, spec.rows.length, spec.rows[0].length).setValues(spec.rows);
      }
      sheet.setFrozenRows(1);
      createdSheets.push(spec.name);
    }
  });

  return { ok: true, createdSheets: createdSheets };
}

function checkDatabaseHealth() {
  const res = setupAllSheets();
  return { ok: true, message: 'ฐานข้อมูลพร้อมใช้งาน', created: res.createdSheets };
}

function apiSearchCertificates(query) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('รายชื่อผู้รับเกียรติบัตร');
  if (!sheet) return { ok: false, message: 'ไม่พบชีตข้อมูล' };
  
  const rows = sheet.getDataRange().getValues();
  const results = [];
  const q = String(query || '').trim().toLowerCase();
  
  for (let i = 1; i < rows.length; i++) {
    const studentId = String(rows[i][0]).toLowerCase();
    const fullname = String(rows[i][1]).toLowerCase();
    if (!q || studentId.includes(q) || fullname.includes(q)) {
      results.push({
        student_id: rows[i][0],
        fullname: rows[i][1],
        coursename: rows[i][3],
        status: rows[i][5],
        pdf_url: rows[i][6],
        issue_date: _serializeValue_(rows[i][7])
      });
    }
  }
  return { ok: true, results: results };
}
