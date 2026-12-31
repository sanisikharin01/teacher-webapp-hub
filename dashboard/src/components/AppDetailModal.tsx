import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  FolderCode,
  FolderOpen,
  Images,
  KeyRound,
  ListChecks,
  Maximize2,
  Play,
  ShieldCheck,
  Tag,
  X,
} from 'lucide-react';
import type { PreviewSlide, ProjectInfo, WebAppItem } from '../types/catalog';
import { STATUS_META, formatThaiDateTime } from '../utils/catalogHelpers';

interface AppDetailModalProps {
  app: WebAppItem | null;
  project: ProjectInfo;
  onClose: () => void;
}

export function AppDetailModal({ app, project, onClose }: AppDetailModalProps) {
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const previewSlides: PreviewSlide[] = useMemo(() => {
    if (!app) return [];
    if (app.previewGallery && app.previewGallery.length > 0) {
      return app.previewGallery;
    }
    if (app.previewImage) {
      return [
        {
          url: app.previewImage,
          label: 'หน้าจอหลัก',
          caption: `ภาพตัวอย่างหน้าจอจริงของ ${app.title}`,
        },
      ];
    }
    return [];
  }, [app]);

  // Reset gallery index and close lightbox whenever selected app changes
  useEffect(() => {
    setActiveSlideIndex(0);
    setLightboxOpen(false);
  }, [app?.id]);

  // Body scroll lock & keyboard navigation (Escape, Left/Right arrows)
  useEffect(() => {
    if (!app) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (lightboxOpen) {
          setLightboxOpen(false);
        } else {
          onClose();
        }
        return;
      }

      if (previewSlides.length > 1) {
        if (event.key === 'ArrowLeft') {
          event.preventDefault();
          setActiveSlideIndex((prev) =>
            prev > 0 ? prev - 1 : previewSlides.length - 1,
          );
        } else if (event.key === 'ArrowRight') {
          event.preventDefault();
          setActiveSlideIndex((prev) =>
            prev < previewSlides.length - 1 ? prev + 1 : 0,
          );
        }
      }
    };

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [app, lightboxOpen, onClose, previewSlides.length]);

  if (!app) return null;

  const meta = STATUS_META[app.status];
  const driveUrl = app.driveFolderUrl || project.driveRootUrl;
  const isSpecificDriveFolder = Boolean(app.driveFolderUrl);

  const safeSlideIdx =
    previewSlides.length > 0
      ? Math.min(activeSlideIndex, previewSlides.length - 1)
      : 0;
  const currentSlide = previewSlides[safeSlideIdx] ?? null;

  const goPrevSlide = () => {
    if (previewSlides.length <= 1) return;
    setActiveSlideIndex((prev) =>
      prev > 0 ? prev - 1 : previewSlides.length - 1,
    );
  };

  const goNextSlide = () => {
    if (previewSlides.length <= 1) return;
    setActiveSlideIndex((prev) =>
      prev < previewSlides.length - 1 ? prev + 1 : 0,
    );
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-app-title"
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 backdrop-blur-xs sm:p-6"
        onClick={onClose}
      >
        <div
          className="animate-modal-in flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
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
            {/* Interactive Real Preview Gallery Showcase */}
            {currentSlide && (
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-xs">
                {/* Browser Frame Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5">
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-rose-400" />
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                      <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                    </div>
                    <span className="ml-1 inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <Images className="h-3.5 w-3.5 text-emerald-600" />
                      ภาพตัวอย่างหน้าเว็บจริง ({safeSlideIdx + 1}/{previewSlides.length})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {app.demoUrl && (
                      <a
                        href={app.demoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition-colors hover:bg-blue-700"
                      >
                        <Play className="h-3 w-3 fill-current" />
                        <span>ทดลองใช้งานหน้าเว็บจริง (Demo)</span>
                        <ExternalLink className="h-3 w-3 opacity-80" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>ขยายภาพเต็มจอ</span>
                    </button>
                  </div>
                </div>

                {/* Main Preview Viewport */}
                <div className="group/stage relative aspect-[16/10] w-full overflow-hidden bg-slate-100">
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    aria-label="คลิกเพื่อขยายภาพเต็มจอ"
                    className="block h-full w-full cursor-zoom-in focus:outline-none"
                  >
                    <img
                      src={currentSlide.url}
                      alt={`${app.title} — ${currentSlide.label}`}
                      className="h-full w-full object-cover object-top"
                    />
                  </button>

                  {previewSlides.length > 1 && (
                    <>
                      <button
                        type="button"
                        onClick={goPrevSlide}
                        aria-label="ภาพก่อนหน้า"
                        className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full bg-slate-900/65 p-2 text-white shadow-md backdrop-blur-xs transition-all hover:bg-slate-900/90 cursor-pointer"
                      >
                        <ChevronLeft className="h-5 w-5" />
                      </button>
                      <button
                        type="button"
                        onClick={goNextSlide}
                        aria-label="ภาพถัดไป"
                        className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full bg-slate-900/65 p-2 text-white shadow-md backdrop-blur-xs transition-all hover:bg-slate-900/90 cursor-pointer"
                      >
                        <ChevronRight className="h-5 w-5" />
                      </button>
                    </>
                  )}
                </div>

                {/* Caption Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 font-bold text-blue-700 ring-1 ring-blue-200/80">
                      {currentSlide.label}
                    </span>
                    <span className="text-slate-600">{currentSlide.caption}</span>
                  </div>
                  <span className="hidden text-[11px] text-slate-400 sm:inline">
                    คลิกที่ภาพเพื่อขยายเต็มจอ
                  </span>
                </div>

                {/* Thumbnail & Tab Selector Strip */}
                {previewSlides.length > 1 && (
                  <div className="grid grid-cols-2 gap-2.5 border-t border-slate-200/80 bg-slate-50/90 p-3 sm:grid-cols-4">
                    {previewSlides.map((slide, idx) => {
                      const isActive = idx === safeSlideIdx;
                      return (
                        <button
                          key={slide.url + idx}
                          type="button"
                          onClick={() => setActiveSlideIndex(idx)}
                          className={`group/tab overflow-hidden rounded-xl border bg-white text-left transition-all cursor-pointer ${
                            isActive
                              ? 'border-blue-600 ring-2 ring-blue-500/35 shadow-sm'
                              : 'border-slate-200 hover:border-blue-300'
                          }`}
                        >
                          <div className="aspect-[16/10] w-full overflow-hidden bg-slate-100">
                            <img
                              src={slide.url}
                              alt={slide.label}
                              loading="lazy"
                              className="h-full w-full object-cover object-top transition-transform duration-300 group-hover/tab:scale-105"
                            />
                          </div>
                          <div
                            className={`px-2 py-1.5 text-[11px] font-semibold truncate ${
                              isActive
                                ? 'bg-blue-50 text-blue-800'
                                : 'text-slate-700'
                            }`}
                          >
                            {idx + 1}. {slide.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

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

            {/* 6-Gate QA Deployability Report by gas-qa-auditor */}
            {app.qa && (
              <div className="rounded-xl border border-teal-200/90 bg-gradient-to-br from-teal-50/50 via-white to-slate-50/60 p-5 shadow-2xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display flex items-center gap-2 text-base font-bold text-slate-900">
                      <ShieldCheck className="h-5 w-5 text-teal-600" />
                      รายงานผลตรวจสอบความพร้อม Deploy (QA {app.qa.gatesTotal} ด่าน โดย SubAgent{' '}
                      <code className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-xs font-semibold text-teal-300">
                        gas-qa-auditor
                      </code>
                      )
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      ตรวจสอบล่าสุด: {formatThaiDateTime(app.qa.lastCheckedAt)}
                    </p>
                  </div>

                  {app.qa.codeQaStatus === 'passed' &&
                  app.qa.boundScriptInstalled &&
                  app.qa.driveSharedPublicly ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white shadow-2xs">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      ผ่าน QA {app.qa.gatesPassed}/{app.qa.gatesTotal} ด่าน • พร้อม Deploy 100%
                    </span>
                  ) : app.qa.codeQaStatus === 'passed' ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" />
                      ผ่าน QA โค้ด &amp; E2E {app.qa.codeGatesPassed ?? app.qa.gatesPassed}/
                      {app.qa.codeGatesTotal ?? 5} ด่าน
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                      พบประเด็นที่ต้องแก้ไขก่อน Deploy
                    </span>
                  )}
                </div>

                {/* Compact 6-Row Gate Checklist */}
                {app.qa.gates.length > 0 && (
                  <div className="mt-4 divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200/80 bg-white">
                    {app.qa.gates.map((gate) => {
                      const isPassed = gate.status === 'passed';
                      const isPending = gate.status === 'pending';
                      const fallbackSummary =
                        gate.summary ||
                        (isPassed
                          ? `ผ่านการตรวจสอบ (${gate.errorCount ?? 0} ข้อผิดพลาด • ${gate.warningCount ?? 0} คำเตือน)`
                          : isPending
                            ? 'รอวางสคริปต์ผูกกับ Google Sheet และเปิดแชร์ Viewer ใน Drive'
                            : `พบ ${gate.errorCount ?? 1} ข้อผิดพลาดที่ต้องแก้ไข`);

                      return (
                        <div
                          key={gate.id ?? `gate-${gate.gate}`}
                          className="flex flex-col gap-1.5 px-3.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-bold text-slate-700">
                                {gate.gate}
                              </span>
                              <p className="text-xs font-bold text-slate-800">{gate.name}</p>
                            </div>
                            <p className="mt-0.5 pl-7 text-[11px] leading-relaxed text-slate-500">
                              {fallbackSummary}
                            </p>
                          </div>

                          <div className="shrink-0 pl-7 sm:pl-2">
                            {isPassed ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                                ✅ ผ่าน
                              </span>
                            ) : isPending ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                                <Clock className="h-3 w-3 text-amber-600" />
                                🟡 รอดำเนินการ
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                                ❌ ไม่ผ่าน
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Friendly 1-line note when Gate 6 is still pending */}
                {(!app.qa.boundScriptInstalled || !app.qa.driveSharedPublicly) && (
                  <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs leading-relaxed text-amber-900">
                    <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                    <span>
                      โค้ดและระบบทดสอบ Browser E2E ผ่านครบ 100% แล้ว — เหลือเพียงขั้นตอนครั้งเดียวในการวางสคริปต์ใน Google Sheet และตั้งสิทธิ์แชร์แบบ Viewer บน Google Drive ก่อนให้คุณครูกด{' '}
                      <code className="font-mono font-semibold">/copy</code>
                    </span>
                  </p>
                )}
              </div>
            )}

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

            {/* Copyright & Non-Commercial License Notice */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200/80 bg-rose-50/70 px-4 py-3 text-xs text-rose-900">
              <span className="font-semibold">
                🚫 แจกฟรีเพื่อการศึกษาเท่านั้น ห้ามนำไปซื้อ-ขาย หรือจำหน่ายเชิงพาณิชย์โดยเด็ดขาด
              </span>
              <span className="font-medium text-rose-800">
                พัฒนาโดย ว่าที่ร้อยตรีศนิศิขรินทร์ ประหารภาพ (KruHub)
              </span>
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

              {app.demoUrl && (
                <a
                  href={app.demoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  <span>ทดลองใช้งานหน้าเว็บจริง</span>
                  <ExternalLink className="h-3.5 w-3.5 opacity-80" />
                </a>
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

      {/* Fullscreen Lightbox Overlay */}
      {lightboxOpen && currentSlide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`ภาพขยายเต็มจอ: ${currentSlide.label}`}
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-slate-950/92 p-4 backdrop-blur-sm sm:p-8"
          onClick={() => setLightboxOpen(false)}
        >
          {/* Top Bar */}
          <div
            className="mb-3 flex w-full max-w-6xl items-center justify-between gap-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-bold">
                {safeSlideIdx + 1} / {previewSlides.length}
              </span>
              <span className="font-display text-sm font-bold sm:text-base">
                {currentSlide.label}
              </span>
              <span className="hidden text-xs text-slate-300 md:inline">
                — {currentSlide.caption}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="ปิดภาพขยายเต็มจอ"
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/25 cursor-pointer"
            >
              <X className="h-4 w-4" />
              <span>ปิด (ESC)</span>
            </button>
          </div>

          {/* Lightbox Image Stage */}
          <div
            className="relative flex w-full max-w-6xl flex-1 items-center justify-center overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={currentSlide.url}
              alt={`${app.title} — ${currentSlide.label}`}
              className="max-h-[76vh] w-auto max-w-full rounded-xl border border-white/15 bg-white object-contain shadow-2xl"
            />

            {previewSlides.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={goPrevSlide}
                  aria-label="ภาพก่อนหน้า"
                  className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-white/15 p-3 text-white backdrop-blur-xs transition-colors hover:bg-white/30 cursor-pointer sm:left-4"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  onClick={goNextSlide}
                  aria-label="ภาพถัดไป"
                  className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-white/15 p-3 text-white backdrop-blur-xs transition-colors hover:bg-white/30 cursor-pointer sm:right-4"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>

          {/* Bottom Tab Pills in Lightbox */}
          {previewSlides.length > 1 && (
            <div
              className="mt-4 flex flex-wrap items-center justify-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {previewSlides.map((slide, idx) => (
                <button
                  key={slide.url + idx}
                  type="button"
                  onClick={() => setActiveSlideIndex(idx)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                    idx === safeSlideIdx
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-white/12 text-slate-200 hover:bg-white/25'
                  }`}
                >
                  {idx + 1}. {slide.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
