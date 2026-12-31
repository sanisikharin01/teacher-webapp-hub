import { useEffect } from 'react';
import {
  Bot,
  Calendar,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FolderCode,
  FolderOpen,
  KeyRound,
  ListChecks,
  Tag,
  X,
} from 'lucide-react';
import type { ProjectInfo, WebAppItem } from '../types/catalog';
import { STATUS_META } from '../utils/catalogHelpers';

interface AppDetailModalProps {
  app: WebAppItem | null;
  project: ProjectInfo;
  onClose: () => void;
}

export function AppDetailModal({ app, project, onClose }: AppDetailModalProps) {
  useEffect(() => {
    if (!app) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [app, onClose]);

  if (!app) return null;

  const meta = STATUS_META[app.status];
  const driveUrl = app.driveFolderUrl || project.driveRootUrl;
  const isSpecificDriveFolder = Boolean(app.driveFolderUrl);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-app-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-6"
      onClick={onClose}
    >
      <div
        className="animate-modal-in flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative border-b border-slate-200 bg-gradient-to-r from-[#1E3A8A] to-[#2563EB] px-6 py-5 text-white">
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="absolute top-4 right-4 rounded-lg bg-white/15 p-2 text-white transition-colors hover:bg-white/25 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="flex flex-wrap items-center gap-2 pr-10">
            <span className="inline-flex items-center rounded-md bg-white/20 px-2.5 py-0.5 text-xs font-bold text-white backdrop-blur-xs">
              {app.week} • {app.id}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
              {meta.label} ({app.progress}%)
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium text-blue-50">
              <Calendar className="h-3 w-3" />
              {app.releaseDateTh}
            </span>
          </div>

          <h2
            id="modal-app-title"
            className="font-display mt-3 pr-8 text-xl font-bold leading-snug text-white sm:text-2xl"
          >
            {app.title}
          </h2>

          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-blue-100">
            <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5">
              <Tag className="h-3 w-3" />
              {app.category}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5">
              <Bot className="h-3 w-3" />
              SubAgent: {app.assignedAgent}
            </span>
            <span className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 font-mono text-[11px]">
              <FolderCode className="h-3 w-3" />
              {app.localPath}
            </span>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6">
          {/* Description */}
          <div>
            <h3 className="font-display text-sm font-bold uppercase tracking-wide text-slate-500">
              ภาพรวมความสามารถของเว็บแอพ
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-700">
              {app.description}
            </p>
          </div>

          {/* Features */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-4">
            <h3 className="font-display flex items-center gap-2 text-sm font-bold text-slate-900">
              <ListChecks className="h-4 w-4 text-emerald-600" />
              ฟีเจอร์เด่นสำหรับคุณครู ({app.features.length} รายการ)
            </h3>
            <ul className="mt-3 space-y-2">
              {app.features.map((feature, index) => (
                <li
                  key={index}
                  className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Auto-created Sheets & Custom Settings Keys */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200/80 bg-white p-4">
              <h3 className="font-display flex items-center gap-2 text-sm font-bold text-slate-900">
                <FileSpreadsheet className="h-4 w-4 text-blue-600" />
                โครงสร้างชีตที่สร้างอัตโนมัติ
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                ระบบจะสร้างชีตและหัวตารางให้ครบอัตโนมัติเมื่อเปิดใช้งานครั้งแรก
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {app.sheets.map((sheet) => {
                  const isSettings = sheet === 'ตั้งค่า';
                  return (
                    <span
                      key={sheet}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold ${
                        isSettings
                          ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isSettings ? '⚙️ ตั้งค่า (มาตรฐานกลาง)' : sheet}
                    </span>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200/80 bg-white p-4">
              <h3 className="font-display flex items-center gap-2 text-sm font-bold text-slate-900">
                <KeyRound className="h-4 w-4 text-indigo-600" />
                คีย์ตั้งค่าเฉพาะของแอพนี้ (ในชีต "ตั้งค่า")
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                เพิ่มเติมจาก 9 คีย์มาตรฐาน (ชื่อโรงเรียน, โลโก้, สีธีม ฯลฯ)
              </p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {app.customSettingsKeys.map((keyName) => (
                  <code
                    key={keyName}
                    className="rounded-md bg-slate-900 px-2 py-1 font-mono text-[11px] font-medium text-sky-300"
                  >
                    {keyName}
                  </code>
                ))}
              </div>
            </div>
          </div>

          {/* 3-Step Teacher Setup Guide */}
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/40 p-5">
            <h3 className="font-display text-base font-bold text-slate-900">
              คู่มือติดตั้งและนำไปใช้งานสำหรับคุณครู (3 ขั้นตอนง่าย ๆ)
            </h3>
            <p className="mt-0.5 text-xs text-slate-600">
              ไม่ต้องเขียนโค้ด ไม่ต้องเช่าเซิร์ฟเวอร์ ข้อมูลทั้งหมดอยู่ใน Google Drive ของคุณครูเอง 100%
            </p>
            <ol className="mt-4 space-y-3">
              {app.setupSteps.map((step, index) => (
                <li
                  key={index}
                  className="flex items-start gap-3 rounded-xl bg-white p-3.5 shadow-2xs ring-1 ring-blue-100"
                >
                  <span className="font-display flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1E3A8A] text-xs font-bold text-white">
                    {index + 1}
                  </span>
                  <p className="text-sm leading-relaxed text-slate-700">{step}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex flex-wrap items-center gap-2.5">
            {app.copyUrl ? (
              <a
                href={app.copyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
              >
                <Copy className="h-4 w-4" />
                <span>ทำสำเนา Google Sheet</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex cursor-not-allowed items-center gap-2 rounded-xl bg-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-500"
              >
                <Copy className="h-4 w-4" />
                <span>
                  {app.status === 'completed'
                    ? 'รอเชื่อมลิงก์ /copy จาก Drive'
                    : 'รอเผยแพร่ลิงก์สำเนา'}
                </span>
              </button>
            )}

            {driveUrl && (
              <a
                href={driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700"
              >
                <FolderOpen className="h-4 w-4" />
                <span>
                  {isSpecificDriveFolder
                    ? 'เปิดโฟลเดอร์ Google Drive'
                    : 'เปิดโฟลเดอร์ Drive กลาง'}
                </span>
              </a>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
}
