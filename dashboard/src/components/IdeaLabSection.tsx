import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  FileSpreadsheet,
  Filter,
  Flame,
  Lightbulb,
  PlusCircle,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  IdeaBankData,
  IdeaItem,
  IdeaStatus,
  ProjectInfo,
} from '../types/catalog';
import { USER_IDEAS_STORAGE_KEY } from '../utils/catalogHelpers';

interface IdeaLabSectionProps {
  ideaBank: IdeaBankData;
  project: ProjectInfo;
  liveJsonApiUrl: string;
  userIdeas?: IdeaItem[];
  onUpdateUserIdeas?: (next: IdeaItem[]) => void;
}

type IdeaFilterStatus = 'all' | 'approved_queue' | 'proposed' | 'researching' | 'user_submitted';

const IDEA_STATUS_META: Record<
  IdeaStatus,
  { label: string; badgeClass: string; dotClass: string }
> = {
  approved_queue: {
    label: 'พร้อมเข้าคิวพัฒนา',
    badgeClass: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    dotClass: 'bg-emerald-500',
  },
  proposed: {
    label: 'เสนอใหม่',
    badgeClass: 'bg-blue-50 text-blue-700 border border-blue-200',
    dotClass: 'bg-blue-500',
  },
  researching: {
    label: 'กำลังวิจัย',
    badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200',
    dotClass: 'bg-amber-500',
  },
  promoted: {
    label: 'เข้าสู่แผนผลิตแล้ว',
    badgeClass: 'bg-indigo-50 text-indigo-700 border border-indigo-200',
    dotClass: 'bg-indigo-500',
  },
  user_submitted: {
    label: 'ไอเดียที่ฉันเสนอ',
    badgeClass: 'bg-violet-50 text-violet-700 border border-violet-200',
    dotClass: 'bg-violet-500',
  },
};

const DEFAULT_CATEGORIES = [
  'งานพัฒนาวิชาชีพ (วPA/PLC)',
  'วัดผลและประเมินผล',
  'งานทะเบียนและรับนักเรียน',
  'งานวิชาการและนิเทศภายใน',
  'งานประชาสัมพันธ์และสารสนเทศ',
  'งานบุคคลและพัฒนาวิชาชีพ',
  'กิจกรรมพัฒนาผู้เรียน/สวัสดิการ',
  'งานสัมพันธ์ชุมชนและผู้ปกครอง',
  'งานบริหารทั่วไปและสวัสดิการ',
  'งานแนะแนวและวิชาการ',
];

function loadUserIdeas(): IdeaItem[] {
  try {
    const raw = window.localStorage.getItem(USER_IDEAS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as IdeaItem[]) : [];
  } catch {
    return [];
  }
}

function saveUserIdeas(ideas: IdeaItem[]): void {
  try {
    window.localStorage.setItem(USER_IDEAS_STORAGE_KEY, JSON.stringify(ideas));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function buildSubAgentPrompt(idea: IdeaItem): string {
  const sheetsText = idea.proposedSheets.join(', ');
  const keysText =
    idea.proposedSettingsKeys.length > 0
      ? idea.proposedSettingsKeys.join(', ')
      : 'SCHOOL_NAME, ACADEMIC_YEAR';
  const featuresText = idea.keyFeatures.map((f, i) => `${i + 1}. ${f}`).join('\n');

  return [
    `[คำสั่งถึง SubAgent: idea-strategist + gas-architect — โครงการ KruHub]`,
    `รหัสไอเดีย: ${idea.id} (${idea.targetQuarter})`,
    `ชื่อเว็บแอพ: ${idea.title}`,
    `หมวดหมู่: ${idea.category} | ผู้ใช้เป้าหมาย: ${idea.targetUsers}`,
    `ปัญหาครูที่ต้องแก้: ${idea.painPoint}`,
    `แนวทางออกแบบ: ${idea.solutionSummary}`,
    `ชีตที่ต้องสร้างอัตโนมัติ: ${sheetsText}`,
    `คีย์เฉพาะในชีต "ตั้งค่า": ${keysText}`,
    `ฟีเจอร์หลักที่ต้องการ:`,
    featuresText,
    `เงื่อนไขมาตรฐาน KruHub: พัฒนาด้วย Google Sheets + Apps Script (V8), สร้างชีตอัตโนมัติพร้อมชีต "ตั้งค่า" กลาง, ผ่าน QA 6 ด่าน (npm run qa:gas), แจกฟรีเพื่อการศึกษาโดยว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ`,
  ].join('\n');
}

export function IdeaLabSection({
  ideaBank,
  project,
  liveJsonApiUrl,
  userIdeas: controlledUserIdeas,
  onUpdateUserIdeas,
}: IdeaLabSectionProps) {
  const [internalUserIdeas, setInternalUserIdeas] = useState<IdeaItem[]>(() => loadUserIdeas());
  const userIdeas = controlledUserIdeas ?? internalUserIdeas;
  const updateUserIdeasState = (next: IdeaItem[]) => {
    if (onUpdateUserIdeas) {
      onUpdateUserIdeas(next);
    } else {
      setInternalUserIdeas(next);
      saveUserIdeas(next);
    }
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<IdeaFilterStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Proposal Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formCategory, setFormCategory] = useState(DEFAULT_CATEGORIES[0]);
  const [formTargetUsers, setFormTargetUsers] = useState('ครูผู้สอน / ฝ่ายวิชาการ');
  const [formPainPoint, setFormPainPoint] = useState('');
  const [formFeaturesText, setFormFeaturesText] = useState('');
  const [formProposer, setFormProposer] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Live POST state per idea
  const [postingIdeaId, setPostingIdeaId] = useState<string | null>(null);
  const [postFeedback, setPostFeedback] = useState<{
    ideaId: string;
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [modalOpen]);

  const allIdeas = useMemo(() => {
    const merged = [...userIdeas, ...ideaBank.ideas];
    return merged.sort((a, b) => {
      if (b.scores.total !== a.scores.total) return b.scores.total - a.scores.total;
      return a.id.localeCompare(b.id);
    });
  }, [userIdeas, ideaBank.ideas]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const idea of allIdeas) {
      if (idea.category) set.add(idea.category);
    }
    return Array.from(set);
  }, [allIdeas]);

  const stats = useMemo(() => {
    const total = allIdeas.length;
    const approvedQueue = allIdeas.filter((i) => i.status === 'approved_queue').length;
    const proposed = allIdeas.filter((i) => i.status === 'proposed').length;
    const researching = allIdeas.filter((i) => i.status === 'researching').length;
    const userCount = userIdeas.length;
    const avgScore =
      total > 0
        ? Math.round(allIdeas.reduce((sum, i) => sum + (i.scores?.total || 0), 0) / total)
        : 0;
    return { total, approvedQueue, proposed, researching, userCount, avgScore };
  }, [allIdeas, userIdeas.length]);

  const filteredIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allIdeas.filter((idea) => {
      if (statusFilter === 'user_submitted') {
        if (!idea.isUserSubmitted && idea.status !== 'user_submitted') return false;
      } else if (statusFilter !== 'all' && idea.status !== statusFilter) {
        return false;
      }

      if (categoryFilter !== 'all' && idea.category !== categoryFilter) return false;

      if (q) {
        const hay = [
          idea.id,
          idea.title,
          idea.shortTitle,
          idea.category,
          idea.targetQuarter,
          idea.painPoint,
          idea.solutionSummary,
          idea.targetUsers,
          ...idea.proposedSheets,
          ...idea.keyFeatures,
        ]
          .join(' ')
          .toLowerCase();
        return hay.includes(q);
      }

      return true;
    });
  }, [allIdeas, searchQuery, statusFilter, categoryFilter]);

  const hasFilters =
    searchQuery.trim() !== '' || statusFilter !== 'all' || categoryFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setCategoryFilter('all');
  };

  const handleCopyPrompt = async (idea: IdeaItem) => {
    const text = buildSubAgentPrompt(idea);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback textarea copy
      const el = document.createElement('textarea');
      el.value = text;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    }
    setCopiedId(idea.id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === idea.id ? null : prev));
    }, 2400);
  };

  const handleSubmitNewIdea = (e: React.FormEvent) => {
    e.preventDefault();
    const title = formTitle.trim();
    const painPoint = formPainPoint.trim();
    if (!title) {
      setFormError('กรุณากรอกชื่อไอเดียเว็บแอพที่ต้องการเสนอ');
      return;
    }
    if (!painPoint) {
      setFormError('กรุณาอธิบายปัญหาครูที่ต้องการให้เว็บแอพนี้ช่วยแก้');
      return;
    }

    const parsedFeatures = formFeaturesText
      .split('\n')
      .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean);

    const nextNum = userIdeas.length + 1;
    const newIdea: IdeaItem = {
      id: `USER-IDEA-${String(nextNum).padStart(2, '0')}`,
      title,
      shortTitle: title.length > 26 ? `${title.slice(0, 26)}…` : title,
      category: formCategory || 'งานวิชาการและพัฒนาการสอน',
      targetQuarter: 'Q2 2027',
      status: 'user_submitted',
      scores: {
        impact: 9,
        demand: 9,
        feasibility: 9,
        total: 90,
      },
      complexity: 'รอทีม AI ประเมิน (1-3 วัน)',
      painPoint,
      solutionSummary:
        'เสนอโดยผู้ใช้งาน KruHub — รอ SubAgent: idea-strategist ออกแบบโครงสร้างชีตและจัดคิวพัฒนาอัตโนมัติ',
      targetUsers: formTargetUsers.trim() || 'ครูผู้สอน / บุคลากรโรงเรียน',
      proposedSheets: ['ตั้งค่า', 'ข้อมูลหลัก', 'บันทึกการใช้งาน', 'รายงานสรุป'],
      proposedSettingsKeys: ['APP_CUSTOM_MODE', 'NOTIFY_ADMIN_EMAIL'],
      keyFeatures:
        parsedFeatures.length > 0
          ? parsedFeatures
          : ['บันทึกและจัดการข้อมูลผ่านหน้าเว็บแอพบนมือถือและคอมพิวเตอร์', 'สร้างชีตและสรุปรายงานอัตโนมัติบน Google Sheets'],
      suggestedBy: formProposer.trim()
        ? `ครูผู้เสนอ: ${formProposer.trim()}`
        : 'คุณครูผู้ใช้งาน KruHub',
      promotedToAppId: '',
      isUserSubmitted: true,
      submittedAt: new Date().toISOString(),
    };

    const updated = [newIdea, ...userIdeas];
    updateUserIdeasState(updated);

    // Reset form & switch filter so user sees their newly submitted idea clearly
    setFormTitle('');
    setFormPainPoint('');
    setFormFeaturesText('');
    setFormProposer('');
    setFormError(null);
    setModalOpen(false);
    setStatusFilter('all');
  };

  const handleDeleteUserIdea = (id: string) => {
    const updated = userIdeas.filter((i) => i.id !== id);
    updateUserIdeasState(updated);
  };

  const handlePostToMasterSheet = async (idea: IdeaItem) => {
    if (!liveJsonApiUrl) return;
    setPostingIdeaId(idea.id);
    setPostFeedback(null);
    try {
      const response = await fetch(liveJsonApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          action: 'submitIdea',
          sheet: 'คลังไอเดียแอพ',
          idea,
        }),
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      setPostFeedback({
        ideaId: idea.id,
        type: 'success',
        message: 'ส่งไอเดียเข้าชีต "คลังไอเดียแอพ" บน Master Sheet เรียบร้อยแล้ว!',
      });
    } catch (err) {
      setPostFeedback({
        ideaId: idea.id,
        type: 'error',
        message:
          err instanceof Error
            ? `ส่งเข้า Master Sheet ไม่สำเร็จ (${err.message}) — สามารถกดส่งออก JSON แทนได้`
            : 'ไม่สามารถเชื่อมต่อ Master Sheet ได้',
      });
    } finally {
      setPostingIdeaId(null);
    }
  };

  const handleExportIdeasJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      source: 'KruHub Idea Lab',
      userSubmittedIdeas: userIdeas,
      totalIdeasInLab: allIdeas.length,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `kruhub-ideas-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const appsPerWeek = project.appsPerWeek || 2;
  const releaseDaysText =
    project.releaseDays && project.releaseDays.length > 0
      ? project.releaseDays.join(' & ')
      : 'จันทร์ & พฤหัสบดี';

  return (
    <section
      id="section-ideas"
      aria-label="ห้องคิดค้นไอเดียเว็บแอพ KruHub"
      className="mx-auto max-w-7xl px-4 pt-16 sm:px-6 lg:px-8"
    >
      {/* Hero / Header Card for Idea Lab */}
      <div className="overflow-hidden rounded-3xl border border-indigo-200/80 bg-gradient-to-br from-indigo-950 via-[#1E3A8A] to-violet-800 p-6 text-white shadow-md sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-3 py-1 text-xs font-bold text-amber-200 ring-1 ring-amber-300/40">
                <Lightbulb className="h-3.5 w-3.5 text-amber-300" />
                ห้องคิดค้นไอเดีย (Idea Lab)
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-indigo-100 ring-1 ring-white/25">
                <Bot className="h-3.5 w-3.5 text-sky-300" />
                SubAgent #6: {ideaBank.meta.strategistAgent} (AI นักคิดออกแบบเว็บแอพประจำ KruHub)
              </span>
            </div>

            <h2 className="font-display mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
              คลังไอเดียเว็บแอพถัดไป &amp; ระบบจัดอันดับด้วย AI
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-indigo-100/95">
              {ideaBank.meta.scoringCriteria} — เพื่อป้อนไอเดียคุณภาพสูงเข้าสู่สายพานผลิตอัตโนมัติของ KruHub ต่อเนื่องทุกสัปดาห์
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-3 text-sm font-bold text-slate-950 shadow-md transition-all hover:bg-amber-300 cursor-pointer"
            >
              <PlusCircle className="h-4 w-4" />
              <span>เสนอไอเดียเว็บแอพใหม่ให้ทีม AI ช่วยออกแบบ</span>
            </button>

            {userIdeas.length > 0 && (
              <button
                type="button"
                onClick={handleExportIdeasJson}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-3 text-xs font-semibold text-white ring-1 ring-white/25 transition-colors hover:bg-white/25 cursor-pointer"
              >
                <Download className="h-4 w-4" />
                <span>ส่งออก JSON ({userIdeas.length})</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary KPI Pills */}
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur-xs">
            <p className="text-[11px] font-medium text-indigo-200">ไอเดียในคลังทั้งหมด</p>
            <p className="font-display mt-1 text-2xl font-bold text-white">
              {stats.total}{' '}
              <span className="text-xs font-normal text-indigo-200">ไอเดีย</span>
            </p>
          </div>

          <div className="rounded-2xl bg-emerald-400/15 px-4 py-3 ring-1 ring-emerald-300/30 backdrop-blur-xs">
            <p className="text-[11px] font-medium text-emerald-200">
              พร้อมเข้าคิวพัฒนา (approved_queue)
            </p>
            <p className="font-display mt-1 text-2xl font-bold text-emerald-300">
              {stats.approvedQueue}{' '}
              <span className="text-xs font-normal text-emerald-100">รายการ</span>
            </p>
          </div>

          <div className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur-xs">
            <p className="text-[11px] font-medium text-indigo-200">คะแนนความคุ้มค่าเฉลี่ย</p>
            <p className="font-display mt-1 text-2xl font-bold text-amber-300">
              {stats.avgScore}
              <span className="text-xs font-normal text-indigo-200">/100</span>
            </p>
          </div>

          <div className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur-xs">
            <p className="text-[11px] font-medium text-indigo-200">รอบผลิตเป้าหมาย</p>
            <p className="font-display mt-1 text-lg font-bold text-sky-200">
              {appsPerWeek} แอพ/สัปดาห์
            </p>
            <p className="text-[11px] text-indigo-200">{releaseDaysText}</p>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          <div className="relative lg:col-span-7">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาไอเดียเว็บแอพ, ปัญหาครู, ชื่อชีต หรือรหัส IDEA-2027..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหาไอเดีย"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="relative lg:col-span-5">
            <Filter className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              aria-label="กรองไอเดียตามหมวดหมู่"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-8 pl-9 text-sm font-medium text-slate-700 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none cursor-pointer"
            >
              <option value="all">ทุกหมวดหมู่งานโรงเรียน ({categories.length} หมวด)</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Status Filter Pills */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'ทั้งหมด', count: stats.total, dot: 'bg-slate-500' },
                {
                  id: 'approved_queue',
                  label: 'พร้อมเข้าคิวพัฒนา',
                  count: stats.approvedQueue,
                  dot: 'bg-emerald-500',
                },
                { id: 'proposed', label: 'เสนอใหม่', count: stats.proposed, dot: 'bg-blue-500' },
                {
                  id: 'researching',
                  label: 'กำลังวิจัย',
                  count: stats.researching,
                  dot: 'bg-amber-500',
                },
                {
                  id: 'user_submitted',
                  label: 'ไอเดียที่ฉันเสนอ',
                  count: stats.userCount,
                  dot: 'bg-violet-500',
                },
              ] as const
            ).map((pill) => {
              const active = statusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStatusFilter(pill.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-[#1E3A8A] text-white shadow-xs'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  <span className={`h-2 w-2 rounded-full ${active ? 'bg-white' : pill.dot}`} />
                  <span>{pill.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>

          {hasFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>ล้างตัวกรอง</span>
            </button>
          )}
        </div>
      </div>

      {/* Idea Cards Grid */}
      {filteredIdeas.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
          <Lightbulb className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="font-display mt-3 text-base font-bold text-slate-800">
            {statusFilter === 'user_submitted'
              ? 'คุณยังไม่ได้เสนอไอเดียเว็บแอพใหม่'
              : 'ไม่พบไอเดียที่ตรงกับคำค้นหา'}
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            {statusFilter === 'user_submitted'
              ? 'ลองเสนอปัญหาหน้างานจริงของคุณครู เพื่อให้ SubAgent #6 ช่วยออกแบบเว็บแอพแจกฟรี!'
              : 'ลองล้างตัวกรองหรือเสนอไอเดียใหม่ให้ทีม AI ได้เลย'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
            >
              <PlusCircle className="h-4 w-4" />
              <span>เสนอไอเดียใหม่</span>
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                <span>ดูไอเดียทั้งหมด</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredIdeas.map((idea) => {
            const statusMeta =
              IDEA_STATUS_META[idea.status] ?? IDEA_STATUS_META.proposed;
            const isCopied = copiedId === idea.id;
            const isHighScore = idea.scores.total >= 90;

            return (
              <article
                key={idea.id}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-md"
              >
                {/* Top Status & Score Header */}
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-5 py-4">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                        {idea.id}
                      </span>
                      <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-bold text-indigo-700 ring-1 ring-indigo-200/80">
                        {idea.targetQuarter}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.badgeClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                        {statusMeta.label}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {idea.complexity}
                      </span>
                    </div>
                  </div>

                  {/* Total Score Badge */}
                  <div
                    className={`flex shrink-0 flex-col items-center justify-center rounded-xl px-3 py-2 text-center ring-1 ${
                      isHighScore
                        ? 'bg-gradient-to-br from-emerald-50 to-teal-50 text-emerald-800 ring-emerald-200'
                        : 'bg-blue-50/80 text-blue-800 ring-blue-200'
                    }`}
                  >
                    <div className="flex items-center gap-0.5">
                      {isHighScore && <Flame className="h-3.5 w-3.5 text-amber-500" />}
                      <span className="font-display text-lg font-extrabold leading-none">
                        {idea.scores.total}
                      </span>
                    </div>
                    <span className="mt-0.5 text-[10px] font-semibold opacity-75">/100 คะแนน</span>
                  </div>
                </div>

                {/* Body */}
                <div className="flex flex-1 flex-col p-5">
                  {/* Compact Impact / Demand / Feasibility sub-bars */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-100 bg-slate-50/70 p-2.5">
                    <div>
                      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600">
                        <span>ผลกระทบ</span>
                        <span className="text-indigo-700">{idea.scores.impact}/10</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-indigo-600"
                          style={{ width: `${Math.min(idea.scores.impact * 10, 100)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600">
                        <span>ความต้องการ</span>
                        <span className="text-emerald-700">{idea.scores.demand}/10</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-emerald-500"
                          style={{ width: `${Math.min(idea.scores.demand * 10, 100)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-[10px] font-semibold text-slate-600">
                        <span>เหมาะ GAS</span>
                        <span className="text-sky-700">{idea.scores.feasibility}/10</span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full rounded-full bg-sky-500"
                          style={{ width: `${Math.min(idea.scores.feasibility * 10, 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Category & Target Users */}
                  <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                      <Tag className="h-3 w-3" />
                      {idea.category}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      <Users className="h-3 w-3 text-slate-400" />
                      {idea.targetUsers}
                    </span>
                  </div>

                  {/* Title */}
                  <h3 className="font-display mt-2.5 text-base font-bold leading-snug text-slate-900">
                    {idea.title}
                  </h3>

                  {/* Pain Point Box */}
                  <div className="mt-3 rounded-xl border border-amber-200/70 bg-amber-50/50 p-3">
                    <p className="text-[11px] font-bold text-amber-800">
                      ปัญหาครูที่แก้ได้ (Pain Point)
                    </p>
                    <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-slate-700">
                      {idea.painPoint}
                    </p>
                  </div>

                  {/* Key Features */}
                  {idea.keyFeatures.length > 0 && (
                    <ul className="mt-3.5 space-y-1.5 text-xs text-slate-600">
                      {idea.keyFeatures.slice(0, 3).map((feat, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                          <span className="line-clamp-2">{feat}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {/* Proposed Sheets */}
                  <div className="mt-4">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      โครงสร้างชีตที่ออกแบบไว้ ({idea.proposedSheets.length} ชีต)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {idea.proposedSheets.map((sheet) => {
                        const isSettings = sheet === 'ตั้งค่า';
                        return (
                          <span
                            key={sheet}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                              isSettings
                                ? 'bg-indigo-50 font-semibold text-indigo-700 ring-1 ring-indigo-200'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {!isSettings && <FileSpreadsheet className="h-3 w-3 text-slate-400" />}
                            {isSettings ? '⚙️ ตั้งค่า' : sheet}
                          </span>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live Master Sheet Feedback for this card */}
                  {postFeedback && postFeedback.ideaId === idea.id && (
                    <div
                      className={`mt-3 flex items-start gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] ${
                        postFeedback.type === 'success'
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                          : 'border-rose-200 bg-rose-50 text-rose-800'
                      }`}
                    >
                      {postFeedback.type === 'success' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                      )}
                      <span>{postFeedback.message}</span>
                    </div>
                  )}

                  {/* Footer Actions */}
                  <div className="mt-auto pt-5">
                    <div className="flex flex-col gap-2 border-t border-slate-100 pt-3.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyPrompt(idea)}
                        className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-all cursor-pointer sm:text-sm ${
                          isCopied
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'bg-[#1E3A8A] text-white shadow-xs hover:bg-[#1D4ED8]'
                        }`}
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-4 w-4" />
                            <span>คัดลอกแล้ว! นำไปวางสั่ง SubAgent ได้เลย</span>
                          </>
                        ) : (
                          <>
                            <ClipboardCopy className="h-4 w-4" />
                            <span>คัดลอกคำสั่งสร้างให้ SubAgent</span>
                          </>
                        )}
                      </button>

                      {idea.isUserSubmitted && (
                        <div className="flex items-center gap-2">
                          {liveJsonApiUrl && (
                            <button
                              type="button"
                              disabled={postingIdeaId === idea.id}
                              onClick={() => void handlePostToMasterSheet(idea)}
                              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 transition-colors hover:bg-emerald-100 disabled:opacity-60 cursor-pointer"
                            >
                              <Send className="h-3.5 w-3.5" />
                              <span>
                                {postingIdeaId === idea.id
                                  ? 'กำลังส่ง...'
                                  : 'ส่งเข้า Master Sheet'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => handleDeleteUserIdea(idea.id)}
                            className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-500 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 cursor-pointer"
                            title="ลบไอเดียนี้จากเบราว์เซอร์"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>ลบ</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Propose New Idea Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="propose-idea-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="animate-modal-in flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 bg-gradient-to-r from-[#1E3A8A] to-violet-700 px-6 py-4 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-400 text-slate-950">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3
                    id="propose-idea-modal-title"
                    className="font-display text-base font-bold text-white"
                  >
                    เสนอไอเดียเว็บแอพใหม่ให้ทีม AI ช่วยออกแบบ
                  </h3>
                  <p className="text-xs text-indigo-100">
                    บันทึกทันทีใน Idea Lab (localStorage) พร้อมส่งออก JSON หรือส่งเข้า Master Sheet
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="ปิดหน้าต่าง"
                className="rounded-lg bg-white/15 p-1.5 text-white hover:bg-white/25 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Form Body */}
            <form
              onSubmit={handleSubmitNewIdea}
              className="flex-1 space-y-4 overflow-y-auto p-6"
            >
              <div>
                <label
                  htmlFor="idea-title"
                  className="block text-xs font-bold text-slate-700"
                >
                  ชื่อไอเดียเว็บแอพที่อยากให้ KruHub สร้าง <span className="text-rose-500">*</span>
                </label>
                <input
                  id="idea-title"
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="เช่น ระบบบันทึกการสอนซ่อมเสริมและติดตามนักเรียนติด ร/0"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="idea-category"
                    className="block text-xs font-bold text-slate-700"
                  >
                    หมวดหมู่งานโรงเรียน
                  </label>
                  <select
                    id="idea-category"
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  >
                    {DEFAULT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="idea-target"
                    className="block text-xs font-bold text-slate-700"
                  >
                    กลุ่มผู้ใช้เป้าหมาย
                  </label>
                  <input
                    id="idea-target"
                    type="text"
                    value={formTargetUsers}
                    onChange={(e) => setFormTargetUsers(e.target.value)}
                    placeholder="เช่น ครูประจำชั้น / ฝ่ายวิชาการ"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="idea-pain"
                  className="block text-xs font-bold text-slate-700"
                >
                  ปัญหาหน้างานของครูที่อยากให้ช่วยแก้ (Pain Point){' '}
                  <span className="text-rose-500">*</span>
                </label>
                <textarea
                  id="idea-pain"
                  rows={3}
                  value={formPainPoint}
                  onChange={(e) => setFormPainPoint(e.target.value)}
                  placeholder="อธิบายขั้นตอนที่ยุ่งยาก ซ้ำซ้อน หรือใช้เวลานานในปัจจุบัน..."
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="idea-features"
                  className="block text-xs font-bold text-slate-700"
                >
                  ความสามารถหลักที่อยากได้ (1 บรรทัดต่อ 1 ฟีเจอร์)
                </label>
                <textarea
                  id="idea-features"
                  rows={3}
                  value={formFeaturesText}
                  onChange={(e) => setFormFeaturesText(e.target.value)}
                  placeholder={'- บันทึกข้อมูลผ่านมือถือได้ทันที\n- สรุปสถิติอัตโนมัติพร้อมพิมพ์รายงาน\n- แจ้งเตือนรายการค้างดำเนินการ'}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="idea-proposer"
                  className="block text-xs font-bold text-slate-700"
                >
                  ชื่อคุณครู / โรงเรียนผู้เสนอ (ไม่บังคับ)
                </label>
                <input
                  id="idea-proposer"
                  type="text"
                  value={formProposer}
                  onChange={(e) => setFormProposer(e.target.value)}
                  placeholder="เช่น ครูสมชาย โรงเรียนตัวอย่างวิทยา"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 focus:outline-none"
                />
              </div>

              {formError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4">
                <span className="text-[11px] text-slate-500">
                  {liveJsonApiUrl
                    ? 'เชื่อมต่อ Master Sheet แล้ว — ส่งเข้าชีต "คลังไอเดียแอพ" ได้จากหน้าการ์ด'
                    : 'บันทึกในเบราว์เซอร์ทันที และกดส่งออก JSON ได้'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-5 py-2 text-sm font-bold text-white shadow-sm hover:bg-[#1D4ED8] cursor-pointer"
                  >
                    <PlusCircle className="h-4 w-4" />
                    <span>เพิ่มเข้าห้องคิดค้นไอเดีย</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
