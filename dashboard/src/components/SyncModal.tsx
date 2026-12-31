import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Link2,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';

interface SyncModalProps {
  isOpen: boolean;
  currentApiUrl: string;
  isLiveSynced: boolean;
  lastUpdated: string;
  appsCount: number;
  onClose: () => void;
  onConnectLiveUrl: (url: string) => Promise<void>;
  onRefreshCurrent: () => Promise<void>;
  onResetToBuiltIn: () => Promise<void>;
}

export function SyncModal({
  isOpen,
  currentApiUrl,
  isLiveSynced,
  lastUpdated,
  appsCount,
  onClose,
  onConnectLiveUrl,
  onRefreshCurrent,
  onResetToBuiltIn,
}: SyncModalProps) {
  const [urlInput, setUrlInput] = useState(currentApiUrl);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setUrlInput(currentApiUrl);
      setFeedback(null);
    }
  }, [isOpen, currentApiUrl]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setFeedback({
        type: 'error',
        message: 'กรุณากรอก URL ของ Master Apps Script JSON Endpoint (เช่น https://script.google.com/macros/s/.../exec)',
      });
      return;
    }

    try {
      new URL(trimmed);
    } catch {
      setFeedback({
        type: 'error',
        message: 'รูปแบบ URL ไม่ถูกต้อง กรุณาตรวจสอบให้ขึ้นต้นด้วย https://',
      });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      await onConnectLiveUrl(trimmed);
      setFeedback({
        type: 'success',
        message: 'เชื่อมต่อและดึงข้อมูลสดจาก Master Google Sheet สำเร็จแล้ว! บันทึกค่าลงเบราว์เซอร์เรียบร้อย',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? `ไม่สามารถดึงข้อมูลจากปลายทางได้: ${err.message}`
            : 'ไม่สามารถเชื่อมต่อ JSON Endpoint ได้ กรุณาตรวจสอบสิทธิ์การ Deploy เป็น Anyone',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRefresh = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await onRefreshCurrent();
      setFeedback({
        type: 'success',
        message: 'รีเฟรชข้อมูลล่าสุดเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างรีเฟรชข้อมูล',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await onResetToBuiltIn();
      setUrlInput('');
      setFeedback({
        type: 'success',
        message: 'รีเซ็ตกลับไปใช้ข้อมูลมาตรฐาน ./catalog.json ในตัวเว็บเรียบร้อยแล้ว',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error ? err.message : 'เกิดข้อผิดพลาดระหว่างโหลดข้อมูลเริ่มต้น',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sync-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-modal-in w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white">
              <RefreshCw className="h-4 w-4" />
            </div>
            <div>
              <h2 id="sync-modal-title" className="font-display text-base font-bold text-slate-900">
                ซิงค์ข้อมูลสดจาก Master Google Sheet
              </h2>
              <p className="text-xs text-slate-500">
                เชื่อมต่อ JSON API ของ Apps Script หรือใช้ข้อมูลในตัวเว็บ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 p-6">
          {/* Current Status Card */}
          <div
            className={`rounded-xl border p-4 ${
              isLiveSynced
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-slate-200 bg-slate-50/80'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Database className="h-4 w-4 text-blue-600" />
                แหล่งข้อมูลปัจจุบัน
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isLiveSynced
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 text-slate-700'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isLiveSynced ? 'bg-white' : 'bg-slate-500'
                  }`}
                />
                {isLiveSynced ? 'Live Master JSON API' : 'Built-in ./catalog.json'}
              </span>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              โหลดข้อมูลสำเร็จแล้ว <span className="font-bold text-slate-900">{appsCount}</span> เว็บแอพ •
              อัปเดตล่าสุด: {lastUpdated}
            </p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="space-y-3">
            <label
              htmlFor="live-json-url"
              className="block text-xs font-semibold text-slate-700"
            >
              URL ของ Master Apps Script Web App (JSON Endpoint)
            </label>
            <div className="relative">
              <Link2 className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                id="live-json-url"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
              />
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              * สำหรับผู้ดูแลโครงการ: เมื่อ Deploy Master Sheet เป็น Web App (สิทธิ์ Anyone)
              สามารถนำลิงก์มาวางที่นี่เพื่อให้หน้าแดชบอร์ดดึงสถานะและลิงก์ <code className="font-mono">/copy</code>{' '}
              ล่าสุดได้แบบเรียลไทม์ (ระบบจะจำค่าไว้ในเบราว์เซอร์นี้)
            </p>

            {feedback && (
              <div
                className={`flex items-start gap-2 rounded-xl border p-3 text-xs leading-relaxed ${
                  feedback.type === 'success'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span>{feedback.message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-2">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#1E3A8A] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-[#1D4ED8] disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} />
                <span>{busy ? 'กำลังเชื่อมต่อ...' : 'เชื่อมต่อและดึงข้อมูลสด'}</span>
              </button>

              <button
                type="button"
                disabled={busy}
                onClick={handleRefresh}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                <span>รีเฟรช</span>
              </button>
            </div>
          </form>

          {/* Reset button */}
          <div className="flex items-center justify-between border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={busy || !isLiveSynced}
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>รีเซ็ตกลับเป็น ./catalog.json ในตัวเว็บ</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
