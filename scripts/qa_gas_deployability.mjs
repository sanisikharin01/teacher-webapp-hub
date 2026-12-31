#!/usr/bin/env node
/**
 * ============================================================================
 * qa_gas_deployability.mjs — GAS Deployability QA Engine (Gates 1, 2, 3, 4, 6)
 *                            + Live HTTP GAS Bridge Server (for Gate 5 E2E)
 * โครงการ: KruHub — คลังเว็บแอพแจกครู (Teacher Web App Hub)
 * ============================================================================
 *
 * Usage:
 *   node scripts/qa_gas_deployability.mjs APP-2027-01
 *   node scripts/qa_gas_deployability.mjs APP-2027-01 --check-drive --json
 *   node scripts/qa_gas_deployability.mjs                 (audits all completed apps)
 *   node scripts/qa_gas_deployability.mjs --bridge-server APP-2027-01 4177
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = process.env.KRUHUB_ROOT_DIR
  ? path.resolve(process.env.KRUHUB_ROOT_DIR)
  : path.resolve(__dirname, '..');
export const CATALOG_PATH = process.env.KRUHUB_CATALOG_PATH
  ? path.resolve(process.env.KRUHUB_CATALOG_PATH)
  : path.join(ROOT_DIR, 'data', 'catalog.json');

/* ============================================================================
 * SECTION 1: REALISTIC IN-MEMORY GAS RUNTIME SANDBOX
 * ============================================================================ */

/**
 * Simulates Google Sheets automatic cell type coercion when autoParseDates=true:
 *  - "YYYY-MM-DD"           -> Date(y, m-1, d, 0, 0, 0)
 *  - "YYYY-MM"              -> Date(y, m-1, 1, 0, 0, 0)
 *  - "HH:MM"                -> Date(1899, 11, 30, hh, mm, 0) (Sheets epoch time!)
 *  - "YYYY-MM-DDTHH:MM:..." -> Date(iso)
 */
function coerceSheetCellValue(val, autoParseDates) {
  if (!autoParseDates || typeof val !== 'string') return val;
  const trimmed = val.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    return new Date(y, m - 1, d, 0, 0, 0);
  }
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    const [y, m] = trimmed.split('-').map(Number);
    return new Date(y, m - 1, 1, 0, 0, 0);
  }
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const parts = trimmed.split(':').map(Number);
    return new Date(1899, 11, 30, parts[0], parts[1], parts[2] || 0);
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(trimmed)) {
    const dt = new Date(trimmed);
    if (!Number.isNaN(dt.getTime())) return dt;
  }
  return val;
}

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

  getValue() {
    return this.getValues()[0][0];
  }

  setValues(values) {
    for (let r = 0; r < values.length; r++) {
      const rowIdx = this.row - 1 + r;
      if (!this.sheet._grid[rowIdx]) this.sheet._grid[rowIdx] = [];
      for (let c = 0; c < values[r].length; c++) {
        const rawVal = values[r][c];
        // Header row (row 1) stays string; data rows simulate Google Sheets auto-date parsing
        const shouldParse = this.sheet._autoParseDates && rowIdx >= 1;
        this.sheet._grid[rowIdx][this.col - 1 + c] = coerceSheetCellValue(rawVal, shouldParse);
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

  setNumberFormat(fmt) {
    this.sheet._styles.numberFormat = fmt;
    return this;
  }

  setDataValidation(rule) {
    this.sheet._validations.push({
      row: this.row,
      col: this.col,
      numRows: this.numRows,
      numCols: this.numCols,
      rule,
    });
    return this;
  }
}

class MockSheet {
  constructor(name, { autoParseDates = false } = {}) {
    this.name = name;
    this._autoParseDates = autoParseDates;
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
    if (typeof row === 'string') {
      const m = row.match(/^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/i);
      if (m) {
        const colToNum = (s) =>
          s.toUpperCase().split('').reduce((acc, ch) => acc * 26 + (ch.charCodeAt(0) - 64), 0);
        const r1 = parseInt(m[2], 10);
        const c1 = colToNum(m[1]);
        const r2 = m[4] ? parseInt(m[4], 10) : r1;
        const c2 = m[3] ? colToNum(m[3]) : c1;
        return new MockRange(this, r1, c1, Math.max(1, r2 - r1 + 1), Math.max(1, c2 - c1 + 1));
      }
      return new MockRange(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn()));
    }
    return new MockRange(this, row, col, numRows, numCols);
  }

  getDataRange() {
    const lr = Math.max(1, this.getLastRow());
    const lc = Math.max(1, this.getLastColumn());
    return new MockRange(this, 1, 1, lr, lc);
  }

  getSheetValues(startRow, startCol, numRows, numCols) {
    return this.getRange(startRow, startCol, numRows, numCols).getValues();
  }

  getMaxRows() {
    return Math.max(1000, this._grid.length);
  }

  getMaxColumns() {
    return Math.max(26, this.getLastColumn());
  }

  clearContents() {
    this._grid = [];
    return this;
  }

  clear() {
    this._grid = [];
    this._styles = {};
    this._validations = [];
    return this;
  }

  autoResizeColumn() {
    return this;
  }

  autoResizeColumns() {
    return this;
  }

  setTabColor() {
    return this;
  }

  setName(newName) {
    this.name = String(newName);
    return this;
  }

  appendRow(arr) {
    const nextRow = this.getLastRow() + 1;
    this.getRange(nextRow, 1, 1, arr.length).setValues([arr]);
    return this;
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

  toSnapshot() {
    this._trimTrailingEmptyRows();
    const headers = this._grid.length > 0 ? this._grid[0].map((v) => (v instanceof Date ? v.toISOString() : v)) : [];
    const rows = this._grid.slice(1).map((r) =>
      r.map((v) => (v instanceof Date ? v.toISOString() : v === undefined ? '' : v))
    );
    return {
      name: this.name,
      frozenRows: this._frozenRows,
      lastRow: this._grid.length,
      headers,
      rows,
    };
  }
}

class MockSpreadsheet {
  constructor(id = 'QA_MOCK_SS_001', { initialSheets = ['ชีต1'], autoParseDates = false } = {}) {
    this.id = id;
    this._autoParseDates = autoParseDates;
    this._sheets = new Map();
    this._toasts = [];
    for (const sheetName of initialSheets) {
      this._sheets.set(sheetName, new MockSheet(sheetName, { autoParseDates }));
    }
  }

  getId() {
    return this.id;
  }

  getSheets() {
    return Array.from(this._sheets.values());
  }

  getSheetByName(name) {
    return this._sheets.get(name) || null;
  }

  insertSheet(name) {
    if (this._sheets.has(name)) {
      throw new Error(`Sheet "${name}" already exists`);
    }
    const sheet = new MockSheet(name, { autoParseDates: this._autoParseDates });
    this._sheets.set(name, sheet);
    return sheet;
  }

  deleteSheet(sheet) {
    this._sheets.delete(sheet.getName());
  }

  toast(msg, title) {
    this._toasts.push({ msg, title });
  }

  toSnapshot() {
    const out = {};
    for (const [name, sheet] of this._sheets.entries()) {
      out[name] = sheet.toSnapshot();
    }
    return out;
  }
}

function makeHtmlOutput(sourceFile, method, initialContent = '') {
  return {
    _isHtmlOutput: true,
    _sourceFile: sourceFile,
    _method: method,
    _content: initialContent,
    _title: '',
    _xframe: '',
    _meta: [],
    setTitle(t) {
      this._title = String(t || '');
      return this;
    },
    addMetaTag(name, content) {
      this._meta.push({ name: String(name || ''), content: String(content || '') });
      return this;
    },
    setXFrameOptionsMode(mode) {
      this._xframe = mode;
      return this;
    },
    getTitle() {
      return this._title;
    },
    getContent() {
      return this._content;
    },
  };
}

function formatDateInTimezone(date, _tz, pattern) {
  const d = date instanceof Date ? date : new Date(date);
  const pad = (n) => String(n).padStart(2, '0');
  const y = d.getFullYear();
  const M = pad(d.getMonth() + 1);
  const day = pad(d.getDate());
  const H = pad(d.getHours());
  const m = pad(d.getMinutes());
  const s = pad(d.getSeconds());
  return String(pattern)
    .replace('yyyy', String(y))
    .replace('MM', M)
    .replace('dd', day)
    .replace('HH', H)
    .replace('mm', m)
    .replace('ss', s);
}

export function createGasSandbox(appDir, options = {}) {
  const {
    initialSheets = ['ชีต1'],
    autoParseDates = false,
    spreadsheetId = 'QA_MOCK_SS_001',
  } = options;

  const activeSpreadsheet = new MockSpreadsheet(spreadsheetId, { initialSheets, autoParseDates });
  const cacheStore = new Map();
  const propsStore = new Map();
  const menus = [];
  const htmlCalls = [];

  activeSpreadsheet.addMenu = (title, entries) => {
    const items = (Array.isArray(entries) ? entries : [])
      .filter((e) => e && e.name && e.functionName)
      .map((e) => ({ label: String(e.name), fnName: String(e.functionName) }));
    menus.push({ title: String(title || ''), items });
  };

  const SpreadsheetApp = {
    getActiveSpreadsheet: () => activeSpreadsheet,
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
          },
        };
        return builder;
      },
      alert: () => {},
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
        build: () => ({ ...rule }),
      };
      return builder;
    },
  };

  const CacheService = {
    getScriptCache: () => ({
      get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
      put: (k, v) => cacheStore.set(k, String(v)),
      remove: (k) => cacheStore.delete(k),
    }),
  };

  const PropertiesService = {
    getScriptProperties: () => ({
      getProperty: (k) => (propsStore.has(k) ? propsStore.get(k) : null),
      setProperty: (k, v) => propsStore.set(k, String(v)),
      deleteProperty: (k) => propsStore.delete(k),
      getProperties: () => Object.fromEntries(propsStore.entries()),
    }),
  };

  const LockService = {
    getScriptLock: () => ({
      tryLock: () => true,
      waitLock: () => {},
      releaseLock: () => {},
    }),
  };

  const HtmlService = {
    XFrameOptionsMode: { ALLOWALL: 'ALLOWALL', DEFAULT: 'DEFAULT' },
    createHtmlOutputFromFile: (filename) => {
      htmlCalls.push({ method: 'createHtmlOutputFromFile', filename });
      const htmlPath = path.join(appDir, `${filename}.html`);
      const content = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '';
      return makeHtmlOutput(filename, 'createHtmlOutputFromFile', content);
    },
    createTemplateFromFile: (filename) => {
      htmlCalls.push({ method: 'createTemplateFromFile', filename });
      const htmlPath = path.join(appDir, `${filename}.html`);
      const content = fs.existsSync(htmlPath) ? fs.readFileSync(htmlPath, 'utf8') : '';
      return {
        _filename: filename,
        evaluate: () => makeHtmlOutput(filename, 'createTemplateFromFile', content),
      };
    },
    createHtmlOutput: (html) => makeHtmlOutput(null, 'createHtmlOutput', String(html || '')),
  };

  const ContentService = {
    MimeType: { JSON: 'application/json', TEXT: 'text/plain' },
    createTextOutput: (content) => ({
      _content: String(content || ''),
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
      },
    }),
  };

  const Utilities = {
    formatDate: (date, tz, pattern) => formatDateInTimezone(date, tz, pattern),
    getUuid: () => 'qa-uuid-' + Math.random().toString(16).slice(2),
  };

  const Session = {
    getScriptTimeZone: () => 'Asia/Bangkok',
    getActiveUser: () => ({ getEmail: () => 'teacher@kruhub.local' }),
  };

  const Logger = {
    logs: [],
    log(msg) {
      this.logs.push(String(msg));
    },
  };

  const context = vm.createContext({
    SpreadsheetApp,
    CacheService,
    PropertiesService,
    LockService,
    HtmlService,
    ContentService,
    Utilities,
    Session,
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
    Error,
    TypeError,
    RangeError,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    encodeURIComponent,
    decodeURIComponent,
  });

  // Load all .gs files in appDir (deterministic order: CoreSetup, SettingsService, Code, others)
  const gsFiles = fs
    .readdirSync(appDir)
    .filter((f) => f.endsWith('.gs'))
    .sort((a, b) => {
      const rank = (name) => {
        if (name === 'CoreSetup.gs') return 0;
        if (name === 'SettingsService.gs') return 1;
        if (name === 'Code.gs') return 2;
        return 3;
      };
      return rank(a) - rank(b) || a.localeCompare(b);
    });

  for (const file of gsFiles) {
    const absPath = path.join(appDir, file);
    const code = fs.readFileSync(absPath, 'utf8');
    vm.runInContext(code, context, { filename: absPath });
  }

  // Extract top-level declared function names across all .gs files
  const declaredFunctions = new Set();
  for (const file of gsFiles) {
    const code = fs.readFileSync(path.join(appDir, file), 'utf8');
    const re = /^\s*function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/gm;
    let m;
    while ((m = re.exec(code)) !== null) {
      declaredFunctions.add(m[1]);
    }
  }

  return {
    context,
    activeSpreadsheet,
    cacheStore,
    menus,
    htmlCalls,
    gsFiles,
    declaredFunctions,
  };
}

/* ============================================================================
 * SECTION 2: SERIALIZATION TRAP INSPECTOR (GAS google.script.run RULES)
 * ============================================================================ */

/**
 * Recursively inspects any return payload from a GAS server function.
 * Fails on:
 *  - raw Date instances (GAS silently returns null for the ENTIRE payload!)
 *  - functions, symbols, bigints
 *  - NaN, Infinity, -Infinity
 *  - circular references
 *  - raw JS Date.prototype.toString() leaks like "Sat Dec 30 1899 08:15:00 GMT+0700"
 */
export function findSerializationViolations(value, rootLabel = '$') {
  const violations = [];
  const seen = new WeakSet();

  function walk(val, keyPath) {
    if (val === null) return;
    const t = typeof val;
    if (t === 'undefined') {
      if (keyPath === rootLabel) {
        violations.push(`${keyPath}: root return value is undefined`);
      }
      return;
    }
    if (t === 'function' || t === 'symbol' || t === 'bigint') {
      violations.push(`${keyPath}: illegal GAS return type "${t}"`);
      return;
    }
    if (t === 'number') {
      if (Number.isNaN(val) || !Number.isFinite(val)) {
        violations.push(`${keyPath}: non-finite number (${val})`);
      }
      return;
    }
    if (t === 'string') {
      if (/GMT[+-]\d{4}/.test(val) || /\b1899\b/.test(val)) {
        violations.push(`${keyPath}: leaked raw JS Date.toString() value: "${val}"`);
      }
      return;
    }
    if (t !== 'object') return;

    if (val instanceof Date || Object.prototype.toString.call(val) === '[object Date]') {
      violations.push(`${keyPath}: raw Date instance (${val.toISOString ? val.toISOString() : String(val)}) — GAS will coerce entire response to null!`);
      return;
    }
    if (val instanceof RegExp || val instanceof Map || val instanceof Set) {
      violations.push(`${keyPath}: non-plain object (${Object.prototype.toString.call(val)})`);
      return;
    }

    if (seen.has(val)) {
      violations.push(`${keyPath}: circular reference detected`);
      return;
    }
    seen.add(val);

    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i++) {
        walk(val[i], `${keyPath}[${i}]`);
      }
      return;
    }

    for (const k of Object.keys(val)) {
      walk(val[k], `${keyPath}.${k}`);
    }
  }

  walk(value, rootLabel);

  // Also verify JSON round-trip succeeds cleanly
  if (violations.length === 0) {
    try {
      const json = JSON.stringify(value);
      if (json === undefined) {
        violations.push(`${rootLabel}: JSON.stringify returned undefined`);
      } else {
        JSON.parse(json);
      }
    } catch (err) {
      violations.push(`${rootLabel}: JSON round-trip failed: ${err.message}`);
    }
  }

  return violations;
}

/* ============================================================================
 * SECTION 3: HTML google.script.run CONTRACT PARSER
 * ============================================================================ */

/**
 * Accurately extracts every `google.script.run...<methodName>(` call from Index.html,
 * properly balancing nested parentheses/braces inside .withSuccessHandler(...),
 * .withFailureHandler(...), and .withUserObject(...).
 */
export function extractGasRpcCallsFromHtml(html) {
  const calls = [];
  const scriptRe = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let scriptMatch;

  while ((scriptMatch = scriptRe.exec(html)) !== null) {
    const scriptContent = scriptMatch[1];
    const scriptOffset = scriptMatch.index + scriptMatch[0].indexOf(scriptContent);
    const marker = 'google.script.run';
    let pos = 0;

    while (true) {
      const idx = scriptContent.indexOf(marker, pos);
      if (idx === -1) break;
      pos = idx + marker.length;

      // Skip if preceded by identifier char
      if (idx > 0 && /[A-Za-z0-9_$]/.test(scriptContent[idx - 1])) continue;

      let cursor = pos;
      const skipWsAndComments = () => {
        while (cursor < scriptContent.length) {
          if (/\s/.test(scriptContent[cursor])) {
            cursor++;
          } else if (scriptContent.startsWith('//', cursor)) {
            const nl = scriptContent.indexOf('\n', cursor);
            cursor = nl === -1 ? scriptContent.length : nl + 1;
          } else if (scriptContent.startsWith('/*', cursor)) {
            const end = scriptContent.indexOf('*/', cursor + 2);
            cursor = end === -1 ? scriptContent.length : end + 2;
          } else {
            break;
          }
        }
      };

      const skipBalancedParens = () => {
        if (scriptContent[cursor] !== '(') return false;
        let depth = 0;
        let inStr = null;
        while (cursor < scriptContent.length) {
          const ch = scriptContent[cursor];
          if (inStr) {
            if (ch === '\\') {
              cursor += 2;
              continue;
            }
            if (ch === inStr) inStr = null;
            cursor++;
            continue;
          }
          if (ch === "'" || ch === '"' || ch === '`') {
            inStr = ch;
            cursor++;
            continue;
          }
          if (scriptContent.startsWith('//', cursor)) {
            const nl = scriptContent.indexOf('\n', cursor);
            cursor = nl === -1 ? scriptContent.length : nl + 1;
            continue;
          }
          if (scriptContent.startsWith('/*', cursor)) {
            const end = scriptContent.indexOf('*/', cursor + 2);
            cursor = end === -1 ? scriptContent.length : end + 2;
            continue;
          }
          if (ch === '(') depth++;
          else if (ch === ')') {
            depth--;
            cursor++;
            if (depth === 0) return true;
            continue;
          }
          cursor++;
        }
        return false;
      };

      // Walk chained calls: .withSuccessHandler(...).withFailureHandler(...).withUserObject(...).targetFn(
      let resolvedMethod = null;
      while (cursor < scriptContent.length) {
        skipWsAndComments();
        if (scriptContent[cursor] !== '.') break;
        cursor++;
        skipWsAndComments();

        const identMatch = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(scriptContent.slice(cursor));
        if (!identMatch) break;
        const name = identMatch[0];
        cursor += name.length;
        skipWsAndComments();

        if (
          name === 'withSuccessHandler' ||
          name === 'withFailureHandler' ||
          name === 'withUserObject'
        ) {
          if (!skipBalancedParens()) break;
          continue;
        }

        if (scriptContent[cursor] === '(') {
          resolvedMethod = name;
        }
        break;
      }

      if (resolvedMethod) {
        const lineNum = html.slice(0, scriptOffset + idx).split('\n').length;
        calls.push({ method: resolvedMethod, line: lineNum });
      }
    }
  }

  return calls;
}

/* ============================================================================
 * SECTION 4: INDIVIDUAL QA GATES (GATES 1, 2, 3, 4, 6)
 * ============================================================================ */

function runGate1ContractAudit(appDir) {
  const details = [];
  const errors = [];

  const indexPath = path.join(appDir, 'Index.html');
  if (!fs.existsSync(indexPath)) {
    return {
      gate: 1,
      id: 'gate_1_contract_audit',
      name: 'Contract Audit (Index.html ↔ Code.gs & onOpen Menu)',
      passed: false,
      errors: ['Missing Index.html'],
      details: [],
    };
  }

  const html = fs.readFileSync(indexPath, 'utf8');
  const rpcCalls = extractGasRpcCallsFromHtml(html);
  const uniqueMethods = [...new Set(rpcCalls.map((c) => c.method))];

  const env = createGasSandbox(appDir);

  if (uniqueMethods.length === 0) {
    errors.push('No google.script.run.<method>() calls detected in Index.html');
  }

  for (const call of rpcCalls) {
    if (call.method.endsWith('_')) {
      errors.push(
        `Index.html line ${call.line}: calls private GAS function "${call.method}" (trailing "_" is forbidden by google.script.run)`
      );
    } else if (typeof env.context[call.method] !== 'function') {
      errors.push(
        `Index.html line ${call.line}: calls "${call.method}()" which does NOT exist as a public top-level function in .gs files`
      );
    }
  }
  details.push(`Verified ${rpcCalls.length} google.script.run call(s) across ${uniqueMethods.length} unique API method(s): ${uniqueMethods.join(', ')}`);

  // Verify onOpen() menu callbacks
  if (typeof env.context.onOpen !== 'function') {
    errors.push('Missing top-level onOpen() function in .gs files');
  } else {
    try {
      env.context.onOpen();
      if (env.menus.length === 0) {
        errors.push('onOpen() executed but did not register any custom Spreadsheet UI menu');
      } else {
        const menuFns = [];
        for (const menu of env.menus) {
          for (const item of menu.items) {
            menuFns.push(item.fnName);
            if (!item.fnName || item.fnName.endsWith('_')) {
              errors.push(`onOpen() menu item "${item.label}" references invalid/private callback "${item.fnName}"`);
            } else if (typeof env.context[item.fnName] !== 'function') {
              errors.push(`onOpen() menu item "${item.label}" references missing top-level function "${item.fnName}"`);
            }
          }
        }
        details.push(`Verified ${menuFns.length} onOpen() menu callback(s): ${menuFns.join(', ')}`);
      }
    } catch (err) {
      errors.push(`onOpen() threw an error: ${err.message}`);
    }
  }

  return {
    gate: 1,
    id: 'gate_1_contract_audit',
    name: 'Contract Audit (Index.html ↔ Code.gs & onOpen Menu)',
    passed: errors.length === 0,
    rpcMethods: uniqueMethods,
    menuCallbacks: env.menus.flatMap((m) => m.items.map((i) => i.fnName)),
    details,
    errors,
  };
}

function runGate2SerializationCheck(appDir) {
  const details = [];
  const errors = [];
  const checkedApis = [];

  // Enable autoParseDates=true so Google Sheets Date coercion is active on EVERY setValues()!
  const env = createGasSandbox(appDir, { initialSheets: ['ชีต1'], autoParseDates: true });

  // Bootstrap sheets first
  if (typeof env.context.setupAllSheets === 'function') {
    env.context.setupAllSheets();
  }

  // Explicitly inject real JS Date objects into date/time cells to stress-test GAS Date traps
  const settingsKeys = new Set();
  const settingsSheet = env.activeSpreadsheet.getSheetByName('ตั้งค่า');
  if (settingsSheet && settingsSheet.getLastRow() >= 2) {
    const sRows = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 3).getValues();
    sRows.forEach((r, idx) => {
      const k = String(r[0] || '').trim();
      const rawVal = r[2];
      if (k) settingsKeys.add(k);
      if (k === 'LATE_CUTOFF_TIME') {
        // Real Google Sheets epoch Date object for time "08:15"
        settingsSheet._grid[idx + 1][2] = new Date(1899, 11, 30, 8, 15, 0);
      } else if (/(TIME|CUTOFF)/i.test(k) && typeof rawVal === 'string' && /^\d{1,2}:\d{2}/.test(rawVal.trim())) {
        const [hh, mm] = rawVal.trim().split(':').map(Number);
        settingsSheet._grid[idx + 1][2] = new Date(1899, 11, 30, hh || 8, mm || 0, 0);
      } else if (/DATE/i.test(k) && typeof rawVal === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawVal.trim())) {
        const [y, m, d] = rawVal.trim().split('-').map(Number);
        settingsSheet._grid[idx + 1][2] = new Date(y, m - 1, d, 0, 0, 0);
      }
    });
    if (typeof env.context.clearConfigCache === 'function') {
      env.context.clearConfigCache();
    }
  }

  // W01A: Seed an attendance row containing real Date objects (date col & recorded_at col)
  const attendanceSheet = env.activeSpreadsheet.getSheetByName('บันทึกเช็คชื่อ');
  if (attendanceSheet) {
    attendanceSheet._grid[1] = [
      'ATT-20270104-67001',
      new Date(2027, 0, 4, 0, 0, 0), // real JS Date in date col!
      'ม.1/1',
      '67001',
      'ด.ช.ธนกฤต ใจดี',
      'มาเรียน',
      'ทดสอบ Date cell',
      new Date('2027-01-04T01:15:00.000Z'), // real JS Date in recorded_at col!
      'คุณครูประจำชั้น ม.1/1',
    ];
  }

  // W01A: Seed monthly summary row with real Date in month_key col (Google Sheets parses "2027-01" as Date!)
  const monthlySheet = env.activeSpreadsheet.getSheetByName('สรุปรายเดือน');
  if (monthlySheet) {
    monthlySheet._grid[1] = [
      new Date(2027, 0, 1, 0, 0, 0),
      'ม.1/1',
      '67001',
      'ด.ช.ธนกฤต ใจดี',
      1,
      0,
      0,
      0,
      100,
    ];
  }

  // W01B: Inject real JS Date objects into "รายการชิ้นงาน" (due_date col 4) & "บันทึกการส่งงานและคะแนน" (updated_at col 10)
  const assignmentsSheet = env.activeSpreadsheet.getSheetByName('รายการชิ้นงาน');
  if (assignmentsSheet && assignmentsSheet._grid.length >= 2) {
    assignmentsSheet._grid[1][3] = new Date(2027, 0, 12, 0, 0, 0); // real JS Date in due_date!
  }
  const submissionsSheet = env.activeSpreadsheet.getSheetByName('บันทึกการส่งงานและคะแนน');
  if (submissionsSheet && submissionsSheet._grid.length >= 2) {
    submissionsSheet._grid[1][9] = new Date('2027-01-10T09:15:00.000Z'); // real JS Date in updated_at!
  }

  // W02A: Inject real JS Date object into "ประวัติแต้มความดี" (recorded_at col 2)
  const pointsLogSheet = env.activeSpreadsheet.getSheetByName('ประวัติแต้มความดี');
  if (pointsLogSheet && pointsLogSheet._grid.length >= 2) {
    pointsLogSheet._grid[1][1] = new Date('2027-01-04T09:10:00.000Z'); // real JS Date in recorded_at!
  }

  // Generic Date-cell injection for ANY app (W02B..W12B+):
  // Automatically scan every non-"ตั้งค่า" sheet's headers for date/time/timestamp/due/month columns
  let genericDatesInjected = 0;
  for (const sheet of env.activeSpreadsheet.getSheets()) {
    const sName = sheet.getName();
    if (sName === 'ตั้งค่า' || sName === 'ชีต1' || !sheet._grid || sheet._grid.length < 2) continue;
    const headers = sheet._grid[0] || [];
    const sampleRow = sheet._grid[1];
    if (!Array.isArray(sampleRow)) continue;

    headers.forEach((rawHeader, colIdx) => {
      const h = String(rawHeader || '').trim().toLowerCase();
      if (!h || sampleRow[colIdx] instanceof Date) return;
      if (/(^|_)(recorded_at|created_at|updated_at|submitted_at|issued_at|checked_at|logged_at|viewed_at|approved_at|registered_at|timestamp|datetime)$/.test(h) || /_at$/.test(h)) {
        sampleRow[colIdx] = new Date('2027-01-15T09:30:00.000Z');
        genericDatesInjected++;
      } else if (/(^|_)(month|month_key|year_month)$/.test(h)) {
        sampleRow[colIdx] = new Date(2027, 0, 1, 0, 0, 0);
        genericDatesInjected++;
      } else if (/(^|_)(time|start_time|end_time|checkin_time|checkout_time|open_time|close_time)$/.test(h)) {
        sampleRow[colIdx] = new Date(1899, 11, 30, 8, 30, 0);
        genericDatesInjected++;
      } else if (/(^|_)(date|due|due_date|visit_date|booking_date|start_date|end_date|birth_date|dob|issued_date|borrow_date|return_date|event_date|leave_date)$/.test(h) || /date$/.test(h)) {
        sampleRow[colIdx] = new Date(2027, 0, 15, 0, 0, 0);
        genericDatesInjected++;
      }
    });
  }
  if (genericDatesInjected > 0) {
    details.push(`Generic Date-cell injection: injected ${genericDatesInjected} real JS Date cell(s) across schema date/time columns`);
  }

  // Load schema.json (if present) for smart generic arg synthesis on future apps
  const schemaPath = path.join(appDir, 'schema.json');
  const appSchema = fs.existsSync(schemaPath) ? JSON.parse(fs.readFileSync(schemaPath, 'utf8')) : null;

  function buildGenericSampleObject() {
    const sample = {
      id: 'QA-99901',
      student_id: '67001',
      studentId: '67001',
      title: 'รายการทดสอบ QA อัตโนมัติ',
      name: 'ทดสอบ คิวเอ',
      full_name: 'ทดสอบ คิวเอ',
      prefix: 'ด.ช.',
      classroom: 'ม.1/1',
      date: '2027-01-15',
      due_date: '2027-02-01',
      start_date: '2027-01-15',
      end_date: '2027-01-16',
      start_time: '09:00',
      end_time: '10:00',
      status: 'เปิดใช้งาน',
      category: 'ทั่วไป',
      note: 'ทดสอบ serialization',
      description: 'ทดสอบระบบ QA อัตโนมัติ',
      score: 10,
      max_score: 20,
      points: 5,
      email: 'qa@school.ac.th',
      phone: '081-000-0000',
      records: [],
      items: [],
    };
    if (appSchema && Array.isArray(appSchema.sheets)) {
      for (const sh of appSchema.sheets) {
        if (sh.name === 'ตั้งค่า' || !Array.isArray(sh.headers)) continue;
        const firstRow = Array.isArray(sh.rows) && sh.rows.length > 0 ? sh.rows[0] : null;
        const valMap = {};
        if (Array.isArray(sh.validations)) {
          for (const v of sh.validations) {
            if (v.column && Array.isArray(v.values) && v.values.length > 0) {
              valMap[v.column - 1] = v.values[0];
            }
          }
        }
        sh.headers.forEach((hdr, idx) => {
          const key = String(hdr || '').trim();
          if (!key) return;
          if (valMap[idx] !== undefined && sample[key] === undefined) {
            sample[key] = valMap[idx];
          } else if (firstRow && firstRow[idx] !== undefined && firstRow[idx] !== '' && sample[key] === undefined) {
            const v = firstRow[idx];
            if (/_id$|^id$/i.test(key) && typeof v === 'string') {
              sample[key] = `${v}-QA99`;
            } else {
              sample[key] = v;
            }
          }
        });
      }
    }
    return sample;
  }

  function inferGenericArgs(fnName, fnRef) {
    const src = typeof fnRef === 'function' ? fnRef.toString() : '';
    const paramMatch = src.match(/^function[^(]*\(([^)]*)\)/);
    const params = paramMatch
      ? paramMatch[1]
          .split(',')
          .map((p) => p.replace(/\/\*[\s\S]*?\*\//g, '').trim())
          .filter(Boolean)
      : [];

    if (params.length === 0) return [];

    // Read-only / list / search / lookup APIs
    if (/^api(Get|List|Search|Fetch|Lookup|Verify|Check|Summary|Stats|Export|Report)/i.test(fnName)) {
      const p0 = params[0].toLowerCase();
      if (/^(options|opts|filter|params|payload|queryobj|req)/.test(p0)) {
        return [{}];
      }
      if (/classroom|class/.test(p0)) return ['ม.1/1'];
      if (/month/.test(p0)) return ['2027-01'];
      if (/date/.test(p0)) return ['2027-01-15'];
      return [''];
    }

    // Mutating / create / save / record / generate APIs
    if (/^api(Add|Create|Save|Record|Generate|Submit|Book|Approve|Update|Register|Borrow|Return|Issue|Log|Set)/i.test(fnName)) {
      const p0 = params[0].toLowerCase();
      if (/^(id|.*id|code|key)$/.test(p0) && params.length >= 2) {
        return ['QA-99901', 'เปิดใช้งาน'];
      }
      return [buildGenericSampleObject()];
    }

    // Delete / cancel / remove APIs
    if (/^api(Delete|Remove|Cancel)/i.test(fnName)) {
      return ['QA-99901'];
    }

    return [{}];
  }

  // Discover all top-level api*() functions
  const apiFunctions = Array.from(env.declaredFunctions).filter(
    (fn) => fn.startsWith('api') && !fn.endsWith('_') && typeof env.context[fn] === 'function'
  );

  // Sample invocations tailored for known API signatures + smart generic fallback for future apps
  const argProviders = {
    // Shared / Core APIs
    apiGetBootstrapData: () => [],
    apiUpdateSettings: () => {
      const updates = { SCHOOL_NAME: 'โรงเรียนทดสอบ Serialization' };
      if (settingsKeys.has('LATE_CUTOFF_TIME')) updates.LATE_CUTOFF_TIME = '08:15';
      if (settingsKeys.has('SUBJECT_NAME')) updates.SUBJECT_NAME = 'วิทยาการคำนวณ QA';
      if (settingsKeys.has('DEFAULT_GROUP_SIZE')) updates.DEFAULT_GROUP_SIZE = '4';
      return [updates];
    },
    apiRunSetup: () => [],

    // W01A (Student Attendance) & W02A shared Student APIs
    apiGetAttendanceByDate: () => ['2027-01-04', 'ม.1/1'],
    apiSaveAttendanceBatch: () => [
      {
        date: '2027-01-04',
        classroom: 'ม.1/1',
        records: [
          { student_id: '67001', status: 'มาเรียน', note: 'ทดสอบ' },
          { student_id: '67002', status: 'มาสาย', note: 'รถติด' },
        ],
      },
    ],
    apiGetSummaryStats: () => [{ monthKey: '2027-01', classroom: 'ม.1/1' }],
    apiRecalculateMonthlySummary: () => ['2027-01'],
    apiAddStudent: () => [
      {
        student_id: '99901',
        prefix: 'ด.ช.',
        full_name: 'ทดสอบ ซีเรียลไลซ์',
        classroom: 'ม.1/1',
        group_name: 'กลุ่ม 1',
        parent_phone: '080-000-0000',
      },
    ],
    apiDeleteStudent: () => ['99901'],

    // W01B (Homework Tracker & Grading) APIs
    apiGetScoresByAssignment: () => ['HW01', 'ม.1/1'],
    apiSaveScoreBatch: () => [
      {
        assignment_id: 'HW01',
        classroom: 'ม.1/1',
        records: [
          { student_id: '67001', status: 'ส่งแล้ว', score: 9.5, work_link: 'https://example.com/1', feedback: 'ชัดเจนมาก' },
          { student_id: '67003', status: 'ส่งแล้ว', score: 8, work_link: '', feedback: 'ส่งครบแล้ว' },
        ],
      },
    ],
    apiCreateAssignment: () => [
      {
        assignment_id: 'HW99',
        title: 'ชิ้นงานทดสอบ Serialization QA',
        classroom: 'ม.1/1',
        due_date: '2027-02-01',
        max_score: 15,
        category: 'ใบงาน',
        status: 'เปิดรับส่ง',
        description: 'ทดสอบ Date cell serialization',
      },
    ],
    apiDeleteAssignment: () => ['HW99'],
    apiGetScoreboard: () => ['ม.1/1'],

    // W02A (Classroom Gamification: Wheel, Groups & Points) APIs
    apiAddPoints: () => [
      {
        studentIds: ['67001'],
        points: 2,
        category: 'ตอบคำถามดีเด่น',
        reason: 'ทดสอบ Date serialization',
        classroom: 'ม.1/1',
      },
    ],
    apiSaveGroups: () => [
      {
        classroom: 'ม.1/1',
        groups: [
          { groupName: 'กลุ่ม 1', studentIds: ['67001', '67002', '67003', '67004'] },
          { groupName: 'กลุ่ม 2', studentIds: ['67005', '67006', '67007', '67008'] },
        ],
      },
    ],
    apiGetLeaderboard: () => ['ม.1/1'],
  };

  // Order read/bootstrap first, then create/add APIs before delete/remove APIs
  const orderedApis = apiFunctions.slice().sort((a, b) => {
    const rank = (name) => {
      if (name === 'apiGetBootstrapData') return -1;
      if (/^api(Add|Create|Insert|Register|Generate|Book|Issue)/i.test(name)) return 1;
      if (/^api(Delete|Remove|Cancel)/i.test(name)) return 2;
      return 0;
    };
    return rank(a) - rank(b) || a.localeCompare(b);
  });

  const isJsRuntimeCrash = (err) =>
    err instanceof TypeError ||
    err instanceof ReferenceError ||
    err instanceof SyntaxError ||
    err instanceof RangeError ||
    /^(TypeError|ReferenceError|SyntaxError|RangeError)\b/.test(String(err && err.name ? err.name : ''));

  for (const fnName of orderedApis) {
    const hasExplicitProvider = Object.prototype.hasOwnProperty.call(argProviders, fnName);
    const args = hasExplicitProvider ? argProviders[fnName]() : inferGenericArgs(fnName, env.context[fnName]);
    try {
      const res = env.context[fnName](...args);
      const violations = findSerializationViolations(res, `${fnName}()`);
      checkedApis.push(fnName);
      if (violations.length > 0) {
        for (const v of violations) {
          errors.push(`Serialization violation in ${v}`);
        }
      } else {
        const suffix =
          !hasExplicitProvider && res && typeof res === 'object' && res.ok === false
            ? ' [generic fallback: clean validation response]'
            : !hasExplicitProvider
              ? ' [generic fallback]'
              : '';
        details.push(`${fnName}(): clean GAS JSON payload (0 Date/type leaks)${suffix}`);
      }

      // Additional W01A semantic sanity check when LATE_CUTOFF_TIME cell is a Date
      if (fnName === 'apiGetBootstrapData' && res && res.config && res.config.lateCutoffTime) {
        if (!/^\d{2}:\d{2}$/.test(res.config.lateCutoffTime)) {
          errors.push(
            `apiGetBootstrapData(): config.lateCutoffTime corrupted when sheet cell is Date object (got "${res.config.lateCutoffTime}", expected "HH:MM")`
          );
        }
      }
      if (fnName === 'apiGetBootstrapData' && res && Array.isArray(res.settingsList)) {
        const cutoffRow = res.settingsList.find((s) => s.key === 'LATE_CUTOFF_TIME');
        if (cutoffRow && !/^\d{2}:\d{2}$/.test(cutoffRow.value)) {
          errors.push(
            `apiGetBootstrapData(): settingsList[LATE_CUTOFF_TIME].value corrupted when sheet cell is Date object (got "${cutoffRow.value}", expected "HH:MM")`
          );
        }
      }
      // Additional W01B semantic sanity check when due_date cell is a Date
      if (fnName === 'apiGetBootstrapData' && res && Array.isArray(res.assignments)) {
        for (const a of res.assignments) {
          if (a.due_date && !/^\d{4}-\d{2}-\d{2}$/.test(a.due_date)) {
            errors.push(
              `apiGetBootstrapData(): assignments[${a.assignment_id}].due_date corrupted when sheet cell is Date object (got "${a.due_date}", expected "YYYY-MM-DD")`
            );
          }
        }
      }
      // Check monthly summary deduplication when month_key cell was parsed as Date
      if (fnName === 'apiRecalculateMonthlySummary' && monthlySheet) {
        const lastRow = monthlySheet.getLastRow();
        if (lastRow >= 2) {
          const rows = monthlySheet.getRange(2, 1, lastRow - 1, 3).getValues();
          const seenKeys = new Set();
          for (const r of rows) {
            const mk = r[0] instanceof Date ? formatDateInTimezone(r[0], 'Asia/Bangkok', 'yyyy-MM') : String(r[0]);
            const key = `${mk}|${r[1]}|${r[2]}`;
            if (seenKeys.has(key)) {
              errors.push(`apiRecalculateMonthlySummary(): duplicate row for ${key} when existing month_key cell was a Date object!`);
            }
            seenKeys.add(key);
          }
        }
      }
    } catch (err) {
      if (!hasExplicitProvider && !isJsRuntimeCrash(err)) {
        checkedApis.push(fnName);
        details.push(`${fnName}(): validated generic input cleanly (${err.message})`);
      } else {
        errors.push(`${fnName}() threw error during serialization audit: ${err.message}`);
      }
    }
  }

  return {
    gate: 2,
    id: 'gate_2_serialization_trap',
    name: 'GAS Serialization Trap Check (Real Date Cells → API Payloads)',
    passed: errors.length === 0,
    checkedApis,
    details,
    errors,
  };
}

function stripJsCommentsAndStrings(code) {
  let out = '';
  let i = 0;
  while (i < code.length) {
    if (code.startsWith('//', i)) {
      const nl = code.indexOf('\n', i);
      i = nl === -1 ? code.length : nl;
    } else if (code.startsWith('/*', i)) {
      const end = code.indexOf('*/', i + 2);
      i = end === -1 ? code.length : end + 2;
    } else if (code[i] === "'" || code[i] === '"' || code[i] === '`') {
      const q = code[i++];
      while (i < code.length) {
        if (code[i] === '\\') i += 2;
        else if (code[i] === q) {
          i++;
          break;
        } else i++;
      }
      out += '""';
    } else {
      out += code[i++];
    }
  }
  return out;
}

function runGate3RuntimeAndManifest(appDir) {
  const details = [];
  const errors = [];

  // 1. Validate appsscript.json
  const manifestPath = path.join(appDir, 'appsscript.json');
  if (!fs.existsSync(manifestPath)) {
    errors.push('Missing appsscript.json manifest');
  } else {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (manifest.runtimeVersion !== 'V8') {
        errors.push(`appsscript.json: runtimeVersion must be "V8", got "${manifest.runtimeVersion}"`);
      }
      if (manifest.timeZone !== 'Asia/Bangkok') {
        errors.push(`appsscript.json: timeZone must be "Asia/Bangkok", got "${manifest.timeZone}"`);
      }
      const validExec = new Set(['USER_DEPLOYING', 'USER_ACCESSING']);
      const validAccess = new Set(['ANYONE_ANONYMOUS', 'ANYONE', 'DOMAIN', 'MYSELF']);
      if (!manifest.webapp || typeof manifest.webapp !== 'object') {
        errors.push('appsscript.json: missing "webapp" configuration object');
      } else {
        if (!validExec.has(manifest.webapp.executeAs)) {
          errors.push(`appsscript.json: invalid webapp.executeAs "${manifest.webapp.executeAs}"`);
        }
        if (!validAccess.has(manifest.webapp.access)) {
          errors.push(`appsscript.json: invalid webapp.access "${manifest.webapp.access}"`);
        }
      }
      if (errors.length === 0) {
        details.push(
          `appsscript.json valid (V8, ${manifest.timeZone}, executeAs=${manifest.webapp.executeAs}, access=${manifest.webapp.access})`
        );
      }
    } catch (err) {
      errors.push(`Invalid JSON in appsscript.json: ${err.message}`);
    }
  }

  // 2. Scan .gs files for unguarded Node-only APIs
  const gsFiles = fs.readdirSync(appDir).filter((f) => f.endsWith('.gs'));
  const forbiddenPatterns = [
    { label: 'require(', regex: /\brequire\s*\(/ },
    { label: 'process.', regex: /\bprocess\./ },
    { label: 'Buffer.', regex: /\bBuffer\./ },
    { label: '__dirname', regex: /\b__dirname\b/ },
    { label: '__filename', regex: /\b__filename\b/ },
  ];

  for (const file of gsFiles) {
    const rawCode = fs.readFileSync(path.join(appDir, file), 'utf8');
    // Strip standard guarded CommonJS export footer for test compatibility
    const withoutExportFooter = rawCode.replace(
      /if\s*\(\s*typeof\s+module\s*!==\s*['"]undefined['"]\s*&&\s*module\.exports\s*\)\s*\{[\s\S]*?\}\s*$/,
      ''
    );
    const cleaned = stripJsCommentsAndStrings(withoutExportFooter);
    for (const pat of forbiddenPatterns) {
      if (pat.regex.test(cleaned)) {
        errors.push(`${file}: contains Node-only API "${pat.label}" which crashes in Google Apps Script V8`);
      }
    }
  }
  details.push(`Scanned ${gsFiles.length} .gs file(s): 0 unguarded Node-only APIs`);

  // 3. Execute doGet({}) and verify HtmlOutput, target HTML file, XFrameOptionsMode.ALLOWALL, title, viewport meta
  const env = createGasSandbox(appDir);
  if (typeof env.context.doGet !== 'function') {
    errors.push('Missing top-level doGet(e) function');
  } else {
    try {
      const htmlOut = env.context.doGet({});
      if (!htmlOut || !htmlOut._isHtmlOutput) {
        errors.push('doGet({}) did not return a valid HtmlOutput object');
      } else {
        const srcFile = htmlOut._sourceFile;
        if (!srcFile) {
          errors.push('doGet({}) did not load HTML via HtmlService.createHtmlOutputFromFile or createTemplateFromFile');
        } else {
          const targetHtmlPath = path.join(appDir, `${srcFile}.html`);
          if (!fs.existsSync(targetHtmlPath)) {
            errors.push(`doGet({}) references "${srcFile}" but ${srcFile}.html does not exist in app directory`);
          } else {
            const htmlContent = fs.readFileSync(targetHtmlPath, 'utf8');
            if (!/<meta\s+[^>]*name=["']viewport["'][^>]*>/i.test(htmlContent)) {
              errors.push(`${srcFile}.html is missing <meta name="viewport" ...> tag`);
            }
            details.push(`doGet({}) -> ${htmlOut._method}('${srcFile}') maps to existing ${srcFile}.html with viewport meta`);
          }
        }

        if (htmlOut._xframe !== 'ALLOWALL') {
          errors.push(`doGet({}) must set XFrameOptionsMode.ALLOWALL (got "${htmlOut._xframe}")`);
        }
        if (!htmlOut._title || !htmlOut._title.trim()) {
          errors.push('doGet({}) did not call .setTitle(...) with a non-empty title');
        }
        const hasViewportMeta = Array.isArray(htmlOut._meta) && htmlOut._meta.some((m) => m.name === 'viewport');
        if (!hasViewportMeta) {
          errors.push("doGet({}) must call .addMetaTag('viewport', ...) for mobile Web App responsiveness in GAS iframe");
        }
        if (htmlOut._xframe === 'ALLOWALL' && htmlOut._title && hasViewportMeta) {
          details.push(`HtmlOutput verified: title="${htmlOut._title}", XFrameOptionsMode=ALLOWALL, viewport metaTag set`);
        }
      }
    } catch (err) {
      errors.push(`doGet({}) threw an error: ${err.message}`);
    }
  }

  return {
    gate: 3,
    id: 'gate_3_v8_runtime_manifest',
    name: 'V8 Runtime, Zero Node Globals & WebApp Manifest',
    passed: errors.length === 0,
    details,
    errors,
  };
}

function runGate4ColdStartSimulation(appDir) {
  const details = [];
  const errors = [];

  const schemaPath = path.join(appDir, 'schema.json');
  const schema = fs.existsSync(schemaPath) ? JSON.parse(fs.readFileSync(schemaPath, 'utf8')) : null;
  const expectedSheets = schema && Array.isArray(schema.sheets) ? schema.sheets : [];

  // Start from a brand-new blank Thai Google Sheet containing ONLY "ชีต1"
  const env = createGasSandbox(appDir, { initialSheets: ['ชีต1'], autoParseDates: true });
  const initialSheetNames = env.activeSpreadsheet.getSheets().map((s) => s.getName());
  if (initialSheetNames.length !== 1 || initialSheetNames[0] !== 'ชีต1') {
    errors.push(`Cold start harness error: expected only ["ชีต1"], got ${JSON.stringify(initialSheetNames)}`);
  }

  try {
    // 1. onOpen()
    env.context.onOpen();
    if (env.menus.length === 0) {
      errors.push('Cold start onOpen() did not create custom menu');
    } else {
      details.push(`Cold start onOpen(): created menu "${env.menus[0].title}" (${env.menus[0].items.length} items)`);
    }

    // 2. setupAllSheets()
    const setup1 = env.context.setupAllSheets();
    if (!setup1 || setup1.ok !== true) {
      errors.push('First setupAllSheets() did not return { ok: true }');
    } else {
      details.push(`First setupAllSheets(): created ${setup1.createdSheets.length} sheet(s): ${setup1.createdSheets.join(', ')}`);
    }

    // Verify all schema sheets exist with row 1 frozen and matching headers
    for (const shDef of expectedSheets) {
      const sh = env.activeSpreadsheet.getSheetByName(shDef.name);
      if (!sh) {
        errors.push(`Schema sheet "${shDef.name}" was NOT created by setupAllSheets()`);
        continue;
      }
      if (sh.getFrozenRows() !== (shDef.freezeRows || 1)) {
        errors.push(`Sheet "${shDef.name}" frozenRows=${sh.getFrozenRows()}, expected ${shDef.freezeRows || 1}`);
      }
      const actualHeaders = sh.getRange(1, 1, 1, shDef.headers.length).getValues()[0].map((v) => String(v).trim());
      const headerMismatch = shDef.headers.some((h, i) => actualHeaders[i] !== h);
      if (headerMismatch) {
        errors.push(`Sheet "${shDef.name}" header mismatch: expected ${JSON.stringify(shDef.headers)}, got ${JSON.stringify(actualHeaders)}`);
      }
    }

    // 3. doGet({})
    const htmlOut = env.context.doGet({});
    if (!htmlOut || !htmlOut._isHtmlOutput) {
      errors.push('Cold start doGet({}) failed to return HtmlOutput');
    }

    // 4. apiGetBootstrapData()
    const boot1 = env.context.apiGetBootstrapData();
    if (!boot1 || boot1.ok !== true) {
      errors.push('Cold start apiGetBootstrapData() did not return { ok: true }');
    } else if (boot1.health && boot1.health.healthy !== true) {
      errors.push(`Cold start health check failed: ${JSON.stringify(boot1.health)}`);
    } else {
      details.push(`Cold start apiGetBootstrapData(): healthy=true, schoolName="${boot1.config?.schoolName}"`);
    }

    // Record row counts before re-running setupAllSheets()
    const rowCountsBefore = {};
    for (const shDef of expectedSheets) {
      const sh = env.activeSpreadsheet.getSheetByName(shDef.name);
      if (sh) rowCountsBefore[shDef.name] = sh.getLastRow();
    }

    // 5. Simulate teacher editing SCHOOL_NAME directly in "ตั้งค่า" sheet
    const settingsSheet = env.activeSpreadsheet.getSheetByName('ตั้งค่า');
    const teacherSchoolName = 'โรงเรียนวัดทดสอบ QA';
    let editedRow = -1;
    if (settingsSheet && settingsSheet.getLastRow() >= 2) {
      const rows = settingsSheet.getRange(2, 1, settingsSheet.getLastRow() - 1, 3).getValues();
      const idx = rows.findIndex((r) => String(r[0] || '').trim() === 'SCHOOL_NAME');
      if (idx !== -1) {
        editedRow = idx + 2;
        settingsSheet.getRange(editedRow, 3, 1, 1).setValue(teacherSchoolName);
      }
    }
    if (editedRow === -1) {
      errors.push('Could not locate SCHOOL_NAME row in "ตั้งค่า" sheet');
    }

    // 6. Re-run setupAllSheets() — must be idempotent & preserve teacher edits!
    const setup2 = env.context.setupAllSheets();
    if (!setup2 || setup2.ok !== true) {
      errors.push('Second setupAllSheets() failed');
    } else if (Array.isArray(setup2.createdSheets) && setup2.createdSheets.length !== 0) {
      errors.push(`Second setupAllSheets() should create 0 sheets, but created: ${setup2.createdSheets.join(', ')}`);
    }

    const cfgAfter = env.context.getAppConfig(true);
    if (cfgAfter.SCHOOL_NAME !== teacherSchoolName) {
      errors.push(
        `Idempotency violation! Re-running setupAllSheets() overwrote teacher's SCHOOL_NAME: expected "${teacherSchoolName}", got "${cfgAfter.SCHOOL_NAME}"`
      );
    } else {
      details.push(`Idempotency verified: teacher edit SCHOOL_NAME="${teacherSchoolName}" preserved after re-running setupAllSheets()`);
    }

    // Confirm row counts did NOT duplicate sample rows & frozen rows remain 1
    for (const shDef of expectedSheets) {
      const sh = env.activeSpreadsheet.getSheetByName(shDef.name);
      if (!sh) continue;
      if (sh.getFrozenRows() !== (shDef.freezeRows || 1)) {
        errors.push(`Sheet "${shDef.name}" lost frozen row 1 after re-running setupAllSheets()`);
      }
      if (sh.getLastRow() !== rowCountsBefore[shDef.name]) {
        errors.push(
          `Sheet "${shDef.name}" row count changed on re-setup (${rowCountsBefore[shDef.name]} -> ${sh.getLastRow()}) — possible duplicate sample rows!`
        );
      }
    }
  } catch (err) {
    errors.push(`Cold-start simulation threw an exception: ${err.message}`);
  }

  return {
    gate: 4,
    id: 'gate_4_cold_start_simulation',
    name: 'Cold-Start Copy Simulation (Blank "ชีต1" → Setup → Edit → Re-Setup)',
    passed: errors.length === 0,
    details,
    errors,
  };
}

function checkDrivePermissionsSafely(sheetFileId) {
  try {
    const raw = execFileSync('gdrive', ['readonly', 'permissions', sheetFileId, '--json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 15000,
    }).trim();
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.permissions) ? parsed.permissions : [];
    const anyonePerm = list.find((p) => p.type === 'anyone');
    return {
      checked: true,
      driveSharedPublicly: Boolean(anyonePerm),
      anyoneRole: anyonePerm ? anyonePerm.role || 'reader' : null,
      error: null,
    };
  } catch (err) {
    const msg = err.stderr ? String(err.stderr).trim() : err.message;
    return {
      checked: false,
      driveSharedPublicly: null,
      anyoneRole: null,
      error: msg,
    };
  }
}

function runGate6ReleaseReadiness(app, { codeQaPassed, checkDrive = false }) {
  const details = [];
  const warnings = [];
  const errors = [];

  const existingQa = app.qa || app.qaReport || {};
  const hasSheetFileId = Boolean(app.sheetFileId && String(app.sheetFileId).trim());
  const expectedCopyUrl = hasSheetFileId
    ? `https://docs.google.com/spreadsheets/d/${app.sheetFileId}/copy`
    : '';
  const copyUrlValid = hasSheetFileId && app.copyUrl === expectedCopyUrl;

  if (!hasSheetFileId) {
    warnings.push('sheetFileId is not yet set in catalog.json (run npm run sync:drive)');
  } else if (!copyUrlValid) {
    errors.push(`copyUrl mismatch: expected "${expectedCopyUrl}", got "${app.copyUrl}"`);
  } else {
    details.push(`Drive Spreadsheet linked: ${app.sheetFileId} (/copy URL valid)`);
  }

  // Honest default: never fabricate true for boundScriptInstalled or driveSharedPublicly
  const boundScriptInstalled = existingQa.boundScriptInstalled === true;
  let driveSharedPublicly = existingQa.driveSharedPublicly === true;
  let driveCheckResult = null;

  if (checkDrive && hasSheetFileId) {
    driveCheckResult = checkDrivePermissionsSafely(app.sheetFileId);
    if (driveCheckResult.checked) {
      driveSharedPublicly = driveCheckResult.driveSharedPublicly;
      details.push(
        `Live Drive permission check: driveSharedPublicly=${driveSharedPublicly}${driveCheckResult.anyoneRole ? ` (role=${driveCheckResult.anyoneRole})` : ''}`
      );
    } else {
      warnings.push(`Live Drive check skipped/transient error (non-fatal): ${driveCheckResult.error}`);
    }
  } else {
    details.push(`Recorded release flags: boundScriptInstalled=${boundScriptInstalled}, driveSharedPublicly=${driveSharedPublicly}`);
  }

  if (!boundScriptInstalled) {
    warnings.push('Manual step pending: paste Code.gs, Index.html, appsscript.json into Bound Apps Script editor');
  }
  if (!driveSharedPublicly) {
    warnings.push('Manual step pending: share Google Sheet as "Anyone with the link → Viewer" so /copy works for teachers');
  }

  let releaseState = 'needs_fix';
  if (codeQaPassed && errors.length === 0) {
    if (boundScriptInstalled && driveSharedPublicly) {
      releaseState = 'ready_for_public';
    } else if (!boundScriptInstalled) {
      releaseState = 'code_verified_pending_script_bind';
    } else {
      releaseState = 'code_verified_pending_drive_share';
    }
  }

  return {
    gate: 6,
    id: 'gate_6_release_readiness',
    name: 'Drive & Bound-Script Release Readiness Gate',
    passed: errors.length === 0 && codeQaPassed && boundScriptInstalled && driveSharedPublicly,
    codeQaPassed,
    hasSheetFileId,
    copyUrlValid,
    boundScriptInstalled,
    driveSharedPublicly,
    releaseState,
    driveCheckResult,
    details,
    warnings,
    errors,
  };
}

/* ============================================================================
 * SECTION 5: LIVE HTTP GAS BRIDGE SERVER (FOR GATE 5 PLAYWRIGHT E2E)
 * ============================================================================ */

function buildGasBridgeInjectionScript() {
  return `<script data-qa-gas-bridge="true">
(function () {
  window.__gasBridgeLog = [];
  function createRunner(successHandler, failureHandler, userObject) {
    return new Proxy({}, {
      get: function (_target, prop) {
        if (prop === 'withSuccessHandler') {
          return function (fn) { return createRunner(fn, failureHandler, userObject); };
        }
        if (prop === 'withFailureHandler') {
          return function (fn) { return createRunner(successHandler, fn, userObject); };
        }
        if (prop === 'withUserObject') {
          return function (obj) { return createRunner(successHandler, failureHandler, obj); };
        }
        if (prop === 'then' || typeof prop === 'symbol') return undefined;
        return function () {
          var args = Array.prototype.slice.call(arguments);
          fetch('/__gas_rpc', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ fn: String(prop), args: args })
          })
            .then(function (r) { return r.json(); })
            .then(function (data) {
              window.__gasBridgeLog.push({ fn: String(prop), ok: data.ok, violations: data.serializationViolations || [] });
              if (data.ok) {
                if (typeof successHandler === 'function') successHandler(data.result, userObject);
              } else {
                var err = new Error(data.error || 'GAS RPC error');
                if (typeof failureHandler === 'function') failureHandler(err, userObject);
                else console.error('[GAS Bridge Error]', err);
              }
            })
            .catch(function (err) {
              if (typeof failureHandler === 'function') failureHandler(err, userObject);
              else console.error('[GAS Bridge Network Error]', err);
            });
        };
      }
    });
  }
  window.google = { script: { run: createRunner(null, null, null) } };
})();
</script>`;
}

export function startGasBridgeServer(appId, port = 4177) {
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const app = catalog.apps.find((a) => a.id === appId);
  if (!app || !app.localPath) {
    throw new Error(`App "${appId}" not found or missing localPath in catalog.json`);
  }
  const appDir = path.join(ROOT_DIR, app.localPath);
  const indexHtmlPath = path.join(appDir, 'Index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(`Index.html not found at ${indexHtmlPath}`);
  }

  // Realistic GAS sandbox with autoParseDates=true so Sheets Date coercion is active during E2E too!
  const env = createGasSandbox(appDir, { initialSheets: ['ชีต1'], autoParseDates: true });
  const rpcCalls = [];
  const serializationViolations = [];

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, `http://127.0.0.1:${port}`);

    if (req.method === 'GET' && reqUrl.pathname === '/__health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, appId }));
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/__qa_state') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          appId,
          sheets: env.activeSpreadsheet.toSnapshot(),
          rpcCalls,
          serializationViolations,
        })
      );
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/__gas_rpc') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body || '{}');
          const fnName = String(parsed.fn || '');
          const args = Array.isArray(parsed.args) ? parsed.args : [];

          if (!fnName || fnName.endsWith('_') || typeof env.context[fnName] !== 'function') {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(
              JSON.stringify({
                ok: false,
                error: `Server function "${fnName}" is not exposed as a public GAS function`,
              })
            );
            return;
          }

          const rawResult = env.context[fnName](...args);
          const violations = findSerializationViolations(rawResult, `${fnName}()`);

          rpcCalls.push({
            fn: fnName,
            timestamp: new Date().toISOString(),
            ok: true,
            violations,
          });

          if (violations.length > 0) {
            serializationViolations.push({ fn: fnName, violations });
            // Exact Google Apps Script behavior: raw Date or illegal value -> client receives null!
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(
              JSON.stringify({
                ok: true,
                result: null,
                serializationViolations: violations,
              })
            );
            return;
          }

          const safeResult = rawResult === undefined ? null : JSON.parse(JSON.stringify(rawResult));
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: true, result: safeResult }));
        } catch (err) {
          rpcCalls.push({
            fn: 'unknown',
            timestamp: new Date().toISOString(),
            ok: false,
            error: err.message,
          });
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: err.message }));
        }
      });
      return;
    }

    if (req.method === 'GET' && (reqUrl.pathname === '/' || reqUrl.pathname === '/Index.html')) {
      const rawHtml = fs.readFileSync(indexHtmlPath, 'utf8');
      const bridgeScript = buildGasBridgeInjectionScript();
      const injectedHtml = /<\/head>/i.test(rawHtml)
        ? rawHtml.replace(/<\/head>/i, `${bridgeScript}\n</head>`)
        : `${bridgeScript}\n${rawHtml}`;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(injectedHtml);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`GAS_BRIDGE_READY http://127.0.0.1:${port}/Index.html (${appId})`);
  });

  return server;
}

/* ============================================================================
 * SECTION 6: ORCHESTRATION & CLI
 * ============================================================================ */

export function auditApp(app, { checkDrive = false } = {}) {
  const appDir = path.join(ROOT_DIR, app.localPath);
  const g1 = runGate1ContractAudit(appDir);
  const g2 = runGate2SerializationCheck(appDir);
  const g3 = runGate3RuntimeAndManifest(appDir);
  const g4 = runGate4ColdStartSimulation(appDir);
  const codeGatesPassed = g1.passed && g2.passed && g3.passed && g4.passed;
  const g6 = runGate6ReleaseReadiness(app, { codeQaPassed: codeGatesPassed, checkDrive });

  return {
    appId: app.id,
    week: app.week,
    title: app.title,
    localPath: app.localPath,
    checkedAt: new Date().toISOString(),
    gates: [g1, g2, g3, g4, g6],
    codeGatesPassed,
    releaseReadiness: {
      boundScriptInstalled: g6.boundScriptInstalled,
      driveSharedPublicly: g6.driveSharedPublicly,
      releaseState: g6.releaseState,
    },
  };
}

export function getTargetApps(targetAppId = null) {
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  return (catalog.apps || []).filter((app) => {
    if (targetAppId) return app.id === targetAppId;
    if (app.status !== 'completed' || !app.localPath) return false;
    return fs.existsSync(path.join(ROOT_DIR, app.localPath, 'Code.gs'));
  });
}

function printHumanReport(results) {
  for (const r of results) {
    console.log(`\n====================================================================`);
    console.log(`🔎 GAS Deployability Audit: ${r.appId} (${r.week}) — ${r.title}`);
    console.log(`====================================================================`);
    for (const g of r.gates) {
      const icon = g.passed ? '✅ PASS' : g.gate === 6 && g.errors.length === 0 ? '🟡 PENDING' : '❌ FAIL';
      console.log(`  [Gate ${g.gate}] ${icon} — ${g.name}`);
      for (const d of g.details || []) console.log(`      • ${d}`);
      for (const w of g.warnings || []) console.log(`      ⚠️  ${w}`);
      for (const e of g.errors || []) console.log(`      ❌ ${e}`);
    }
    console.log(
      `  Summary: codeGatesPassed=${r.codeGatesPassed} | releaseState=${r.releaseReadiness.releaseState}`
    );
  }
}

async function main() {
  const argv = process.argv.slice(2);

  if (argv[0] === '--bridge-server') {
    const appId = argv[1] || 'APP-2027-01';
    const port = Number(argv[2]) || 4177;
    startGasBridgeServer(appId, port);
    return;
  }

  const checkDrive = argv.includes('--check-drive');
  const jsonOutput = argv.includes('--json');
  const positional = argv.filter((a) => !a.startsWith('--'));
  const targetAppId = positional[0] || null;

  const apps = getTargetApps(targetAppId);
  if (apps.length === 0) {
    console.error(`No matching completed apps found${targetAppId ? ` for "${targetAppId}"` : ''}.`);
    process.exit(1);
  }

  const results = apps.map((app) => auditApp(app, { checkDrive }));
  const allCodePassed = results.every((r) => r.codeGatesPassed);

  if (jsonOutput) {
    console.log(JSON.stringify({ ok: allCodePassed, results }, null, 2));
  } else {
    printHumanReport(results);
  }

  process.exit(allCodePassed ? 0 : 1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main();
}
