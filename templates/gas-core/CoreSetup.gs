/**
 * ============================================================================
 * CoreSetup.gs — ระบบสร้างชีตและหัวตารางอัตโนมัติ (Idempotent Auto-Setup Engine)
 * โครงการ: คลังเว็บแอพแจกครู (Teacher Web App Hub)
 * ============================================================================
 * คุณสมบัติหลัก:
 * - สร้างชีตที่ขาดหายไปอัตโนมัติ (รวมถึงชีตมาตรฐาน "ตั้งค่า")
 * - สร้างหัวตารางพร้อมจัดรูปแบบ (สีพื้นหลัง, สีตัวอักษร, ตัวหนา, ตรึงแถวแรก, ความกว้างคอลัมน์)
 * - ใส่ Data Validation (Dropdown) ให้คอลัมน์ที่กำหนด
 * - ปลอดภัย 100% (Idempotent): รันซ้ำกี่ครั้งก็ไม่ลบข้อมูลครู และไม่เขียนทับค่าที่ครูแก้ไขในชีต "ตั้งค่า"
 * - ซิงค์คีย์ตั้งค่าที่ขาดเพิ่มต่อท้ายให้อัตโนมัติเมื่อมีการอัปเดตเวอร์ชันเว็บแอพ
 */

const SETTINGS_SHEET_NAME = 'ตั้งค่า';

/**
 * โครงสร้างมาตรฐานของชีต "ตั้งค่า" ตรงตาม data/settings-standard.json (v1.0.0)
 */
const STANDARD_SETTINGS_SCHEMA = {
  name: SETTINGS_SHEET_NAME,
  headerBg: '#1E3A8A',
  headerFontColor: '#FFFFFF',
  freezeRows: 1,
  headers: ['key', 'label', 'value', 'description'],
  columnWidths: [180, 220, 280, 360],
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
    [
      'APP_TITLE',
      'ชื่อเว็บแอพ',
      'ระบบจัดการเรียนการสอนออนไลน์',
      'ชื่อเว็บแอพที่แสดงบนแถบหัวเว็บ แท็บเบราว์เซอร์ และหัวเอกสารรายงาน'
    ],
    [
      'SCHOOL_NAME',
      'ชื่อโรงเรียน/สถานศึกษา',
      'โรงเรียนตัวอย่างวิทยาคม',
      'ชื่อโรงเรียนหรือสถานศึกษาที่แสดงในหน้าหลักและหัวรายงานพิมพ์'
    ],
    [
      'LOGO_URL',
      'ลิงก์รูปภาพโลโก้โรงเรียน',
      '',
      'URL รูปโลโก้โรงเรียน (รองรับ PNG/JPG หรือลิงก์รูปภาพสาธารณะ หากเว้นว่างจะใช้ไอคอนเริ่มต้น)'
    ],
    [
      'PRIMARY_COLOR',
      'สีหลักของธีม (Hex)',
      '#2563EB',
      'รหัสสีหลักแบบ Hex สำหรับปุ่ม แถบหัวเว็บ และไฮไลต์สำคัญ เช่น #2563EB หรือ #0F766E'
    ],
    [
      'ACADEMIC_YEAR',
      'ปีการศึกษา',
      '2570',
      'ปีการศึกษาปัจจุบันในรูปแบบ พ.ศ. 4 หลัก เช่น 2570'
    ],
    [
      'SEMESTER',
      'ภาคเรียน',
      '1',
      'ภาคเรียนปัจจุบันที่ใช้บันทึกข้อมูลและสรุปรายงาน (1, 2 หรือ ฤดูร้อน)'
    ],
    [
      'TEACHER_NAME',
      'ชื่อครูผู้รับผิดชอบ',
      'คุณครูผู้ดูแลระบบ',
      'ชื่อ-นามสกุลครูผู้สอนหรือผู้ดูแลระบบ สำหรับแสดงท้ายรายงานและข้อมูลติดต่อ'
    ],
    [
      'FOOTER_TEXT',
      'ข้อความส่วนท้ายเว็บ',
      'KruHub • พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย',
      'ข้อความลิขสิทธิ์หรือข้อมูลติดต่อที่แสดงบริเวณด้านล่างของทุกหน้าเว็บแอพ'
    ],
    [
      'ALLOW_PUBLIC',
      'เปิดใช้งานแบบสาธารณะ',
      'TRUE',
      'กำหนดการเปิดใช้งานหน้าสำหรับนักเรียน/ผู้ปกครอง (TRUE = เปิดให้เข้าถึงได้, FALSE = ปิดชั่วคราว)'
    ]
  ]
};

/**
 * สร้างเมนูพิเศษใน Google Sheets ทุกครั้งที่เปิดไฟล์
 */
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
    // ข้ามหากถูกเรียกจาก Trigger หรือสภาพแวดล้อมที่ไม่มี UI
    if (typeof Logger !== 'undefined') {
      Logger.log('onOpen skipped UI creation: ' + err.message);
    }
  }
}

/**
 * รวมรายการ Schema ทั้งหมด: STANDARD_SETTINGS_SCHEMA + APP_SPECIFIC_SCHEMAS + customSchemas
 * @param {Array<Object>=} customSchemas
 * @returns {{ settingsSchema: Object, dataSchemas: Array<Object> }}
 */
function _resolveSchemas_(customSchemas) {
  const settingsSchema = {
    name: STANDARD_SETTINGS_SCHEMA.name,
    headerBg: STANDARD_SETTINGS_SCHEMA.headerBg,
    headerFontColor: STANDARD_SETTINGS_SCHEMA.headerFontColor,
    freezeRows: STANDARD_SETTINGS_SCHEMA.freezeRows,
    headers: STANDARD_SETTINGS_SCHEMA.headers.slice(),
    columnWidths: STANDARD_SETTINGS_SCHEMA.columnWidths.slice(),
    requiredKeys: STANDARD_SETTINGS_SCHEMA.requiredKeys.slice(),
    rowValidations: Object.assign({}, STANDARD_SETTINGS_SCHEMA.rowValidations),
    defaultRows: STANDARD_SETTINGS_SCHEMA.defaultRows.map(function (r) {
      return r.slice();
    })
  };

  // หากแต่ละเว็บแอพประกาศ APP_CUSTOM_SETTINGS_ROWS ไว้ใน global scope ให้รวมเข้ามาด้วย
  if (typeof APP_CUSTOM_SETTINGS_ROWS !== 'undefined' && Array.isArray(APP_CUSTOM_SETTINGS_ROWS)) {
    _mergeSettingsRows_(settingsSchema.defaultRows, APP_CUSTOM_SETTINGS_ROWS);
  }

  const rawExtra = [];
  if (typeof APP_SPECIFIC_SCHEMAS !== 'undefined' && Array.isArray(APP_SPECIFIC_SCHEMAS)) {
    APP_SPECIFIC_SCHEMAS.forEach(function (s) {
      rawExtra.push(s);
    });
  }
  if (Array.isArray(customSchemas)) {
    customSchemas.forEach(function (s) {
      rawExtra.push(s);
    });
  }

  const dataSchemas = [];
  const seenNames = {};

  rawExtra.forEach(function (schema) {
    if (!schema || !schema.name) return;
    if (schema.name === SETTINGS_SHEET_NAME) {
      if (Array.isArray(schema.defaultRows)) {
        _mergeSettingsRows_(settingsSchema.defaultRows, schema.defaultRows);
      }
      if (schema.rowValidations && typeof schema.rowValidations === 'object') {
        Object.assign(settingsSchema.rowValidations, schema.rowValidations);
      }
      if (schema.headerBg) settingsSchema.headerBg = schema.headerBg;
      if (schema.headerFontColor) settingsSchema.headerFontColor = schema.headerFontColor;
      return;
    }
    if (!seenNames[schema.name]) {
      seenNames[schema.name] = true;
      dataSchemas.push(schema);
    } else {
      // แทนที่ schema เดิมด้วยตัวใหม่ล่าสุด
      const idx = dataSchemas.findIndex(function (item) {
        return item.name === schema.name;
      });
      if (idx !== -1) dataSchemas[idx] = schema;
    }
  });

  return {
    settingsSchema: settingsSchema,
    dataSchemas: dataSchemas
  };
}

/**
 * รวมรายการ defaultRows ของชีตตั้งค่า (ถ้าคีย์ซ้ำให้ใช้ค่า default ของเว็บแอพแทนค่าเริ่มต้นทั่วไป)
 * @param {Array<Array>} targetRows
 * @param {Array<Array>} extraRows
 */
function _mergeSettingsRows_(targetRows, extraRows) {
  extraRows.forEach(function (row) {
    if (!Array.isArray(row) || !row[0]) return;
    const key = String(row[0]).trim();
    const existingIdx = targetRows.findIndex(function (r) {
      return String(r[0]).trim() === key;
    });
    const normalized = [
      key,
      row[1] !== undefined ? row[1] : key,
      row[2] !== undefined ? row[2] : '',
      row[3] !== undefined ? row[3] : ''
    ];
    if (existingIdx !== -1) {
      targetRows[existingIdx] = normalized;
    } else {
      targetRows.push(normalized);
    }
  });
}

/**
 * ตรวจสอบว่าแถวที่ 1 ของชีตว่างเปล่าหรือไม่
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {number} numCols
 * @returns {boolean}
 */
function _isHeaderRowEmpty_(sheet, numCols) {
  if (!sheet || numCols <= 0) return true;
  if (sheet.getLastRow() === 0) return true;
  const values = sheet.getRange(1, 1, 1, numCols).getValues()[0];
  return values.every(function (cell) {
    return cell === '' || cell === null || cell === undefined;
  });
}

/**
 * จัดรูปแบบหัวตาราง ความกว้างคอลัมน์ ตรึงแถวแรก และ Data Validation ของชีต
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {Object} schema
 */
function _applySheetFormatting_(sheet, schema) {
  const headers = schema.headers || [];
  const numCols = headers.length;
  if (numCols === 0) return;

  // เขียนหัวตารางเฉพาะเมื่อแถวที่ 1 ว่างเปล่า เพื่อไม่ทับข้อมูลเดิมของครู
  if (_isHeaderRowEmpty_(sheet, numCols)) {
    sheet.getRange(1, 1, 1, numCols).setValues([headers]);
  }

  // จัดสไตล์แถวหัวตาราง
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

  // ตรึงแถวหัวตาราง
  const freezeRows = typeof schema.freezeRows === 'number' ? schema.freezeRows : 1;
  if (freezeRows > 0 && typeof sheet.setFrozenRows === 'function') {
    sheet.setFrozenRows(freezeRows);
  }

  // ตั้งค่าความกว้างคอลัมน์
  if (Array.isArray(schema.columnWidths) && typeof sheet.setColumnWidth === 'function') {
    schema.columnWidths.forEach(function (width, idx) {
      if (width && idx < numCols) {
        sheet.setColumnWidth(idx + 1, width);
      }
    });
  }

  // ตั้งค่า Data Validation (Dropdown) สำหรับคอลัมน์ข้อมูล
  if (Array.isArray(schema.validations) && typeof SpreadsheetApp.newDataValidation === 'function') {
    schema.validations.forEach(function (ruleDef) {
      const col = ruleDef.column || ruleDef.colIndex;
      const values = ruleDef.values || ruleDef.list;
      if (!col || !Array.isArray(values) || values.length === 0) return;

      const startRow = ruleDef.startRow || 2;
      const numRows = ruleDef.numRows || 500;
      const rule = SpreadsheetApp.newDataValidation()
        .requireValueInList(values, true)
        .setAllowInvalid(ruleDef.allowInvalid === true)
        .build();
      sheet.getRange(startRow, col, numRows, 1).setDataValidation(rule);
    });
  }
}

/**
 * ใส่ Data Validation รายแถวให้กับชีต "ตั้งค่า" (เช่น SEMESTER, ALLOW_PUBLIC)
 * @param {GoogleAppsScript.Spreadsheet.Sheet} settingsSheet
 * @param {Object} rowValidations
 */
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

/**
 * ฟังก์ชันหลักสำหรับสร้างชีตและหัวตารางทั้งหมดอัตโนมัติ (Idempotent)
 * @param {Array<Object>=} customSchemas รายการโครงสร้างชีตเพิ่มเติม (ไม่บังคับ)
 * @returns {Object} สรุปผลการดำเนินการ
 */
function setupAllSheets(customSchemas) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('ไม่พบ Google Spreadsheet ที่กำลังเปิดใช้งาน');
  }

  // ป้องกันกรณีถูกเรียกจากเมนูซึ่งอาจไม่ได้ส่งอาร์กิวเมนต์เป็น Array
  const schemasArg = Array.isArray(customSchemas) ? customSchemas : undefined;
  const resolved = _resolveSchemas_(schemasArg);
  const allSchemas = [resolved.settingsSchema].concat(resolved.dataSchemas);

  const createdSheets = [];
  const existingSheets = [];

  allSchemas.forEach(function (schema) {
    let sheet = ss.getSheetByName(schema.name);
    let isNewSheet = false;

    if (!sheet) {
      sheet = ss.insertSheet(schema.name);
      isNewSheet = true;
      createdSheets.push(schema.name);
    } else {
      existingSheets.push(schema.name);
    }

    _applySheetFormatting_(sheet, schema);

    // ใส่ข้อมูลตัวอย่างเฉพาะชีตข้อมูลที่เพิ่งสร้างใหม่เท่านั้น (ไม่ทับข้อมูลจริงของครู)
    if (
      isNewSheet &&
      schema.name !== SETTINGS_SHEET_NAME &&
      Array.isArray(schema.sampleRows) &&
      schema.sampleRows.length > 0
    ) {
      const colCount = schema.headers.length;
      const sanitizedRows = schema.sampleRows.map(function (r) {
        const padded = r.slice(0, colCount);
        while (padded.length < colCount) padded.push('');
        return padded;
      });
      sheet.getRange(2, 1, sanitizedRows.length, colCount).setValues(sanitizedRows);
    }
  });

  // ซิงค์คีย์ตั้งค่าที่ขาดโดยไม่ทับค่าเดิมที่ครูแก้ไขไว้
  const syncResult = syncMissingSettings(resolved.settingsSchema.defaultRows, resolved.settingsSchema.rowValidations);

  // ล้างแคชของ SettingsService หากมีอยู่
  if (typeof clearConfigCache === 'function') {
    clearConfigCache();
  }

  const summary = {
    ok: true,
    createdSheets: createdSheets,
    existingSheets: existingSheets,
    addedSettingsKeys: syncResult.addedKeys,
    totalSheets: allSchemas.length,
    timestamp: new Date().toISOString()
  };

  _safeToast_(
    ss,
    'สร้างชีตใหม่ ' + createdSheets.length + ' ชีต • เพิ่มคีย์ตั้งค่า ' + syncResult.addedKeys.length + ' รายการ',
    'ตั้งค่าระบบเว็บแอพสำเร็จ'
  );

  return summary;
}

/**
 * ซิงค์คีย์มาตรฐานและคีย์เฉพาะแอพลงในชีต "ตั้งค่า" โดยไม่เขียนทับค่าเดิมที่มีอยู่
 * @param {Array<Array>=} extraSettingsRows
 * @param {Object=} rowValidations
 * @returns {{ ok: boolean, addedKeys: Array<string>, existingCount: number }}
 */
function syncMissingSettings(extraSettingsRows, rowValidations) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('ไม่พบ Google Spreadsheet ที่กำลังเปิดใช้งาน');
  }

  const resolved = _resolveSchemas_();
  const targetRows = Array.isArray(extraSettingsRows)
    ? extraSettingsRows
    : resolved.settingsSchema.defaultRows;
  const validations = rowValidations || resolved.settingsSchema.rowValidations;

  let settingsSheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (!settingsSheet) {
    settingsSheet = ss.insertSheet(SETTINGS_SHEET_NAME);
  }
  _applySheetFormatting_(settingsSheet, resolved.settingsSchema);

  const lastRow = settingsSheet.getLastRow();
  const existingKeys = {};
  if (lastRow >= 2) {
    const existingData = settingsSheet.getRange(2, 1, lastRow - 1, 1).getValues();
    existingData.forEach(function (row) {
      const k = String(row[0] || '').trim();
      if (k) existingKeys[k] = true;
    });
  }

  const rowsToAppend = [];
  const addedKeys = [];

  targetRows.forEach(function (row) {
    const key = String(row[0] || '').trim();
    if (!key || existingKeys[key]) return;
    existingKeys[key] = true;
    addedKeys.push(key);
    rowsToAppend.push([
      key,
      row[1] !== undefined ? row[1] : key,
      row[2] !== undefined ? row[2] : '',
      row[3] !== undefined ? row[3] : ''
    ]);
  });

  if (rowsToAppend.length > 0) {
    const startRow = Math.max(settingsSheet.getLastRow() + 1, 2);
    settingsSheet.getRange(startRow, 1, rowsToAppend.length, 4).setValues(rowsToAppend);
  }

  _applySettingsRowValidations_(settingsSheet, validations);

  if (typeof clearConfigCache === 'function') {
    clearConfigCache();
  }

  return {
    ok: true,
    addedKeys: addedKeys,
    existingCount: Object.keys(existingKeys).length - addedKeys.length
  };
}

/**
 * ตรวจสอบความพร้อมของฐานข้อมูล (ชีต, หัวตาราง, และคีย์สำคัญในชีต "ตั้งค่า")
 * @param {Array<Object>=} customSchemas
 * @returns {Object}
 */
function checkDatabaseHealth(customSchemas) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('ไม่พบ Google Spreadsheet ที่กำลังเปิดใช้งาน');
  }

  const schemasArg = Array.isArray(customSchemas) ? customSchemas : undefined;
  const resolved = _resolveSchemas_(schemasArg);
  const allSchemas = [resolved.settingsSchema].concat(resolved.dataSchemas);

  const missingSheets = [];
  const headerIssues = [];
  const missingSettingsKeys = [];
  const emptyRequiredKeys = [];

  allSchemas.forEach(function (schema) {
    const sheet = ss.getSheetByName(schema.name);
    if (!sheet) {
      missingSheets.push(schema.name);
      return;
    }

    const expectedHeaders = schema.headers || [];
    if (expectedHeaders.length > 0) {
      const actualHeaders =
        sheet.getLastRow() > 0
          ? sheet.getRange(1, 1, 1, expectedHeaders.length).getValues()[0].map(function (v) {
              return String(v || '').trim();
            })
          : [];
      const mismatch = expectedHeaders.some(function (h, i) {
        return actualHeaders[i] !== h;
      });
      if (mismatch) {
        headerIssues.push({
          sheet: schema.name,
          expected: expectedHeaders,
          actual: actualHeaders
        });
      }
    }
  });

  // ตรวจสอบคีย์ในชีต "ตั้งค่า"
  const settingsSheet = ss.getSheetByName(SETTINGS_SHEET_NAME);
  if (settingsSheet && settingsSheet.getLastRow() >= 2) {
    const rows = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 3).getValues();
    const keyMap = {};
    rows.forEach(function (r) {
      const k = String(r[0] || '').trim();
      if (k) keyMap[k] = r[2];
    });

    resolved.settingsSchema.defaultRows.forEach(function (r) {
      const k = String(r[0]).trim();
      if (!Object.prototype.hasOwnProperty.call(keyMap, k)) {
        missingSettingsKeys.push(k);
      }
    });

    resolved.settingsSchema.requiredKeys.forEach(function (reqKey) {
      const val = keyMap[reqKey];
      if (val === undefined || val === null || String(val).trim() === '') {
        emptyRequiredKeys.push(reqKey);
      }
    });
  } else {
    resolved.settingsSchema.defaultRows.forEach(function (r) {
      missingSettingsKeys.push(String(r[0]).trim());
    });
  }

  const healthy =
    missingSheets.length === 0 &&
    headerIssues.length === 0 &&
    missingSettingsKeys.length === 0 &&
    emptyRequiredKeys.length === 0;

  const report = {
    healthy: healthy,
    missingSheets: missingSheets,
    headerIssues: headerIssues,
    missingSettingsKeys: missingSettingsKeys,
    emptyRequiredKeys: emptyRequiredKeys,
    checkedAt: new Date().toISOString()
  };

  _safeToast_(
    ss,
    healthy
      ? 'ฐานข้อมูลพร้อมใช้งานครบถ้วนทุกชีต!'
      : 'พบรายการต้องแก้ไข: ชีตขาด ' + missingSheets.length + ', คีย์ตั้งค่าขาด ' + missingSettingsKeys.length,
    'ผลการตรวจสอบฐานข้อมูล'
  );

  return report;
}

/**
 * แสดง Toast อย่างปลอดภัย (ไม่ error ใน headless/test environment)
 */
function _safeToast_(ss, message, title) {
  try {
    if (ss && typeof ss.toast === 'function') {
      ss.toast(message, title || 'ระบบเว็บแอพ', 5);
    }
  } catch (e) {
    // ignore in non-UI contexts
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    SETTINGS_SHEET_NAME: SETTINGS_SHEET_NAME,
    STANDARD_SETTINGS_SCHEMA: STANDARD_SETTINGS_SCHEMA,
    onOpen: onOpen,
    setupAllSheets: setupAllSheets,
    syncMissingSettings: syncMissingSettings,
    checkDatabaseHealth: checkDatabaseHealth
  };
}
