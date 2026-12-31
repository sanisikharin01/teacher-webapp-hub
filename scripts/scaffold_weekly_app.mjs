#!/usr/bin/env node
/**
 * scaffold_weekly_app.mjs — CLI to scaffold a new weekly app from templates/gas-core/
 * and update data/catalog.json (and dashboard/public/catalog.json).
 *
 * Usage:
 *   node scripts/scaffold_weekly_app.mjs <APP_ID> [--dry-run] [--force]
 *   e.g. node scripts/scaffold_weekly_app.mjs APP-2027-02 --dry-run
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const CATALOG_PATH = path.join(ROOT_DIR, 'data', 'catalog.json');
const SETTINGS_PATH = path.join(ROOT_DIR, 'data', 'settings-standard.json');
const DASHBOARD_CATALOG_PATH = path.join(ROOT_DIR, 'dashboard', 'public', 'catalog.json');
const GAS_CORE_DIR = path.join(ROOT_DIR, 'templates', 'gas-core');

function parseArgs(argv) {
  let appId = '';
  let dryRun = false;
  let force = false;

  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--force') force = true;
    else if (!arg.startsWith('-') && !appId) appId = arg.trim();
  }
  return { appId, dryRun, force };
}

function writeFileSafe(filePath, content, { dryRun, force }) {
  const rel = path.relative(ROOT_DIR, filePath);
  const exists = fs.existsSync(filePath);
  if (exists && !force) {
    console.log(`  ⏭️  SKIP (exists): ${rel}`);
    return 'skipped';
  }
  if (dryRun) {
    console.log(`  🧪 [DRY-RUN] ${exists ? 'OVERWRITE' : 'CREATE'}: ${rel}`);
    return 'dry-run';
  }
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
  console.log(`  ✅ ${exists ? 'OVERWROTE' : 'CREATED'}: ${rel}`);
  return 'written';
}

function copyFileSafe(srcPath, destPath, opts) {
  const content = fs.readFileSync(srcPath, 'utf8');
  return writeFileSafe(destPath, content, opts);
}

function buildAppSchema(app, settingsStd) {
  const settingsRows = settingsStd.fields.map((f) => [
    f.key,
    f.label,
    f.key === 'APP_TITLE' ? app.title : f.defaultValue,
    f.description,
  ]);

  const customKeys = Array.isArray(app.customSettingsKeys) ? app.customSettingsKeys : [];
  for (const key of customKeys) {
    settingsRows.push([
      key,
      `ตั้งค่าเฉพาะ: ${key}`,
      '',
      `ค่ากำหนดเฉพาะของ ${app.shortTitle || app.title} (${key})`,
    ]);
  }

  const extraSheets = (app.sheets || [])
    .filter((name) => name !== 'ตั้งค่า')
    .map((sheetName, idx) => {
      const palette = ['#1E3A8A', '#0F766E', '#3730A3', '#4338CA'];
      return {
        name: sheetName,
        headerBg: palette[idx % palette.length],
        headerFontColor: '#FFFFFF',
        freezeRows: 1,
        headers: ['id', 'title', 'category', 'status', 'recorded_at', 'note'],
        columnWidths: [130, 240, 160, 130, 180, 260],
        validations: [
          {
            column: 4,
            values: ['เปิดใช้งาน', 'รอดำเนินการ', 'เสร็จสิ้น'],
          },
        ],
        rows: [],
      };
    });

  return {
    version: '1.0.0',
    appId: app.id,
    week: app.week,
    slug: app.slug,
    title: app.title,
    description: app.description,
    workbookName: `${app.week}_${app.shortTitle || app.title}`,
    sheets: [
      {
        name: 'ตั้งค่า',
        headerBg: settingsStd.headerBg || '#1E3A8A',
        headerFontColor: settingsStd.headerFontColor || '#FFFFFF',
        freezeRows: 1,
        headers: settingsStd.headers || ['key', 'label', 'value', 'description'],
        columnWidths: settingsStd.columnWidths || [210, 230, 280, 380],
        validations: [],
        rows: settingsRows,
      },
      ...extraSheets,
    ],
  };
}

function buildCustomizedCodeGs(app, appSchema) {
  const baseCode = fs.readFileSync(path.join(GAS_CORE_DIR, 'Code.gs'), 'utf8');
  const customRows = [
    ['APP_TITLE', 'ชื่อเว็บแอพ', app.title, 'ชื่อเว็บแอพที่แสดงบนแถบหัวเว็บและหัวรายงาน'],
    ...(app.customSettingsKeys || []).map((k) => [
      k,
      `ตั้งค่าเฉพาะ: ${k}`,
      '',
      `ค่ากำหนดเฉพาะของ ${app.shortTitle || app.title} (${k})`,
    ]),
  ];

  const dataSchemas = appSchema.sheets
    .filter((s) => s.name !== 'ตั้งค่า')
    .map((s) => ({
      name: s.name,
      headerBg: s.headerBg,
      headerFontColor: s.headerFontColor,
      freezeRows: s.freezeRows,
      headers: s.headers,
      columnWidths: s.columnWidths,
      validations: s.validations,
      sampleRows: [],
    }));

  const headerBanner = `/**\n * ${app.title} (${app.id} • ${app.week})\n * หมวดหมู่: ${app.category}\n * โครงการ: คลังเว็บแอพแจกครู (Teacher Web App Hub)\n */\n\n`;

  let customized = baseCode.replace(
    /const APP_CUSTOM_SETTINGS_ROWS = \[[\s\S]*?\];/,
    `const APP_CUSTOM_SETTINGS_ROWS = ${JSON.stringify(customRows, null, 2)};`
  );
  customized = customized.replace(
    /const APP_SPECIFIC_SCHEMAS = \[[\s\S]*?\];/,
    `const APP_SPECIFIC_SCHEMAS = ${JSON.stringify(dataSchemas, null, 2)};`
  );

  return headerBanner + customized;
}

function buildStarterReadme(app, appSchema) {
  const featureLines = (app.features || []).map((f) => `- ${f}`).join('\n');
  const stepLines = (app.setupSteps || []).map((s, i) => `${i + 1}. ${s}`).join('\n');
  const sheetRows = appSchema.sheets
    .map((s) => `| **\`${s.name}\`** | ${s.headers.map((h) => `\`${h}\``).join(', ')} |`)
    .join('\n');

  return `# ${app.title} (\`${app.id}\` • ${app.week})

${app.description}

- **หมวดหมู่:** ${app.category}
- **กำหนดเผยแพร่:** ${app.releaseDateTh} (\`${app.releaseDate}\`)
- **รหัสโฟลเดอร์:** \`${app.localPath}\`

---

## ฟีเจอร์หลัก
${featureLines}

---

## ขั้นตอนการติดตั้งสำหรับคุณครู
${stepLines}

---

## โครงสร้างฐานข้อมูล (${appSchema.sheets.length} ชีต)
| ชื่อชีต | คอลัมน์มาตรฐาน |
| :--- | :--- |
${sheetRows}

---

## การทดสอบและซิงก์ไฟล์
\`\`\`bash
python3 scripts/generate_xlsx.py --verify ${app.localPath}/schema.json
node scripts/validate_catalog.mjs --sync
\`\`\`
`;
}

function main() {
  const { appId, dryRun, force } = parseArgs(process.argv.slice(2));
  if (!appId) {
    console.error('Usage: node scripts/scaffold_weekly_app.mjs <APP_ID> [--dry-run] [--force]');
    console.error('Example: node scripts/scaffold_weekly_app.mjs APP-2027-02 --dry-run');
    process.exit(2);
  }

  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const settingsStd = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf8'));

  const app = catalog.apps.find((a) => a.id === appId || a.week === appId || a.slug === appId);
  if (!app) {
    console.error(`❌ App "${appId}" not found in data/catalog.json.`);
    console.error('Available APP IDs:', catalog.apps.map((a) => a.id).join(', '));
    process.exit(1);
  }

  const targetDir = path.join(ROOT_DIR, app.localPath);
  console.log(
    `🛠️  Scaffolding ${app.id} (${app.week}) — ${app.title}${dryRun ? ' [DRY-RUN]' : ''}`
  );
  console.log(`   Target directory: ${app.localPath}`);

  const opts = { dryRun, force };
  const appSchema = buildAppSchema(app, settingsStd);

  // Copy core GAS files from templates/gas-core/
  for (const coreFile of ['CoreSetup.gs', 'SettingsService.gs', 'Index.html', 'appsscript.json']) {
    const src = path.join(GAS_CORE_DIR, coreFile);
    if (fs.existsSync(src)) {
      copyFileSafe(src, path.join(targetDir, coreFile), opts);
    }
  }

  // Generate app-specific Code.gs, schema.json, README.md
  writeFileSafe(path.join(targetDir, 'Code.gs'), buildCustomizedCodeGs(app, appSchema), opts);
  writeFileSafe(
    path.join(targetDir, 'schema.json'),
    `${JSON.stringify(appSchema, null, 2)}\n`,
    opts
  );
  writeFileSafe(path.join(targetDir, 'README.md'), buildStarterReadme(app, appSchema), opts);

  // Update catalog status to in_progress (unless already completed)
  if (app.status !== 'completed') {
    const prevStatus = app.status;
    app.status = 'in_progress';
    if (!app.progress || app.progress < 25) {
      app.progress = 25;
    }
    catalog.project.lastUpdated = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    if (dryRun) {
      console.log(
        `  🧪 [DRY-RUN] Would update data/catalog.json: ${app.id} status "${prevStatus}" -> "in_progress" (progress=${app.progress}%)`
      );
    } else {
      const serialized = `${JSON.stringify(catalog, null, 2)}\n`;
      fs.writeFileSync(CATALOG_PATH, serialized, 'utf8');
      if (fs.existsSync(path.dirname(DASHBOARD_CATALOG_PATH))) {
        fs.writeFileSync(DASHBOARD_CATALOG_PATH, serialized, 'utf8');
      }
      console.log(
        `  ✅ Updated data/catalog.json & dashboard/public/catalog.json (${app.id} -> in_progress)`
      );
    }
  } else {
    console.log(`  ℹ️  ${app.id} is already marked "completed"; catalog status left unchanged.`);
  }

  console.log(dryRun ? '✅ Dry-run complete (no files modified).' : '✅ Scaffold complete!');
}

main();
