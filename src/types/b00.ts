export type B00Subject = 'Toán học' | 'Hóa học' | 'Sinh học';

export type FormulaFilter = 'Tất cả' | B00Subject | '📌 Đã ghim';

export interface FormulaEntry {
  label?: string;
  latex: string;
}

export interface FormulaItem {
  id: string;
  subject: B00Subject;
  topic: string;
  name: string;
  formula: string;
  entries?: FormulaEntry[];
  units: string;
  trap: string;
  custom?: boolean;
}

export interface FormulaAiExplanation {
  text: string;
  model: string;
  cached: boolean;
}

export interface AnkiCard {
  id: string;
  subject: B00Subject;
  topic: string;
  lessonId?: string;
  front: string;
  back: string;
  tags: string;
  createdAt: string;
}

export type SimulatorId =
  | 'chem_electro'
  | 'chem_titration'
  | 'chem_lechatelier'
  | 'math_cubic'
  | 'math_bayes'
  | 'bio_molecular'
  | 'bio_physio';

export interface SimulatorMeta {
  id: SimulatorId;
  order: number;
  subject: B00Subject;
  shortTitle: string;
  title: string;
  subtitle: string;
}

export interface DriveFolderConfig {
  id: string;
  rawInput: string;
  folderId: string;
  label: string;
  subjectHint?: B00Subject | 'Tất cả';
}

export interface PersistentConfig {
  youtubeApiKey?: string;
  appsScriptUrl: string;
  xpsMasterSheetUrl?: string;
  syncUser: string;
  syncPin: string;
  driveFolders: DriveFolderConfig[];
  vsatDate?: string;
  thptDate?: string;
  dailyGoal?: number;
  lastSyncAt?: string;
}

export type XpsSubjectCategory = B00Subject | 'Khác';

export interface XpsCourseItem {
  id: string;
  title: string;
  teacher: string;
  subject: XpsSubjectCategory;
  subjectRaw?: string;
  sheetUrl: string;
  description?: string;
}

export interface XpsLessonItem {
  id: string;
  title: string;
  chapter: string;
  tabName: string;
  driveUrl: string;
  videoUrl?: string;
  pdfUrl?: string;
  note?: string;
}

export interface XpsCourseTab {
  name: string;
  lessons: XpsLessonItem[];
}

export interface XpsCourseDetail {
  courseId: string;
  courseTitle: string;
  tabs: XpsCourseTab[];
  fetchedAt: string;
}

export interface XpsDriveAsset {
  id: string;
  name: string;
  kind: 'video' | 'pdf' | 'folder';
  mimeType: string;
  url: string;
  previewUrl: string;
  size?: string;
  updatedAt?: string;
}

export interface XpsDriveAssetsBundle {
  sourceUrl: string;
  folderName?: string;
  videos: XpsDriveAsset[];
  pdfs: XpsDriveAsset[];
  folders: XpsDriveAsset[];
  fetchedAt: string;
}

export interface XpsCompletionRecord {
  completed: boolean;
  updatedAt: number;
}

export interface XpsCoursePosition {
  tabName: string;
  lessonKey?: string;
  lessonTitle?: string;
  updatedAt: number;
}

export interface XpsPersistentState {
  activeCourseBySubject: Record<string, string>;
  customTeacherAliases: Record<string, string>;
  pinnedCourses: string[];
  lastPositionByCourse: Record<string, XpsCoursePosition>;
  completedLessons: Record<string, XpsCompletionRecord>;
  completedAssets: Record<string, XpsCompletionRecord>;
  updatedAt: number;
}

export interface PdfBookmark {
  page: number;
  note: string;
  createdAt: number;
}

export interface PdfReadingRecord {
  docKey: string;
  title: string;
  sourceType: 'drive' | 'local';
  subject: B00Subject | 'Khác';
  openUrl?: string;
  driveFileId?: string;
  localFileSize?: number;
  currentPage: number;
  totalPages: number;
  percent: number;
  zoomScale: number;
  bookmarks: PdfBookmark[];
  completed: boolean;
  lastReadAt: number;
  updatedAt: number;
}

export interface PdfPersistentState {
  records: Record<string, PdfReadingRecord>;
  updatedAt: number;
}

export interface PdfReaderTarget {
  docKey: string;
  title: string;
  sourceType: 'drive' | 'local';
  subject: B00Subject | 'Khác';
  driveFileId?: string;
  openUrl?: string;
  previewUrl?: string;
  mimeType?: string;
  localFileSize?: number;
}

export interface MicroLessonNote5 {
  overview: string;
  mechanism: string;
  problemTypes: string;
  examTraps: string;
  threeLineTakeaway: string;
  videoTitle?: string;
  updatedAt?: string;
}

export interface YouTubeSearchVideo {
  videoId: string;
  title: string;
  channelTitle: string;
  description: string;
  thumbnail: string;
  durationSeconds: number;
  durationLabel: string;
  visualScore: number;
  visualBadges: string[];
}

export interface MicroLesson {
  id: string;
  subject: B00Subject;
  topic: string;
  title: string;
  duration: string;
  defaultVideoUrl?: string;
  essence: string;
  formulaCore: string;
  quickExample: string;
  examTrap: string;
  clozeKeywords: string[];
}

export interface MemoryHack {
  id: string;
  title: string;
  subject: B00Subject;
  rule: string;
  custom?: boolean;
}

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  url: string;
  previewUrl: string;
  folder: string;
  subject: B00Subject | 'Khác';
  size?: string;
  updatedAt?: string;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  start: string; // ISO string or date string
  end?: string;
  allDay?: boolean;
  location?: string;
  description?: string;
  url?: string;
}

export interface BrainWarmupQuestion {
  id: string;
  subject: B00Subject;
  question: string;
  options: string[];
  correctIndex: number;
  explain: string;
  trap: string;
}

export interface CaseStep {
  q: string;
  options: string[];
  answer: number;
  explain: string;
  trap: string;
}

export interface DetectiveCase {
  id: string;
  subject: B00Subject;
  topicTag: string;
  title: string;
  story: string;
  clues: string[];
  keywords: string[];
  steps: CaseStep[];
  aiGenerated?: boolean;
}

export interface ConceptLookupResult {
  term: string;
  subject: B00Subject;
  definition: string;
  mechanism: string;
  examTrap: string;
  ankiFront: string;
  ankiBack: string;
}

export interface ErrorLogEntry {
  id: string;
  date: string;
  source: 'Phá Án B00' | 'Đấu Trường B00' | 'Thủ công';
  subject: B00Subject;
  topic: string;
  errorType: string;
  rootCause: string;
  confidence: 'Low' | 'Med' | 'High';
  action: string;
  questionId?: string;
  format?: ArenaQuestionFormat;
  reviewStage?: number; // 0: +1d, 1: +3d, 2: +7d
  nextReviewDate?: string; // YYYY-MM-DD
  synced?: boolean;
  resolved?: boolean;
}

export interface RetestScheduleItem {
  streak: number;
  stage: 0 | 1 | 2; // 1 - 3 - 7 day milestones
  nextReviewDate: string; // YYYY-MM-DD
  lastMissedAt: string; // YYYY-MM-DD
}

export interface PacingRecord {
  questionId: string;
  subject: B00Subject;
  format: ArenaQuestionFormat;
  seconds: number;
  correct: boolean;
}

export type ArenaQuestionFormat = 'mcq4' | 'tf4' | 'match' | 'short';

export interface ArenaQuestion {
  id: string;
  exam: 'THPTQG' | 'VSAT';
  subject: B00Subject;
  topic: string;
  format: ArenaQuestionFormat;
  passage?: string;
  question: string;
  options?: string[];
  correctIndex?: number;
  statements?: { text: string; answer: boolean }[];
  pairs?: { left: string; right: string }[];
  answer?: string;
  acceptedAnswers?: string[];
  hint: string;
  explanation: string;
  formulaHintQuery?: string;
  isVariant?: boolean;
}
