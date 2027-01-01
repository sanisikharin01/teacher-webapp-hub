import { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  FolderOpen,
  Info,
  Sparkles,
} from 'lucide-react';
import type { MonthPlan, ProjectInfo, WebAppItem } from '../types/catalog';
import {
  STATUS_META,
  THAI_WEEKDAYS,
  buildMonthCalendarGrid,
} from '../utils/catalogHelpers';

interface MonthlyCalendarProps {
  months: MonthPlan[];
  apps: WebAppItem[];
  project?: ProjectInfo;
  onSelectApp: (app: WebAppItem) => void;
}

function getReleaseDayMeta(app: WebAppItem, dayOfWeek?: number): {
  label: string;
  isThursday: boolean;
  isSpecialTuesday: boolean;
  dotClass: string;
  pillClass: string;
} {
  const isSpecialTue =
    app.releaseDay?.includes('อังคาร') ||
    app.week.toUpperCase().endsWith('S') ||
    dayOfWeek === 2;
  if (isSpecialTue) {
    return {
      label: app.releaseDay ? `${app.releaseDay} (คิวพิเศษ)` : 'อังคาร (คิวพิเศษ)',
      isThursday: false,
      isSpecialTuesday: true,
      dotClass: 'bg-amber-500',
      pillClass: 'bg-amber-50 text-amber-800 ring-1 ring-amber-300/80',
    };
  }
  const isThu =
    app.releaseDay?.includes('พฤหัส') ||
    app.week.toUpperCase().endsWith('B') ||
    dayOfWeek === 4;
  if (isThu) {
    return {
      label: app.releaseDay || 'พฤหัสบดี',
      isThursday: true,
      isSpecialTuesday: false,
      dotClass: 'bg-violet-500',
      pillClass: 'bg-violet-50 text-violet-700 ring-1 ring-violet-200/80',
    };
  }
  return {
    label: app.releaseDay || 'จันทร์',
    isThursday: false,
    isSpecialTuesday: false,
    dotClass: 'bg-indigo-600',
    pillClass: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80',
  };
}

export function MonthlyCalendar({
  months,
  apps,
  project,
  onSelectApp,
}: MonthlyCalendarProps) {
  const [selectedMonthIdx, setSelectedMonthIdx] = useState(0);
  const appsPerWeek = project?.appsPerWeek || 2;
  const releaseDaysText =
    project?.releaseDays && project.releaseDays.length > 0
      ? project.releaseDays.join(' & ')
      : 'จันทร์ & พฤหัสบดี';

  const safeIdx = Math.min(selectedMonthIdx, Math.max(months.length - 1, 0));
  const currentMonth = months[safeIdx];

  const monthApps = useMemo(() => {
    if (!currentMonth) return [];
    return apps
      .filter((app) => app.month === currentMonth.id)
      .sort((a, b) => a.releaseDate.localeCompare(b.releaseDate));
  }, [apps, currentMonth]);

  const calendarCells = useMemo(() => {
    if (!currentMonth) return [];
    return buildMonthCalendarGrid(
      currentMonth.yearCE,
      currentMonth.monthNumber,
      monthApps,
    );
  }, [currentMonth, monthApps]);

  if (!currentMonth) {
    return null;
  }

  const handlePrev = () => {
    setSelectedMonthIdx((prev) => (prev > 0 ? prev - 1 : months.length - 1));
  };

  const handleNext = () => {
    setSelectedMonthIdx((prev) => (prev < months.length - 1 ? prev + 1 : 0));
  };

  const completedInMonth = monthApps.filter((a) => a.status === 'completed').length;

  return (
    <section
      id="section-calendar"
      aria-label="ปฏิทินแผนการพัฒนาเว็บแอพรายเดือน"
      className="mx-auto max-w-7xl px-4 pt-12 sm:px-6 lg:px-8"
    >
      {/* Section Header */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 ring-1 ring-blue-200/80">
            <CalendarDays className="h-3.5 w-3.5" />
            ตารางปล่อยเว็บแอพสัปดาห์ละ {appsPerWeek} แอพ (ทุกวัน{releaseDaysText})
          </div>
          <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            ปฏิทินแผนการพัฒนาเว็บแอพรายเดือน
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            ธีมประจำเดือน{currentMonth.label}:{' '}
            <span className="font-medium text-slate-800">{currentMonth.theme}</span>
          </p>
        </div>

        {/* Month Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
            <button
              type="button"
              onClick={handlePrev}
              aria-label="เดือนก่อนหน้า"
              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-1 px-1">
              {months.map((m, idx) => {
                const isSelected = idx === safeIdx;
                const count = apps.filter((a) => a.month === m.id).length;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMonthIdx(idx)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer sm:text-sm ${
                      isSelected
                        ? 'bg-[#1E3A8A] text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span>{m.shortLabel}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                        isSelected
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleNext}
              aria-label="เดือนถัดไป"
              className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {currentMonth.driveFolderUrl && (
            <a
              href={currentMonth.driveFolderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
            >
              <FolderOpen className="h-4 w-4" />
              <span>โฟลเดอร์เดือนนี้</span>
            </a>
          )}
        </div>
      </div>

      {/* Main Calendar Card + Side/Bottom Timeline */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Calendar Grid (8 cols on desktop) */}
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm lg:col-span-8">
          {/* Calendar Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-slate-50/70 px-5 py-3.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-lg font-bold text-slate-900">
                {currentMonth.label}
              </h3>
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200/70">
                ค.ศ. {currentMonth.yearCE}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200/80">
                เดือนนี้ {monthApps.length} แอพ (สัปดาห์ละ {appsPerWeek} แอพ • {releaseDaysText})
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
                จันทร์
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                อังคาร (พิเศษ)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-violet-500" />
                พฤหัสบดี
              </span>
              <span className="hidden text-slate-300 sm:inline">|</span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                เสร็จแล้ว
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                กำลังสร้าง
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
                รอพัฒนา
              </span>
            </div>
          </div>

          {/* 7-Column Weekday Headers */}
          <div className="grid grid-cols-7 border-b border-slate-200/80 bg-white text-center text-xs font-bold">
            {THAI_WEEKDAYS.map((day, idx) => (
              <div
                key={day}
                className={`py-2.5 ${
                  idx === 0
                    ? 'text-rose-600'
                    : idx === 6
                      ? 'text-indigo-600'
                      : 'text-slate-600'
                }`}
              >
                {day}
              </div>
            ))}
          </div>

          {/* Calendar Day Cells */}
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {calendarCells.map((cell, idx) => {
              const hasApps = cell.apps.length > 0;
              const isSpecialTueCell =
                hasApps &&
                (cell.dayOfWeek === 2 ||
                  cell.apps.some((a) => a.week.toUpperCase().endsWith('S')));
              return (
                <div
                  key={cell.dateKey ?? `empty-${idx}`}
                  className={`min-h-[82px] p-1.5 transition-colors sm:min-h-[104px] sm:p-2 ${
                    cell.dayNumber === null
                      ? 'bg-slate-50/70'
                      : isSpecialTueCell
                        ? 'bg-amber-50/45'
                        : hasApps
                          ? 'bg-blue-50/35'
                          : cell.isWeekend
                            ? 'bg-slate-50/40'
                            : 'bg-white'
                  }`}
                >
                  {cell.dayNumber !== null && (
                    <div className="flex flex-col h-full">
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                            hasApps
                              ? isSpecialTueCell
                                ? 'bg-amber-500 text-white shadow-xs'
                                : cell.dayOfWeek === 4
                                  ? 'bg-violet-600 text-white shadow-xs'
                                  : 'bg-[#1E3A8A] text-white shadow-xs'
                              : cell.dayOfWeek === 0
                                ? 'text-rose-500'
                                : cell.dayOfWeek === 6
                                  ? 'text-indigo-500'
                                  : 'text-slate-700'
                          }`}
                        >
                          {cell.dayNumber}
                        </span>
                        {hasApps && (
                          <span
                            className={`hidden items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold sm:inline-flex ${
                              isSpecialTueCell
                                ? 'bg-amber-100 text-amber-800'
                                : cell.dayOfWeek === 4
                                  ? 'bg-violet-100 text-violet-800'
                                  : 'bg-indigo-100 text-indigo-800'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                isSpecialTueCell
                                  ? 'bg-amber-500'
                                  : cell.dayOfWeek === 4
                                    ? 'bg-violet-500'
                                    : 'bg-indigo-600'
                              }`}
                            />
                            {isSpecialTueCell
                              ? 'อังคาร ★'
                              : cell.dayOfWeek === 4
                                ? 'พฤหัสฯ'
                                : 'จันทร์'}
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 flex flex-col gap-1">
                        {cell.apps.map((app) => {
                          const meta = STATUS_META[app.status];
                          const dayMeta = getReleaseDayMeta(app, cell.dayOfWeek);
                          return (
                            <button
                              key={app.id}
                              type="button"
                              onClick={() => onSelectApp(app)}
                              title={`${app.week} (${dayMeta.label}): ${app.title} (${meta.label})`}
                              className={`group w-full rounded-lg border px-1.5 py-1 text-left transition-all cursor-pointer ${meta.eventBgClass}`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <div className="flex items-center gap-1">
                                  <span
                                    className={`h-2 w-2 shrink-0 rounded-full ${meta.dotClass}`}
                                  />
                                  <span className="text-[10px] font-bold tracking-tight">
                                    {app.week}
                                  </span>
                                </div>
                                <span
                                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${dayMeta.dotClass}`}
                                  title={`รอบวัน${dayMeta.label}`}
                                />
                              </div>
                              <p className="mt-0.5 hidden truncate text-[11px] font-semibold leading-snug sm:block">
                                {app.shortTitle}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Weekly Timeline List for the Selected Month (4 cols on desktop) */}
        <div className="flex flex-col rounded-2xl border border-slate-200/90 bg-white shadow-sm lg:col-span-4">
          <div className="border-b border-slate-200/80 bg-slate-50/70 px-5 py-3.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900">
                ไทม์ไลน์รายสัปดาห์ ({currentMonth.shortLabel})
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200">
                <Sparkles className="h-3 w-3 text-emerald-500" />
                เสร็จ {completedInMonth}/{monthApps.length}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              คลิกแต่ละสัปดาห์เพื่อดูรายละเอียดโครงสร้างชีตและวิธีติดตั้ง
            </p>
          </div>

          <div className="flex-1 divide-y divide-slate-100 p-4 lg:max-h-[640px] lg:overflow-y-auto">
            {monthApps.map((app) => {
              const meta = STATUS_META[app.status];
              const dayMeta = getReleaseDayMeta(app);
              return (
                <div
                  key={app.id}
                  className="group py-3.5 first:pt-0 last:pb-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                        {app.week}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${dayMeta.pillClass}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${dayMeta.dotClass}`} />
                        {dayMeta.label}
                      </span>
                      <span className="text-xs font-medium text-slate-500">
                        {app.releaseDateTh}
                      </span>
                    </div>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                      {meta.shortLabel}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectApp(app)}
                    className="mt-2 block w-full text-left cursor-pointer"
                  >
                    <h4 className="font-display text-sm font-bold text-slate-900 transition-colors group-hover:text-blue-700">
                      {app.title}
                    </h4>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500">
                      {app.description}
                    </p>
                  </button>

                  {app.status === 'in_progress' && (
                    <div className="mt-2">
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-100">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{ width: `${app.progress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectApp(app)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                    >
                      <Info className="h-3.5 w-3.5" />
                      <span>ดูรายละเอียด</span>
                    </button>

                    {app.copyUrl ? (
                      <a
                        href={app.copyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-emerald-700"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>ทำสำเนา Sheet</span>
                        <ExternalLink className="h-3 w-3 opacity-80" />
                      </a>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-medium text-slate-400">
                        {app.status === 'completed' ? 'รอเชื่อมลิงก์ /copy' : 'รอเผยแพร่'}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
