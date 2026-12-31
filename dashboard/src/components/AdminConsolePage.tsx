import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  CalendarPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Clock,
  Cloud,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  KeyRound,
  LayoutGrid,
  Lightbulb,
  Link2,
  Lock,
  LogOut,
  Play,
  RefreshCw,
  Rocket,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  Shield,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  Unlock,
  Zap,
} from 'lucide-react';
import type {
  AppStatus,
  CatalogData,
  IdeaBankData,
  IdeaItem,
  IdeaStatus,
  ProjectInfo,
  WebAppItem,
} from '../types/catalog';
import {
  ADMIN_GH_PAT_STORAGE_KEY,
  ADMIN_GH_REPO_STORAGE_KEY,
  ADMIN_PIN_STORAGE_KEY,
  ADMIN_SESSION_STORAGE_KEY,
  DEFAULT_ADMIN_PIN,
  DEFAULT_GH_REPO,
  STATUS_META,
  applyGate6Toggle,
  computeNextReleaseSlot,
  downloadJsonFile,
  formatThaiDateTime,
  promoteIdeaToCatalog,
} from '../utils/catalogHelpers';

interface AdminConsolePageProps {
  catalog: CatalogData;
  ideaBank: IdeaBankData;
  userIdeas: IdeaItem[];
  hasLocalOverrides: boolean;
  liveApiUrl: string;
  isLiveSynced: boolean;
  onExitAdmin: () => void;
  onUpdateCatalog: (next: CatalogData) => void;
  onUpdateIdeaBank: (next: IdeaBankData) => void;
  onUpdateUserIdeas: (next: IdeaItem[]) => void;
  onConnectLiveUrl: (url: string) => Promise<void>;
  onResetAllOverrides: () => Promise<void>;
}

type AdminTab = 'apps' | 'ideas' | 'automation' | 'settings';
type AppFilterStatus = 'all' | AppStatus;
type CloudWorkflowMode = 'full-auto' | 'sync-and-deploy' | 'qa-only';

interface GitHubWorkflowRun {
  id: number;
  run_number: number;
  name?: string;
  display_title?: string;
  status: string;
  conclusion: string | null;
  event: string;
  created_at: string;
  html_url: string;
}

const AUTOMATION_COMMANDS = [
  {
    id: 'auto-full',
    title: 'รันโหมด Zero-Touch Full Auto เต็มระบบ (AI + ฝังสคริปต์ + Deploy)',
    cmd: 'npm run auto:full',
    badge: 'Zero-Touch 100%',
    desc: 'AI สร้างแอพใหม่ + ซ่อม QA 6 ด่านอัตโนมัติ + ฝัง Bound Script เข้า Sheet + เปิดแชร์ + Deploy + แจ้งเตือน',
  },
  {
    id: 'auto-run',
    title: 'รันสายพานอัตโนมัติครบ 8 ขั้นตอน + Deploy',
    cmd: 'npm run auto:run -- --deploy',
    badge: 'Full Auto Loop',
    desc: 'ตรวจสอบข้อมูล → คิด/ดันคิวไอเดีย → รัน QA 6 ด่าน → จับภาพจริง → ซิงค์ Drive → Build & Deploy',
  },
  {
    id: 'test-automation',
    title: 'ทดสอบระบบ Automation & Pipeline ครบชุด',
    cmd: 'npm run test:automation',
    badge: 'Self-Test',
    desc: 'ตรวจสอบสคริปต์สายพาน Zero-Touch, Schema, QA Gate และเครื่องมือซิงค์ทั้งหมดก่อนสั่งรันจริง',
  },
  {
    id: 'qa-gas',
    title: 'รันทีม QA 6 ด่าน + Browser E2E Bridge',
    cmd: 'npm run qa:gas',
    badge: 'SubAgent #5',
    desc: 'ตรวจ Contract HTML↔Code.gs, Date Trap, V8 Manifest, Cold-Start Copy และ Playwright Chromium E2E',
  },
  {
    id: 'ideate-next',
    title: 'ดันไอเดียคะแนนสูงสุด 2 อันเข้าปฏิทิน',
    cmd: 'npm run ideate:next -- --promote 2',
    badge: 'SubAgent #6',
    desc: 'ดึงไอเดียสถานะ approved_queue คะแนนสูงสุด 2 อันดับแรกไปสร้างคิววันจันทร์ & พฤหัสบดีถัดไป',
  },
  {
    id: 'scaffold',
    title: 'สร้างโครงเว็บแอพถัดไปจาก Template',
    cmd: 'npm run scaffold -- APP-2027-04',
    badge: 'SubAgent #2',
    desc: 'สร้างโฟลเดอร์ Code.gs, SettingsManager.gs, Index.html และ appsscript.json ตามมาตรฐาน KruHub',
  },
  {
    id: 'capture-previews',
    title: 'จับภาพหน้าจอจริง + Interactive Demo',
    cmd: 'npm run capture:previews',
    badge: 'Playwright',
    desc: 'เรนเดอร์เว็บแอพจริงใน Chromium จับภาพ 1920×1200 ครบทุกแท็บและอัปเดต catalog.json อัตโนมัติ',
  },
  {
    id: 'sync-drive',
    title: 'ซิงค์ไฟล์และ Google Sheet ขึ้น Drive',
    cmd: 'npm run sync:drive',
    badge: 'SubAgent #4',
    desc: 'อัปโหลดไฟล์รายเดือน/รายสัปดาห์ สร้าง Master Sheet และอัปเดตลิงก์ /copy บน Google Drive',
  },
];

const GITHUB_SECRETS_CHECKLIST = [
  {
    name: 'GEMINI_API_KEY',
    required: true,
    category: 'AI Code & Self-Healing',
    purpose: 'ให้ SubAgent AI สร้างโค้ด Google Apps Script + UI ของแอพใหม่ และแก้บั๊ก QA อัตโนมัติ',
  },
  {
    name: 'GOOGLE_OAUTH_CLIENT_ID',
    required: true,
    category: 'Google API Auth',
    purpose: 'รหัส OAuth Client สำหรับเชื่อมต่อ Google Drive API และ Google Apps Script API',
  },
  {
    name: 'GOOGLE_OAUTH_CLIENT_SECRET',
    required: true,
    category: 'Google API Auth',
    purpose: 'รหัสลับ OAuth Client ใช้คู่กับ Client ID เพื่อขอ Access Token แบบอัตโนมัติบนคลาวด์',
  },
  {
    name: 'GOOGLE_OAUTH_REFRESH_TOKEN',
    required: true,
    category: 'Drive & Gate 6 Auto-Bind',
    purpose: 'Token ระยะยาวสำหรับสร้างไฟล์ Google Sheet, ฝัง Bound Script (Gate 6) และเปิดแชร์ Viewer อัตโนมัติ',
  },
  {
    name: 'CLOUDFLARE_API_TOKEN',
    required: true,
    category: 'Cloudflare Pages',
    purpose: 'สิทธิ์ Deploy หน้าแดชบอร์ด KruHub ขึ้น Cloudflare Pages อัตโนมัติทันทีหลังสร้างแอพ',
  },
  {
    name: 'CLOUDFLARE_ACCOUNT_ID',
    required: true,
    category: 'Cloudflare Pages',
    purpose: 'รหัสบัญชี Cloudflare เป้าหมายสำหรับอัปเดตโปรเจกต์ kruhub บนคลาวด์',
  },
  {
    name: 'TELEGRAM_BOT_TOKEN',
    required: false,
    category: 'แจ้งเตือน (เสริม)',
    purpose: 'ส่งสรุปผลการปล่อยแอพใหม่พร้อมลิงก์ /copy เข้ากลุ่มหรือแชต Telegram อัตโนมัติ',
  },
  {
    name: 'LINE_CHANNEL_ACCESS_TOKEN',
    required: false,
    category: 'แจ้งเตือน (เสริม)',
    purpose: 'ส่งข้อความแจ้งเตือนผ่าน LINE Messaging API ทันทีเมื่อเว็บแอพใหม่พร้อมแจกครู',
  },
  {
    name: 'RELEASE_WEBHOOK_URL',
    required: false,
    category: 'Webhook (เสริม)',
    purpose: 'ปลายทาง Webhook (Discord / Slack / n8n / Make) สำหรับรับแจ้งเตือน JSON หลังปล่อยแอพ',
  },
] as const;

function getStoredGhRepo(): string {
  try {
    return window.localStorage.getItem(ADMIN_GH_REPO_STORAGE_KEY) || DEFAULT_GH_REPO;
  } catch {
    return DEFAULT_GH_REPO;
  }
}

function getStoredGhPat(): string {
  try {
    return window.localStorage.getItem(ADMIN_GH_PAT_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function getStoredPin(): string {
  try {
    return window.localStorage.getItem(ADMIN_PIN_STORAGE_KEY) || DEFAULT_ADMIN_PIN;
  } catch {
    return DEFAULT_ADMIN_PIN;
  }
}

function isSessionUnlocked(): boolean {
  try {
    return window.sessionStorage.getItem(ADMIN_SESSION_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function AdminConsolePage({
  catalog,
  ideaBank,
  userIdeas,
  hasLocalOverrides,
  liveApiUrl,
  isLiveSynced,
  onExitAdmin,
  onUpdateCatalog,
  onUpdateIdeaBank,
  onUpdateUserIdeas,
  onConnectLiveUrl,
  onResetAllOverrides,
}: AdminConsolePageProps) {
  // PIN Gate state
  const [unlocked, setUnlocked] = useState<boolean>(() => isSessionUnlocked());
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  // Active Admin Tab
  const [activeTab, setActiveTab] = useState<AdminTab>('apps');

  // Toast banner
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Tab 1 (Apps) filters
  const [appSearch, setAppSearch] = useState('');
  const [appStatusFilter, setAppStatusFilter] = useState<AppFilterStatus>('all');

  // Tab 2 (Ideas) filter
  const [ideaSearch, setIdeaSearch] = useState('');

  // Tab 3 (Automation & Sync) states
  const [apiUrlInput, setApiUrlInput] = useState(
    liveApiUrl || catalog.project.liveJsonApiUrl || '',
  );
  const [syncBusy, setSyncBusy] = useState(false);
  const [postBusy, setPostBusy] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [copiedCmdId, setCopiedCmdId] = useState<string | null>(null);

  // Tab 3 Zero-Touch GitHub Actions Cloud Trigger states
  const [ghRepo, setGhRepo] = useState<string>(() => getStoredGhRepo());
  const [ghPat, setGhPat] = useState<string>(() => getStoredGhPat());
  const [showPat, setShowPat] = useState(false);
  const [cloudTriggerBusy, setCloudTriggerBusy] = useState<CloudWorkflowMode | null>(null);
  const [cloudFeedback, setCloudFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [workflowRuns, setWorkflowRuns] = useState<GitHubWorkflowRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runsError, setRunsError] = useState<string | null>(null);
  const [secretsExpanded, setSecretsExpanded] = useState(true);

  // Tab 4 (Settings & PIN) states
  const [projectDraft, setProjectDraft] = useState<ProjectInfo>(catalog.project);
  const [currentPinDraft, setCurrentPinDraft] = useState('');
  const [newPinDraft, setNewPinDraft] = useState('');
  const [confirmPinDraft, setConfirmPinDraft] = useState('');
  const [pinChangeMsg, setPinChangeMsg] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    const expected = getStoredPin();
    if (pinInput.trim() === expected) {
      try {
        window.sessionStorage.setItem(ADMIN_SESSION_STORAGE_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      setUnlocked(true);
      setPinInput('');
      setPinError(null);
    } else {
      setPinError('รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง');
    }
  };

  const handleLockOut = () => {
    try {
      window.sessionStorage.removeItem(ADMIN_SESSION_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setUnlocked(false);
    setPinInput('');
    setPinError(null);
  };

  // --- Tab 1 Metrics & Filtered Apps ---
  const appMetrics = useMemo(() => {
    const total = catalog.apps.length;
    const completed = catalog.apps.filter((a) => a.status === 'completed').length;
    const inProgress = catalog.apps.filter((a) => a.status === 'in_progress').length;
    const qa5 = catalog.apps.filter((a) => a.qa?.codeQaStatus === 'passed').length;
    const ready6 = catalog.apps.filter(
      (a) =>
        a.qa?.codeQaStatus === 'passed' &&
        a.qa.boundScriptInstalled &&
        a.qa.driveSharedPublicly,
    ).length;
    return { total, completed, inProgress, qa5, ready6 };
  }, [catalog.apps]);

  const filteredApps = useMemo(() => {
    const q = appSearch.trim().toLowerCase();
    return catalog.apps.filter((app) => {
      if (appStatusFilter !== 'all' && app.status !== appStatusFilter) return false;
      if (!q) return true;
      return [app.id, app.week, app.title, app.shortTitle, app.category, app.releaseDateTh]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [catalog.apps, appSearch, appStatusFilter]);

  const updateApp = (appId: string, updater: (app: WebAppItem) => WebAppItem) => {
    const nextApps = catalog.apps.map((app) => (app.id === appId ? updater(app) : app));
    onUpdateCatalog({
      ...catalog,
      project: { ...catalog.project, lastUpdated: new Date().toISOString() },
      apps: nextApps,
    });
  };

  // --- Tab 2 Combined Ideas & Next Slot ---
  const combinedIdeas = useMemo(() => {
    const q = ideaSearch.trim().toLowerCase();
    const list: (IdeaItem & { _origin: 'user' | 'bank' })[] = [
      ...userIdeas.map((i) => ({ ...i, _origin: 'user' as const })),
      ...ideaBank.ideas.map((i) => ({ ...i, _origin: 'bank' as const })),
    ];
    return list
      .filter((idea) => {
        if (!q) return true;
        return [idea.id, idea.title, idea.category, idea.painPoint, idea.status]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => (b.scores?.total ?? 0) - (a.scores?.total ?? 0));
  }, [userIdeas, ideaBank.ideas, ideaSearch]);

  const nextSlot = useMemo(() => computeNextReleaseSlot(catalog.apps), [catalog.apps]);

  const handleIdeaStatusChange = (
    ideaId: string,
    origin: 'user' | 'bank',
    newStatus: IdeaStatus,
  ) => {
    if (origin === 'user') {
      onUpdateUserIdeas(
        userIdeas.map((i) => (i.id === ideaId ? { ...i, status: newStatus } : i)),
      );
    } else {
      onUpdateIdeaBank({
        ...ideaBank,
        ideas: ideaBank.ideas.map((i) =>
          i.id === ideaId ? { ...i, status: newStatus } : i,
        ),
      });
    }
    showToast('success', `อัปเดตสถานะไอเดีย ${ideaId} เรียบร้อยแล้ว`);
  };

  const handlePromoteIdea = (idea: IdeaItem & { _origin: 'user' | 'bank' }) => {
    const { nextCatalog, newApp, slot } = promoteIdeaToCatalog(catalog, idea);
    onUpdateCatalog(nextCatalog);

    if (idea._origin === 'user') {
      onUpdateUserIdeas(
        userIdeas.map((i) =>
          i.id === idea.id
            ? { ...i, status: 'promoted', promotedToAppId: newApp.id }
            : i,
        ),
      );
    } else {
      onUpdateIdeaBank({
        ...ideaBank,
        ideas: ideaBank.ideas.map((i) =>
          i.id === idea.id
            ? { ...i, status: 'promoted', promotedToAppId: newApp.id }
            : i,
        ),
      });
    }

    showToast(
      'success',
      `โปรโมต "${idea.shortTitle || idea.title}" เข้าปฏิทินเป็น ${newApp.id} (${slot.weekCode} • วัน${slot.releaseDay} ${slot.releaseDateTh}) แล้ว!`,
    );
  };

  const handleDeleteUserIdea = (id: string) => {
    onUpdateUserIdeas(userIdeas.filter((i) => i.id !== id));
    showToast('success', `ลบไอเดีย ${id} ออกเรียบร้อยแล้ว`);
  };

  // --- Tab 3 Automation & Sync handlers ---
  const handleGhRepoChange = (value: string) => {
    setGhRepo(value);
    try {
      window.localStorage.setItem(ADMIN_GH_REPO_STORAGE_KEY, value.trim() || DEFAULT_GH_REPO);
    } catch {
      // Ignore storage errors
    }
  };

  const handleGhPatChange = (value: string) => {
    setGhPat(value);
    try {
      if (value.trim()) {
        window.localStorage.setItem(ADMIN_GH_PAT_STORAGE_KEY, value.trim());
      } else {
        window.localStorage.removeItem(ADMIN_GH_PAT_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  };

  const handleFetchWorkflowRuns = async () => {
    const repoClean = ghRepo.trim() || DEFAULT_GH_REPO;
    setRunsLoading(true);
    setRunsError(null);
    try {
      const headers: Record<string, string> = {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      };
      if (ghPat.trim()) {
        headers.Authorization = `Bearer ${ghPat.trim()}`;
      }
      const res = await fetch(
        `https://api.github.com/repos/${repoClean}/actions/workflows/weekly-automation.yml/runs?per_page=5`,
        { headers, cache: 'no-store' },
      );
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(
          `HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 120)}` : ''}`,
        );
      }
      const data = (await res.json()) as { workflow_runs?: GitHubWorkflowRun[] };
      const runs = Array.isArray(data.workflow_runs) ? data.workflow_runs : [];
      setWorkflowRuns(runs);
      showToast('success', `โหลดประวัติการรันล่าสุดสำเร็จ (${runs.length} รายการ)`);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'ไม่สามารถดึงประวัติการรันจาก GitHub Actions ได้';
      setRunsError(msg);
      showToast('error', `ดึงประวัติการรันไม่สำเร็จ: ${msg}`);
    } finally {
      setRunsLoading(false);
    }
  };

  const handleTriggerCloudWorkflow = async (mode: CloudWorkflowMode) => {
    const repoClean = ghRepo.trim() || DEFAULT_GH_REPO;
    const token = ghPat.trim();
    if (!token) {
      const msg =
        'กรุณากรอก GitHub Fine-grained PAT (สิทธิ์ Actions: Read & Write) ก่อนกดสั่งรันบนคลาวด์';
      setCloudFeedback({ type: 'error', message: msg });
      showToast('error', msg);
      return;
    }

    const modeLabels: Record<CloudWorkflowMode, string> = {
      'full-auto': 'สร้างแอพใหม่เต็มระบบ (Zero-Touch Full Auto)',
      'sync-and-deploy': 'ซิงค์ & Deploy แดชบอร์ดทันที',
      'qa-only': 'รันทีม QA 6 ด่านบนคลาวด์',
    };

    setCloudTriggerBusy(mode);
    setCloudFeedback(null);
    try {
      const res = await fetch(
        `https://api.github.com/repos/${repoClean}/actions/workflows/weekly-automation.yml/dispatches`,
        {
          method: 'POST',
          headers: {
            Accept: 'application/vnd.github+json',
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            'X-GitHub-Api-Version': '2022-11-28',
          },
          body: JSON.stringify({
            ref: 'main',
            inputs: { mode },
          }),
        },
      );

      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new Error(
          `GitHub ตอบกลับ HTTP ${res.status}${detail ? ` — ${detail.slice(0, 140)}` : ''}`,
        );
      }

      const successMsg = `ส่งคำสั่ง "${modeLabels[mode]}" ไปยัง GitHub Actions (${repoClean}) สำเร็จแล้ว! รอประมาณ 5–10 วินาทีแล้วกด "รีเฟรชประวัติการรันล่าสุด" เพื่อติดตามสถานะ`;
      setCloudFeedback({ type: 'success', message: successMsg });
      showToast('success', successMsg);

      // Automatically refresh runs list after a brief moment
      window.setTimeout(() => {
        void handleFetchWorkflowRuns();
      }, 3000);
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'ไม่สามารถส่งคำสั่งไปยัง GitHub Actions ได้';
      setCloudFeedback({ type: 'error', message: errMsg });
      showToast('error', errMsg);
    } finally {
      setCloudTriggerBusy(null);
    }
  };

  const handleCopyCommand = async (id: string, cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = cmd;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCmdId(id);
    window.setTimeout(() => {
      setCopiedCmdId((prev) => (prev === id ? null : prev));
    }, 2200);
  };

  const handleTestGetSync = async () => {
    const trimmed = apiUrlInput.trim();
    if (!trimmed) {
      showToast('error', 'กรุณากรอก URL ของ Master Apps Script Web App ก่อนทดสอบ');
      return;
    }
    setSyncBusy(true);
    try {
      await onConnectLiveUrl(trimmed);
      showToast('success', 'ทดสอบดึงข้อมูล (GET) จาก Master Sheet สำเร็จและบันทึก URL แล้ว!');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? `เชื่อมต่อ GET ไม่สำเร็จ: ${err.message}`
          : 'ไม่สามารถเชื่อมต่อ Master Sheet ได้',
      );
    } finally {
      setSyncBusy(false);
    }
  };

  const handlePostToMasterSheet = async () => {
    const trimmed = apiUrlInput.trim();
    if (!trimmed) {
      showToast('error', 'กรุณากรอก URL ของ Master Apps Script Web App ก่อนส่งข้อมูล POST');
      return;
    }
    setPostBusy(true);
    try {
      const response = await fetch(trimmed, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'syncCatalogFromAdmin',
          catalog,
          ideaBank: {
            ...ideaBank,
            ideas: [...userIdeas, ...ideaBank.ideas],
          },
        }),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      showToast('success', 'ส่งข้อมูลอัปเดต (POST) ไปยัง Master Sheet เรียบร้อยแล้ว!');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error
          ? `ส่ง POST ไป Master Sheet ไม่สำเร็จ (${err.message}) — แนะนำดาวน์โหลดไฟล์ JSON ด้านล่างแทนได้`
          : 'ส่ง POST ไป Master Sheet ไม่สำเร็จ',
      );
    } finally {
      setPostBusy(false);
    }
  };

  const handleDownloadCatalog = () => {
    downloadJsonFile('catalog.json', catalog);
    showToast('success', 'ดาวน์โหลดไฟล์ catalog.json เรียบร้อยแล้ว');
  };

  const handleDownloadIdeaBank = () => {
    const merged: IdeaBankData = {
      meta: {
        ...ideaBank.meta,
        lastBrainstormedAt: new Date().toISOString(),
        totalIdeas: ideaBank.ideas.length + userIdeas.length,
      },
      ideas: [...userIdeas, ...ideaBank.ideas],
    };
    downloadJsonFile('idea-bank.json', merged);
    showToast('success', 'ดาวน์โหลดไฟล์ idea-bank.json เรียบร้อยแล้ว');
  };

  const handleConfirmReset = async () => {
    setResetConfirmOpen(false);
    await onResetAllOverrides();
    showToast('success', 'รีเซ็ตกลับไปใช้ข้อมูลต้นฉบับจาก ./catalog.json และ ./idea-bank.json แล้ว');
  };

  // --- Tab 4 Settings & PIN handlers ---
  const handleSaveProjectSettings = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateCatalog({
      ...catalog,
      project: {
        ...catalog.project,
        ...projectDraft,
        lastUpdated: new Date().toISOString(),
      },
    });
    showToast('success', 'บันทึกข้อมูลโครงการและข้อความลิขสิทธิ์ KruHub เรียบร้อยแล้ว');
  };

  const handleChangePin = (e: React.FormEvent) => {
    e.preventDefault();
    setPinChangeMsg(null);
    const stored = getStoredPin();
    if (currentPinDraft.trim() !== stored) {
      setPinChangeMsg({ type: 'error', message: 'รหัส PIN ปัจจุบันไม่ถูกต้อง' });
      return;
    }
    const cleanNew = newPinDraft.trim();
    if (!/^\d{4,8}$/.test(cleanNew)) {
      setPinChangeMsg({
        type: 'error',
        message: 'รหัส PIN ใหม่ต้องเป็นตัวเลข 4–8 หลักเท่านั้น',
      });
      return;
    }
    if (cleanNew !== confirmPinDraft.trim()) {
      setPinChangeMsg({ type: 'error', message: 'ยืนยันรหัส PIN ใหม่ไม่ตรงกัน' });
      return;
    }
    try {
      window.localStorage.setItem(ADMIN_PIN_STORAGE_KEY, cleanNew);
      setCurrentPinDraft('');
      setNewPinDraft('');
      setConfirmPinDraft('');
      setPinChangeMsg({
        type: 'success',
        message: 'เปลี่ยนรหัส PIN ผู้ดูแลระบบเรียบร้อยแล้ว (บันทึกในเบราว์เซอร์นี้)',
      });
    } catch {
      setPinChangeMsg({
        type: 'error',
        message: 'ไม่สามารถบันทึกรหัส PIN ลงเบราว์เซอร์ได้',
      });
    }
  };

  // =========================================================================
  // PIN LOCK SCREEN
  // =========================================================================
  if (!unlocked) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-[#1E3A8A] to-slate-900 p-4">
        <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-white shadow-2xl">
          <div className="bg-gradient-to-r from-[#1E3A8A] to-[#2563EB] px-6 py-6 text-center text-white">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur-xs">
              <Lock className="h-7 w-7 text-amber-300" />
            </div>
            <h1 className="font-display mt-3.5 text-xl font-bold tracking-tight">
              KruHub Admin Console
            </h1>
            <p className="mt-1 text-xs text-blue-100">
              หน้าสำหรับดูแลระบบ • {catalog.project.developer || 'ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ'}
            </p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4 p-6">
            <div>
              <label
                htmlFor="admin-pin-input"
                className="block text-xs font-bold text-slate-700"
              >
                กรอกรหัส PIN ผู้ดูแลระบบ
              </label>
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="admin-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoFocus
                  value={pinInput}
                  onChange={(e) => {
                    setPinInput(e.target.value);
                    setPinError(null);
                  }}
                  placeholder="กรอกรหัส PIN 4–8 หลัก"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pr-4 pl-10 font-mono text-base tracking-[0.25em] text-slate-900 placeholder:tracking-normal placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
              </div>
              <p className="mt-2 rounded-lg bg-blue-50/80 px-3 py-2 text-[11px] font-medium text-blue-800 ring-1 ring-blue-100">
                💡 รหัส PIN เริ่มต้นสำหรับผู้ดูแล: <code className="font-mono font-bold">2570</code>{' '}
                (เปลี่ยนได้ในหน้าตั้งค่า)
              </p>
            </div>

            {pinError && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{pinError}</span>
              </div>
            )}

            <button
              type="submit"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1E3A8A] px-5 py-3 text-sm font-bold text-white shadow-md transition-all hover:bg-[#1D4ED8] cursor-pointer"
            >
              <Unlock className="h-4 w-4" />
              <span>ปลดล็อกเข้าสู่ระบบดูแล KruHub</span>
            </button>

            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>กลับหน้าสาธารณะ KruHub</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  // =========================================================================
  // UNLOCKED ADMIN CONSOLE
  // =========================================================================
  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-900">
      {/* Top Sticky Admin Header */}
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-[#0F172A] text-white shadow-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExitAdmin}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white ring-1 ring-white/20 transition-colors hover:bg-white/20 cursor-pointer sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>กลับหน้าสาธารณะ KruHub</span>
            </button>

            <div className="hidden h-6 w-px bg-slate-700 sm:block" />

            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-white">
                <Shield className="h-4 w-4" />
              </div>
              <div>
                <h1 className="font-display text-sm font-bold leading-tight text-white sm:text-base">
                  KruHub Admin Console
                </h1>
                <p className="hidden text-[11px] text-slate-400 sm:block">
                  ผู้ดูแล: {catalog.project.developer || 'ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ'}
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {hasLocalOverrides ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-[11px] font-bold text-amber-200 ring-1 ring-amber-400/40">
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                มีข้อมูลแก้ไขในเครื่องที่ยังไม่ได้ส่งออก
              </span>
            ) : (
              <span className="hidden items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-semibold text-emerald-200 ring-1 ring-emerald-400/30 md:inline-flex">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ตรงกับข้อมูลต้นฉบับ
              </span>
            )}

            <button
              type="button"
              onClick={handleLockOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:border-rose-500/50 hover:bg-rose-500/15 hover:text-rose-200 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>ล็อกออกจากระบบดูแล</span>
            </button>
          </div>
        </div>

        {/* 4 Internal Tabs Bar */}
        <div className="border-t border-slate-800/80 bg-slate-900/70">
          <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-4 py-2 sm:px-6 lg:px-8">
            {(
              [
                {
                  id: 'apps',
                  label: `จัดการคลังเว็บแอพ & QA Gate 6 (${catalog.apps.length})`,
                  icon: LayoutGrid,
                },
                {
                  id: 'ideas',
                  label: `คลังไอเดีย & โปรโมตเข้าปฏิทิน (${ideaBank.ideas.length + userIdeas.length})`,
                  icon: Lightbulb,
                },
                {
                  id: 'automation',
                  label: 'ศูนย์ Automation & Master Sheet',
                  icon: Terminal,
                },
                {
                  id: 'settings',
                  label: 'ตั้งค่าระบบ ลิขสิทธิ์ & PIN',
                  icon: Settings2,
                },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer sm:text-sm ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Global Toast */}
      {toast && (
        <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6 lg:px-8">
          <div
            className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs font-semibold shadow-sm sm:text-sm ${
              toast.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            <div className="flex items-center gap-2">
              {toast.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              )}
              <span>{toast.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-xs underline opacity-75 hover:opacity-100 cursor-pointer"
            >
              ปิด
            </button>
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* =============================================================== */}
        {/* TAB 1: APPS & QA GATE 6                                         */}
        {/* =============================================================== */}
        {activeTab === 'apps' && (
          <div className="space-y-6">
            {/* Summary Metrics Bar */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs">
                <p className="text-[11px] font-semibold text-slate-500">จำนวนแอพทั้งหมด</p>
                <p className="font-display mt-1 text-2xl font-bold text-slate-900">
                  {appMetrics.total}
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-2xs">
                <p className="text-[11px] font-semibold text-emerald-700">สร้างเสร็จแล้ว</p>
                <p className="font-display mt-1 text-2xl font-bold text-emerald-600">
                  {appMetrics.completed}
                </p>
              </div>
              <div className="rounded-2xl border border-amber-200 bg-white p-4 shadow-2xs">
                <p className="text-[11px] font-semibold text-amber-700">กำลังสร้าง</p>
                <p className="font-display mt-1 text-2xl font-bold text-amber-600">
                  {appMetrics.inProgress}
                </p>
              </div>
              <div className="rounded-2xl border border-teal-200 bg-white p-4 shadow-2xs">
                <p className="text-[11px] font-semibold text-teal-700">ผ่าน QA โค้ด 5/5</p>
                <p className="font-display mt-1 text-2xl font-bold text-teal-600">
                  {appMetrics.qa5}
                </p>
              </div>
              <div className="col-span-2 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-4 shadow-2xs sm:col-span-1">
                <p className="text-[11px] font-semibold text-indigo-800">พร้อมแจก 6/6 (Gate 6)</p>
                <p className="font-display mt-1 text-2xl font-bold text-indigo-700">
                  {appMetrics.ready6}
                </p>
              </div>
            </div>

            {/* Search & Status Filter */}
            <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={appSearch}
                  onChange={(e) => setAppSearch(e.target.value)}
                  placeholder="ค้นหาด้วยรหัส APP-2027, W01A, ชื่อเว็บแอพ..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-4 pl-10 text-sm focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'ทั้งหมด' },
                    { id: 'completed', label: 'เสร็จแล้ว' },
                    { id: 'in_progress', label: 'กำลังสร้าง' },
                    { id: 'planned', label: 'รอพัฒนา' },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setAppStatusFilter(pill.id)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      appStatusFilter === pill.id
                        ? 'bg-[#1E3A8A] text-white'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Apps Inline Management Cards */}
            <div className="space-y-3">
              {filteredApps.map((app) => {
                const statusMeta = STATUS_META[app.status];
                const boundScript = Boolean(app.qa?.boundScriptInstalled);
                const driveShared = Boolean(app.qa?.driveSharedPublicly);
                const isGate6Ready =
                  app.qa?.codeQaStatus === 'passed' && boundScript && driveShared;

                return (
                  <div
                    key={app.id}
                    className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition-colors hover:border-blue-200 sm:p-5"
                  >
                    {/* Top Row: Identity + Quick Links */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                            {app.week} • {app.id}
                          </span>
                          {app.releaseDay && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                app.releaseDay.includes('พฤหัส')
                                  ? 'bg-violet-50 text-violet-700 ring-1 ring-violet-200'
                                  : 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                              }`}
                            >
                              {app.releaseDay} • {app.releaseDateTh}
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                            {statusMeta.label}
                          </span>

                          {isGate6Ready ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                              ✅ ผ่าน QA 6/6 • พร้อม Deploy 100%
                            </span>
                          ) : app.qa?.codeQaStatus === 'passed' ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800">
                              🧪 ผ่าน QA โค้ด &amp; E2E 5/5 • รอติดสคริปต์ใน Drive
                            </span>
                          ) : null}
                        </div>

                        <h3 className="font-display mt-2 text-base font-bold text-slate-900">
                          {app.title}
                        </h3>
                      </div>

                      {/* Quick External Links */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {app.driveFolderUrl && (
                          <a
                            href={app.driveFolderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="เปิดโฟลเดอร์ Google Drive"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            <span>Drive</span>
                          </a>
                        )}
                        {app.copyUrl && (
                          <a
                            href={app.copyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="เปิดลิงก์ทำสำเนา Google Sheet"
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <Copy className="h-3.5 w-3.5" />
                            <span>/copy</span>
                          </a>
                        )}
                        {app.demoUrl && (
                          <a
                            href={app.demoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="เปิดหน้า Demo จริง"
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>Demo</span>
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Inline Controls Grid */}
                    <div className="mt-4 grid grid-cols-1 gap-3 border-t border-slate-100 pt-4 md:grid-cols-12">
                      {/* Status */}
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-500">
                          สถานะ
                        </label>
                        <select
                          value={app.status}
                          onChange={(e) => {
                            const nextStatus = e.target.value as AppStatus;
                            updateApp(app.id, (prev) => ({
                              ...prev,
                              status: nextStatus,
                              progress:
                                nextStatus === 'completed'
                                  ? 100
                                  : nextStatus === 'planned'
                                    ? 0
                                    : prev.progress === 0 || prev.progress === 100
                                      ? 50
                                      : prev.progress,
                            }));
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                        >
                          <option value="planned">planned (รอพัฒนา)</option>
                          <option value="in_progress">in_progress (กำลังสร้าง)</option>
                          <option value="completed">completed (เสร็จแล้ว)</option>
                        </select>
                      </div>

                      {/* Progress (%) */}
                      <div className="md:col-span-2">
                        <label className="block text-[11px] font-bold text-slate-500">
                          ความคืบหน้า (%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={app.progress}
                          onChange={(e) => {
                            const val = Math.max(
                              0,
                              Math.min(100, Number.parseInt(e.target.value || '0', 10)),
                            );
                            updateApp(app.id, (prev) => ({ ...prev, progress: val }));
                          }}
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-bold text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none"
                        />
                      </div>

                      {/* Copy URL */}
                      <div className="md:col-span-4">
                        <label className="block text-[11px] font-bold text-slate-500">
                          Google Sheet /copy URL
                        </label>
                        <input
                          type="url"
                          value={app.copyUrl || ''}
                          onChange={(e) =>
                            updateApp(app.id, (prev) => ({
                              ...prev,
                              copyUrl: e.target.value,
                            }))
                          }
                          placeholder="https://docs.google.com/spreadsheets/d/.../copy"
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
                        />
                      </div>

                      {/* Drive Folder URL */}
                      <div className="md:col-span-4">
                        <label className="block text-[11px] font-bold text-slate-500">
                          Google Drive Folder URL
                        </label>
                        <input
                          type="url"
                          value={app.driveFolderUrl || ''}
                          onChange={(e) =>
                            updateApp(app.id, (prev) => ({
                              ...prev,
                              driveFolderUrl: e.target.value,
                            }))
                          }
                          placeholder="https://drive.google.com/drive/folders/..."
                          className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-[11px] text-slate-800 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>

                    {/* Gate 6 Checkboxes Strip */}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5">
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700">
                          <ShieldCheck className="h-4 w-4 text-teal-600" />
                          QA Gate 6:
                        </span>

                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={boundScript}
                            onChange={(e) => {
                              const nextBound = e.target.checked;
                              updateApp(app.id, (prev) =>
                                applyGate6Toggle(prev, nextBound, driveShared),
                              );
                            }}
                            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                          <span>วาง Bound Apps Script ใน Sheet แล้ว</span>
                        </label>

                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={driveShared}
                            onChange={(e) => {
                              const nextShared = e.target.checked;
                              updateApp(app.id, (prev) =>
                                applyGate6Toggle(prev, boundScript, nextShared),
                              );
                            }}
                            className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                          <span>เปิดแชร์ Google Drive (Viewer) แล้ว</span>
                        </label>
                      </div>

                      <span className="text-[11px] font-medium text-slate-500">
                        {isGate6Ready
                          ? 'สถานะหน้าเว็บสาธารณะ: ✅ ผ่าน QA 6/6 พร้อมแจก 100%'
                          : 'ติ๊กครบ 2 ช่องเพื่อปลดล็อกเป็น QA 6/6 ทันที'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 2: IDEAS & PROMOTE TO CALENDAR                              */}
        {/* =============================================================== */}
        {activeTab === 'ideas' && (
          <div className="space-y-6">
            {/* Next Available Slot Preview Banner */}
            <div className="flex flex-col gap-3 rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-white to-violet-50 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-3 py-0.5 text-xs font-bold text-white">
                  <CalendarPlus className="h-3.5 w-3.5" />
                  คิวว่างถัดไปบนปฏิทิน KruHub (2 แอพ/สัปดาห์)
                </span>
                <h2 className="font-display mt-2 text-lg font-bold text-slate-900">
                  {nextSlot.nextId} • {nextSlot.weekCode} — วัน{nextSlot.releaseDay}{' '}
                  {nextSlot.releaseDateTh}
                </h2>
                <p className="mt-0.5 text-xs text-slate-600">
                  กดปุ่ม "โปรโมตเข้าปฏิทิน" บนไอเดียใดก็ได้ ระบบจะสร้างเดือนใหม่ ({nextSlot.monthLabel})
                  ให้โดยอัตโนมัติเมื่อข้ามเดือน และเพิ่มเข้าปฏิทิน + คลังเว็บแอพทันที
                </p>
              </div>

              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={ideaSearch}
                  onChange={(e) => setIdeaSearch(e.target.value)}
                  placeholder="ค้นหาไอเดีย..."
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>
            </div>

            {/* Ideas List */}
            <div className="space-y-3">
              {combinedIdeas.map((idea) => {
                const isPromoted =
                  idea.status === 'promoted' || Boolean(idea.promotedToAppId);
                return (
                  <div
                    key={`${idea._origin}-${idea.id}`}
                    className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs transition-colors hover:border-indigo-200"
                  >
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                            {idea.id}
                          </span>
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                            คะแนน {idea.scores.total}/100
                          </span>
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                            {idea.category}
                          </span>
                          {idea._origin === 'user' && (
                            <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[11px] font-bold text-violet-800">
                              ครู/ผู้ใช้เสนอเอง
                            </span>
                          )}
                          {idea.promotedToAppId && (
                            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800">
                              โปรโมตเป็น {idea.promotedToAppId} แล้ว
                            </span>
                          )}
                        </div>

                        <h3 className="font-display mt-2 text-base font-bold text-slate-900">
                          {idea.title}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-600">
                          {idea.painPoint}
                        </p>
                      </div>

                      {/* Controls */}
                      <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                        <select
                          aria-label={`สถานะของ ${idea.id}`}
                          value={idea.status}
                          onChange={(e) =>
                            handleIdeaStatusChange(
                              idea.id,
                              idea._origin,
                              e.target.value as IdeaStatus,
                            )
                          }
                          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none"
                        >
                          <option value="approved_queue">approved_queue (พร้อมเข้าคิว)</option>
                          <option value="proposed">proposed (เสนอใหม่)</option>
                          <option value="researching">researching (กำลังวิจัย)</option>
                          <option value="promoted">promoted (เข้าปฏิทินแล้ว)</option>
                          {idea._origin === 'user' && (
                            <option value="user_submitted">user_submitted (ครูเสนอ)</option>
                          )}
                        </select>

                        <button
                          type="button"
                          disabled={isPromoted}
                          onClick={() => handlePromoteIdea(idea)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                            isPromoted
                              ? 'cursor-not-allowed bg-slate-100 text-slate-400 ring-1 ring-slate-200'
                              : 'bg-indigo-600 text-white shadow-xs hover:bg-indigo-700 cursor-pointer'
                          }`}
                        >
                          <CalendarPlus className="h-3.5 w-3.5" />
                          <span>
                            {isPromoted
                              ? `อยู่ในปฏิทินแล้ว (${idea.promotedToAppId || 'OK'})`
                              : 'โปรโมตเข้าปฏิทิน (จันทร์/พฤหัสฯ ถัดไป)'}
                          </span>
                        </button>

                        {idea._origin === 'user' && (
                          <button
                            type="button"
                            onClick={() => handleDeleteUserIdea(idea.id)}
                            title="ลบไอเดียที่ผู้ใช้เสนอ"
                            className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 3: AUTOMATION & MASTER SHEET SYNC                           */}
        {/* =============================================================== */}
        {activeTab === 'automation' && (
          <div className="space-y-6">
            {/* PANEL 1: ZERO-TOUCH CLOUD AUTOMATION TRIGGER (GITHUB ACTIONS) */}
            <div className="overflow-hidden rounded-2xl border border-indigo-200/90 bg-white shadow-sm">
              {/* Header Banner */}
              <div className="bg-gradient-to-r from-[#0F172A] via-[#1E3A8A] to-indigo-700 px-6 py-5 text-white">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-0.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-300/40">
                      <Zap className="h-3.5 w-3.5 text-amber-300" />
                      Zero-Touch Cloud Automation • GitHub Actions
                    </span>
                    <h2 className="font-display mt-2 flex items-center gap-2 text-lg font-bold text-white sm:text-xl">
                      <Cloud className="h-5 w-5 text-sky-300" />
                      ศูนย์สั่งรันโรงงานอัตโนมัติบนคลาวด์ทันที
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-blue-100">
                      สั่งรัน Workflow <code className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[11px] text-amber-200">weekly-automation.yml</code>{' '}
                      บน GitHub Actions ได้ทันทีโดยไม่ต้องเปิด Terminal ในเครื่อง
                    </p>
                  </div>

                  <a
                    href={`https://github.com/${ghRepo.trim() || DEFAULT_GH_REPO}/actions/workflows/weekly-automation.yml`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/12 px-3.5 py-2 text-xs font-semibold text-white ring-1 ring-white/25 transition-colors hover:bg-white/20"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>เปิดหน้า GitHub Actions</span>
                  </a>
                </div>
              </div>

              <div className="space-y-5 p-6">
                {/* Repo & PAT Config Row */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
                  <div className="md:col-span-5">
                    <label
                      htmlFor="gh-repo-input"
                      className="block text-xs font-bold text-slate-700"
                    >
                      GitHub Repository (owner/repo)
                    </label>
                    <input
                      id="gh-repo-input"
                      type="text"
                      value={ghRepo}
                      onChange={(e) => handleGhRepoChange(e.target.value)}
                      placeholder="sanisikharin01/teacher-webapp-hub"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-7">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="gh-pat-input"
                        className="block text-xs font-bold text-slate-700"
                      >
                        GitHub Fine-grained PAT (Actions: Read &amp; Write)
                      </label>
                      {ghPat && (
                        <button
                          type="button"
                          onClick={() => handleGhPatChange('')}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          ล้าง Token
                        </button>
                      )}
                    </div>
                    <div className="relative mt-1.5">
                      <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        id="gh-pat-input"
                        type={showPat ? 'text' : 'password'}
                        value={ghPat}
                        onChange={(e) => handleGhPatChange(e.target.value)}
                        placeholder="github_pat_..."
                        className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-10 pl-10 font-mono text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPat((prev) => !prev)}
                        aria-label={showPat ? 'ซ่อน Token' : 'แสดง Token'}
                        className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
                      >
                        {showPat ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      🔒 ใช้ Fine-grained PAT ที่มีสิทธิ์ <code className="font-mono font-semibold">Actions: Read &amp; Write</code> — เก็บเฉพาะในเบราว์เซอร์เครื่องนี้เท่านั้น
                    </p>
                  </div>
                </div>

                {/* 3 One-Click Cloud Trigger Buttons */}
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                  <button
                    type="button"
                    disabled={cloudTriggerBusy !== null}
                    onClick={() => void handleTriggerCloudWorkflow('full-auto')}
                    className="group flex flex-col items-start justify-between rounded-2xl border border-emerald-300 bg-gradient-to-br from-emerald-600 to-teal-600 p-4 text-left text-white shadow-sm transition-all hover:from-emerald-700 hover:to-teal-700 hover:shadow-md disabled:opacity-60 cursor-pointer"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold">
                        <Rocket
                          className={`h-4 w-4 ${cloudTriggerBusy === 'full-auto' ? 'animate-bounce' : ''}`}
                        />
                        🚀 สั่งสร้างแอพใหม่เต็มระบบ (Zero-Touch Full Auto)
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-emerald-50">
                      AI สร้างแอพ + ซ่อม QA อัตโนมัติ + ฝังสคริปต์เข้า Sheet + เปิดแชร์ + Deploy + แจ้งเตือน
                    </p>
                    <span className="mt-3 inline-flex items-center rounded-md bg-white/15 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      {cloudTriggerBusy === 'full-auto'
                        ? 'กำลังส่งคำสั่ง...'
                        : 'mode: full-auto'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={cloudTriggerBusy !== null}
                    onClick={() => void handleTriggerCloudWorkflow('sync-and-deploy')}
                    className="group flex flex-col items-start justify-between rounded-2xl border border-blue-200 bg-gradient-to-br from-[#1E3A8A] to-[#2563EB] p-4 text-left text-white shadow-sm transition-all hover:from-blue-900 hover:to-blue-700 hover:shadow-md disabled:opacity-60 cursor-pointer"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold">
                        <RefreshCw
                          className={`h-4 w-4 ${cloudTriggerBusy === 'sync-and-deploy' ? 'animate-spin' : ''}`}
                        />
                        🔄 ซิงค์ &amp; Deploy แดชบอร์ดทันที
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-blue-100">
                      ซิงค์ข้อมูลล่าสุดกับ Google Drive, จับภาพตัวอย่าง และ Deploy แดชบอร์ดขึ้น Cloudflare Pages ทันที
                    </p>
                    <span className="mt-3 inline-flex items-center rounded-md bg-white/15 px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                      {cloudTriggerBusy === 'sync-and-deploy'
                        ? 'กำลังส่งคำสั่ง...'
                        : 'mode: sync-and-deploy'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={cloudTriggerBusy !== null}
                    onClick={() => void handleTriggerCloudWorkflow('qa-only')}
                    className="group flex flex-col items-start justify-between rounded-2xl border border-slate-200 bg-slate-900 p-4 text-left text-white shadow-sm transition-all hover:bg-slate-800 hover:shadow-md disabled:opacity-60 cursor-pointer"
                  >
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display text-sm font-bold">
                        <ShieldCheck
                          className={`h-4 w-4 text-teal-400 ${cloudTriggerBusy === 'qa-only' ? 'animate-pulse' : ''}`}
                        />
                        🛡️ รันทีม QA 6 ด่านบนคลาวด์
                      </span>
                    </div>
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-300">
                      ตรวจ Contract, Date Trap, V8 Manifest, Cold-Start Copy และ Playwright Chromium E2E บน GitHub Runner
                    </p>
                    <span className="mt-3 inline-flex items-center rounded-md bg-white/10 px-2 py-0.5 font-mono text-[10px] font-bold text-teal-300">
                      {cloudTriggerBusy === 'qa-only'
                        ? 'กำลังส่งคำสั่ง...'
                        : 'mode: qa-only'}
                    </span>
                  </button>
                </div>

                {/* Live Trigger Feedback */}
                {cloudFeedback && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold leading-relaxed ${
                      cloudFeedback.type === 'success'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    {cloudFeedback.type === 'success' ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                    )}
                    <span>{cloudFeedback.message}</span>
                  </div>
                )}

                {/* Recent GitHub Actions Runs History */}
                <div className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-indigo-600" />
                      <h3 className="font-display text-sm font-bold text-slate-900">
                        ประวัติการรันล่าสุดบน GitHub Actions (5 รายการล่าสุด)
                      </h3>
                    </div>

                    <button
                      type="button"
                      disabled={runsLoading}
                      onClick={() => void handleFetchWorkflowRuns()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 shadow-2xs transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${runsLoading ? 'animate-spin' : ''}`} />
                      <span>{runsLoading ? 'กำลังโหลด...' : 'รีเฟรชประวัติการรันล่าสุด'}</span>
                    </button>
                  </div>

                  {runsError && (
                    <p className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                      โหลดประวัติไม่สำเร็จ: {runsError}
                    </p>
                  )}

                  {workflowRuns.length === 0 && !runsError ? (
                    <p className="mt-3 text-xs text-slate-500">
                      กดปุ่ม <span className="font-semibold text-slate-700">"รีเฟรชประวัติการรันล่าสุด"</span>{' '}
                      เพื่อดึงสถานะ Workflow ล่าสุดจาก <code className="font-mono">{ghRepo.trim() || DEFAULT_GH_REPO}</code>
                    </p>
                  ) : workflowRuns.length > 0 ? (
                    <div className="mt-3 divide-y divide-slate-200/70 overflow-hidden rounded-xl border border-slate-200 bg-white">
                      {workflowRuns.map((run) => {
                        const isSuccess = run.conclusion === 'success';
                        const isFailure =
                          run.conclusion === 'failure' || run.conclusion === 'timed_out';
                        const isActive =
                          run.status === 'in_progress' || run.status === 'queued';

                        return (
                          <div
                            key={run.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                                  #{run.run_number}
                                </span>
                                <span className="truncate font-bold text-slate-800">
                                  {run.display_title || run.name || 'Weekly Automation'}
                                </span>
                                <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                                  {run.event}
                                </span>
                              </div>
                              <p className="mt-0.5 text-[11px] text-slate-500">
                                เริ่มเมื่อ: {formatThaiDateTime(run.created_at)}
                              </p>
                            </div>

                            <div className="flex items-center gap-2">
                              {isActive ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                                  <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
                                  กำลังทำงาน ({run.status})
                                </span>
                              ) : isSuccess ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                  ✅ สำเร็จ
                                </span>
                              ) : isFailure ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                                  ❌ ล้มเหลว ({run.conclusion})
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                                  {run.conclusion || run.status}
                                </span>
                              )}

                              <a
                                href={run.html_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:border-blue-300 hover:bg-blue-50"
                              >
                                <span>ดู Log</span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {/* PANEL 2: ONE-TIME GITHUB SECRETS CHECKLIST */}
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-6 py-4">
                <button
                  type="button"
                  onClick={() => setSecretsExpanded((prev) => !prev)}
                  className="flex flex-1 items-center gap-2.5 text-left cursor-pointer focus:outline-none"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 ring-1 ring-amber-200">
                    <KeyRound className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-base font-bold text-slate-900">
                        🔑 เช็กลิสต์ตั้งค่า GitHub Secrets 1 ครั้ง (สำหรับเปิดโหมด Zero-Touch 100%)
                      </h2>
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                        จำเป็น 6 • เสริม 3
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      ตั้งค่าครั้งเดียวที่ GitHub Repo Settings → Secrets and variables → Actions เพื่อให้ระบบรันอัตโนมัติทุกวันจันทร์ &amp; พฤหัสบดี
                    </p>
                  </div>
                  <span className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700">
                    {secretsExpanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </span>
                </button>
              </div>

              {secretsExpanded && (
                <div className="space-y-4 p-6">
                  {/* Direct Quick Links Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200/90 bg-amber-50/70 px-4 py-3">
                    <p className="text-xs leading-relaxed text-amber-950">
                      <span className="font-bold">⚠️ ขั้นตอนสำคัญสำหรับ Gate 6 อัตโนมัติ:</span>{' '}
                      อย่าลืมเปิดสวิตช์ <span className="font-bold">Google Apps Script API</span> ในบัญชี Google ของผู้ดูแล 1 ครั้ง เพื่อให้บอทฝังโค้ดเข้า Google Sheet ได้อัตโนมัติ
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href="https://script.google.com/home/usersettings"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-amber-700"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>เปิด Google Apps Script API</span>
                      </a>
                      <a
                        href={`https://github.com/${ghRepo.trim() || DEFAULT_GH_REPO}/settings/secrets/actions`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>ตั้งค่า GitHub Secrets</span>
                      </a>
                    </div>
                  </div>

                  {/* Secrets Checklist Table */}
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                      <thead className="bg-slate-900 text-white">
                        <tr>
                          <th className="px-4 py-2.5 font-mono font-bold">Secret Name</th>
                          <th className="px-4 py-2.5 font-bold">ระดับความสำคัญ</th>
                          <th className="px-4 py-2.5 font-bold">ระบบที่ขับเคลื่อน</th>
                          <th className="px-4 py-2.5 font-bold">หน้าที่ในการทำงาน Zero-Touch</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {GITHUB_SECRETS_CHECKLIST.map((secret) => (
                          <tr key={secret.name} className="hover:bg-blue-50/30">
                            <td className="whitespace-nowrap px-4 py-2.5">
                              <code className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-800">
                                {secret.name}
                              </code>
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5">
                              {secret.required ? (
                                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                  จำเป็น
                                </span>
                              ) : (
                                <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                  เสริม (Optional)
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-slate-700">
                              {secret.category}
                            </td>
                            <td className="px-4 py-2.5 leading-relaxed text-slate-600">
                              {secret.purpose}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            {/* Master Sheet Live Sync Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display flex items-center gap-2 text-lg font-bold text-slate-900">
                    <Database className="h-5 w-5 text-blue-600" />
                    ซิงค์ข้อมูล Master Google Sheet (Live JSON Endpoint)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    สถานะปัจจุบัน:{' '}
                    <span className="font-bold text-slate-800">
                      {isLiveSynced ? 'เชื่อมต่อ Live Master Sheet แล้ว' : 'ใช้ไฟล์ ./catalog.json ในตัวเว็บ'}
                    </span>{' '}
                    • อัปเดตล่าสุด: {formatThaiDateTime(catalog.project.lastUpdated)}
                  </p>
                </div>

                {catalog.project.masterCopyUrl && (
                  <a
                    href={catalog.project.masterCopyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>เปิด Master Sheet</span>
                  </a>
                )}
              </div>

              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <Link2 className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="url"
                    value={apiUrlInput}
                    onChange={(e) => setApiUrlInput(e.target.value)}
                    placeholder="https://script.google.com/macros/s/.../exec"
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pr-4 pl-10 font-mono text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={() => void handleTestGetSync()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                    <span>ทดสอบดึงข้อมูล (GET)</span>
                  </button>

                  <button
                    type="button"
                    disabled={postBusy}
                    onClick={() => void handlePostToMasterSheet()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>
                      {postBusy ? 'กำลังส่ง...' : 'ส่งข้อมูลอัปเดตไป Master Sheet (POST)'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* JSON Export & Local Override Persistence Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    ส่งออกไฟล์ JSON &amp; จัดการข้อมูลแก้ไขในเครื่อง
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    ทุกการแก้ไขใน Admin Console จะถูกบันทึกอัตโนมัติในเบราว์เซอร์ (<code className="font-mono">localStorage</code>)
                    และแสดงผลบนหน้าเว็บ KruHub ทันที — เมื่อพร้อม Commit/Deploy สามารถดาวน์โหลดไฟล์ JSON ด้านล่างไปวางทับใน <code className="font-mono">data/</code> ได้เลย
                  </p>
                </div>

                {hasLocalOverrides && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800">
                    <Sparkles className="h-3.5 w-3.5 text-amber-600" />
                    มีข้อมูลแก้ไขในเครื่องที่ยังไม่ได้ส่งออก
                  </span>
                )}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleDownloadCatalog}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-[#1D4ED8] cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>ดาวน์โหลด catalog.json ({catalog.apps.length} แอพ)</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadIdeaBank}
                  className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs hover:bg-violet-700 cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>
                    ดาวน์โหลด idea-bank.json ({ideaBank.ideas.length + userIdeas.length} ไอเดีย)
                  </span>
                </button>

                {!resetConfirmOpen ? (
                  <button
                    type="button"
                    onClick={() => setResetConfirmOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>รีเซ็ตกลับไปใช้ข้อมูลต้นฉบับจากระบบ</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
                    <span>ยืนยันล้างค่าที่แก้ไขในเครื่องทั้งหมด?</span>
                    <button
                      type="button"
                      onClick={() => void handleConfirmReset()}
                      className="rounded-lg bg-rose-600 px-3 py-1 text-white hover:bg-rose-700 cursor-pointer"
                    >
                      ยืนยันรีเซ็ต
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetConfirmOpen(false)}
                      className="rounded-lg bg-white px-3 py-1 text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Automation Command Center */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
              <div className="flex items-center gap-2">
                <Terminal className="h-5 w-5 text-indigo-600" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  ศูนย์คำสั่ง Automation Command Center (คลิกเดียวคัดลอกรันใน Terminal)
                </h2>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                คำสั่งมาตรฐานของโรงงานผลิตเว็บแอพ KruHub 6 SubAgents (รันที่โฟลเดอร์ root ของโปรเจกต์)
              </p>

              <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
                {AUTOMATION_COMMANDS.map((item) => {
                  const isCopied = copiedCmdId === item.id;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-display text-sm font-bold text-slate-900">
                            {item.title}
                          </h3>
                          <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
                            {item.badge}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600">
                          {item.desc}
                        </p>
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-slate-900 px-3.5 py-2.5 text-sky-300">
                        <code className="truncate font-mono text-xs font-semibold">
                          {item.cmd}
                        </code>
                        <button
                          type="button"
                          onClick={() => void handleCopyCommand(item.id, item.cmd)}
                          className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                            isCopied
                              ? 'bg-emerald-500 text-white'
                              : 'bg-white/15 text-white hover:bg-white/25'
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              <span>คัดลอกแล้ว!</span>
                            </>
                          ) : (
                            <>
                              <ClipboardCopy className="h-3.5 w-3.5" />
                              <span>คัดลอก</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* =============================================================== */}
        {/* TAB 4: SYSTEM SETTINGS, COPYRIGHT & ADMIN PIN                   */}
        {/* =============================================================== */}
        {activeTab === 'settings' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Project Branding & Copyright Form */}
            <form
              onSubmit={handleSaveProjectSettings}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-7"
            >
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  ตั้งค่าข้อมูลโครงการ &amp; ข้อความลิขสิทธิ์ KruHub
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  แสดงผลบนแถบเมนู Hero Banner และส่วนท้ายของหน้าเว็บหลัก KruHub
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    ชื่อแบรนด์โครงการ (project.name)
                  </label>
                  <input
                    type="text"
                    value={projectDraft.name}
                    onChange={(e) =>
                      setProjectDraft((prev) => ({ ...prev, name: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    คำโปรยสั้น (project.tagline)
                  </label>
                  <input
                    type="text"
                    value={projectDraft.tagline || ''}
                    onChange={(e) =>
                      setProjectDraft((prev) => ({ ...prev, tagline: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    ผู้พัฒนา / เจ้าของโครงการ (project.developer)
                  </label>
                  <input
                    type="text"
                    value={projectDraft.developer || ''}
                    onChange={(e) =>
                      setProjectDraft((prev) => ({ ...prev, developer: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    รอบการปล่อยแอพ (project.cadence)
                  </label>
                  <input
                    type="text"
                    value={projectDraft.cadence}
                    onChange={(e) =>
                      setProjectDraft((prev) => ({ ...prev, cadence: e.target.value }))
                    }
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  ข้อความลิขสิทธิ์และเงื่อนไขห้ามซื้อ-ขาย (project.copyright)
                </label>
                <textarea
                  rows={2}
                  value={projectDraft.copyright || ''}
                  onChange={(e) =>
                    setProjectDraft((prev) => ({ ...prev, copyright: e.target.value }))
                  }
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  ลิงก์โฟลเดอร์ Google Drive กลาง (project.driveRootUrl)
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <input
                    type="url"
                    value={projectDraft.driveRootUrl}
                    onChange={(e) =>
                      setProjectDraft((prev) => ({ ...prev, driveRootUrl: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-xs text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                  />
                  {projectDraft.driveRootUrl && (
                    <a
                      href={projectDraft.driveRootUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 hover:border-blue-300 hover:text-blue-700"
                      title="เปิดโฟลเดอร์ Drive"
                    >
                      <ArrowUpRight className="h-4 w-4" />
                    </a>
                  )}
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1E3A8A] px-5 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8] cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  <span>บันทึกการตั้งค่าระบบหลัก</span>
                </button>
              </div>
            </form>

            {/* Change Admin PIN Card */}
            <form
              onSubmit={handleChangePin}
              className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs lg:col-span-5"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-200">
                  <KeyRound className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    เปลี่ยนรหัส PIN ผู้ดูแลระบบ
                  </h2>
                  <p className="text-xs text-slate-500">
                    ใช้ตัวเลข 4–8 หลัก (จัดเก็บเฉพาะในเบราว์เซอร์นี้)
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  รหัส PIN ปัจจุบัน
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={currentPinDraft}
                  onChange={(e) => setCurrentPinDraft(e.target.value)}
                  placeholder="เช่น 2570"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  รหัส PIN ใหม่ (ตัวเลข 4–8 หลัก)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={newPinDraft}
                  onChange={(e) => setNewPinDraft(e.target.value)}
                  placeholder="กรอกรหัส PIN ใหม่"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700">
                  ยืนยันรหัส PIN ใหม่
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  value={confirmPinDraft}
                  onChange={(e) => setConfirmPinDraft(e.target.value)}
                  placeholder="กรอกรหัส PIN ใหม่อีกครั้ง"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 font-mono text-sm text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
                />
              </div>

              {pinChangeMsg && (
                <div
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold ${
                    pinChangeMsg.type === 'success'
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-800'
                  }`}
                >
                  {pinChangeMsg.type === 'success' ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  )}
                  <span>{pinChangeMsg.message}</span>
                </div>
              )}

              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Lock className="h-4 w-4" />
                <span>บันทึกรหัส PIN ใหม่</span>
              </button>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
