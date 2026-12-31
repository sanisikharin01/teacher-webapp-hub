export type AppStatus = 'completed' | 'in_progress' | 'planned';

export type DashboardSection = 'overview' | 'calendar' | 'catalog' | 'ideas' | 'architecture';

export interface ProjectInfo {
  name: string;
  tagline?: string;
  subtitle: string;
  developer?: string;
  copyright?: string;
  licenseNotice?: string;
  cadence: string;
  appsPerWeek?: number;
  releaseDays?: string[];
  driveRootFolderId: string;
  driveRootUrl: string;
  masterFolderId?: string;
  masterSheetId?: string;
  masterCopyUrl?: string;
  templateSheetId?: string;
  liveJsonApiUrl?: string;
  lastUpdated: string;
}

export interface MonthPlan {
  id: string;
  label: string;
  shortLabel: string;
  yearBE: number;
  yearCE: number;
  monthNumber: number;
  theme: string;
  appIds: string[];
  driveFolderId?: string;
  driveFolderUrl?: string;
}

export interface PreviewSlide {
  url: string;
  label: string;
  caption: string;
}

export type QaGateStatus = 'passed' | 'failed' | 'pending';

export interface QaGateResult {
  gate: number;
  id?: string;
  name: string;
  status: QaGateStatus;
  summary?: string;
  passed?: boolean;
  errorCount?: number;
  warningCount?: number;
}

export interface AppQaSummary {
  codeQaStatus: QaGateStatus;
  gatesPassed: number;
  gatesTotal: number;
  codeGatesPassed?: number;
  codeGatesTotal?: number;
  lastCheckedAt: string;
  boundScriptInstalled: boolean;
  driveSharedPublicly: boolean;
  releaseState: string;
  gates: QaGateResult[];
}

export interface WebAppItem {
  id: string;
  week: string;
  month: string;
  releaseDate: string;
  releaseDateTh: string;
  releaseDay?: string;
  title: string;
  shortTitle: string;
  category: string;
  status: AppStatus;
  progress: number;
  slug: string;
  localPath: string;
  description: string;
  features: string[];
  sheets: string[];
  customSettingsKeys: string[];
  assignedAgent: string;
  driveFolderId?: string;
  driveFolderUrl?: string;
  sheetFileId?: string;
  copyUrl?: string;
  scriptProjectId?: string;
  setupSteps: string[];
  previewImage?: string;
  previewGallery?: PreviewSlide[];
  demoUrl?: string;
  qa?: AppQaSummary;
}

export interface CatalogData {
  project: ProjectInfo;
  months: MonthPlan[];
  apps: WebAppItem[];
}

export type IdeaStatus = 'approved_queue' | 'proposed' | 'researching' | 'promoted' | 'user_submitted';

export interface IdeaScores {
  impact: number;
  demand: number;
  feasibility: number;
  total: number;
}

export interface IdeaItem {
  id: string;
  title: string;
  shortTitle: string;
  category: string;
  targetQuarter: string;
  status: IdeaStatus;
  scores: IdeaScores;
  complexity: string;
  painPoint: string;
  solutionSummary: string;
  targetUsers: string;
  proposedSheets: string[];
  proposedSettingsKeys: string[];
  keyFeatures: string[];
  suggestedBy: string;
  promotedToAppId?: string;
  isUserSubmitted?: boolean;
  submittedAt?: string;
}

export interface IdeaBankMeta {
  strategistAgent: string;
  cadenceTarget: string;
  lastBrainstormedAt: string;
  scoringCriteria: string;
  totalIdeas: number;
}

export interface IdeaBankData {
  meta: IdeaBankMeta;
  ideas: IdeaItem[];
}

export interface SettingsField {
  key: string;
  label: string;
  defaultValue: string;
  type: string;
  options?: string[];
  required: boolean;
  description: string;
}

export interface SettingsStandard {
  version: string;
  standardName: string;
  description: string;
  sheetName: string;
  headerBg: string;
  headerFontColor: string;
  freezeRows: number;
  headers: string[];
  columnWidths: number[];
  autoCreatePolicy: {
    createIfMissing: boolean;
    preserveExistingValues: boolean;
    appendMissingKeys: boolean;
    customKeysAllowed: boolean;
  };
  fields: SettingsField[];
}
