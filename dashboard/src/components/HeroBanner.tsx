import {
  ArrowDown,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Database,
  Sparkles,
} from 'lucide-react';
import type { DashboardSection, ProjectInfo } from '../types/catalog';
import { formatThaiDateTime } from '../utils/catalogHelpers';

interface HeroBannerProps {
  project: ProjectInfo;
  totalApps: number;
  completedApps: number;
  totalMonths: number;
  isLiveSynced: boolean;
  onNavigate: (section: DashboardSection) => void;
}

export function HeroBanner({
  project,
  totalApps,
  completedApps,
  totalMonths,
  isLiveSynced,
  onNavigate,
}: HeroBannerProps) {
  return (
    <section
      id="section-overview"
      className="relative overflow-hidden bg-gradient-to-br from-[#1E3A8A] via-[#1D4ED8] to-[#2563EB] text-white"
    >
      <div className="hero-grid-bg absolute inset-0" aria-hidden="true" />
      <div className="relative mx-auto max-w-7xl px-4 pt-10 pb-16 sm:px-6 sm:pt-12 sm:pb-18 lg:px-8 lg:pt-14 lg:pb-20">
        <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold text-blue-50 backdrop-blur-sm ring-1 ring-white/25">
                <Sparkles className="h-3.5 w-3.5 text-amber-300" />
                โครงการพัฒนาเพื่อครูไทย • {project.cadence}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/20 px-3 py-1 text-xs font-semibold text-emerald-100 ring-1 ring-emerald-300/30">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-300" />
                {isLiveSynced ? 'ซิงค์ข้อมูลสดจาก Master Sheet' : 'ข้อมูลล่าสุดพร้อมใช้งาน'}
              </span>
            </div>

            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl lg:text-[2.6rem]">
              {project.name}
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-blue-100 sm:text-base">
              {project.subtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('catalog')}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-semibold text-[#1E3A8A] shadow-md shadow-blue-950/20 transition-all hover:bg-blue-50 hover:shadow-lg cursor-pointer"
              >
                <span>สำรวจคลังเว็บแอพ ({totalApps} ระบบ)</span>
                <ArrowDown className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('calendar')}
                className="inline-flex items-center gap-2 rounded-xl bg-white/12 px-5 py-2.5 text-sm font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm transition-all hover:bg-white/20 cursor-pointer"
              >
                <CalendarDays className="h-4 w-4" />
                <span>เปิดปฏิทินแผนรายเดือน</span>
              </button>
            </div>
          </div>

          {/* Right compact info panel */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:w-[360px] lg:grid-cols-2">
            <div className="rounded-2xl bg-white/12 p-4 ring-1 ring-white/20 backdrop-blur-sm">
              <div className="flex items-center gap-2 text-xs font-medium text-blue-200">
                <Database className="h-4 w-4 text-sky-300" />
                มาตรฐานฐานข้อมูล
              </div>
              <p className="font-display mt-1.5 text-base font-bold text-white">
                สร้างชีตอัตโนมัติ
              </p>
              <p className="mt-0.5 text-xs text-blue-100/90">พร้อมชีต "ตั้งค่า" กลาง</p>
            </div>

            <div className="rounded-2xl bg-white/12 p-4 ring-1 ring-white/20 backdrop-blur-sm">
              <div className="flex items-center gap-2 text-xs font-medium text-blue-200">
                <CalendarDays className="h-4 w-4 text-emerald-300" />
                แผนไตรมาสแรก
              </div>
              <p className="font-display mt-1.5 text-base font-bold text-white">
                {totalMonths} เดือน • {totalApps} แอพ
              </p>
              <p className="mt-0.5 text-xs text-blue-100/90">
                เสร็จแล้ว {completedApps} เว็บแอพ
              </p>
            </div>

            <div className="col-span-2 rounded-2xl bg-slate-950/20 px-4 py-3 ring-1 ring-white/15 backdrop-blur-sm sm:col-span-1 lg:col-span-2">
              <div className="flex items-center gap-2 text-xs text-blue-200">
                <Clock3 className="h-3.5 w-3.5 shrink-0 text-blue-300" />
                <span>อัปเดตล่าสุด: {formatThaiDateTime(project.lastUpdated)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
