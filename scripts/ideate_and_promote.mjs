#!/usr/bin/env node
/**
 * ideate_and_promote.mjs — Idea Bank validator, syncer, and auto-promoter for KruHub
 * (2 apps/week: Monday & Thursday cadence).
 *
 * Usage:
 *   node scripts/ideate_and_promote.mjs --check
 *   node scripts/ideate_and_promote.mjs --sync
 *   node scripts/ideate_and_promote.mjs --check --sync
 *   node scripts/ideate_and_promote.mjs --promote [N] [--dry-run] [--min-runway K]
 *
 * Examples:
 *   node scripts/ideate_and_promote.mjs --promote 1 --dry-run
 *   node scripts/ideate_and_promote.mjs --promote 2 --min-runway 4
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const IDEA_BANK_PATH = path.join(ROOT_DIR, 'data', 'idea-bank.json');
const CATALOG_PATH = path.join(ROOT_DIR, 'data', 'catalog.json');
const DASHBOARD_PUBLIC_DIR = path.join(ROOT_DIR, 'dashboard', 'public');
const DASHBOARD_IDEA_BANK_PATH = path.join(DASHBOARD_PUBLIC_DIR, 'idea-bank.json');
const DASHBOARD_CATALOG_PATH = path.join(DASHBOARD_PUBLIC_DIR, 'catalog.json');

const VALID_IDEA_STATUSES = new Set([
  'approved_queue',
  'proposed',
  'researching',
  'promoted',
  'archived',
]);

const THAI_MONTHS_FULL = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

// Clean English slug hints keyed by Idea ID or keyword for valid ASCII slug generation
const IDEA_SLUG_HINTS = {
  'IDEA-2027-01': 'plc-pa-tracker',
  'IDEA-2027-02': 'timed-online-exam',
  'IDEA-2027-03': 'student-admission',
  'IDEA-2027-04': 'school-newsletter',
  'IDEA-2027-05': 'teacher-training-certs',
  'IDEA-2027-06': 'open-class-supervision',
  'IDEA-2027-07': 'school-student-bank',
  'IDEA-2027-08': 'parent-consent-booking',
  'IDEA-2027-09': 'school-lunch-nutrition',
  'IDEA-2027-10': 'guidance-tcas-planner',
  'IDEA-2027-11': 'student-e-portfolio',
  'IDEA-2027-12': 'exam-bank-generator',
};

function parseArgs(argv) {
  const opts = {
    check: false,
    sync: false,
    promoteCount: null,
    dryRun: false,
    minRunway: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--check') {
      opts.check = true;
    } else if (arg === '--sync') {
      opts.sync = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--promote') {
      const next = argv[i + 1];
      if (next && /^\d+$/.test(next)) {
        opts.promoteCount = Number.parseInt(next, 10);
        i++;
      } else {
        opts.promoteCount = 1;
      }
    } else if (arg.startsWith('--promote=')) {
      const val = Number.parseInt(arg.split('=')[1], 10);
      opts.promoteCount = Number.isFinite(val) && val > 0 ? val : 1;
    } else if (arg === '--min-runway') {
      const next = argv[i + 1];
      if (next && /^\d+$/.test(next)) {
        opts.minRunway = Number.parseInt(next, 10);
        i++;
      }
    } else if (arg.startsWith('--min-runway=')) {
      const val = Number.parseInt(arg.split('=')[1], 10);
      if (Number.isFinite(val) && val >= 0) opts.minRunway = val;
    }
  }

  // Default to --check when invoked with no action flags
  if (!opts.check && !opts.sync && opts.promoteCount === null) {
    opts.check = true;
  }

  return opts;
}

function normalizeTitle(str) {
  return String(str || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function readJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Missing required file: ${label} (${path.relative(ROOT_DIR, filePath)})`);
  }
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function getEligibleApprovedIdeas(ideaBank) {
  return (ideaBank.ideas || [])
    .filter(
      (idea) =>
        idea.status === 'approved_queue' &&
        (!idea.promotedToAppId || String(idea.promotedToAppId).trim() === '')
    )
    .sort((a, b) => (b.scores?.total || 0) - (a.scores?.total || 0));
}

function runCheck(ideaBank, catalog) {
  const errors = [];
  const warnings = [];

  if (!ideaBank || typeof ideaBank !== 'object') {
    errors.push('data/idea-bank.json root must be an object');
  }
  if (!ideaBank.meta || typeof ideaBank.meta !== 'object') {
    errors.push('data/idea-bank.json missing meta object');
  }
  if (!Array.isArray(ideaBank.ideas) || ideaBank.ideas.length === 0) {
    errors.push('data/idea-bank.json ideas must be a non-empty array');
  }

  const catalogTitles = new Map();
  for (const app of catalog.apps || []) {
    catalogTitles.set(normalizeTitle(app.title), app.id);
  }

  const seenIdeaIds = new Set();
  const seenIdeaTitles = new Set();

  for (const idea of ideaBank.ideas || []) {
    const tag = idea.id || '(unknown idea)';
    if (!idea.id || !/^IDEA-\d{4}-\d{2}$/.test(idea.id)) {
      errors.push(`Idea "${tag}": invalid id format (expected IDEA-YYYY-NN)`);
    } else if (seenIdeaIds.has(idea.id)) {
      errors.push(`Duplicate idea id: "${idea.id}"`);
    } else {
      seenIdeaIds.add(idea.id);
    }

    if (!idea.title || typeof idea.title !== 'string') {
      errors.push(`Idea "${tag}": missing title`);
    } else {
      const norm = normalizeTitle(idea.title);
      if (seenIdeaTitles.has(norm)) {
        errors.push(`Duplicate idea title inside idea-bank.json: "${idea.title}"`);
      }
      seenIdeaTitles.add(norm);

      // Zero duplicate titles vs catalog.json (ignore already promoted ideas matching their own app)
      if (catalogTitles.has(norm)) {
        const matchedAppId = catalogTitles.get(norm);
        if (idea.promotedToAppId !== matchedAppId) {
          errors.push(
            `Idea "${tag}" duplicates existing catalog app ${matchedAppId} title: "${idea.title}"`
          );
        }
      }
    }

    if (!idea.shortTitle || typeof idea.shortTitle !== 'string') {
      errors.push(`Idea "${tag}": missing shortTitle`);
    }
    if (!idea.category || typeof idea.category !== 'string') {
      errors.push(`Idea "${tag}": missing category`);
    }
    if (!VALID_IDEA_STATUSES.has(idea.status)) {
      errors.push(`Idea "${tag}": invalid status "${idea.status}"`);
    }
    if (!idea.scores || typeof idea.scores.total !== 'number') {
      errors.push(`Idea "${tag}": missing numeric scores.total`);
    }
    if (!Array.isArray(idea.proposedSheets) || idea.proposedSheets[0] !== 'ตั้งค่า') {
      errors.push(`Idea "${tag}": proposedSheets[0] must be "ตั้งค่า"`);
    }
    if (!Array.isArray(idea.keyFeatures) || idea.keyFeatures.length < 3) {
      errors.push(`Idea "${tag}": keyFeatures must have at least 3 items`);
    }
  }

  const plannedCount = (catalog.apps || []).filter((a) => a.status === 'planned').length;
  const completedCount = (catalog.apps || []).filter((a) => a.status === 'completed').length;
  const inProgressCount = (catalog.apps || []).filter((a) => a.status === 'in_progress').length;
  const appsPerWeek = catalog.project?.appsPerWeek || 2;
  const runwayWeeks = (plannedCount / appsPerWeek).toFixed(1);

  const eligible = getEligibleApprovedIdeas(ideaBank);

  console.log('💡 KruHub Idea Bank & Runway Check (2 apps/week: จันทร์ & พฤหัสบดี)');
  console.log(
    `   Catalog status: ${completedCount} completed | ${inProgressCount} in_progress | ${plannedCount} planned`
  );
  console.log(
    `   Schedule runway: ${plannedCount} planned slot(s) ≈ ${runwayWeeks} weeks (${appsPerWeek} apps/week)`
  );
  console.log(
    `   Idea Bank: ${(ideaBank.ideas || []).length} total ideas | ${eligible.length} ready in approved_queue`
  );

  if (plannedCount < 4) {
    warnings.push(
      `Low runway: only ${plannedCount} planned slot(s) left (< 2 weeks). Consider running --promote.`
    );
  }

  console.log('\n🏆 Top 3 Next Approved Ideas (sorted by scores.total):');
  const top3 = eligible.slice(0, 3);
  if (top3.length === 0) {
    console.log('   (No unpromoted ideas in approved_queue)');
  } else {
    top3.forEach((idea, idx) => {
      console.log(
        `   ${idx + 1}. [${idea.id}] Score ${idea.scores.total}/100 — ${idea.title} (${idea.category}, ${idea.targetQuarter})`
      );
    });
  }

  if (warnings.length > 0) {
    console.log('\n⚠️  Warnings:');
    for (const w of warnings) console.log(`   - ${w}`);
  }

  if (errors.length > 0) {
    console.error(`\n❌ Idea Bank validation FAILED with ${errors.length} error(s):`);
    for (const e of errors) console.error(`   - ${e}`);
    process.exit(1);
  }

  console.log('\n✅ Idea Bank check PASSED (0 duplicates vs catalog.json)');
  return { plannedCount, eligibleCount: eligible.length };
}

function syncIdeaBankToPublic() {
  fs.mkdirSync(DASHBOARD_PUBLIC_DIR, { recursive: true });
  fs.copyFileSync(IDEA_BANK_PATH, DASHBOARD_IDEA_BANK_PATH);
  console.log('🔄 Synced data/idea-bank.json -> dashboard/public/idea-bank.json');
}

function parseIsoDateUtc(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function formatIsoDateUtc(dateObj) {
  const y = dateObj.getUTCFullYear();
  const m = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Compute the next Monday (day=1) or Thursday (day=4) strictly after `lastDateStr`.
 */
function computeNextReleaseSlot(lastApp) {
  const lastDate = parseIsoDateUtc(lastApp.releaseDate);
  const nextDate = new Date(lastDate.getTime());

  // Advance day-by-day until Monday (1) or Thursday (4)
  do {
    nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  } while (nextDate.getUTCDay() !== 1 && nextDate.getUTCDay() !== 4);

  const dayOfWeek = nextDate.getUTCDay();
  const isMonday = dayOfWeek === 1;
  const yearCE = nextDate.getUTCFullYear();
  const monthNumber = nextDate.getUTCMonth() + 1;
  const dayNum = nextDate.getUTCDate();
  const yearBE = yearCE + 543;
  const monthId = `${yearCE}-${String(monthNumber).padStart(2, '0')}`;
  const releaseDate = formatIsoDateUtc(nextDate);
  const releaseDateTh = `${dayNum} ${THAI_MONTHS_SHORT[monthNumber - 1]} ${yearBE}`;
  const releaseDay = isMonday ? 'จันทร์' : 'พฤหัสบดี';

  // Compute next week code (e.g. W12B -> W13A -> W13B)
  const weekMatch = String(lastApp.week || 'W00B').match(/^W(\d+)([AB])?$/);
  let weekNum = weekMatch ? Number.parseInt(weekMatch[1], 10) : 0;
  const lastSlot = weekMatch?.[2] || 'B';

  let nextSlot;
  if (isMonday) {
    weekNum += 1;
    nextSlot = 'A';
  } else {
    // Thursday: if previous was Monday (A), stay in same weekNum as B; otherwise advance weekNum
    if (lastSlot !== 'A') {
      weekNum += 1;
    }
    nextSlot = 'B';
  }

  const week = `W${String(weekNum).padStart(2, '0')}${nextSlot}`;

  return {
    week,
    monthId,
    yearCE,
    yearBE,
    monthNumber,
    releaseDate,
    releaseDateTh,
    releaseDay,
  };
}

function buildAsciiSlugSuffix(idea, seqNum) {
  if (IDEA_SLUG_HINTS[idea.id]) {
    return IDEA_SLUG_HINTS[idea.id];
  }
  const asciiWords = String(idea.title || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2);
  if (asciiWords.length > 0) {
    return asciiWords.slice(0, 4).join('-').replace(/-+/g, '-');
  }
  return `teacher-app-${String(seqNum).padStart(2, '0')}`;
}

function promoteIdeas(ideaBank, catalog, count, { dryRun = false, minRunway = null } = {}) {
  const plannedCount = (catalog.apps || []).filter((a) => a.status === 'planned').length;

  if (minRunway !== null && plannedCount >= minRunway) {
    console.log(
      `ℹ️  Runway is healthy (${plannedCount} planned slots >= min-runway ${minRunway}). Skipping promotion.`
    );
    return [];
  }

  const eligible = getEligibleApprovedIdeas(ideaBank);
  if (eligible.length === 0) {
    console.log('⚠️  No eligible ideas left in approved_queue to promote.');
    return [];
  }

  const toPromote = eligible.slice(0, Math.max(1, count));
  const promotedSummary = [];

  // Determine current max APP sequence number
  let maxSeq = 0;
  for (const app of catalog.apps || []) {
    const m = String(app.id || '').match(/^APP-\d{4}-(\d+)$/);
    if (m) maxSeq = Math.max(maxSeq, Number.parseInt(m[1], 10));
  }

  // Sort copy of apps by releaseDate to find the latest scheduled app
  const sortedApps = [...(catalog.apps || [])].sort((a, b) =>
    String(a.releaseDate || '').localeCompare(String(b.releaseDate || ''))
  );
  let lastApp = sortedApps[sortedApps.length - 1];
  if (!lastApp) {
    throw new Error('Cannot compute next release date because catalog.apps is empty');
  }

  console.log(
    `\n🚀 Promoting ${toPromote.length} top approved_queue idea(s)${dryRun ? ' [DRY-RUN]' : ''}...`
  );

  for (const idea of toPromote) {
    maxSeq += 1;
    const slot = computeNextReleaseSlot(lastApp);
    const appId = `APP-${slot.yearCE}-${String(maxSeq).padStart(2, '0')}`;
    const slugSuffix = buildAsciiSlugSuffix(idea, maxSeq);
    const slug = `${slot.week}-${slugSuffix}`;
    const localPath = `apps/${slot.monthId}/${slug}`;

    const sheets =
      Array.isArray(idea.proposedSheets) && idea.proposedSheets[0] === 'ตั้งค่า'
        ? [...idea.proposedSheets]
        : ['ตั้งค่า', ...(idea.proposedSheets || ['ข้อมูลหลัก'])];

    const newApp = {
      id: appId,
      week: slot.week,
      month: slot.monthId,
      releaseDate: slot.releaseDate,
      releaseDateTh: slot.releaseDateTh,
      releaseDay: slot.releaseDay,
      title: idea.title,
      shortTitle: idea.shortTitle,
      category: idea.category,
      status: 'planned',
      progress: 0,
      slug,
      localPath,
      description: idea.solutionSummary || idea.painPoint || idea.title,
      features: (idea.keyFeatures || []).slice(0, 6),
      sheets,
      customSettingsKeys: Array.isArray(idea.proposedSettingsKeys)
        ? [...idea.proposedSettingsKeys]
        : [],
      assignedAgent: 'gas-architect + dashboard-ui-builder',
      driveFolderId: '',
      driveFolderUrl: '',
      sheetFileId: '',
      copyUrl: '',
      setupSteps: [
        'คลิกปุ่ม "คัดลอกไฟล์" เพื่อสร้างสำเนา Google Sheets และ Apps Script ไปยัง Google Drive ของคุณครู',
        'เปิดไฟล์ที่คัดลอก แล้วไปที่เมนู "ตั้งค่าระบบเว็บแอพ" > "สร้างชีตและหัวตารางอัตโนมัติ" พร้อมกรอกข้อมูลโรงเรียนในชีต "ตั้งค่า"',
        'ไปที่ ส่วนขยาย > Apps Script > ทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ (Web App) แล้วคัดลอกลิงก์ไปใช้งานได้ทันที',
      ],
      previewImage: '',
      previewGallery: [],
      demoUrl: '',
    };

    // Ensure month exists in catalog.months
    let monthObj = (catalog.months || []).find((m) => m.id === slot.monthId);
    let createdMonth = false;
    if (!monthObj) {
      monthObj = {
        id: slot.monthId,
        label: `${THAI_MONTHS_FULL[slot.monthNumber - 1]} ${slot.yearBE}`,
        shortLabel: `${THAI_MONTHS_SHORT[slot.monthNumber - 1]} ${slot.yearBE}`,
        yearBE: slot.yearBE,
        yearCE: slot.yearCE,
        monthNumber: slot.monthNumber,
        theme: `${idea.category} และนวัตกรรมดิจิทัลสำหรับครู`,
        appIds: [],
        driveFolderId: '',
        driveFolderUrl: '',
      };
      catalog.months.push(monthObj);
      createdMonth = true;
    }
    monthObj.appIds.push(appId);
    catalog.apps.push(newApp);

    // Update idea entry
    idea.promotedToAppId = appId;
    idea.status = 'promoted';

    lastApp = newApp;

    promotedSummary.push({
      ideaId: idea.id,
      score: idea.scores?.total || 0,
      appId,
      week: slot.week,
      month: slot.monthId,
      monthLabel: monthObj.label,
      createdMonth,
      releaseDate: slot.releaseDate,
      releaseDateTh: slot.releaseDateTh,
      releaseDay: slot.releaseDay,
      slug,
      localPath,
      title: idea.title,
    });

    console.log(
      `   ${dryRun ? '🧪 [DRY-RUN]' : '✅'} ${idea.id} (score ${idea.scores?.total}) -> ${appId} (${slot.week})`
    );
    console.log(
      `      Release: ${slot.releaseDate} (${slot.releaseDay} ${slot.releaseDateTh}) | Month: ${slot.monthId} (${monthObj.label})${createdMonth ? ' [NEW MONTH]' : ''}`
    );
    console.log(`      Slug: ${slug} | Path: ${localPath}`);
    console.log(`      Title: ${idea.title}`);
  }

  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  catalog.project.lastUpdated = nowIso;
  if (ideaBank.meta) {
    ideaBank.meta.totalIdeas = ideaBank.ideas.length;
  }

  if (dryRun) {
    console.log('\n✅ Dry-run complete (no files modified).');
  } else {
    fs.writeFileSync(CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
    fs.writeFileSync(IDEA_BANK_PATH, `${JSON.stringify(ideaBank, null, 2)}\n`, 'utf8');
    fs.mkdirSync(DASHBOARD_PUBLIC_DIR, { recursive: true });
    fs.writeFileSync(DASHBOARD_CATALOG_PATH, `${JSON.stringify(catalog, null, 2)}\n`, 'utf8');
    fs.writeFileSync(DASHBOARD_IDEA_BANK_PATH, `${JSON.stringify(ideaBank, null, 2)}\n`, 'utf8');
    console.log(
      '\n✅ Persisted data/catalog.json, data/idea-bank.json & synced to dashboard/public/!'
    );
  }

  return promotedSummary;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const ideaBank = readJson(IDEA_BANK_PATH, 'data/idea-bank.json');
  const catalog = readJson(CATALOG_PATH, 'data/catalog.json');

  if (opts.check) {
    runCheck(ideaBank, catalog);
  }

  if (opts.promoteCount !== null) {
    promoteIdeas(ideaBank, catalog, opts.promoteCount, {
      dryRun: opts.dryRun,
      minRunway: opts.minRunway,
    });
  }

  if (opts.sync && !opts.dryRun) {
    syncIdeaBankToPublic();
  }
}

main();
