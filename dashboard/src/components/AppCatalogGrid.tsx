import { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CalendarClock,
  Copy,
  Eye,
  FileSpreadsheet,
  Filter,
  FolderOpen,
  Hammer,
  Images,
  LayoutGrid,
  Play,
  RotateCcw,
  Search,
  Tag,
  X,
} from 'lucide-react';
import type { AppStatus, MonthPlan, WebAppItem } from '../types/catalog';
import { STATUS_META } from '../utils/catalogHelpers';

interface AppCatalogGridProps {
  apps: WebAppItem[];
  months: MonthPlan[];
  onSelectApp: (app: WebAppItem) => void;
}

type StatusFilter = 'all' | AppStatus;

export function AppCatalogGrid({ apps, months, onSelectApp }: AppCatalogGridProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [monthFilter, setMonthFilter] = useState<string>('all');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(apps.map((a) => a.category).filter(Boolean)));
    return unique;
  }, [apps]);

  const statusCounts = useMemo(() => {
    return {
      all: apps.length,
      completed: apps.filter((a) => a.status === 'completed').length,
      in_progress: apps.filter((a) => a.status === 'in_progress').length,
      planned: apps.filter((a) => a.status === 'planned').length,
    };
  }, [apps]);

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return apps.filter((app) => {
      if (statusFilter !== 'all' && app.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && app.category !== categoryFilter) return false;
      if (monthFilter !== 'all' && app.month !== monthFilter) return false;

      if (q) {
        const haystack = [
          app.id,
          app.week,
          app.title,
          app.shortTitle,
          app.description,
          app.category,
          app.releaseDateTh,
          ...app.sheets,
          ...app.features,
        ]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      }

      return true;
    });
  }, [apps, searchQuery, statusFilter, categoryFilter, monthFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'all' ||
    categoryFilter !== 'all' ||
    monthFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setCategoryFilter('all');
    setMonthFilter('all');
  };

  return (
    <section
      id="section-catalog"
      aria-label="คลังเว็บแอพแจกครู"
      className="mx-auto max-w-7xl px-4 pt-14 sm:px-6 lg:px-8"
    >
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200/80">
            <LayoutGrid className="h-3.5 w-3.5" />
            พร้อมโครงสร้าง Google Sheets + Apps Script มาตรฐาน
          </div>
          <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            คลังเว็บแอพแจกครูทั้งหมด
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            ค้นหาตามหมวดหมู่งานโรงเรียน ดูรายชื่อชีตที่สร้างอัตโนมัติ และคัดลอก Google Sheet ไปใช้งานได้ทันที
          </p>
        </div>

        <div className="inline-flex items-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-xs sm:self-auto">
          <span>แสดงผล</span>
          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-sm font-bold text-blue-700">
            {filteredApps.length}
          </span>
          <span>จากทั้งหมด {apps.length} เว็บแอพ</span>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="mt-6 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Search input */}
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อเว็บแอพ, รหัส W01, หมวดหมู่ หรือชื่อชีต..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-9 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหา"
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Month Filter */}
          <div className="relative lg:col-span-3">
            <Calendar className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              aria-label="กรองตามเดือน"
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-8 pl-9 text-sm font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none cursor-pointer"
            >
              <option value="all">ทุกเดือน (ไตรมาส 1/2570)</option>
              {months.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Category Filter */}
          <div className="relative lg:col-span-4">
            <Filter className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <select
              aria-label="กรองตามหมวดหมู่"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50/70 py-2.5 pr-8 pl-9 text-sm font-medium text-slate-700 focus:border-blue-500 focus:bg-white focus:ring-2 focus:ring-blue-500/20 focus:outline-none cursor-pointer"
            >
              <option value="all">ทุกหมวดหมู่งานโรงเรียน</option>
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
                { id: 'all', label: 'ทั้งหมด', dot: 'bg-slate-500' },
                { id: 'completed', label: 'สร้างเสร็จแล้ว', dot: 'bg-emerald-500' },
                { id: 'in_progress', label: 'กำลังสร้าง', dot: 'bg-amber-500' },
                { id: 'planned', label: 'รอพัฒนา', dot: 'bg-sky-500' },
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
                  <span
                    className={`h-2 w-2 rounded-full ${active ? 'bg-white' : pill.dot}`}
                  />
                  <span>{pill.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {statusCounts[pill.id]}
                  </span>
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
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

      {/* App Cards Grid */}
      {filteredApps.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
          <Search className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="font-display mt-3 text-base font-bold text-slate-800">
            ไม่พบเว็บแอพที่ตรงกับเงื่อนไขการค้นหา
          </h3>
          <p className="mt-1 text-sm text-slate-500">
            ลองเปลี่ยนคำค้นหา หรือล้างตัวกรองเพื่อดูรายการเว็บแอพแจกครูทั้งหมด
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>แสดงเว็บแอพทั้งหมด</span>
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filteredApps.map((app) => {
            const meta = STATUS_META[app.status];
            const galleryCount =
              app.previewGallery && app.previewGallery.length > 0
                ? app.previewGallery.length
                : app.previewImage
                  ? 1
                  : 0;
            const isInProgress = app.status === 'in_progress';

            return (
              <article
                key={app.id}
                className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-md"
              >
                {/* 16:10 Visual Preview Header */}
                <button
                  type="button"
                  onClick={() => onSelectApp(app)}
                  aria-label={`ดูรายละเอียดและภาพตัวอย่างของ ${app.title}`}
                  className="group/thumb relative block w-full overflow-hidden border-b border-slate-200/80 text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-inset focus:ring-blue-500/40"
                >
                  {app.previewImage ? (
                    /* REAL Screenshot Preview inside clean mini browser frame */
                    <div className="bg-slate-100">
                      <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50 px-3 py-1.5">
                        <div className="flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-rose-400" />
                          <span className="h-2 w-2 rounded-full bg-amber-400" />
                          <span className="h-2 w-2 rounded-full bg-emerald-400" />
                        </div>
                        <span className="truncate font-mono text-[10px] text-slate-400">
                          {app.slug}
                        </span>
                      </div>

                      <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                        <img
                          src={app.previewImage}
                          alt={`ภาพตัวอย่างจริงของ ${app.title}`}
                          loading="lazy"
                          className="h-full w-full object-cover object-top transition-transform duration-500 group-hover/thumb:scale-[1.04]"
                        />

                        {/* Top-left emerald real preview badge */}
                        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-emerald-600/95 px-2.5 py-1 text-[10px] font-bold text-white shadow-sm backdrop-blur-xs">
                          <Images className="h-3 w-3" />
                          ภาพตัวอย่างจริง • {galleryCount} หน้าจอ
                        </span>

                        {/* Hover overlay */}
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-900/40 opacity-0 backdrop-blur-[1px] transition-opacity duration-200 group-hover/thumb:opacity-100">
                          <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-3 py-2 text-xs font-semibold text-slate-900 shadow-md">
                            <Eye className="h-3.5 w-3.5 text-blue-600" />
                            คลิกดูภาพตัวอย่างครบทุกหน้าจอ
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Tasteful Authentic UI Blueprint Preview for in_progress / planned */
                    <div
                      className={
                        isInProgress
                          ? 'bg-gradient-to-br from-amber-50/90 via-white to-orange-50/60'
                          : 'bg-gradient-to-br from-sky-50/80 via-slate-50 to-indigo-50/50'
                      }
                    >
                      {/* Mini browser chrome */}
                      <div
                        className={`flex items-center justify-between border-b px-3 py-1.5 ${
                          isInProgress
                            ? 'border-amber-200/70 bg-amber-50/90'
                            : 'border-slate-200/70 bg-slate-100/80'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-2 w-2 rounded-full ${
                              isInProgress ? 'bg-amber-400' : 'bg-sky-400'
                            }`}
                          />
                          <span className="h-2 w-2 rounded-full bg-slate-300" />
                          <span className="h-2 w-2 rounded-full bg-slate-200" />
                        </div>
                        <span className="truncate font-mono text-[10px] text-slate-400">
                          apps-script/{app.slug}
                        </span>
                      </div>

                      <div className="relative flex aspect-[16/10] flex-col justify-between p-3.5">
                        {/* Blueprint top row */}
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              isInProgress
                                ? 'bg-amber-500 text-white shadow-2xs'
                                : 'bg-sky-100 text-sky-800 ring-1 ring-sky-200/80'
                            }`}
                          >
                            {isInProgress ? (
                              <>
                                <Hammer className="h-3 w-3" />
                                กำลังสร้าง — ภาพจริงอัปเดตอัตโนมัติ
                              </>
                            ) : (
                              <>
                                <CalendarClock className="h-3 w-3" />
                                แผนรอพัฒนา • ปล่อย {app.releaseDateTh}
                              </>
                            )}
                          </span>
                          <span className="font-display rounded-md bg-white/90 px-2 py-0.5 text-[11px] font-bold text-slate-700 ring-1 ring-slate-200/80">
                            {app.week}
                          </span>
                        </div>

                        {/* Blueprint UI wireframe preview */}
                        <div className="my-auto rounded-xl border border-dashed border-slate-300/80 bg-white/75 p-2.5 backdrop-blur-2xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[11px] font-bold text-slate-700">
                              {app.shortTitle}
                            </span>
                            <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500">
                              {app.category}
                            </span>
                          </div>
                          <div className="mt-2 grid grid-cols-3 gap-1.5">
                            <div
                              className={`h-6 rounded-md ${
                                isInProgress ? 'bg-amber-100/80' : 'bg-sky-100/70'
                              }`}
                            />
                            <div className="h-6 rounded-md bg-slate-100" />
                            <div className="h-6 rounded-md bg-slate-100" />
                          </div>
                        </div>

                        {/* Planned Google Sheets pills */}
                        <div className="flex flex-wrap items-center gap-1">
                          {app.sheets.slice(0, 4).map((sheet) => (
                            <span
                              key={sheet}
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                sheet === 'ตั้งค่า'
                                  ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80'
                                  : 'bg-white/90 text-slate-600 ring-1 ring-slate-200/80'
                              }`}
                            >
                              {sheet === 'ตั้งค่า' ? '⚙️ ตั้งค่า' : sheet}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </button>

                <div className="flex flex-1 flex-col p-5">
                  {/* Top Metadata Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-bold tracking-tight text-white">
                        {app.week} • {app.id}
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {app.releaseDateTh}
                      </span>
                    </div>

                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                      {meta.label}
                    </span>
                  </div>

                  {/* Category & QA Status Badge */}
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-blue-50/90 px-2 py-0.5 text-[11px] font-semibold text-blue-700">
                      <Tag className="h-3 w-3" />
                      {app.category}
                    </span>

                    {app.qa && (
                      app.qa.codeQaStatus === 'passed' &&
                      app.qa.boundScriptInstalled &&
                      app.qa.driveSharedPublicly ? (
                        <button
                          type="button"
                          onClick={() => onSelectApp(app)}
                          title="คลิกดูรายงาน QA 6 ด่านฉบับเต็ม"
                          className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-100 cursor-pointer"
                        >
                          <span>
                            ✅ ผ่าน QA {app.qa.gatesPassed}/{app.qa.gatesTotal} • พร้อม Deploy 100%
                          </span>
                        </button>
                      ) : app.qa.codeQaStatus === 'passed' ? (
                        <button
                          type="button"
                          onClick={() => onSelectApp(app)}
                          title="ผ่านการตรวจโค้ดและ Browser E2E ครบแล้ว — คลิกดูรายละเอียดด่านที่ 6"
                          className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-gradient-to-r from-teal-50 to-amber-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 transition-colors hover:border-teal-300 cursor-pointer"
                        >
                          <span>
                            🧪 ผ่าน QA โค้ด &amp; E2E {app.qa.codeGatesPassed ?? app.qa.gatesPassed}/
                            {app.qa.codeGatesTotal ?? 5} • รอติดสคริปต์ใน Drive
                          </span>
                        </button>
                      ) : app.qa.codeQaStatus === 'failed' ? (
                        <button
                          type="button"
                          onClick={() => onSelectApp(app)}
                          title="คลิกดูรายละเอียดด่าน QA ที่ต้องแก้ไข"
                          className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 transition-colors hover:bg-rose-100 cursor-pointer"
                        >
                          <span>⚠️ ไม่ผ่าน QA</span>
                        </button>
                      ) : null
                    )}
                  </div>

                  {/* Title & Description */}
                  <h3 className="font-display mt-2.5 text-base font-bold leading-snug text-slate-900 transition-colors group-hover:text-blue-700 sm:text-lg">
                    <button
                      type="button"
                      onClick={() => onSelectApp(app)}
                      className="text-left cursor-pointer"
                    >
                      {app.title}
                    </button>
                  </h3>

                  <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-slate-600">
                    {app.description}
                  </p>

                  {/* Key Feature Preview (Top 2) */}
                  {app.features.length > 0 && (
                    <ul className="mt-3.5 space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
                      {app.features.slice(0, 2).map((feat, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
                          <span className="line-clamp-1">{feat}</span>
                        </li>
                      ))}
                      {app.features.length > 2 && (
                        <li className="pl-3.5 text-[11px] font-medium text-blue-600">
                          + อีก {app.features.length - 2} ความสามารถเด่น
                        </li>
                      )}
                    </ul>
                  )}

                  {/* Included Google Sheets Pills */}
                  <div className="mt-4">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      ชีตที่สร้างอัตโนมัติ ({app.sheets.length} ชีต)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {app.sheets.map((sheet) => {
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

                  {/* Progress indicator for in_progress */}
                  {app.status === 'in_progress' && (
                    <div className="mt-4">
                      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-amber-700">
                        <span>ความคืบหน้าการพัฒนา</span>
                        <span>{app.progress}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-100">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{ width: `${app.progress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Action Footer */}
                  <div className="mt-auto pt-5">
                    <div className="flex flex-col gap-2 border-t border-slate-100 pt-4">
                      {app.copyUrl ? (
                        <a
                          href={app.copyUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-all hover:bg-emerald-700"
                        >
                          <Copy className="h-4 w-4" />
                          <span>ทำสำเนา Google Sheet</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          title={
                            app.status === 'completed'
                              ? 'สร้างโค้ดเสร็จแล้ว — รอซิงค์ลิงก์ /copy จาก Google Drive'
                              : `กำหนดเผยแพร่ ${app.releaseDateTh}`
                          }
                          className="inline-flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-400 ring-1 ring-slate-200/80"
                        >
                          <Copy className="h-4 w-4" />
                          <span>
                            {app.status === 'completed'
                              ? 'รอเชื่อมลิงก์สำเนา Sheet'
                              : 'รอเผยแพร่'}
                          </span>
                        </button>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        {app.demoUrl && (
                          <a
                            href={app.demoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>ทดลองเว็บ</span>
                          </a>
                        )}

                        {app.driveFolderUrl && (
                          <a
                            href={app.driveFolderUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                            <span>Drive</span>
                          </a>
                        )}

                        <button
                          type="button"
                          onClick={() => onSelectApp(app)}
                          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/60 px-3 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100/80 cursor-pointer"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          <span>{app.demoUrl ? 'คู่มือ' : 'รายละเอียด / คู่มือ'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
