/**
 * ============================================================================
 * SettingsService.gs — บริการอ่านและบันทึกค่าจากชีต "ตั้งค่า" พร้อมระบบ Cache
 * โครงการ: คลังเว็บแอพแจกครู (Teacher Web App Hub)
 * ============================================================================
 */

const SETTINGS_CACHE_KEY = 'TEACHER_WEBAPP_CONFIG_V1';
const SETTINGS_CACHE_TTL_SEC = 300; // 5 นาที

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
    return String(dateVal.getHours()).padStart(2, '0') + ':' + String(dateVal.getMinutes()).padStart(2, '0');
  }
  if (typeof Utilities !== 'undefined' && Utilities && typeof Utilities.formatDate === 'function') {
    const hasTime = dateVal.getHours() !== 0 || dateVal.getMinutes() !== 0 || dateVal.getSeconds() !== 0;
    return Utilities.formatDate(dateVal, tz, hasTime ? 'yyyy-MM-dd HH:mm' : 'yyyy-MM-dd');
  }
  return (
    String(y) +
    '-' +
    String(dateVal.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(dateVal.getDate()).padStart(2, '0')
  );
}

/**
 * แปลงค่าจากชีตให้เป็นชนิดข้อมูลที่เหมาะสม (boolean / string)
 * @param {*} rawValue
 * @returns {boolean|string}
 */
function _parseSettingValue_(rawValue) {
  if (typeof rawValue === 'boolean') return rawValue;
  if (rawValue === null || rawValue === undefined) return '';
  if (_isDateObject_(rawValue)) return _formatSheetDateSetting_(rawValue);

  const str = String(rawValue).trim();
  const upper = str.toUpperCase();
  if (upper === 'TRUE') return true;
  if (upper === 'FALSE') return false;
  return str;
}

/**
 * แปลงค่าที่จะบันทึกลงชีตให้เป็นรูปแบบอ่านง่ายใน Google Sheets
 * @param {*} value
 * @returns {string}
 */
function _serializeSettingValue_(value) {
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value === null || value === undefined) return '';
  if (_isDateObject_(value)) return _formatSheetDateSetting_(value);
  return String(value).trim();
}

/**
 * เข้าถึง ScriptCache อย่างปลอดภัย (รองรับกรณีไม่มี CacheService หรือโควตาเต็ม)
 * @returns {GoogleAppsScript.Cache.Cache|null}
 */
function _getSafeCache_() {
  try {
    if (typeof CacheService !== 'undefined' && CacheService && typeof CacheService.getScriptCache === 'function') {
      return CacheService.getScriptCache();
    }
  } catch (e) {
    // fallback gracefully
  }
  return null;
}

/**
 * ล้างแคชการตั้งค่าทั้งหมด
 */
function clearConfigCache() {
  try {
    const cache = _getSafeCache_();
    if (cache) {
      cache.remove(SETTINGS_CACHE_KEY);
    }
  } catch (e) {
    // ignore cache errors
  }
}

/**
 * อ่านค่าตั้งค่าทั้งหมดจากชีต "ตั้งค่า" พร้อม Cache 300 วินาที
 * หากยังไม่มีชีต "ตั้งค่า" จะเรียก setupAllSheets() ให้อัตโนมัติ
 * @param {boolean=} forceRefresh หากเป็น true จะข้ามแคชและอ่านสดจากชีต
 * @returns {Object} ออบเจ็กต์ key -> value
 */
function getAppConfig(forceRefresh) {
  const cache = _getSafeCache_();

  if (!forceRefresh && cache) {
    try {
      const cached = cache.get(SETTINGS_CACHE_KEY);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch (e) {
      // ignore invalid cache JSON
    }
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('ไม่พบ Google Spreadsheet ที่กำลังเปิดใช้งาน');
  }

  const sheetName = typeof SETTINGS_SHEET_NAME !== 'undefined' ? SETTINGS_SHEET_NAME : 'ตั้งค่า';
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    if (typeof setupAllSheets === 'function') {
      setupAllSheets();
      sheet = ss.getSheetByName(sheetName);
    } else {
      throw new Error('ไม่พบชีต "' + sheetName + '" กรุณารัน setupAllSheets() ก่อน');
    }
  }

  const config = {};
  const lastRow = sheet ? sheet.getLastRow() : 0;
  if (lastRow >= 2) {
    const rows = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
    rows.forEach(function (row) {
      const key = String(row[0] || '').trim();
      if (!key) return;
      config[key] = _parseSettingValue_(row[2]);
    });
  }

  if (cache) {
    try {
      cache.put(SETTINGS_CACHE_KEY, JSON.stringify(config), SETTINGS_CACHE_TTL_SEC);
    } catch (e) {
      // gracefully ignore cache put errors
    }
  }

  return config;
}

/**
 * อ่านรายการแถวทั้งหมดของชีต "ตั้งค่า" (รวม label และ description) สำหรับหน้าแก้ไขตั้งค่าใน Web UI
 * @returns {Array<{key: string, label: string, value: string, description: string}>}
 */
function getSettingsRows() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetName = typeof SETTINGS_SHEET_NAME !== 'undefined' ? SETTINGS_SHEET_NAME : 'ตั้งค่า';
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet && typeof setupAllSheets === 'function') {
    setupAllSheets();
    sheet = ss.getSheetByName(sheetName);
  }
  if (!sheet || sheet.getLastRow() < 2) return [];

  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 4).getValues();
  return rows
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

/**
 * คืนค่า Config ที่ปลอดภัยสำหรับส่งไปยังฝั่ง Frontend HTML
 * กรองคีย์ที่เป็นความลับออกอัตโนมัติ และแนบคีย์เฉพาะแอพใน custom
 * @param {boolean=} forceRefresh
 * @returns {Object}
 */
function getPublicConfig(forceRefresh) {
  const config = getAppConfig(forceRefresh);

  const custom = {};
  Object.keys(config).forEach(function (key) {
    if (STANDARD_CONFIG_KEYS.indexOf(key) === -1 && !SENSITIVE_KEY_PATTERN.test(key)) {
      custom[key] = config[key];
    }
  });

  const allowPublicVal =
    typeof config.ALLOW_PUBLIC === 'boolean'
      ? config.ALLOW_PUBLIC
      : String(config.ALLOW_PUBLIC || 'TRUE').toUpperCase() !== 'FALSE';

  const result = {
    appTitle: String(config.APP_TITLE || 'ระบบจัดการเรียนการสอนออนไลน์'),
    schoolName: String(config.SCHOOL_NAME || 'โรงเรียนตัวอย่างวิทยาคม'),
    logoUrl: String(config.LOGO_URL || ''),
    primaryColor: String(config.PRIMARY_COLOR || '#2563EB'),
    academicYear: String(config.ACADEMIC_YEAR || '2570'),
    semester: String(config.SEMESTER || '1'),
    teacherName: String(config.TEACHER_NAME || 'คุณครูผู้ดูแลระบบ'),
    footerText: String(config.FOOTER_TEXT || 'KruHub • พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย'),
    allowPublic: allowPublicVal,
    custom: custom
  };

  // แนบคีย์เฉพาะแอพแบบตรงชื่อไว้ด้วยเพื่อให้ Frontend อ่านง่ายขึ้น
  Object.keys(custom).forEach(function (k) {
    if (!Object.prototype.hasOwnProperty.call(result, k)) {
      result[k] = custom[k];
    }
  });

  return result;
}

/**
 * อัปเดตค่าตั้งค่าในชีต "ตั้งค่า" ตาม key (เพิ่มแถวใหม่หากยังไม่มีคีย์นั้น) และล้างแคช
 * @param {Object|Array<{key:string, value:*, label?:string, description?:string}>} updates
 * @returns {Object} ค่า Config ล่าสุดหลังอัปเดต
 */
function updateAppConfig(updates) {
  if (!updates || typeof updates !== 'object') {
    throw new Error('ข้อมูลการอัปเดตการตั้งค่าไม่ถูกต้อง');
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheetName = typeof SETTINGS_SHEET_NAME !== 'undefined' ? SETTINGS_SHEET_NAME : 'ตั้งค่า';
  let sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    if (typeof setupAllSheets === 'function') {
      setupAllSheets();
      sheet = ss.getSheetByName(sheetName);
    } else {
      throw new Error('ไม่พบชีต "' + sheetName + '"');
    }
  }

  // แปลง updates ให้เป็นรูปแบบมาตรฐาน [{ key, value, label, description }]
  let entries = [];
  if (Array.isArray(updates)) {
    entries = updates.filter(function (item) {
      return item && item.key;
    });
  } else {
    entries = Object.keys(updates).map(function (key) {
      return { key: key, value: updates[key] };
    });
  }

  const lastRow = sheet.getLastRow();
  const keyToRowIndex = {};
  if (lastRow >= 2) {
    const existingKeys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
    existingKeys.forEach(function (r, idx) {
      const k = String(r[0] || '').trim();
      if (k) keyToRowIndex[k] = idx + 2;
    });
  }

  const rowsToAppend = [];

  entries.forEach(function (item) {
    const key = String(item.key).trim();
    if (!key) return;
    const serialized = _serializeSettingValue_(item.value);

    if (keyToRowIndex[key]) {
      sheet.getRange(keyToRowIndex[key], 3, 1, 1).setValue(serialized);
    } else {
      rowsToAppend.push([
        key,
        item.label ? String(item.label).trim() : key,
        serialized,
        item.description ? String(item.description).trim() : ''
      ]);
      keyToRowIndex[key] = lastRow + rowsToAppend.length;
    }
  });

  if (rowsToAppend.length > 0) {
    const startRow = Math.max(sheet.getLastRow() + 1, 2);
    sheet.getRange(startRow, 1, rowsToAppend.length, 4).setValues(rowsToAppend);
  }

  clearConfigCache();
  return getAppConfig(true);
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SETTINGS_CACHE_KEY: SETTINGS_CACHE_KEY,
    SETTINGS_CACHE_TTL_SEC: SETTINGS_CACHE_TTL_SEC,
    getAppConfig: getAppConfig,
    getPublicConfig: getPublicConfig,
    getSettingsRows: getSettingsRows,
    updateAppConfig: updateAppConfig,
    clearConfigCache: clearConfigCache
  };
}
