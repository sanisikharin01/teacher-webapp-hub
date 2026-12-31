import type {
  AppStatus,
  CatalogData,
  IdeaBankData,
  SettingsStandard,
  WebAppItem,
} from '../types/catalog';

export const LIVE_API_STORAGE_KEY = 'teacher_webapp_hub_live_json_url';
export const USER_IDEAS_STORAGE_KEY = 'kruhub_user_ideas';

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
