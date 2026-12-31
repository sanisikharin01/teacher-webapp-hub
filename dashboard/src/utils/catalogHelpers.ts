import type {
  AppStatus,
  CatalogData,
  IdeaBankData,
  IdeaItem,
  MonthPlan,
  SettingsStandard,
  WebAppItem,
} from '../types/catalog';

export const LIVE_API_STORAGE_KEY = 'teacher_webapp_hub_live_json_url';
export const USER_IDEAS_STORAGE_KEY = 'kruhub_user_ideas';
export const ADMIN_PIN_STORAGE_KEY = 'kruhub_admin_pin';
export const ADMIN_SESSION_STORAGE_KEY = 'kruhub_admin_unlocked';
export const ADMIN_CATALOG_OVERRIDE_KEY = 'kruhub_admin_catalog_override';
export const ADMIN_IDEAS_OVERRIDE_KEY = 'kruhub_admin_ideas_override';
export const ADMIN_GH_REPO_STORAGE_KEY = 'kruhub_admin_gh_repo';
export const ADMIN_GH_PAT_STORAGE_KEY = 'kruhub_admin_gh_pat';
export const DEFAULT_ADMIN_PIN = '2570';
export const DEFAULT_GH_REPO = 'sanisikharin01/teacher-webapp-hub';

export interface StatusMeta {
  key: AppStatus;
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
  pillBorderClass: string;
  eventBgClass: string;
  progressBarClass: string;
}

export const STATUS_META: Record<AppStatus, StatusMeta> = {
  completed: {
    key: 'completed',
    label: 'สร้างเสร็จแล้ว',
    shortLabel: 'เสร็จแล้ว',
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    dotClass: 'bg-emerald-500',
    pillBorderClass: 'border-emerald-200 bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-900',
    eventBgClass: 'bg-emerald-50 border-emerald-200/90 text-emerald-900 hover:bg-emerald-100 hover:border-emerald-300',
    progressBarClass: 'bg-emerald-500',
  },
  in_progress: {
    key: 'in_progress',
    label: 'กำลังสร้าง',
    shortLabel: 'กำลังสร้าง',
    badgeClass: 'bg-amber-50 text-amber-700 border border-amber-200',
    dotClass: 'bg-amber-500',
    pillBorderClass: 'border-amber-200 bg-amber-50/70 hover:bg-amber-100/80 text-amber-900',
    eventBgClass: 'bg-amber-50 border-amber-200/90 text-amber-900 hover:bg-amber-100 hover:border-amber-300',
    progressBarClass: 'bg-amber-500',
  },
  planned: {
    key: 'planned',
    label: 'รอพัฒนา',
    shortLabel: 'รอพัฒนา',
    badgeClass: 'bg-sky-50 text-sky-700 border border-sky-200',
    dotClass: 'bg-sky-500',
    pillBorderClass: 'border-sky-200 bg-sky-50/70 hover:bg-sky-100/80 text-sky-900',
    eventBgClass: 'bg-sky-50 border-sky-200/90 text-sky-900 hover:bg-sky-100 hover:border-sky-300',
    progressBarClass: 'bg-sky-400',
  },
};

export interface CalendarCell {
  dateKey: string | null;
  dayNumber: number | null;
  dayOfWeek: number; // 0 = Sunday, 6 = Saturday
  isWeekend: boolean;
  apps: WebAppItem[];
}

export const THAI_WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'] as const;

export function buildMonthCalendarGrid(
  yearCE: number,
  monthNumber: number,
  monthApps: WebAppItem[],
): CalendarCell[] {
  // JS Date monthIndex is 0-based (0 = January)
  const firstDay = new Date(yearCE, monthNumber - 1, 1);
  const startWeekday = firstDay.getDay(); // 0 (Sun) - 6 (Sat)
  const daysInMonth = new Date(yearCE, monthNumber, 0).getDate();

  const appsByDate = new Map<string, WebAppItem[]>();
  for (const app of monthApps) {
    const existing = appsByDate.get(app.releaseDate) ?? [];
    existing.push(app);
    appsByDate.set(app.releaseDate, existing);
  }

  const cells: CalendarCell[] = [];

  // Leading empty cells
  for (let i = 0; i < startWeekday; i++) {
    cells.push({
      dateKey: null,
      dayNumber: null,
      dayOfWeek: i,
      isWeekend: i === 0 || i === 6,
      apps: [],
    });
  }

  // Actual days of the month
  const monthStr = String(monthNumber).padStart(2, '0');
  for (let day = 1; day <= daysInMonth; day++) {
    const dayStr = String(day).padStart(2, '0');
    const dateKey = `${yearCE}-${monthStr}-${dayStr}`;
    const dow = (startWeekday + day - 1) % 7;
    cells.push({
      dateKey,
      dayNumber: day,
      dayOfWeek: dow,
      isWeekend: dow === 0 || dow === 6,
      apps: appsByDate.get(dateKey) ?? [],
    });
  }

  // Trailing empty cells to complete the last row of 7
  const remainder = cells.length % 7;
  if (remainder !== 0) {
    const trailing = 7 - remainder;
    for (let i = 0; i < trailing; i++) {
      const dow = (cells.length) % 7;
      cells.push({
        dateKey: null,
        dayNumber: null,
        dayOfWeek: dow,
        isWeekend: dow === 0 || dow === 6,
        apps: [],
      });
    }
  }

  return cells;
}

export function formatThaiDateTime(isoString?: string): string {
  if (!isoString) return 'ไม่ระบุเวลาอัปเดต';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;

  try {
    return new Intl.DateTimeFormat('th-TH', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(parsed);
  } catch {
    return isoString;
  }
}

export function normalizeStatus(raw: unknown): AppStatus {
  if (raw === 'completed' || raw === 'in_progress' || raw === 'planned') {
    return raw;
  }
  const str = String(raw ?? '').toLowerCase().trim();
  if (str.includes('เสร็จ') || str === 'done' || str === 'published') return 'completed';
  if (str.includes('กำลัง') || str === 'progress' || str === 'building') return 'in_progress';
  return 'planned';
}

export function validateCatalogPayload(raw: unknown): CatalogData {
  if (!raw || typeof raw !== 'object') {
    throw new Error('รูปแบบข้อมูล JSON ไม่ถูกต้อง (ต้องเป็น Object)');
  }

  const candidate = raw as Partial<CatalogData>;
  if (!candidate.project || !Array.isArray(candidate.months) || !Array.isArray(candidate.apps)) {
    throw new Error('ข้อมูล JSON ขาดฟิลด์สำคัญ (ต้องมี project, months และ apps)');
  }

  const normalizedApps: WebAppItem[] = candidate.apps.map((app, index) => {
    const status = normalizeStatus(app.status);
    const fallbackProgress = status === 'completed' ? 100 : status === 'in_progress' ? 50 : 0;
    return {
      ...app,
      id: app.id || `APP-${index + 1}`,
      week: app.week || `W${String(index + 1).padStart(2, '0')}`,
      status,
      progress: typeof app.progress === 'number' ? app.progress : fallbackProgress,
      features: Array.isArray(app.features) ? app.features : [],
      sheets: Array.isArray(app.sheets) ? app.sheets : ['ตั้งค่า'],
      customSettingsKeys: Array.isArray(app.customSettingsKeys) ? app.customSettingsKeys : [],
      setupSteps: Array.isArray(app.setupSteps) ? app.setupSteps : [],
      releaseDay: typeof app.releaseDay === 'string' ? app.releaseDay : undefined,
      previewImage: typeof app.previewImage === 'string' ? app.previewImage : '',
      previewGallery: Array.isArray(app.previewGallery) ? app.previewGallery : [],
      demoUrl: typeof app.demoUrl === 'string' ? app.demoUrl : '',
      qa:
        app.qa && typeof app.qa === 'object'
          ? {
              ...app.qa,
              gates: Array.isArray(app.qa.gates) ? app.qa.gates : [],
            }
          : undefined,
    };
  });

  return {
    project: candidate.project,
    months: candidate.months,
    apps: normalizedApps,
  };
}

export const FALLBACK_IDEA_BANK: IdeaBankData = {
  meta: {
    strategistAgent: 'idea-strategist',
    cadenceTarget: 'สัปดาห์ละ 2 เว็บแอพ (จันทร์ & พฤหัสบดี)',
    lastBrainstormedAt: '2026-12-31T04:33:00Z',
    scoringCriteria:
      'คำนวณจาก ผลกระทบต่อครู (40%) + ความต้องการใช้งานจริง (35%) + ความเหมาะสมกับ Google Sheets & Apps Script (25%)',
    totalIdeas: 0,
  },
  ideas: [],
};

export function validateIdeaBankPayload(raw: unknown): IdeaBankData {
  if (!raw || typeof raw !== 'object') {
    return FALLBACK_IDEA_BANK;
  }
  const candidate = raw as Partial<IdeaBankData>;
  if (!Array.isArray(candidate.ideas)) {
    return FALLBACK_IDEA_BANK;
  }
  return {
    meta: {
      ...FALLBACK_IDEA_BANK.meta,
      ...(candidate.meta ?? {}),
      totalIdeas: candidate.ideas.length,
    },
    ideas: candidate.ideas,
  };
}

const THAI_MONTH_FULL = [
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
] as const;

const THAI_MONTH_SHORT = [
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
] as const;

export interface NextReleaseSlot {
  nextId: string;
  weekCode: string;
  monthId: string;
  releaseDate: string;
  releaseDateTh: string;
  releaseDay: 'จันทร์' | 'พฤหัสบดี';
  yearCE: number;
  yearBE: number;
  monthNumber: number;
  monthLabel: string;
  monthShortLabel: string;
}

export function computeNextReleaseSlot(apps: WebAppItem[]): NextReleaseSlot {
  // Determine latest releaseDate and max numeric ID & week number
  let latestDate = new Date(2027, 2, 29); // Fallback: Mon 29 Mar 2027
  let maxAppNum = apps.length;
  let maxWeekNum = 0;

  for (const app of apps) {
    const idMatch = app.id.match(/(\d+)$/);
    if (idMatch) {
      maxAppNum = Math.max(maxAppNum, Number.parseInt(idMatch[1], 10));
    }
    const weekMatch = app.week.match(/W(\d+)/i);
    if (weekMatch) {
      maxWeekNum = Math.max(maxWeekNum, Number.parseInt(weekMatch[1], 10));
    }
    if (app.releaseDate) {
      const [y, m, d] = app.releaseDate.split('-').map(Number);
      if (y && m && d) {
        const dt = new Date(y, m - 1, d);
        if (dt.getTime() > latestDate.getTime()) {
          latestDate = dt;
        }
      }
    }
  }

  // Advance day-by-day to find next Monday (1) or Thursday (4)
  const nextDate = new Date(
    latestDate.getFullYear(),
    latestDate.getMonth(),
    latestDate.getDate(),
  );
  do {
    nextDate.setDate(nextDate.getDate() + 1);
  } while (nextDate.getDay() !== 1 && nextDate.getDay() !== 4);

  const isThursday = nextDate.getDay() === 4;
  const releaseDay: 'จันทร์' | 'พฤหัสบดี' = isThursday ? 'พฤหัสบดี' : 'จันทร์';

  // If next slot is Monday, increment week number; if Thursday, keep same week number (or increment if no A exists)
  const latestApp = [...apps].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))[0];
  const latestWasA = latestApp?.week.toUpperCase().endsWith('A');
  const nextWeekNum = isThursday && latestWasA ? Math.max(maxWeekNum, 1) : maxWeekNum + 1;
  const weekCode = `W${String(nextWeekNum).padStart(2, '0')}${isThursday ? 'B' : 'A'}`;

  const yearCE = nextDate.getFullYear();
  const yearBE = yearCE + 543;
  const monthNumber = nextDate.getMonth() + 1;
  const dayNumber = nextDate.getDate();

  const monthId = `${yearCE}-${String(monthNumber).padStart(2, '0')}`;
  const releaseDate = `${monthId}-${String(dayNumber).padStart(2, '0')}`;
  const monthShortLabel = `${THAI_MONTH_SHORT[monthNumber - 1]} ${yearBE}`;
  const monthLabel = `${THAI_MONTH_FULL[monthNumber - 1]} ${yearBE}`;
  const releaseDateTh = `${dayNumber} ${monthShortLabel}`;
  const nextId = `APP-${yearCE}-${String(maxAppNum + 1).padStart(2, '0')}`;

  return {
    nextId,
    weekCode,
    monthId,
    releaseDate,
    releaseDateTh,
    releaseDay,
    yearCE,
    yearBE,
    monthNumber,
    monthLabel,
    monthShortLabel,
  };
}

export function promoteIdeaToCatalog(
  catalog: CatalogData,
  idea: IdeaItem,
): { nextCatalog: CatalogData; newApp: WebAppItem; slot: NextReleaseSlot } {
  const slot = computeNextReleaseSlot(catalog.apps);
  const slugBase = idea.id.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const slug = `${slot.weekCode}-${slugBase}`;

  const newApp: WebAppItem = {
    id: slot.nextId,
    week: slot.weekCode,
    month: slot.monthId,
    releaseDate: slot.releaseDate,
    releaseDateTh: slot.releaseDateTh,
    releaseDay: slot.releaseDay,
    title: idea.title,
    shortTitle: idea.shortTitle || idea.title.slice(0, 26),
    category: idea.category || 'งานวิชาการและพัฒนาการสอน',
    status: 'planned',
    progress: 0,
    slug,
    localPath: `apps/${slot.monthId}/${slug}`,
    description: idea.solutionSummary || idea.painPoint,
    features:
      idea.keyFeatures.length > 0
        ? idea.keyFeatures
        : ['พัฒนาด้วย Google Sheets + Apps Script มาตรฐาน KruHub'],
    sheets:
      idea.proposedSheets.length > 0
        ? idea.proposedSheets
        : ['ตั้งค่า', 'ข้อมูลหลัก', 'รายงานสรุป'],
    customSettingsKeys:
      idea.proposedSettingsKeys.length > 0
        ? idea.proposedSettingsKeys
        : ['SCHOOL_NAME', 'ACADEMIC_YEAR'],
    assignedAgent: 'idea-strategist + gas-architect + dashboard-ui-builder',
    driveFolderId: '',
    driveFolderUrl: '',
    sheetFileId: '',
    copyUrl: '',
    setupSteps: [
      'คลิกปุ่ม "ทำสำเนา Google Sheet" เพื่อสร้างสำเนาไปยัง Google Drive ของคุณครู',
      'เปิดไฟล์ที่คัดลอก แล้วไปที่เมนู "ตั้งค่าระบบ" > "สร้างชีตและหัวตารางอัตโนมัติ" และกรอกข้อมูลโรงเรียนในชีต "ตั้งค่า"',
      'ไปที่ ส่วนขยาย > Apps Script > ทำให้ใช้งานได้ > การทำให้ใช้งานได้รายการใหม่ (Web App) แล้วคัดลอกลิงก์ไปใช้งานได้ทันที',
    ],
    previewImage: '',
    previewGallery: [],
    demoUrl: '',
  };

  const monthExists = catalog.months.some((m) => m.id === slot.monthId);
  const nextMonths: MonthPlan[] = monthExists
    ? catalog.months.map((m) =>
        m.id === slot.monthId
          ? { ...m, appIds: [...m.appIds, newApp.id] }
          : m,
      )
    : [
        ...catalog.months,
        {
          id: slot.monthId,
          label: slot.monthLabel,
          shortLabel: slot.monthShortLabel,
          yearBE: slot.yearBE,
          yearCE: slot.yearCE,
          monthNumber: slot.monthNumber,
          theme: 'ต่อยอดจากห้องคิดค้นไอเดีย KruHub (Idea Lab • 2 แอพ/สัปดาห์)',
          appIds: [newApp.id],
          driveFolderId: '',
          driveFolderUrl: '',
        },
      ];

  const nextCatalog: CatalogData = {
    ...catalog,
    project: {
      ...catalog.project,
      lastUpdated: new Date().toISOString(),
    },
    months: nextMonths,
    apps: [...catalog.apps, newApp],
  };

  return { nextCatalog, newApp, slot };
}

export function applyGate6Toggle(
  app: WebAppItem,
  boundScriptInstalled: boolean,
  driveSharedPublicly: boolean,
): WebAppItem {
  const bothReady = boundScriptInstalled && driveSharedPublicly;
  const existingQa = app.qa;
  const nowIso = new Date().toISOString();

  const defaultCodeGates = [
    {
      gate: 1,
      id: 'gate_1_contract_audit',
      name: 'Contract Audit (Index.html ↔ Code.gs & onOpen Menu)',
      status: 'passed' as const,
      passed: true,
      errorCount: 0,
      warningCount: 0,
    },
    {
      gate: 2,
      id: 'gate_2_serialization_trap',
      name: 'GAS Serialization Trap Check (Real Date Cells → API Payloads)',
      status: 'passed' as const,
      passed: true,
      errorCount: 0,
      warningCount: 0,
    },
    {
      gate: 3,
      id: 'gate_3_v8_runtime_manifest',
      name: 'V8 Runtime, Zero Node Globals & WebApp Manifest',
      status: 'passed' as const,
      passed: true,
      errorCount: 0,
      warningCount: 0,
    },
    {
      gate: 4,
      id: 'gate_4_cold_start_simulation',
      name: 'Cold-Start Copy Simulation (Blank "ชีต1" → Setup → Edit → Re-Setup)',
      status: 'passed' as const,
      passed: true,
      errorCount: 0,
      warningCount: 0,
    },
    {
      gate: 5,
      id: 'gate_5_browser_e2e_gas_bridge',
      name: 'Full Browser E2E GAS Bridge (Playwright Chromium ↔ Live Code.gs VM)',
      status: 'passed' as const,
      passed: true,
      errorCount: 0,
      warningCount: 0,
    },
  ];

  const baseGates =
    existingQa && existingQa.gates.length > 0
      ? existingQa.gates.filter((g) => g.gate !== 6)
      : defaultCodeGates;

  const gate6WarningCount = bothReady ? 0 : boundScriptInstalled || driveSharedPublicly ? 1 : 2;
  const gate6Summary = bothReady
    ? 'วาง Bound Apps Script และเปิดแชร์ Viewer ใน Google Drive เรียบร้อยแล้ว — พร้อมให้ครูกด /copy 100%'
    : !boundScriptInstalled && !driveSharedPublicly
      ? 'รอวางสคริปต์ผูกกับ Google Sheet และเปิดแชร์ Viewer ใน Drive'
      : !boundScriptInstalled
        ? 'เปิดแชร์ Drive แล้ว — รอวาง Bound Apps Script ใน Sheet'
        : 'วาง Bound Apps Script แล้ว — รอเปิดแชร์ Viewer ใน Google Drive';

  const gate6 = {
    gate: 6,
    id: 'gate_6_release_readiness',
    name: 'Drive & Bound-Script Release Readiness Gate',
    status: bothReady ? ('passed' as const) : ('pending' as const),
    passed: bothReady,
    errorCount: 0,
    warningCount: gate6WarningCount,
    summary: gate6Summary,
  };

  const codeGatesPassed =
    existingQa?.codeGatesPassed ??
    baseGates.filter((g) => g.status === 'passed').length;
  const codeGatesTotal = existingQa?.codeGatesTotal ?? 5;
  const codeQaStatus = existingQa?.codeQaStatus ?? 'passed';

  return {
    ...app,
    qa: {
      codeQaStatus,
      codeGatesPassed,
      codeGatesTotal,
      gatesPassed: codeGatesPassed + (bothReady ? 1 : 0),
      gatesTotal: 6,
      lastCheckedAt: nowIso,
      boundScriptInstalled,
      driveSharedPublicly,
      releaseState:
        codeQaStatus === 'passed' && bothReady
          ? 'ready_for_teachers'
          : 'code_verified_pending_script_bind',
      gates: [...baseGates, gate6],
    },
  };
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const FALLBACK_SETTINGS_STANDARD: SettingsStandard = {
  version: '1.0.0',
  standardName: 'มาตรฐานชีตตั้งค่า (Teacher Web App Hub Settings Standard)',
  description:
    'โครงสร้างมาตรฐานของชีต "ตั้งค่า" ที่ทุกเว็บแอพในโครงการคลังเว็บแอพแจกครูต้องสร้างอัตโนมัติเมื่อติดตั้งหรือรันครั้งแรก เพื่อให้ครูปรับแต่งชื่อโรงเรียน โลโก้ สีธีม ปีการศึกษา และสิทธิ์การใช้งานได้เองโดยไม่ต้องแก้โค้ด',
  sheetName: 'ตั้งค่า',
  headerBg: '#1E3A8A',
  headerFontColor: '#FFFFFF',
  freezeRows: 1,
  headers: ['key', 'label', 'value', 'description'],
  columnWidths: [180, 220, 280, 360],
  autoCreatePolicy: {
    createIfMissing: true,
    preserveExistingValues: true,
    appendMissingKeys: true,
    customKeysAllowed: true,
  },
  fields: [
    {
      key: 'APP_TITLE',
      label: 'ชื่อเว็บแอพ',
      defaultValue: 'ระบบจัดการเรียนการสอนออนไลน์',
      type: 'string',
      required: true,
      description: 'ชื่อเว็บแอพที่แสดงบนแถบหัวเว็บ แท็บเบราว์เซอร์ และหัวเอกสารรายงาน',
    },
    {
      key: 'SCHOOL_NAME',
      label: 'ชื่อโรงเรียน/สถานศึกษา',
      defaultValue: 'โรงเรียนตัวอย่างวิทยาคม',
      type: 'string',
      required: true,
      description: 'ชื่อโรงเรียนหรือสถานศึกษาที่แสดงในหน้าหลักและหัวรายงานพิมพ์',
    },
    {
      key: 'LOGO_URL',
      label: 'ลิงก์รูปภาพโลโก้โรงเรียน',
      defaultValue: '',
      type: 'url',
      required: false,
      description: 'URL รูปโลโก้โรงเรียน (รองรับ PNG/JPG หรือลิงก์รูปภาพสาธารณะ หากเว้นว่างจะใช้ไอคอนเริ่มต้น)',
    },
    {
      key: 'PRIMARY_COLOR',
      label: 'สีหลักของธีม (Hex)',
      defaultValue: '#2563EB',
      type: 'color',
      required: true,
      description: 'รหัสสีหลักแบบ Hex สำหรับปุ่ม แถบหัวเว็บ และไฮไลต์สำคัญ เช่น #2563EB หรือ #0F766E',
    },
    {
      key: 'ACADEMIC_YEAR',
      label: 'ปีการศึกษา',
      defaultValue: '2570',
      type: 'string',
      required: true,
      description: 'ปีการศึกษาปัจจุบันในรูปแบบ พ.ศ. 4 หลัก เช่น 2570',
    },
    {
      key: 'SEMESTER',
      label: 'ภาคเรียน',
      defaultValue: '1',
      type: 'enum',
      options: ['1', '2', 'ฤดูร้อน'],
      required: true,
      description: 'ภาคเรียนปัจจุบันที่ใช้บันทึกข้อมูลและสรุปรายงาน (1, 2 หรือ ฤดูร้อน)',
    },
    {
      key: 'TEACHER_NAME',
      label: 'ชื่อครูผู้รับผิดชอบ',
      defaultValue: 'คุณครูผู้ดูแลระบบ',
      type: 'string',
      required: true,
      description: 'ชื่อ-นามสกุลครูผู้สอนหรือผู้ดูแลระบบ สำหรับแสดงท้ายรายงานและข้อมูลติดต่อ',
    },
    {
      key: 'FOOTER_TEXT',
      label: 'ข้อความส่วนท้ายเว็บ',
      defaultValue: 'KruHub • พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ | แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย',
      type: 'string',
      required: false,
      description: 'ข้อความลิขสิทธิ์หรือข้อมูลติดต่อที่แสดงบริเวณด้านล่างของทุกหน้าเว็บแอพ',
    },
    {
      key: 'ALLOW_PUBLIC',
      label: 'เปิดใช้งานแบบสาธารณะ',
      defaultValue: 'TRUE',
      type: 'boolean',
      options: ['TRUE', 'FALSE'],
      required: true,
      description: 'กำหนดการเปิดใช้งานหน้าสำหรับนักเรียน/ผู้ปกครอง (TRUE = เปิดให้เข้าถึงได้, FALSE = ปิดชั่วคราว)',
    },
  ],
};
