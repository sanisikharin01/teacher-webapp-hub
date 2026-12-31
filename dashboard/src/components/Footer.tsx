import { Ban, FolderOpen, GraduationCap, Heart, ShieldCheck, UserCheck } from 'lucide-react';
import type { ProjectInfo } from '../types/catalog';

interface FooterProps {
  project: ProjectInfo;
}

export function Footer({ project }: FooterProps) {
  const developerName = project.developer || 'ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ';
  const copyrightText =
    project.copyright ||
    `สงวนลิขสิทธิ์ © ${developerName} — แจกฟรีเพื่อการศึกษา ห้ามนำไปซื้อ-ขาย หรือจำหน่ายเชิงพาณิชย์โดยเด็ดขาด`;

  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col items-center justify-between gap-5 text-center sm:flex-row sm:text-left">
          <div className="flex flex-col items-center gap-3 sm:flex-row">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1E3A8A] to-[#2563EB] text-white shadow-sm">
              <GraduationCap className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
                <p className="font-display text-base font-extrabold text-[#1E3A8A]">
                  {project.name}
                </p>
                {project.tagline && (
                  <span className="text-xs font-semibold text-slate-500">• {project.tagline}</span>
                )}
              </div>
              <p className="mt-0.5 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-slate-700 sm:justify-start">
                <UserCheck className="h-3.5 w-3.5 text-blue-600" />
                <span>
                  ผู้พัฒนาระบบ: <strong className="font-semibold text-slate-900">{developerName}</strong>
                </span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 font-semibold text-rose-700">
              <Ban className="h-3.5 w-3.5 shrink-0" />
              <span>แจกฟรีเพื่อการศึกษา • ห้ามนำไปซื้อ-ขาย</span>
            </span>

            {project.driveRootUrl && (
              <a
                href={project.driveRootUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50/70 px-3 py-1.5 font-semibold text-blue-700 transition-colors hover:bg-blue-100"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                <span>โฟลเดอร์ Google Drive กลาง</span>
              </a>
            )}
          </div>
        </div>

        {/* Dedicated Copyright & Non-Commercial License Bar */}
        <div className="mt-6 flex flex-col items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-amber-50/60 px-4 py-3 text-center text-xs text-slate-700 sm:flex-row sm:text-left">
          <div className="flex items-start gap-2 sm:items-center">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 sm:mt-0" />
            <p className="font-medium leading-relaxed text-slate-800">{copyrightText}</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 text-slate-500">
            สร้างด้วย <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" /> เพื่อการศึกษาไทย
          </span>
        </div>
      </div>
    </footer>
  );
}
