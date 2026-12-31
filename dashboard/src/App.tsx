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
import { AdminConsolePage } from './components/AdminConsolePage';
import { Footer } from './components/Footer';
import type {
  CatalogData,
  DashboardSection,
  IdeaBankData,
  IdeaItem,
  SettingsStandard,
  WebAppItem,
} from './types/catalog';
import {
  ADMIN_CATALOG_OVERRIDE_KEY,
  ADMIN_IDEAS_OVERRIDE_KEY,
  FALLBACK_IDEA_BANK,
  FALLBACK_SETTINGS_STANDARD,
  LIVE_API_STORAGE_KEY,
  USER_IDEAS_STORAGE_KEY,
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

function readJsonStorage<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeJsonStorage(key: string, value: unknown | null): void {
  try {
    if (value === null) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage errors
  }
}

export function App() {
  const [catalog, setCatalog] = useState<CatalogData | null>(null);
  const [ideaBank, setIdeaBank] = useState<IdeaBankData>(FALLBACK_IDEA_BANK);
  const [userIdeas, setUserIdeas] = useState<IdeaItem[]>(() => {
    const saved = readJsonStorage<IdeaItem[]>(USER_IDEAS_STORAGE_KEY);
    return Array.isArray(saved) ? saved : [];
  });
  const [settingsStandard, setSettingsStandard] = useState<SettingsStandard>(
    FALLBACK_SETTINGS_STANDARD,
  );
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const [liveApiUrl, setLiveApiUrl] = useState<string>(() => readSavedLiveUrl());
  const [isLiveSynced, setIsLiveSynced] = useState(false);
  const [hasCatalogOverride, setHasCatalogOverride] = useState<boolean>(() =>
    Boolean(readJsonStorage<CatalogData>(ADMIN_CATALOG_OVERRIDE_KEY)),
  );
  const [hasIdeasOverride, setHasIdeasOverride] = useState<boolean>(() =>
    Boolean(readJsonStorage<IdeaBankData>(ADMIN_IDEAS_OVERRIDE_KEY)),
  );

  const [isAdminMode, setIsAdminMode] = useState<boolean>(
    () => window.location.hash.toLowerCase() === '#admin',
  );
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

    // Load settings standard in parallel (non-blocking)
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

    // Load idea bank: prefer saved Admin override if present, else ./idea-bank.json
    const savedIdeasOverride = readJsonStorage<unknown>(ADMIN_IDEAS_OVERRIDE_KEY);
    if (savedIdeasOverride) {
      setIdeaBank(validateIdeaBankPayload(savedIdeasOverride));
      setHasIdeasOverride(true);
    } else {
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
    }

    // Check Admin catalog override first so owner sees edits immediately across site
    const savedCatalogOverride = readJsonStorage<unknown>(ADMIN_CATALOG_OVERRIDE_KEY);
    if (savedCatalogOverride) {
      try {
        const parsedOverride = validateCatalogPayload(savedCatalogOverride);
        setCatalog(parsedOverride);
        setHasCatalogOverride(true);
        setLoading(false);
        return;
      } catch {
        writeJsonStorage(ADMIN_CATALOG_OVERRIDE_KEY, null);
        setHasCatalogOverride(false);
      }
    }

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

  // Listen for #admin URL hash changes
  useEffect(() => {
    const handleHashChange = () => {
      setIsAdminMode(window.location.hash.toLowerCase() === '#admin');
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Lightweight scroll spy for active nav highlighting (public mode only)
  useEffect(() => {
    if (isAdminMode) return;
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
  }, [isAdminMode]);

  const handleOpenAdmin = () => {
    setSelectedApp(null);
    setSyncModalOpen(false);
    setIsAdminMode(true);
    if (window.location.hash.toLowerCase() !== '#admin') {
      window.history.replaceState(null, '', '#admin');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleExitAdmin = () => {
    setIsAdminMode(false);
    if (window.location.hash.toLowerCase() === '#admin') {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleNavigate = (section: DashboardSection) => {
    setActiveSection(section);
    const el = document.getElementById(SECTION_DOM_IDS[section]);
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - 72;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  };

  const handleUpdateCatalogFromAdmin = (next: CatalogData) => {
    setCatalog(next);
    writeJsonStorage(ADMIN_CATALOG_OVERRIDE_KEY, next);
    setHasCatalogOverride(true);
  };

  const handleUpdateIdeaBankFromAdmin = (next: IdeaBankData) => {
    setIdeaBank(next);
    writeJsonStorage(ADMIN_IDEAS_OVERRIDE_KEY, next);
    setHasIdeasOverride(true);
  };

  const handleUpdateUserIdeas = (next: IdeaItem[]) => {
    setUserIdeas(next);
    writeJsonStorage(USER_IDEAS_STORAGE_KEY, next);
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

  const handleResetAllOverrides = async () => {
    writeJsonStorage(ADMIN_CATALOG_OVERRIDE_KEY, null);
    writeJsonStorage(ADMIN_IDEAS_OVERRIDE_KEY, null);
    setHasCatalogOverride(false);
    setHasIdeasOverride(false);

    try {
      const [freshCatalog, freshIdeasRes] = await Promise.all([
        fetchCatalogFrom('./catalog.json'),
        fetch('./idea-bank.json', { cache: 'no-store' }),
      ]);
      setCatalog(freshCatalog);
      setIsLiveSynced(false);
      if (freshIdeasRes.ok) {
        const freshIdeasJson: unknown = await freshIdeasRes.json();
        setIdeaBank(validateIdeaBankPayload(freshIdeasJson));
      }
    } catch {
      await loadInitialData();
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1E3A8A] text-white shadow-md">
          <RefreshCw className="h-6 w-6 animate-spin" />
        </div>
        <p className="font-display mt-4 text-base font-semibold text-slate-800">
          กำลังโหลด KruHub คลังเว็บแอพแจกครูฟรี...
        </p>
        <p className="mt-1 text-xs text-slate-500">
          กำลังเตรียมปฏิทินแผนรายเดือน ห้องคิดค้นไอเดีย และโครงสร้างมาตรฐาน Google Sheets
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

  const hasLocalOverrides = hasCatalogOverride || hasIdeasOverride;

  // Render full-page KruHub Admin Console when in Admin Mode
  if (isAdminMode) {
    return (
      <AdminConsolePage
        catalog={catalog}
        ideaBank={ideaBank}
        userIdeas={userIdeas}
        hasLocalOverrides={hasLocalOverrides}
        liveApiUrl={liveApiUrl}
        isLiveSynced={isLiveSynced}
        onExitAdmin={handleExitAdmin}
        onUpdateCatalog={handleUpdateCatalogFromAdmin}
        onUpdateIdeaBank={handleUpdateIdeaBankFromAdmin}
        onUpdateUserIdeas={handleUpdateUserIdeas}
        onConnectLiveUrl={handleConnectLiveUrl}
        onResetAllOverrides={handleResetAllOverrides}
      />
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
        onOpenAdmin={handleOpenAdmin}
        isLiveSynced={isLiveSynced}
        isRefreshing={isRefreshing}
        hasLocalOverrides={hasLocalOverrides}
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
          userIdeas={userIdeas}
          onUpdateUserIdeas={handleUpdateUserIdeas}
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
