/**
 * ============================================================================
 * Code.gs — เทมเพลตมาตรฐาน Web App สำหรับโครงการ "คลังเว็บแอพแจกครู"
 * ============================================================================
 * วิธีใช้งาน:
 * 1. กำหนดโครงสร้างชีตเฉพาะของเว็บแอพใน APP_SPECIFIC_SCHEMAS
 * 2. กำหนดคีย์ตั้งค่าเพิ่มเติม (ถ้ามี) ใน APP_CUSTOM_SETTINGS_ROWS
 * 3. รันเมนู "⚙️ ตั้งค่าระบบเว็บแอพ > 🚀 สร้างชีตและหัวตารางอัตโนมัติ"
 * 4. Deploy เป็น Web App
 */

/**
 * ตัวอย่างคีย์ตั้งค่าเฉพาะแอพ (สามารถแก้ไข/เพิ่มเติมได้ในแต่ละสัปดาห์)
 */
const APP_CUSTOM_SETTINGS_ROWS = [
  // ['CUSTOM_KEY', 'ชื่อการตั้งค่าเฉพาะ', 'ค่าเริ่มต้น', 'คำอธิบาย']
];

/**
 * ตัวอย่างโครงสร้างชีตข้อมูลเฉพาะแอพ
 */
const APP_SPECIFIC_SCHEMAS = [
  {
    name: 'ข้อมูลหลัก',
    headerBg: '#1E3A8A',
    headerFontColor: '#FFFFFF',
    freezeRows: 1,
    headers: ['id', 'title', 'category', 'status', 'created_at', 'note'],
    columnWidths: [120, 240, 160, 120, 170, 260],
    validations: [
      { column: 4, values: ['เปิดใช้งาน', 'รอดำเนินการ', 'ปิดงาน'] }
    ],
    sampleRows: [
      ['REC-001', 'รายการตัวอย่างที่ 1', 'ทั่วไป', 'เปิดใช้งาน', '2027-01-04 08:30:00', 'ข้อมูลตัวอย่างอัตโนมัติ']
    ]
  }
];

/**
 * จุดเริ่มต้นการเปิดหน้าเว็บแอพ (HTTP GET)
 * @param {Object} e
 * @returns {GoogleAppsScript.HTML.HtmlOutput}
 */
function doGet(e) {
  const publicConfig = getPublicConfig();
  const template = HtmlService.createTemplateFromFile('Index');
  template.initialConfig = JSON.stringify(publicConfig);

  return template
    .evaluate()
    .setTitle(publicConfig.appTitle || 'คลังเว็บแอพแจกครู')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * API ดึงข้อมูลเริ่มต้นสำหรับหน้าเว็บแอพ (Bootstrap)
 * @returns {Object}
 */
function apiGetBootstrapData() {
  const config = getPublicConfig();
  const settingsList = getSettingsRows();
  const health = checkDatabaseHealth();

  return {
    ok: true,
    config: config,
    settingsList: settingsList,
    health: health,
    serverTime: new Date().toISOString()
  };
}

/**
 * API สั่งสร้างชีตและหัวตารางอัตโนมัติจากหน้าเว็บแอพ
 * @returns {Object}
 */
function apiRunSetup() {
  const setupResult = setupAllSheets();
  return {
    ok: true,
    setup: setupResult,
    config: getPublicConfig(true),
    settingsList: getSettingsRows(),
    health: checkDatabaseHealth()
  };
}

/**
 * API อัปเดตการตั้งค่าในชีต "ตั้งค่า" จากหน้าเว็บแอพ
 * @param {Object} updates
 * @returns {Object}
 */
function apiUpdateSettings(updates) {
  updateAppConfig(updates);
  return {
    ok: true,
    config: getPublicConfig(true),
    settingsList: getSettingsRows()
  };
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    APP_CUSTOM_SETTINGS_ROWS: APP_CUSTOM_SETTINGS_ROWS,
    APP_SPECIFIC_SCHEMAS: APP_SPECIFIC_SCHEMAS,
    doGet: doGet,
    apiGetBootstrapData: apiGetBootstrapData,
    apiRunSetup: apiRunSetup,
    apiUpdateSettings: apiUpdateSettings
  };
}
