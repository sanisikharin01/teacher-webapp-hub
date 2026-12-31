import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { HeroBanner } from './components/HeroBanner';
import { KpiSummary } from './components/KpiSummary';
import { MonthlyCalendar } from './components/MonthlyCalendar';
import { AppCatalogGrid } from './components/AppCatalogGrid';
import { IdeaLabSection } from './components/IdeaLabSection';
import { ArchitectureSection } from './components/ArchitectureSection';
import { AppDetailModal } from './components/AppDetailModal';
import { SyncModal } from './components/SyncModal';
import { Footer } from './components/Footer';
import type {
  CatalogData,
  DashboardSection,
  IdeaBankData,
  SettingsStandard,
  WebAppItem,
} from './types/catalog';
import {
  FALLBACK_IDEA_BANK,
  FALLBACK_SETTINGS_STANDARD,
  LIVE_API_STORAGE_KEY,
  formatThaiDateTime,
  validateCatalogPayload,
  validateIdeaBankPayload,
} from './utils/catalogHelpers';

const SECTION_DOM_IDS: Record<DashboardSection, string> = {
  overview: 'section-overview',
  calendar: 'section-calendar',
  catalog: 'section-catalog',
  ideas: 'section-ideas',
  architecture: 'section-architecture',
};

function readSavedLiveUrl(): string {
  try {
    return window.localStorage.getItem(LIVE_API_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveLiveUrl(url: string): void {
  try {
    if (url) {
      window.localStorage.setItem(LIVE_API_STORAGE_KEY, url);
    } else {
      window.localStorage.removeItem(LIVE_API_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function App() {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [ideaBank, setIdeaBank] = useState<IdeaBankData>(FALLBACK_IDEA_BANK);
  const [settingsStandard, setSettingsStandard] = useState<SettingsStandard>(
    FALLBACK_SETTINGS_STANDARD,
  );
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const [liveApiUrl, setLiveApiUrl] = useState<string>(() => readSavedLiveUrl());
  const [isLiveSynced, setIsLiveSynced] = useState(false);

  const [activeSection, setActiveSection] = useState<DashboardSection>('overview');
  const [selectedApp, setSelectedApp] = useState<WebAppItem | null>(null);
  const [syncModalOpen, setSyncModalOpen] = useState(false);

  const fetchCatalogFrom = useCallback(async (url: string): Promise<CatalogData> => {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    const json: unknown = await response.json();
    return validateCatalogPayload(json);
  }, []);

  const loadInitialData = useCallback(async () => {
    setLoading(true);
    setFatalError(null);
    setFallbackNotice(null);

    // Load settings standard & idea bank in parallel (non-blocking)
    fetch('./settings-standard.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: SettingsStandard | null) => {
        if (data && Array.isArray(data.fields)) {
          setSettingsStandard(data);
        }
      })
      .catch(() => {
        // Fallback constant already set
      });

    fetch('./idea-bank.json', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (data) {
          setIdeaBank(validateIdeaBankPayload(data));
        }
      })
      .catch(() => {
        // Fallback constant already set
      });

    const savedUrl = readSavedLiveUrl();
    if (savedUrl) {
      try {
        const liveData = await fetchCatalogFrom(savedUrl);
        setCatalog(liveData);
        setLiveApiUrl(savedUrl);
        setIsLiveSynced(true);
        setLoading(false);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อได้';
        setFallbackNotice(
          `ไม่สามารถดึงข้อมูลสดจาก URL ที่บันทึกไว้ (${msg}) ระบบจึงแสดงข้อมูลจาก ./catalog.json แทนชั่วคราว`,
        );
      }
    }

    try {
      const localData = await fetchCatalogFrom('./catalog.json');
      setCatalog(localData);
      setIsLiveSynced(false);
    } catch (err) {
      setFatalError(
        err instanceof Error
          ? `ไม่สามารถโหลดข้อมูล ./catalog.json ได้ (${err.message})`
          : 'ไม่สามารถโหลดข้อมูลคลังเว็บแอพได้',
      );
    } finally {
      setLoading(false);
    }
  }, [fetchCatalogFrom]);

  useEffect(() => {
    void loadInitialData();
  }, [loadInitialData]);

  // Lightweight scroll spy for active nav highlighting
  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY + 140;
      const ordered: DashboardSection[] = [
        'architecture',
        'ideas',
        'catalog',
        'calendar',
        'overview',
      ];
      for (const section of ordered) {
        const el = document.getElementById(SECTION_DOM_IDS[section]);
        if (el && el.offsetTop <= scrollY) {
          setActiveSection(section);
          return;
        }
      }
      setActiveSection('overview');
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleNavigate = (section: DashboardSection) => {
    setActiveSection(section);
    const el = document.getElementById(SECTION_DOM_IDS[section]);
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - 72;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  };

  const handleConnectLiveUrl = async (url: string) => {
    setIsRefreshing(true);
    try {
      const data = await fetchCatalogFrom(url);
      setCatalog(data);
      setLiveApiUrl(url);
      saveLiveUrl(url);
      setIsLiveSynced(true);
      setFallbackNotice(null);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleRefreshCurrent = async () => {
    setIsRefreshing(true);
    try {
      const targetUrl = isLiveSynced && liveApiUrl ? liveApiUrl : './catalog.json';
      const data = await fetchCatalogFrom(targetUrl);
      setCatalog(data);
      setFallbackNotice(null);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleResetToBuiltIn = async () => {
    setIsRefreshing(true);
    try {
      const data = await fetchCatalogFrom('./catalog.json');
      saveLiveUrl('');
      setLiveApiUrl('');
      setIsLiveSynced(false);
      setCatalog(data);
      setFallbackNotice(null);
    } finally {
      setIsRefreshing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E3A8A] text-white shadow-md">
          <RefreshCw className="h-6 w-6 animate-spin" />
        </div>
        <p className="font-display mt-4 text-base font-semibold text-slate-800">
          กำลังโหลดคลังเว็บแอพแจกครู...
        </p>
        <p className="mt-1 text-xs text-slate-500">
          กำลังเตรียมปฏิทินแผนรายเดือนและโครงสร้างมาตรฐาน Google Sheets
        </p>
      </div>
    );
  }

  if (fatalError || !catalog) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 text-center shadow-sm">
          <AlertTriangle className="mx-auto h-10 w-10 text-rose-500" />
          <h1 className="font-display mt-3 text-lg font-bold text-slate-900">
            ไม่สามารถโหลดข้อมูลคลังเว็บแอพได้
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">{fatalError}</p>
          <button
            type="button"
            onClick={() => void loadInitialData()}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#1E3A8A] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#1D4ED8] cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            <span>ลองโหลดใหม่อีกครั้ง</span>
          </button>
        </div>
      </div>
    );
  }

  const completedCount = catalog.apps.filter((a) => a.status === 'completed').length;

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-slate-900">
      <Navbar
        project={catalog.project}
        activeSection={activeSection}
        onNavigate={handleNavigate}
        onOpenSyncModal={() => setSyncModalOpen(true)}
        isLiveSynced={isLiveSynced}
        isRefreshing={isRefreshing}
      />

      {fallbackNotice && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2.5">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 text-xs font-medium text-amber-900 sm:px-6 lg:px-8">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>{fallbackNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setFallbackNotice(null)}
              aria-label="ปิดการแจ้งเตือน"
              className="rounded p-1 text-amber-700 hover:bg-amber-100 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        <HeroBanner
          project={catalog.project}
          totalApps={catalog.apps.length}
          completedApps={completedCount}
          totalMonths={catalog.months.length}
          isLiveSynced={isLiveSynced}
          onNavigate={handleNavigate}
        />

        <KpiSummary
          apps={catalog.apps}
          totalMonths={catalog.months.length}
          project={catalog.project}
          onSelectApp={setSelectedApp}
        />

        <MonthlyCalendar
          months={catalog.months}
          apps={catalog.apps}
          project={catalog.project}
          onSelectApp={setSelectedApp}
        />

        <AppCatalogGrid
          apps={catalog.apps}
          months={catalog.months}
          onSelectApp={setSelectedApp}
        />

        <IdeaLabSection
          ideaBank={ideaBank}
          project={catalog.project}
          liveJsonApiUrl={liveApiUrl || catalog.project.liveJsonApiUrl || ''}
        />

        <ArchitectureSection settingsStandard={settingsStandard} />
      </main>

      <Footer project={catalog.project} />

      <AppDetailModal
        app={selectedApp}
        project={catalog.project}
        onClose={() => setSelectedApp(null)}
      />

      <SyncModal
        isOpen={syncModalOpen}
        currentApiUrl={liveApiUrl}
        isLiveSynced={isLiveSynced}
        lastUpdated={formatThaiDateTime(catalog.project.lastUpdated)}
        appsCount={catalog.apps.length}
        onClose={() => setSyncModalOpen(false)}
        onConnectLiveUrl={handleConnectLiveUrl}
        onRefreshCurrent={handleRefreshCurrent}
        onResetToBuiltIn={handleResetToBuiltIn}
      />
    </div>
  );
}

export default App;
