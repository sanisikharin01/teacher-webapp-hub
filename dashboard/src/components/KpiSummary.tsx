import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Clock,
  Copy,
  FileSpreadsheet,
  Hammer,
  Info,
  Layers3,
  Sparkles,
} from 'lucide-react';
import type { WebAppItem } from '../types/catalog';
import { STATUS_META } from '../utils/catalogHelpers';

interface KpiSummaryProps {
  apps: WebAppItem[];
  totalMonths: number;
  onSelectApp: (app: WebAppItem) => void;
}

export function KpiSummary({ apps, totalMonths, onSelectApp }: KpiSummaryProps) {
  const total = apps.length;
  const completedList = apps.filter((a) => a.status === 'completed');
  const inProgressList = apps.filter((a) => a.status === 'in_progress');
  const plannedList = apps.filter((a) => a.status === 'planned');

  const completedCount = completedList.length;
  const inProgressCount = inProgressList.length;
  const plannedCount = plannedList.length;

  const completedPct = total > 0 ? Math.round((completedCount / total) * 100) : 0;
  const weightedProgress =
    total > 0
      ? Math.round(apps.reduce((sum, app) => sum + (app.progress || 0), 0) / total)
      : 0;

  // Latest completed app (last by releaseDate)
  const latestCompleted =
    [...completedList].sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))[0] ?? null;

  // Current in-progress app (earliest releaseDate among in_progress, fallback to first planned)
  const currentInProgress =
    [...inProgressList].sort((a, b) => a.releaseDate.localeCompare(b.releaseDate))[0] ??
    [...plannedList].sort((a, b) => a.releaseDate.localeCompare(b.releaseDate))[0] ??
    null;

  return (
    <section aria-label="สรุปภาพรวมโครงการ" className="relative z-10 mx-auto -mt-8 max-w-7xl px-4 sm:px-6 lg:px-8">
      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* KPI 1: Total */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                จำนวนทั้งหมดตามแผน
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-3xl font-bold text-slate-900">{total}</span>
                <span className="text-sm font-medium text-slate-500">เว็บแอพ</span>
              </div>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 ring-1 ring-blue-100">
              <Layers3 className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            ครอบคลุมแผนการพัฒนา {totalMonths} เดือน (สัปดาห์ละ 1 เว็บแอพ)
          </p>
        </div>

        {/* KPI 2: Completed */}
        <div className="rounded-2xl border border-emerald-200/80 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                สร้างเสร็จแล้ว (พร้อมแจกครู)
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-3xl font-bold text-emerald-600">
                  {completedCount}
                </span>
                <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
                  {completedPct}%
                </span>
              </div>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            ผ่านโครงสร้างมาตรฐานชีตตั้งค่า พร้อมคัดลอกใช้งาน
          </p>
        </div>

        {/* KPI 3: In Progress */}
        <div className="rounded-2xl border border-amber-200/80 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                กำลังพัฒนา
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-3xl font-bold text-amber-600">
                  {inProgressCount}
                </span>
                <span className="text-sm font-medium text-slate-500">เว็บแอพ</span>
              </div>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600 ring-1 ring-amber-100">
              <Hammer className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            อยู่ระหว่างพัฒนา Apps Script และทดสอบระบบอัตโนมัติ
          </p>
        </div>

        {/* KPI 4: Planned */}
        <div className="rounded-2xl border border-sky-200/80 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-sky-700">
                แผนรอพัฒนา
              </p>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-display text-3xl font-bold text-sky-600">
                  {plannedCount}
                </span>
                <span className="text-sm font-medium text-slate-500">เว็บแอพ</span>
              </div>
            </div>
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-100">
              <CalendarClock className="h-5 w-5" />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            กำหนดสเปกชีตและวันปล่อยรายสัปดาห์เรียบร้อยแล้ว
          </p>
        </div>
      </div>

      {/* Overall Completion Progress Bar */}
      <div className="mt-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              ความคืบหน้าการพัฒนาคลังเว็บแอพโดยรวม
            </h2>
            <p className="text-xs text-slate-500">
              เสร็จสมบูรณ์ {completedCount}/{total} ระบบ ({completedPct}%) • ความคืบหน้าเฉลี่ยรวมงานกำลังพัฒนา{' '}
              <span className="font-semibold text-blue-700">{weightedProgress}%</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              เสร็จแล้ว ({completedCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              กำลังสร้าง ({inProgressCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-200" />
              รอพัฒนา ({plannedCount})
            </span>
          </div>
        </div>

        <div className="mt-3.5 h-3.5 w-full overflow-hidden rounded-full bg-slate-100 p-0.5 ring-1 ring-slate-200/70">
          <div className="flex h-full w-full overflow-hidden rounded-full">
            <div
              className="h-full bg-emerald-500 transition-all duration-500"
              style={{ width: `${total > 0 ? (completedCount / total) * 100 : 0}%` }}
              title={`สร้างเสร็จแล้ว ${completedCount} แอพ`}
            />
            <div
              className="h-full bg-amber-400 transition-all duration-500"
              style={{
                width: `${
                  total > 0
                    ? (inProgressList.reduce((acc, a) => acc + a.progress / 100, 0) / total) * 100
                    : 0
                }%`,
              }}
              title={`กำลังพัฒนา ${inProgressCount} แอพ`}
            />
          </div>
        </div>
      </div>

      {/* Weekly Spotlight Cards */}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Latest Completed Spotlight */}
        {latestCompleted && (
          <div className="relative overflow-hidden rounded-2xl border border-emerald-200/90 bg-gradient-to-br from-emerald-50/80 via-white to-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white shadow-xs">
                <Sparkles className="h-3.5 w-3.5" />
                เว็บแอพล่าสุดพร้อมแจกครู
              </span>
              <span className="text-xs font-semibold text-emerald-700">
                {latestCompleted.week} • ปล่อยเมื่อ {latestCompleted.releaseDateTh}
              </span>
            </div>

            <h3 className="font-display mt-3 text-lg font-bold text-slate-900 sm:text-xl">
              {latestCompleted.title}
            </h3>
            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-600">
              {latestCompleted.description}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              {latestCompleted.sheets.map((sheet) => (
                <span
                  key={sheet}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${
                    sheet === 'ตั้งค่า'
                      ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                      : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  <FileSpreadsheet className="h-3 w-3" />
                  {sheet === 'ตั้งค่า' ? '⚙️ ตั้งค่า' : sheet}
                </span>
              ))}
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              {latestCompleted.copyUrl ? (
                <a
                  href={latestCompleted.copyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-emerald-700"
                >
                  <Copy className="h-4 w-4" />
                  <span>ทำสำเนา Google Sheet</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  title="ยังไม่ได้เชื่อมลิงก์ /copy จาก Google Drive — กดดูรายละเอียดเพื่อดูคู่มือติดตั้ง"
                  className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-400 ring-1 ring-slate-200"
                >
                  <Copy className="h-4 w-4" />
                  <span>ทำสำเนา Google Sheet (รอเชื่อมลิงก์)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onSelectApp(latestCompleted)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-4 py-2.5 text-sm font-semibold text-emerald-700 transition-colors hover:bg-emerald-50 cursor-pointer"
              >
                <Info className="h-4 w-4" />
                <span>ดูรายละเอียดและคู่มือ</span>
              </button>
            </div>
          </div>
        )}

        {/* Current In-Progress Spotlight */}
        {currentInProgress && (
          <div className="relative overflow-hidden rounded-2xl border border-amber-200/90 bg-gradient-to-br from-amber-50/80 via-white to-white p-6 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-1 text-xs font-semibold text-white shadow-xs">
                <Clock className="h-3.5 w-3.5" />
                {currentInProgress.status === 'in_progress'
                  ? 'กำลังพัฒนาประจำสัปดาห์ถัดไป'
                  : 'คิวพัฒนาถัดไปตามแผน'}
              </span>
              <span className="text-xs font-semibold text-amber-800">
                {currentInProgress.week} • กำหนดปล่อย {currentInProgress.releaseDateTh}
              </span>
            </div>

            <h3 className="font-display mt-3 text-lg font-bold text-slate-900 sm:text-xl">
              {currentInProgress.title}
            </h3>
            <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-600">
              {currentInProgress.description}
            </p>

            {/* Progress bar for current in progress */}
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between text-xs font-semibold">
                <span className="text-slate-600">
                  สถานะ: {STATUS_META[currentInProgress.status].label}
                </span>
                <span className="text-amber-700">{currentInProgress.progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-amber-100">
                <div
                  className="h-full rounded-full bg-amber-500 transition-all duration-500"
                  style={{ width: `${Math.max(currentInProgress.progress, 6)}%` }}
                />
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                ทีมพัฒนา: {currentInProgress.assignedAgent}
              </span>

              <button
                type="button"
                onClick={() => onSelectApp(currentInProgress)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-amber-600 cursor-pointer"
              >
                <span>ดูสเปกและโครงสร้างชีต</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
