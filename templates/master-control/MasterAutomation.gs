/**
 * ============================================================================
 * MasterAutomation.gs — ศูนย์ควบคุมและระบบอัตโนมัติ KruHub (00_Master_Control)
 * โครงการ: KruHub — คลังเว็บแอพแจกครูฟรี (สัปดาห์ละ 2 เว็บแอพ: จันทร์ & พฤหัสบดี)
 * พัฒนาโดย: ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ (แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย)
 * ============================================================================
 * ความสามารถหลัก:
 * 1. setupMasterSheets() — สร้างชีตมาตรฐาน 5 ชีต (ตั้งค่า, ปฏิทินพัฒนา, คลังเว็บแอพ, บันทึกการทำงาน, คลังไอเดียแอพ)
 * 2. createWeeklyAppWorkspace(appCode) — สร้างโฟลเดอร์รายเดือน/รายสัปดาห์ + คัดลอก Template Sheet
 *    พร้อม Apps Script ผูกติด อัปเดตลิงก์ /copy และบันทึก Log อัตโนมัติ
 * 3. biWeeklyAutomationTrigger() + installBiWeeklyTriggers() — ทำงานอัตโนมัติทุกวันจันทร์ & พฤหัสบดี 07:00 น.
 * 4. doGet(e) — ส่งออก JSON Feed { project, months, apps, ideas } สำหรับ KruHub Web Dashboard
 * 5. doPost(e) — รับข้อเสนอไอเดียเว็บแอพใหม่จากครูผ่านหน้า KruHub แล้วบันทึกลงชีต "คลังไอเดียแอพ" ทันที
 */

const DEFAULT_DRIVE_ROOT_FOLDER_ID = '1bfm-3Av_DmQmlX58plwtCOU5iahgk5mq';
const DEFAULT_MONTHLY_ROOT_NAME = '01_Monthly_Apps';

const KRUHUB_DEFAULTS = {
  NAME: 'KruHub',
  TAGLINE: 'คลังเว็บแอพแจกครูฟรี',
  SUBTITLE:
    'ศูนย์รวมเว็บแอพสำหรับครูไทย พัฒนาด้วย Google Sheets + Apps Script สร้างชีตอัตโนมัติ พร้อมคัดลอกใช้งานได้ทันที แจกฟรีเพื่อการศึกษา',
  DEVELOPER: 'ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ',
  COPYRIGHT:
    'สงวนลิขสิทธิ์ © ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ — แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย หรือจำหน่ายเชิงพาณิชย์โดยเด็ดขาด',
  LICENSE_NOTICE: 'แจกฟรีเพื่อการศึกษา • ห้ามนำไปซื้อ-ขาย',
  CADENCE: 'สัปดาห์ละ 2 เว็บแอพ (จันทร์ & พฤหัสบดี)',
  APPS_PER_WEEK: 2,
  RELEASE_DAYS: ['จันทร์', 'พฤหัสบดี']
};

const MASTER_SHEET_NAMES = {
  SETTINGS: 'ตั้งค่า',
  CALENDAR: 'ปฏิทินพัฒนา',
  CATALOG: 'คลังเว็บแอพ',
  LOGS: 'บันทึกการทำงาน',
  IDEAS: 'คลังไอเดียแอพ'
};

/**
 * โครงสร้างชีตศูนย์ควบคุมทั้ง 5 ชีต
 */
const MASTER_SCHEMAS = [
  {
    name: MASTER_SHEET_NAMES.SETTINGS,
    headerBg: '#0F172A',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['key', 'label', 'value', 'description'],
    columnWidths: [220, 240, 340, 380],
    defaultRows: [
      ['PROJECT_NAME', 'ชื่อโครงการ', KRUHUB_DEFAULTS.NAME, 'ชื่อแบรนด์หลักของโครงการที่แสดงบนแดชบอร์ด'],
      ['PROJECT_TAGLINE', 'สโลแกนโครงการ', KRUHUB_DEFAULTS.TAGLINE, 'ข้อความกำกับแบรนด์'],
      ['PROJECT_SUBTITLE', 'คำอธิบายโครงการ', KRUHUB_DEFAULTS.SUBTITLE, 'คำอธิบายสั้นสำหรับหน้าเว็บแดชบอร์ด'],
      ['DEVELOPER_NAME', 'ผู้พัฒนาและเจ้าของลิขสิทธิ์', KRUHUB_DEFAULTS.DEVELOPER, 'ชื่อผู้พัฒนาที่แสดงบนทุกหน้าเว็บแอพ'],
      ['LICENSE_NOTICE', 'เงื่อนไขลิขสิทธิ์', KRUHUB_DEFAULTS.LICENSE_NOTICE, 'ข้อความระบุสิทธิ์การใช้งานฟรีเพื่อการศึกษา'],
      ['CADENCE', 'รอบการเผยแพร่', KRUHUB_DEFAULTS.CADENCE, 'ความถี่ในการปล่อยเว็บแอพใหม่ (สัปดาห์ละ 2 เว็บแอพ จันทร์ & พฤหัสบดี)'],
      ['DRIVE_ROOT_FOLDER_ID', 'รหัสโฟลเดอร์ Google Drive หลัก', DEFAULT_DRIVE_ROOT_FOLDER_ID, 'Folder ID ของโฟลเดอร์หลักโครงการใน Google Drive'],
      ['MONTHLY_APPS_FOLDER_NAME', 'ชื่อโฟลเดอร์เก็บแอพรายเดือน', DEFAULT_MONTHLY_ROOT_NAME, 'ชื่อโฟลเดอร์ย่อยสำหรับเก็บโฟลเดอร์เดือน เช่น 01_Monthly_Apps'],
      ['MASTER_FOLDER_ID', 'รหัสโฟลเดอร์ศูนย์ควบคุม', '', 'Folder ID ของ 00_Master_Control (กรอกเมื่อจัดเก็บลง Drive)'],
      ['TEMPLATE_SHEET_ID', 'รหัสไฟล์ Google Sheet ต้นแบบ (Bound Script)', '', 'File ID ของไฟล์เทมเพลตหลักที่มี CoreSetup.gs + SettingsService.gs ผูกติดอยู่'],
      ['LIVE_JSON_API_URL', 'URL ของ JSON Feed Web App', '', 'ลิงก์ Web App URL จากการ Deploy MasterAutomation.gs เพื่อให้แดชบอร์ดซิงก์ข้อมูลสด'],
      ['ALLOW_PUBLIC', 'เปิดเผยแพร่ JSON Feed สาธารณะ', 'TRUE', 'TRUE = เปิดให้หน้าแดชบอร์ดดึง JSON ได้, FALSE = ปิดชั่วคราว']
    ]
  },
  {
    name: MASTER_SHEET_NAMES.CALENDAR,
    headerBg: '#1E3A8A',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: [
      'month_id',
      'label',
      'short_label',
      'year_be',
      'year_ce',
      'month_number',
      'theme',
      'app_ids',
      'drive_folder_id',
      'drive_folder_url'
    ],
    columnWidths: [110, 150, 110, 90, 90, 110, 320, 300, 210, 280],
    sampleRows: [
      ['2027-01', 'มกราคม 2570', 'ม.ค. 2570', 2570, 2027, 1, 'งานทะเบียนชั้นเรียน วัดผล กิจกรรมห้องเรียน และกิจการนักเรียน', 'APP-2027-01,APP-2027-02,APP-2027-03,APP-2027-04,APP-2027-05,APP-2027-06,APP-2027-07,APP-2027-08', '', ''],
      ['2027-02', 'กุมภาพันธ์ 2570', 'ก.พ. 2570', 2570, 2027, 2, 'ระบบดูแลช่วยเหลือนักเรียน บริหารจัดการโรงเรียน และประเมินผลสมรรถนะ', 'APP-2027-09,APP-2027-10,APP-2027-11,APP-2027-12,APP-2027-13,APP-2027-14,APP-2027-15,APP-2027-16', '', ''],
      ['2027-03', 'มีนาคม 2570', 'มี.ค. 2570', 2570, 2027, 3, 'กิจกรรมพัฒนาผู้เรียน สื่อการสอน งานบุคคล และรายงานผลผู้ปกครอง', 'APP-2027-17,APP-2027-18,APP-2027-19,APP-2027-20,APP-2027-21,APP-2027-22,APP-2027-23,APP-2027-24', '', '']
    ]
  },
  {
    name: MASTER_SHEET_NAMES.CATALOG,
    headerBg: '#1E3A8A',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: [
      'id',
      'week',
      'month',
      'release_date',
      'release_date_th',
      'title',
      'short_title',
      'category',
      'status',
      'progress',
      'slug',
      'local_path',
      'description',
      'features_json',
      'sheets_csv',
      'custom_settings_csv',
      'assigned_agent',
      'drive_folder_id',
      'drive_folder_url',
      'sheet_file_id',
      'copy_url',
      'setup_steps_json'
    ],
    columnWidths: [
      120, 75, 100, 115, 115, 260, 170, 170, 120, 90,
      210, 240, 320, 260, 220, 220, 180, 210, 260, 210, 280, 260
    ],
    validations: [
      { column: 9, values: ['planned', 'in_progress', 'completed'] }
    ],
    sampleRows: [
      [
        'APP-2027-01', 'W01A', '2027-01', '2027-01-04', '4 ม.ค. 2570',
        'ระบบเช็คชื่อนักเรียนและสรุปสถิติการมาเรียน', 'เช็คชื่อนักเรียน', 'งานทะเบียน/ชั้นเรียน',
        'completed', 100, 'W01-student-attendance', 'apps/2027-01/W01-student-attendance',
        'เว็บแอพเช็คชื่อนักเรียนรายวันผ่านมือถือหรือคอมพิวเตอร์ รองรับสถานะมา ขาด ลา มาสาย พร้อมสรุปสถิติร้อยละการมาเรียนและแจ้งเตือนนักเรียนกลุ่มเสี่ยง',
        JSON.stringify(['เช็คชื่อรายวันแบบแตะเลือกสถานะพร้อมปุ่มมาเรียนทั้งหมด', 'สรุปสถิติการมาเรียนรายวัน/รายเดือน', 'แจ้งเตือนนักเรียนเวลาเรียนต่ำกว่าเกณฑ์', 'สร้างชีตและหัวตารางอัตโนมัติ']),
        'ตั้งค่า,รายชื่อนักเรียน,บันทึกเช็คชื่อ,สรุปรายเดือน',
        'LATE_CUTOFF_TIME,DEFAULT_CLASSROOM,ATTENDANCE_ALERT_THRESHOLD',
        'gas-architect + dashboard-ui-builder',
        '', '', '', '',
        JSON.stringify(['ทำสำเนา Google Sheets ไปยัง Google Drive ของคุณครู', 'รันเมนู ตั้งค่าระบบเว็บแอพ > สร้างชีตและหัวตารางอัตโนมัติ', 'Deploy เป็น Web App และเริ่มใช้งานได้ทันที'])
      ],
      [
        'APP-2027-02', 'W01B', '2027-01', '2027-01-07', '7 ม.ค. 2570',
        'ระบบส่งงานออนไลน์และตรวจให้คะแนนเก็บ', 'ส่งงานและคะแนนเก็บ', 'วัดผลและประเมินผล',
        'completed', 100, 'W01B-homework-tracker', 'apps/2027-01/W01B-homework-tracker',
        'เว็บแอพจัดการภาระงานและตรวจให้คะแนนเก็บรายวิชา ตรวจสถานะส่งงาน กรอกคะแนนเก็บแบบกลุ่ม และสรุปตารางคะแนนเก็บทั้งห้องพร้อมแจ้งเตือนงานค้าง',
        JSON.stringify(['สร้างรายการชิ้นงานพร้อมคะแนนเต็มและวันครบกำหนด', 'ตรวจและให้คะแนนเก็บแบบกลุ่มพร้อมแนบลิงก์และฟีดแบ็ก', 'ตารางสรุปคะแนนเก็บรายห้องและแจ้งเตือนนักเรียนที่มีงานค้างส่ง']),
        'ตั้งค่า,รายชื่อนักเรียน,รายการชิ้นงาน,บันทึกการส่งงานและคะแนน',
        'SUBJECT_NAME,MAX_TOTAL_SCORE,ALLOW_LATE_SUBMISSION',
        'gas-architect + dashboard-ui-builder',
        '', '', '', '',
        JSON.stringify(['คัดลอกไฟล์ Google Sheets ต้นฉบับ', 'ตั้งค่าชื่อวิชาและคะแนนเก็บรวมในชีตตั้งค่า', 'Deploy เป็น Web App แล้วเริ่มตรวจให้คะแนนเก็บได้ทันที'])
      ],
      [
        'APP-2027-03', 'W02A', '2027-01', '2027-01-11', '11 ม.ค. 2570',
        'ระบบสุ่มชื่อ แบ่งกลุ่ม และสะสมแต้มความดี', 'สุ่มชื่อและแต้มความดี', 'กิจกรรมในชั้นเรียน',
        'planned', 0, 'W02A-classroom-gamification', 'apps/2027-01/W02A-classroom-gamification',
        'เว็บแอพช่วยสร้างบรรยากาศการเรียนรู้เชิงรุก วงล้อสุ่มชื่อ แบ่งกลุ่มอัตโนมัติ และกระดานแต้มความดี',
        JSON.stringify(['วงล้อสุ่มชื่อพร้อมโหมดไม่ซ้ำ', 'แบ่งกลุ่มอัตโนมัติแบบสมดุล', 'สะสมแต้มความดีและ Leaderboard']),
        'ตั้งค่า,รายชื่อนักเรียน,ประวัติแต้มความดี,เกณฑ์รางวัลและเหรียญตรา',
        'DEFAULT_GROUP_SIZE,ENABLE_SOUND_FX,POINTS_PER_BADGE',
        'gas-architect + dashboard-ui-builder',
        '', '', '', '',
        JSON.stringify(['คัดลอกไฟล์ต้นฉบับและสร้างชีตอัตโนมัติ', 'วางรายชื่อนักเรียนและตั้งค่าเกณฑ์รางวัล', 'Deploy เป็น Web App เพื่อเปิดหน้าชั้นเรียน'])
      ]
    ]
  },
  {
    name: MASTER_SHEET_NAMES.LOGS,
    headerBg: '#334155',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['timestamp', 'action', 'app_code', 'status', 'message', 'details'],
    columnWidths: [180, 190, 130, 110, 320, 320],
    sampleRows: [
      ['2027-01-01T00:00:00Z', 'INIT_MASTER', 'SYSTEM', 'SUCCESS', 'สร้างโครงสร้างศูนย์ควบคุม KruHub (2 เว็บแอพ/สัปดาห์ จันทร์ & พฤหัสบดี) เรียบร้อย', 'Master Control v2.0']
    ]
  },
  {
    name: MASTER_SHEET_NAMES.IDEAS,
    headerBg: '#4F46E5',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: [
      'idea_id',
      'title',
      'category',
      'target_quarter',
      'status',
      'score_total',
      'complexity',
      'pain_point',
      'proposed_sheets',
      'suggested_by',
      'promoted_to_app_id'
    ],
    columnWidths: [125, 260, 175, 115, 130, 100, 140, 320, 260, 180, 140],
    validations: [
      { column: 5, values: ['approved_queue', 'brainstorming', 'promoted', 'archived'] }
    ],
    sampleRows: [
      [
        'IDEA-2027-01',
        'ระบบบันทึก PLC และสะสมชั่วโมง วPA ครู',
        'งานพัฒนาวิชาชีพ (วPA/PLC)',
        'Q2 2027',
        'approved_queue',
        96,
        'ปานกลาง (2-3 วัน)',
        'ครูต้องจดบันทึกวงรอบ PLC ลงสมุดกระดาษและรวมชั่วโมงย้อนหลังเองทุกปลายปีงบประมาณเพื่อประกอบการประเมิน วPA',
        'ตั้งค่า,รายชื่อครูและกลุ่ม PLC,บันทึกวงรอบ PLC,สรุปชั่วโมง วPA รายปี',
        'SubAgent: idea-strategist',
        ''
      ],
      [
        'IDEA-2027-02',
        'ระบบแบบทดสอบออนไลน์จับเวลาและตรวจคะแนนอัตโนมัติ',
        'วัดผลและประเมินผล',
        'Q2 2027',
        'approved_queue',
        95,
        'ปานกลาง (2-3 วัน)',
        'ครูต้องการจัดสอบเก็บคะแนนหรือทดสอบก่อน-หลังเรียนแบบจับเวลาและสรุปผลวิเคราะห์ข้อสอบรายข้อทันที',
        'ตั้งค่า,คลังข้อสอบ,รอบการสอบ,ผลคะแนนและวิเคราะห์ข้อสอบ',
        'SubAgent: idea-strategist',
        ''
      ]
    ]
  }
];

/**
 * สร้างเมนูศูนย์ควบคุมบน Google Sheets
 */
function onOpen() {
  try {
    const ui = SpreadsheetApp.getUi();
    ui.createMenu('🎛️ ศูนย์ควบคุมคลังเว็บแอพ (KruHub)')
      .addItem('🚀 สร้างชีตศูนย์ควบคุมอัตโนมัติ (5 ชีต)', 'setupMasterSheets')
      .addSeparator()
      .addItem('📁 สร้าง Workspace เว็บแอพตามรหัส...', 'promptCreateWeeklyAppWorkspace')
      .addItem('⚡ รัน Automation รอบถัดไปทันที', 'biWeeklyAutomationTrigger')
      .addSeparator()
      .addItem('⏰ ติดตั้ง Trigger อัตโนมัติ (จันทร์ & พฤหัสบดี 07:00)', 'installBiWeeklyTriggers')
      .addItem('🗑️ ลบ Trigger อัตโนมัติทั้งหมด', 'removeWeeklyTriggers')
      .addToUi();
  } catch (err) {
    if (typeof Logger !== 'undefined') {
      Logger.log('Master onOpen skipped UI: ' + err.message);
    }
  }
}

/**
 * สร้างชีตศูนย์ควบคุมทั้ง 5 ชีตแบบ Idempotent (ไม่ทับข้อมูลเดิม)
 * @returns {Object}
 */
function setupMasterSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('ไม่พบ Spreadsheet ศูนย์ควบคุม');

  const created = [];
  const existing = [];

  MASTER_SCHEMAS.forEach(function (schema) {
    let sheet = ss.getSheetByName(schema.name);
    let isNew = false;
    if (!sheet) {
      sheet = ss.insertSheet(schema.name);
      isNew = true;
      created.push(schema.name);
    } else {
      existing.push(schema.name);
    }

    const numCols = schema.headers.length;
    const isHeaderEmpty =
      sheet.getLastRow() === 0 ||
      sheet
        .getRange(1, 1, 1, numCols)
        .getValues()[0]
        .every(function (v) {
          return v === '' || v === null || v === undefined;
        });

    if (isHeaderEmpty) {
      sheet.getRange(1, 1, 1, numCols).setValues([schema.headers]);
    }

    const headerRange = sheet.getRange(1, 1, 1, numCols);
    headerRange
      .setBackground(schema.headerBg || '#1E3A8A')
      .setFontColor(schema.headerFontColor || '#FFFFFF')
      .setFontWeight('bold')
      .setVerticalAlignment('middle');

    if (typeof sheet.setFrozenRows === 'function') {
      sheet.setFrozenRows(schema.freezeRows || 1);
    }
    if (Array.isArray(schema.columnWidths) && typeof sheet.setColumnWidth === 'function') {
      schema.columnWidths.forEach(function (w, idx) {
        if (w && idx < numCols) sheet.setColumnWidth(idx + 1, w);
      });
    }
    if (Array.isArray(schema.validations) && typeof SpreadsheetApp.newDataValidation === 'function') {
      schema.validations.forEach(function (v) {
        const rule = SpreadsheetApp.newDataValidation()
          .requireValueInList(v.values, true)
          .setAllowInvalid(false)
          .build();
        sheet.getRange(2, v.column, 500, 1).setDataValidation(rule);
      });
    }

    if (schema.name === MASTER_SHEET_NAMES.SETTINGS && Array.isArray(schema.defaultRows)) {
      const existingKeys = {};
      if (sheet.getLastRow() >= 2) {
        sheet
          .getRange(2, 1, sheet.getLastRow() - 1, 1)
          .getValues()
          .forEach(function (r) {
            const k = String(r[0] || '').trim();
            if (k) existingKeys[k] = true;
          });
      }
      const missingRows = schema.defaultRows.filter(function (r) {
        return !existingKeys[String(r[0]).trim()];
      });
      if (missingRows.length > 0) {
        const startRow = Math.max(sheet.getLastRow() + 1, 2);
        sheet.getRange(startRow, 1, missingRows.length, 4).setValues(missingRows);
      }
    } else if (isNew && Array.isArray(schema.sampleRows) && schema.sampleRows.length > 0) {
      sheet.getRange(2, 1, schema.sampleRows.length, numCols).setValues(schema.sampleRows);
    }
  });

  return {
    ok: true,
    createdSheets: created,
    existingSheets: existing
  };
}

function _getMasterConfig_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(MASTER_SHEET_NAMES.SETTINGS);
  if (!sheet) {
    setupMasterSheets();
    sheet = ss.getSheetByName(MASTER_SHEET_NAMES.SETTINGS);
  }
  const config = {};
  if (sheet && sheet.getLastRow() >= 2) {
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues();
    rows.forEach(function (r) {
      const key = String(r[0] || '').trim();
      if (key) config[key] = String(r[2] !== undefined && r[2] !== null ? r[2] : '').trim();
    });
  }
  return config;
}

function _appendMasterLog_(action, appCode, status, message, details) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let logSheet = ss.getSheetByName(MASTER_SHEET_NAMES.LOGS);
    if (!logSheet) {
      setupMasterSheets();
      logSheet = ss.getSheetByName(MASTER_SHEET_NAMES.LOGS);
    }
    const detailStr =
      typeof details === 'string' ? details : details ? JSON.stringify(details) : '';
    const nextRow = Math.max(logSheet.getLastRow() + 1, 2);
    logSheet
      .getRange(nextRow, 1, 1, 6)
      .setValues([[new Date().toISOString(), action, appCode || '-', status, message, detailStr]]);
  } catch (e) {
    if (typeof Logger !== 'undefined') {
      Logger.log('Failed to write master log: ' + e.message);
    }
  }
}

function _getOrCreateSubFolder_(parentFolder, folderName) {
  const iter = parentFolder.getFoldersByName(folderName);
  if (iter.hasNext()) {
    return iter.next();
  }
  return parentFolder.createFolder(folderName);
}

function _sheetToObjects_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  const data = sheet.getRange(1, 1, lastRow, lastCol).getValues();
  const headers = data[0].map(function (h) {
    return String(h || '').trim();
  });

  const rows = [];
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const isEmpty = row.every(function (v) {
      return v === '' || v === null || v === undefined;
    });
    if (isEmpty) continue;
    const obj = { __rowNumber: i + 1 };
    headers.forEach(function (h, idx) {
      if (h) obj[h] = row[idx];
    });
    rows.push(obj);
  }
  return rows;
}

function promptCreateWeeklyAppWorkspace() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt(
    'สร้าง Workspace เว็บแอพรายสัปดาห์ (KruHub)',
    'กรุณาระบุรหัสเว็บแอพจากชีต "คลังเว็บแอพ" (เช่น APP-2027-03):',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const appCode = String(res.getResponseText() || '').trim();
  if (!appCode) return;

  const result = createWeeklyAppWorkspace(appCode);
  ui.alert(
    result.ok ? 'สร้าง Workspace สำเร็จ' : 'ไม่สามารถสร้าง Workspace ได้',
    result.ok
      ? 'รหัส: ' + result.appCode + '\nโฟลเดอร์: ' + result.folderUrl + '\nลิงก์คัดลอก: ' + result.copyUrl
      : result.error,
    ui.ButtonSet.OK
  );
}

/**
 * สร้าง Workspace สำหรับเว็บแอพตาม appCode
 * @param {string} appCode เช่น "APP-2027-03"
 * @returns {Object}
 */
function createWeeklyAppWorkspace(appCode) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const catalogSheet = ss.getSheetByName(MASTER_SHEET_NAMES.CATALOG);
  if (!catalogSheet) {
    setupMasterSheets();
    throw new Error('เพิ่งสร้างชีตคลังเว็บแอพ กรุณากรอกข้อมูลแล้วลองใหม่อีกครั้ง');
  }

  const config = _getMasterConfig_();
  const rootFolderId = config.DRIVE_ROOT_FOLDER_ID || DEFAULT_DRIVE_ROOT_FOLDER_ID;
  const monthlyRootName = config.MONTHLY_APPS_FOLDER_NAME || DEFAULT_MONTHLY_ROOT_NAME;
  const templateSheetId = config.TEMPLATE_SHEET_ID || '';

  const headers = catalogSheet
    .getRange(1, 1, 1, catalogSheet.getLastColumn())
    .getValues()[0]
    .map(function (h) {
      return String(h || '').trim();
    });
  const apps = _sheetToObjects_(catalogSheet);
  const targetApp = apps.find(function (a) {
    return String(a.id || '').trim() === String(appCode || '').trim();
  });

  if (!targetApp) {
    const errMsg = 'ไม่พบรหัสเว็บแอพ "' + appCode + '" ในชีต "' + MASTER_SHEET_NAMES.CATALOG + '"';
    _appendMasterLog_('CREATE_WORKSPACE', appCode, 'ERROR', errMsg, '');
    return { ok: false, error: errMsg };
  }

  try {
    const rootFolder = DriveApp.getFolderById(rootFolderId);
    const monthlyRootFolder = _getOrCreateSubFolder_(rootFolder, monthlyRootName);
    const monthFolderName = String(targetApp.month || '2027-01').trim();
    const monthFolder = _getOrCreateSubFolder_(monthlyRootFolder, monthFolderName);

    const slugName = String(targetApp.slug || targetApp.id).trim();
    const appFolder = _getOrCreateSubFolder_(monthFolder, slugName);

    const sheetTitle = targetApp.id + '_' + slugName + ' (' + targetApp.short_title + ')';
    let newSheetId = '';
    let copiedFromTemplate = false;

    if (templateSheetId) {
      const templateFile = DriveApp.getFileById(templateSheetId);
      const copiedFile = templateFile.makeCopy(sheetTitle, appFolder);
      newSheetId = copiedFile.getId();
      copiedFromTemplate = true;
    } else {
      const createdSs = SpreadsheetApp.create(sheetTitle);
      newSheetId = createdSs.getId();
      const createdFile = DriveApp.getFileById(newSheetId);
      if (typeof createdFile.moveTo === 'function') {
        createdFile.moveTo(appFolder);
      } else {
        appFolder.addFile(createdFile);
      }
    }

    const folderId = appFolder.getId();
    const folderUrl = 'https://drive.google.com/drive/folders/' + folderId;
    const copyUrl = 'https://docs.google.com/spreadsheets/d/' + newSheetId + '/copy';

    const rowNum = targetApp.__rowNumber;
    const updates = {
      status: 'in_progress',
      progress: Number(targetApp.progress || 0) > 25 ? Number(targetApp.progress) : 25,
      drive_folder_id: folderId,
      drive_folder_url: folderUrl,
      sheet_file_id: newSheetId,
      copy_url: copyUrl
    };

    Object.keys(updates).forEach(function (colName) {
      const colIdx = headers.indexOf(colName);
      if (colIdx !== -1) {
        catalogSheet.getRange(rowNum, colIdx + 1, 1, 1).setValue(updates[colName]);
      }
    });

    _syncMonthFolderInCalendar_(ss, monthFolderName, monthFolder.getId());

    const result = {
      ok: true,
      appCode: targetApp.id,
      month: monthFolderName,
      slug: slugName,
      folderId: folderId,
      folderUrl: folderUrl,
      sheetFileId: newSheetId,
      copyUrl: copyUrl,
      copiedFromTemplate: copiedFromTemplate,
      status: 'in_progress'
    };

    _appendMasterLog_(
      'CREATE_WORKSPACE',
      targetApp.id,
      'SUCCESS',
      'สร้างโฟลเดอร์และไฟล์ Google Sheet สำเร็จ (' + (copiedFromTemplate ? 'คัดลอกจาก Template พร้อม Script' : 'สร้างไฟล์ใหม่') + ')',
      result
    );

    return result;
  } catch (err) {
    _appendMasterLog_('CREATE_WORKSPACE', appCode, 'ERROR', 'เกิดข้อผิดพลาด: ' + err.message, '');
    return { ok: false, error: err.message };
  }
}

function _syncMonthFolderInCalendar_(ss, monthId, monthFolderId) {
  const calSheet = ss.getSheetByName(MASTER_SHEET_NAMES.CALENDAR);
  if (!calSheet || calSheet.getLastRow() < 2) return;
  const headers = calSheet
    .getRange(1, 1, 1, calSheet.getLastColumn())
    .getValues()[0]
    .map(function (h) {
      return String(h || '').trim();
    });
  const rows = _sheetToObjects_(calSheet);
  const match = rows.find(function (r) {
    return String(r.month_id || '').trim() === monthId;
  });
  if (!match) return;

  const idCol = headers.indexOf('drive_folder_id');
  const urlCol = headers.indexOf('drive_folder_url');
  if (idCol !== -1 && !match.drive_folder_id) {
    calSheet.getRange(match.__rowNumber, idCol + 1, 1, 1).setValue(monthFolderId);
  }
  if (urlCol !== -1 && !match.drive_folder_url) {
    calSheet
      .getRange(match.__rowNumber, urlCol + 1, 1, 1)
      .setValue('https://drive.google.com/drive/folders/' + monthFolderId);
  }
}

/**
 * ฟังก์ชันทำงานอัตโนมัติสัปดาห์ละ 2 ครั้ง (จันทร์ & พฤหัสบดี 07:00 น.)
 * ค้นหาเว็บแอพสถานะ "planned" รอบถัดไป แล้วสร้าง Workspace ให้อัตโนมัติ
 * @param {Date=} referenceDate
 * @returns {Object}
 */
function biWeeklyAutomationTrigger(referenceDate) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const catalogSheet = ss.getSheetByName(MASTER_SHEET_NAMES.CATALOG);
  if (!catalogSheet) {
    setupMasterSheets();
    _appendMasterLog_('BIWEEKLY_TRIGGER', 'SYSTEM', 'SKIPPED', 'ไม่พบชีตคลังเว็บแอพ ระบบสร้างโครงสร้างใหม่แล้ว', '');
    return { ok: false, reason: 'CATALOG_INITIALIZED' };
  }

  const apps = _sheetToObjects_(catalogSheet);
  const plannedApps = apps
    .filter(function (a) {
      return String(a.status || '').trim().toLowerCase() === 'planned';
    })
    .sort(function (a, b) {
      return String(a.release_date || '').localeCompare(String(b.release_date || ''));
    });

  if (plannedApps.length === 0) {
    _appendMasterLog_('BIWEEKLY_TRIGGER', 'SYSTEM', 'SKIPPED', 'ไม่มีเว็บแอพสถานะ planned คงเหลือในแผนพัฒนา', '');
    return { ok: true, skipped: true, reason: 'NO_PLANNED_APPS' };
  }

  const now = referenceDate instanceof Date ? referenceDate : new Date();
  const windowMs = now.getTime() + 4 * 24 * 60 * 60 * 1000;

  const upcoming =
    plannedApps.find(function (a) {
      const d = new Date(String(a.release_date || ''));
      return !isNaN(d.getTime()) && d.getTime() <= windowMs;
    }) || plannedApps[0];

  _appendMasterLog_(
    'BIWEEKLY_TRIGGER',
    upcoming.id,
    'INFO',
    'ตรวจพบเว็บแอพเป้าหมายรอบถัดไป (สัปดาห์ละ 2 แอพ): ' + upcoming.title,
    { releaseDate: upcoming.release_date, week: upcoming.week }
  );

  return createWeeklyAppWorkspace(upcoming.id);
}

/**
 * Alias สำหรับความเข้ากันได้ย้อนหลัง (เรียก biWeeklyAutomationTrigger)
 */
function weeklyAutomationTrigger(referenceDate) {
  return biWeeklyAutomationTrigger(referenceDate);
}

/**
 * ติดตั้ง Time-based Trigger สัปดาห์ละ 2 ครั้ง:
 * 1) ทุกวันจันทร์ 07:00 น. (Asia/Bangkok)
 * 2) ทุกวันพฤหัสบดี 07:00 น. (Asia/Bangkok)
 * ลบ Trigger เก่าที่ซ้ำซ้อนออกก่อนสร้างใหม่ทุกครั้ง
 * @returns {Object}
 */
function installBiWeeklyTriggers() {
  const removed = removeWeeklyTriggers();

  const mondayTrigger = ScriptApp.newTrigger('biWeeklyAutomationTrigger')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY)
    .atHour(7)
    .create();

  const thursdayTrigger = ScriptApp.newTrigger('biWeeklyAutomationTrigger')
    .timeBased()
    .onWeekDay(ScriptApp.WeekDay.THURSDAY)
    .atHour(7)
    .create();

  const triggerIds = [
    typeof mondayTrigger.getUniqueId === 'function' ? mondayTrigger.getUniqueId() : 'monday_07',
    typeof thursdayTrigger.getUniqueId === 'function' ? thursdayTrigger.getUniqueId() : 'thursday_07'
  ];

  _appendMasterLog_(
    'INSTALL_TRIGGERS',
    'SYSTEM',
    'SUCCESS',
    'ติดตั้ง Trigger อัตโนมัติสัปดาห์ละ 2 ครั้ง (จันทร์ & พฤหัสบดี 07:00 น.) สำเร็จ',
    { removedOldCount: removed, triggerIds: triggerIds }
  );

  return {
    ok: true,
    removedOldCount: removed,
    triggerCount: 2,
    triggerIds: triggerIds,
    schedule: 'EVERY_MONDAY_AND_THURSDAY_07_00_ASIA_BANGKOK'
  };
}

/**
 * Alias สำหรับความเข้ากันได้ย้อนหลัง
 */
function installWeeklyTrigger() {
  return installBiWeeklyTriggers();
}

/**
 * ลบ Trigger เดิมทั้งหมดของระบบ Automation
 * @returns {number}
 */
function removeWeeklyTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  let removed = 0;
  triggers.forEach(function (t) {
    const fn = t.getHandlerFunction();
    if (fn === 'biWeeklyAutomationTrigger' || fn === 'weeklyAutomationTrigger') {
      ScriptApp.deleteTrigger(t);
      removed++;
    }
  });
  return removed;
}

function _safeParseJsonArray_(val) {
  if (Array.isArray(val)) return val;
  const str = String(val || '').trim();
  if (!str) return [];
  try {
    const parsed = JSON.parse(str);
    return Array.isArray(parsed) ? parsed : [String(parsed)];
  } catch (e) {
    return str
      .split(',')
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }
}

function _splitCsv_(val) {
  if (Array.isArray(val)) return val;
  return String(val || '')
    .split(',')
    .map(function (s) {
      return s.trim();
    })
    .filter(Boolean);
}

/**
 * สร้าง JSON Feed { project, months, apps, ideas } สำหรับ KruHub Web Dashboard
 * @param {Object=} queryParams
 * @returns {Object}
 */
function buildCatalogFeedJson(queryParams) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const config = _getMasterConfig_();
  const calSheet = ss.getSheetByName(MASTER_SHEET_NAMES.CALENDAR);
  const catalogSheet = ss.getSheetByName(MASTER_SHEET_NAMES.CATALOG);
  const ideasSheet = ss.getSheetByName(MASTER_SHEET_NAMES.IDEAS);

  const rootFolderId = config.DRIVE_ROOT_FOLDER_ID || DEFAULT_DRIVE_ROOT_FOLDER_ID;
  const masterSheetId = typeof ss.getId === 'function' ? ss.getId() : '';

  const months = _sheetToObjects_(calSheet).map(function (m) {
    return {
      id: String(m.month_id || '').trim(),
      label: String(m.label || '').trim(),
      shortLabel: String(m.short_label || '').trim(),
      yearBE: Number(m.year_be) || 2570,
      yearCE: Number(m.year_ce) || 2027,
      monthNumber: Number(m.month_number) || 1,
      theme: String(m.theme || '').trim(),
      appIds: _splitCsv_(m.app_ids),
      driveFolderId: String(m.drive_folder_id || '').trim(),
      driveFolderUrl: String(m.drive_folder_url || '').trim()
    };
  });

  let apps = _sheetToObjects_(catalogSheet).map(function (a) {
    return {
      id: String(a.id || '').trim(),
      week: String(a.week || '').trim(),
      month: String(a.month || '').trim(),
      releaseDate: String(a.release_date || '').trim(),
      releaseDateTh: String(a.release_date_th || '').trim(),
      title: String(a.title || '').trim(),
      shortTitle: String(a.short_title || '').trim(),
      category: String(a.category || '').trim(),
      status: String(a.status || 'planned').trim(),
      progress: Number(a.progress) || 0,
      slug: String(a.slug || '').trim(),
      localPath: String(a.local_path || '').trim(),
      description: String(a.description || '').trim(),
      features: _safeParseJsonArray_(a.features_json),
      sheets: _splitCsv_(a.sheets_csv),
      customSettingsKeys: _splitCsv_(a.custom_settings_csv),
      assignedAgent: String(a.assigned_agent || '').trim(),
      driveFolderId: String(a.drive_folder_id || '').trim(),
      driveFolderUrl: String(a.drive_folder_url || '').trim(),
      sheetFileId: String(a.sheet_file_id || '').trim(),
      copyUrl: String(a.copy_url || '').trim(),
      setupSteps: _safeParseJsonArray_(a.setup_steps_json)
    };
  });

  const ideas = _sheetToObjects_(ideasSheet).map(function (idea) {
    return {
      id: String(idea.idea_id || '').trim(),
      title: String(idea.title || '').trim(),
      category: String(idea.category || '').trim(),
      targetQuarter: String(idea.target_quarter || 'Q2 2027').trim(),
      status: String(idea.status || 'brainstorming').trim(),
      scoreTotal: Number(idea.score_total) || 0,
      complexity: String(idea.complexity || '').trim(),
      painPoint: String(idea.pain_point || '').trim(),
      proposedSheets: _splitCsv_(idea.proposed_sheets),
      suggestedBy: String(idea.suggested_by || '').trim(),
      promotedToAppId: String(idea.promoted_to_app_id || '').trim()
    };
  });

  if (queryParams && queryParams.month) {
    const targetMonth = String(queryParams.month).trim();
    apps = apps.filter(function (a) {
      return a.month === targetMonth;
    });
  }
  if (queryParams && queryParams.status) {
    const targetStatus = String(queryParams.status).trim().toLowerCase();
    apps = apps.filter(function (a) {
      return a.status.toLowerCase() === targetStatus;
    });
  }

  return {
    project: {
      name: config.PROJECT_NAME || KRUHUB_DEFAULTS.NAME,
      tagline: config.PROJECT_TAGLINE || KRUHUB_DEFAULTS.TAGLINE,
      subtitle: config.PROJECT_SUBTITLE || KRUHUB_DEFAULTS.SUBTITLE,
      developer: config.DEVELOPER_NAME || KRUHUB_DEFAULTS.DEVELOPER,
      copyright: KRUHUB_DEFAULTS.COPYRIGHT,
      licenseNotice: config.LICENSE_NOTICE || KRUHUB_DEFAULTS.LICENSE_NOTICE,
      cadence: config.CADENCE || KRUHUB_DEFAULTS.CADENCE,
      appsPerWeek: KRUHUB_DEFAULTS.APPS_PER_WEEK,
      releaseDays: KRUHUB_DEFAULTS.RELEASE_DAYS.slice(),
      driveRootFolderId: rootFolderId,
      driveRootUrl: 'https://drive.google.com/drive/folders/' + rootFolderId,
      masterFolderId: config.MASTER_FOLDER_ID || '',
      masterSheetId: masterSheetId,
      masterCopyUrl: masterSheetId
        ? 'https://docs.google.com/spreadsheets/d/' + masterSheetId + '/copy'
        : '',
      liveJsonApiUrl: config.LIVE_JSON_API_URL || '',
      lastUpdated: new Date().toISOString()
    },
    months: months,
    apps: apps,
    ideas: ideas
  };
}

/**
 * Web App GET Endpoint: ส่งออก JSON Feed { project, months, apps, ideas }
 */
function doGet(e) {
  const params = e && e.parameter ? e.parameter : {};
  const config = _getMasterConfig_();

  if (String(config.ALLOW_PUBLIC || 'TRUE').toUpperCase() === 'FALSE') {
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: 'JSON feed is disabled (ALLOW_PUBLIC=FALSE)' })
    ).setMimeType(ContentService.MimeType.JSON);
  }

  const payload = buildCatalogFeedJson(params);
  return ContentService.createTextOutput(JSON.stringify(payload, null, 2)).setMimeType(
    ContentService.MimeType.JSON
  );
}

/**
 * Web App POST Endpoint: รับข้อเสนอไอเดียเว็บแอพใหม่จากหน้า KruHub UI แล้วบันทึกลงชีต "คลังไอเดียแอพ"
 * @param {Object} e
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  try {
    let body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    } else if (e && e.parameter) {
      body = e.parameter;
    }

    const title = String(body.title || '').trim();
    if (!title) {
      return ContentService.createTextOutput(
        JSON.stringify({ ok: false, error: 'กรุณาระบุชื่อไอเดียเว็บแอพ (title)' })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    let ideasSheet = ss.getSheetByName(MASTER_SHEET_NAMES.IDEAS);
    if (!ideasSheet) {
      setupMasterSheets();
      ideasSheet = ss.getSheetByName(MASTER_SHEET_NAMES.IDEAS);
    }

    const existingIdeas = _sheetToObjects_(ideasSheet);
    let ideaId = String(body.idea_id || body.id || '').trim();
    if (!ideaId) {
      ideaId = 'IDEA-2027-' + String(existingIdeas.length + 1).padStart(2, '0');
      while (
        existingIdeas.some(function (i) {
          return String(i.idea_id || '').trim() === ideaId;
        })
      ) {
        const num = Number(ideaId.replace(/^IDEA-2027-/, '')) || existingIdeas.length + 1;
        ideaId = 'IDEA-2027-' + String(num + 1).padStart(2, '0');
      }
    }

    const category = String(body.category || 'งานโรงเรียนทั่วไป').trim();
    const targetQuarter = String(body.target_quarter || body.targetQuarter || 'Q2 2027').trim();
    const status = String(body.status || 'brainstorming').trim();
    const scoreTotal = Number(body.score_total || body.scoreTotal) || 80;
    const complexity = String(body.complexity || 'ปานกลาง (2-3 วัน)').trim();
    const painPoint = String(body.pain_point || body.painPoint || '').trim();
    const proposedSheets = Array.isArray(body.proposed_sheets || body.proposedSheets)
      ? (body.proposed_sheets || body.proposedSheets).join(',')
      : String(body.proposed_sheets || body.proposedSheets || 'ตั้งค่า,ข้อมูลหลัก').trim();
    const suggestedBy = String(body.suggested_by || body.suggestedBy || 'ครูผู้ใช้งาน KruHub').trim();
    const promotedToAppId = String(body.promoted_to_app_id || body.promotedToAppId || '').trim();

    const nextRow = Math.max(ideasSheet.getLastRow() + 1, 2);
    ideasSheet
      .getRange(nextRow, 1, 1, 11)
      .setValues([[
        ideaId,
        title,
        category,
        targetQuarter,
        status,
        scoreTotal,
        complexity,
        painPoint,
        proposedSheets,
        suggestedBy,
        promotedToAppId
      ]]);

    const savedIdea = {
      id: ideaId,
      title: title,
      category: category,
      targetQuarter: targetQuarter,
      status: status,
      scoreTotal: scoreTotal,
      complexity: complexity,
      painPoint: painPoint,
      proposedSheets: _splitCsv_(proposedSheets),
      suggestedBy: suggestedBy,
      promotedToAppId: promotedToAppId
    };

    _appendMasterLog_(
      'SUBMIT_IDEA',
      ideaId,
      'SUCCESS',
      'บันทึกไอเดียใหม่จากครูลงชีต "คลังไอเดียแอพ": ' + title,
      { suggestedBy: suggestedBy, category: category }
    );

    return ContentService.createTextOutput(
      JSON.stringify({ ok: true, idea: savedIdea })
    ).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    _appendMasterLog_('SUBMIT_IDEA', 'IDEA', 'ERROR', 'ไม่สามารถบันทึกไอเดียได้: ' + err.message, '');
    return ContentService.createTextOutput(
      JSON.stringify({ ok: false, error: err.message })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    DEFAULT_DRIVE_ROOT_FOLDER_ID: DEFAULT_DRIVE_ROOT_FOLDER_ID,
    KRUHUB_DEFAULTS: KRUHUB_DEFAULTS,
    MASTER_SHEET_NAMES: MASTER_SHEET_NAMES,
    MASTER_SCHEMAS: MASTER_SCHEMAS,
    onOpen: onOpen,
    setupMasterSheets: setupMasterSheets,
    createWeeklyAppWorkspace: createWeeklyAppWorkspace,
    biWeeklyAutomationTrigger: biWeeklyAutomationTrigger,
    weeklyAutomationTrigger: weeklyAutomationTrigger,
    installBiWeeklyTriggers: installBiWeeklyTriggers,
    installWeeklyTrigger: installWeeklyTrigger,
    removeWeeklyTriggers: removeWeeklyTriggers,
    buildCatalogFeedJson: buildCatalogFeedJson,
    doGet: doGet,
    doPost: doPost
  };
}
