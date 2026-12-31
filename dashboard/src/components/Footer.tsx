import { FolderOpen, GraduationCap, Heart } from 'lucide-react';
import type { ProjectInfo } from '../types/catalog';

interface FooterProps {
  project: ProjectInfo;
}

export function Footer({ project }: FooterProps) {
  return (
    <footer className="border-t border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 py-8 text-center sm:flex-row sm:px-6 sm:text-left lg:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1E3A8A] text-white">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <p className="font-display text-sm font-bold text-slate-900">
              {project.name}
            </p>
            <p className="text-xs text-slate-500">
              {project.cadence} • พัฒนาด้วย Google Sheets + Apps Script มาตรฐานกลางเพื่อครูไทย
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-4 text-xs text-slate-500">
          {project.driveRootUrl && (
            <a
              href={project.driveRootUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>โฟลเดอร์ Google Drive กลาง</span>
            </a>
          )}
          <span className="inline-flex items-center gap-1">
            สร้างด้วย <Heart className="h-3.5 w-3.5 fill-rose-500 text-rose-500" /> เพื่อการศึกษาไทย
          </span>
        </div>
      </div>
    </footer>
  );
}
