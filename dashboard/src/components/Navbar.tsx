import { useState } from 'react';
import {
  CalendarDays,
  FolderOpen,
  GraduationCap,
  LayoutDashboard,
  LayoutGrid,
  Layers,
  Lightbulb,
  Menu,
  RefreshCw,
  Shield,
  X,
} from 'lucide-react';
import type { DashboardSection, ProjectInfo } from '../types/catalog';

interface NavbarProps {
  project: ProjectInfo;
  activeSection: DashboardSection;
  onNavigate: (section: DashboardSection) => void;
  onOpenSyncModal: () => void;
  onOpenAdmin: () => void;
  isLiveSynced: boolean;
  isRefreshing: boolean;
  hasLocalOverrides?: boolean;
}

const NAV_ITEMS: { id: DashboardSection; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'ภาพรวม', icon: LayoutDashboard },
  { id: 'calendar', label: 'ปฏิทิน', icon: CalendarDays },
  { id: 'catalog', label: 'คลังแอพ', icon: LayoutGrid },
  { id: 'ideas', label: 'ห้องไอเดีย', icon: Lightbulb },
  { id: 'architecture', label: 'อัตโนมัติ', icon: Layers },
];

export function Navbar({
  project,
  activeSection,
  onNavigate,
  onOpenSyncModal,
  onOpenAdmin,
  isLiveSynced,
  isRefreshing,
  hasLocalOverrides = false,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (section: DashboardSection) => {
    setMobileMenuOpen(false);
    onNavigate(section);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          {/* Brand */}
          <button
            type="button"
            onClick={() => handleNavClick('overview')}
            className="flex shrink-0 items-center gap-2.5 text-left group focus:outline-none cursor-pointer"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1E3A8A] to-[#2563EB] text-white shadow-sm shadow-blue-900/20 transition-transform group-hover:scale-105">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display whitespace-nowrap text-lg font-extrabold tracking-tight text-[#1E3A8A] sm:text-xl">
                  {project.name}
                </span>
                {project.tagline && (
                  <span className="hidden whitespace-nowrap text-xs font-semibold text-slate-500 2xl:inline">
                    • {project.tagline}
                  </span>
                )}
              </div>
              <div className="hidden items-center gap-1.5 text-[11px] font-medium text-blue-700 sm:flex">
                <span className="inline-flex items-center whitespace-nowrap rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-blue-700 ring-1 ring-blue-200/80">
                  {project.cadence} • แจกฟรี
                </span>
              </div>
            </div>
          </button>

          {/* Desktop Navigation */}
          <nav aria-label="เมนูหลัก" className="hidden items-center gap-0.5 lg:flex">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors cursor-pointer xl:px-3 ${
                    isActive
                      ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200/80'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Action Buttons */}
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenSyncModal}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-2 text-xs font-semibold transition-all cursor-pointer sm:text-[13px] ${
                isLiveSynced
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  : 'border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:bg-blue-50/50 hover:text-blue-700'
              }`}
              title="เชื่อมต่อหรือตั้งค่าซิงค์ข้อมูลสดจาก Master Google Sheet"
            >
              <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">ซิงค์</span>
              <span
                className={`h-2 w-2 rounded-full ${
                  isLiveSynced ? 'bg-emerald-500 animate-pulse' : 'bg-slate-300'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-indigo-200 bg-indigo-50/80 px-2.5 py-2 text-xs font-semibold text-indigo-800 transition-all hover:border-indigo-300 hover:bg-indigo-100 cursor-pointer sm:text-[13px]"
              title="เปิดหน้า KruHub Admin Console สำหรับผู้ดูแลระบบ"
            >
              <Shield className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
              <span className="hidden sm:inline">ดูแลระบบ</span>
              {hasLocalOverrides && (
                <span
                  className="h-2 w-2 rounded-full bg-amber-500"
                  title="มีข้อมูลแก้ไขในเครื่อง"
                />
              )}
            </button>

            {project.driveRootUrl && (
              <a
                href={project.driveRootUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1E3A8A] px-3 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-[#1D4ED8] hover:shadow sm:text-[13px]"
                title="เปิดโฟลเดอร์ Google Drive กลาง"
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                <span>Drive</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-label="เปิดเมนูนำทาง"
              className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-100 lg:hidden cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Tablet/Mobile compact nav bar */}
        {mobileMenuOpen && (
          <div className="border-t border-slate-100 py-3 lg:hidden">
            <div className="mb-2 sm:hidden">
              <span className="inline-flex items-center rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700 ring-1 ring-blue-200/70">
                {project.cadence} • แจกฟรี
              </span>
            </div>
            <nav className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-blue-50 text-blue-700 ring-1 ring-blue-200/80'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenAdmin();
                }}
                className="flex items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2.5 text-left text-sm font-semibold text-indigo-800 ring-1 ring-indigo-200/80 hover:bg-indigo-100 cursor-pointer"
              >
                <Shield className="h-4 w-4 shrink-0 text-indigo-600" />
                <span>ดูแลระบบ (Admin Console)</span>
              </button>
            </nav>
          </div>
        )}
      </div>
    </header>
  );
}
