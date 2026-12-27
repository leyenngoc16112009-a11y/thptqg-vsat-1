import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, Sun, Moon } from 'lucide-react';
import { DEFAULT_B00_FORMULAS } from './data/formulas';
import { DEFAULT_ARENA_QUESTIONS, DEFAULT_DETECTIVE_CASES } from './data/b00Content';
import { DEFAULT_MEMORY_HACKS, DEFAULT_MICRO_LESSONS } from './data/b00Modules';
import { HubDashboardWorkspace, type AppModuleId } from './components/HubDashboardWorkspace';
import { MicroVideoWorkspace } from './components/MicroVideoWorkspace';
import { ArenaWorkspace } from './components/ArenaWorkspace';
import { RetestErrorLogWorkspace } from './components/RetestErrorLogWorkspace';
import { FeynmanWorkspace } from './components/FeynmanWorkspace';
import { MemoryHacksWorkspace } from './components/MemoryHacksWorkspace';
import { DetectiveCaseWorkspace } from './components/DetectiveCaseWorkspace';
import { DriveLibraryWorkspace } from './components/DriveLibraryWorkspace';
import { XpsCoursesWorkspace } from './components/XpsCoursesWorkspace';
import { FormulaWorkspace } from './components/FormulaWorkspace';
import { FormulaDrawer } from './components/FormulaDrawer';
import { SimLabWorkspace } from './components/SimLabWorkspace';
import { AnkiDeckView } from './components/AnkiDeckView';
import {
  B00MascotSvg,
  NavArenaIcon,
  NavBookIcon,
  NavDetectiveIcon,
  NavProgressIcon,
  NavSunIcon,
} from './components/NotebookArt';
import {
  CloudSyncModal,
  MobileFullMenuDrawer,
  SettingsModal,
} from './components/HeaderModals';
import {
  PERSISTENT_CONFIG_KEY,
  callB00AppsScript,
  pushErrorLogToAppsScript,
} from './utils/appsScript';
import {
  decodeConfigPackage,
  getAppBaseUrl,
  loadPersistentConfigWithMigration,
  performPwaSafeUpdate,
} from './utils/persistentConfig';
import {
  SPACED_REVIEW_DAYS,
  addDaysIsoDate,
  getTodayIsoDate,
  isDueForReview,
  loadFormulaExplanationsFromCache,
  saveFormulaExplanationsToCache,
} from './utils/aiCache';
import {
  XPS_STATE_STORAGE_KEY,
  countCompletedXpsLessons,
  loadXpsPersistentState,
  mergeXpsStates,
  normalizeXpsPersistentState,
  saveXpsPersistentState,
} from './utils/xpsCourses';
import {
  PDF_STATE_STORAGE_KEY,
  loadPdfPersistentState,
  mergePdfStates,
  normalizePdfPersistentState,
  savePdfPersistentState,
} from './utils/pdfStorage';
import type {
  AnkiCard,
  ArenaQuestion,
  B00Subject,
  ConceptLookupResult,
  DetectiveCase,
  DriveFileItem,
  ErrorLogEntry,
  FormulaAiExplanation,
  FormulaFilter,
  FormulaItem,
  MemoryHack,
  MicroLessonNote5,
  PdfPersistentState,
  PdfReaderTarget,
  PdfReadingRecord,
  PersistentConfig,
  RetestScheduleItem,
  XpsPersistentState,
} from './types/b00';

type ThemeMode = 'dark' | 'light';

const FOCUS_DEFAULT_SEC = 45 * 60;

const STORAGE_KEYS = {
  customFormulas: 'b00_custom_formulas_v1',
  pinnedIds: 'b00_pinned_formulas_v1',
  ankiCards: 'b00_anki_cards_v1',
  aiCache: 'b00_ai_cache_v1',
  theme: 'b00_theme_v1',
  persistentConfig: PERSISTENT_CONFIG_KEY,
  driveFiles: 'b00_drive_files_cache_v1',
  customCases: 'b00_custom_cases_v1',
  errorLogs: 'b00_error_log_v1',
  microVideos: 'b00_micro_videos_v1',
  microNotes: 'b00_micro_notes_v1',
  microQuestions: 'b00_micro_questions_v1',
  completedLessons: 'b00_completed_lessons_v1',
  customHacks: 'b00_custom_hacks_v1',
  customArenaQuestions: 'b00_custom_arena_questions_v1',
  retestStreaks: 'b00_retest_streaks_v1',
  retestSchedule: 'b00_retest_schedule_v1',
  stats: 'b00_user_stats_v1',
  sidebarCollapsed: 'b00_sidebar_collapsed_v1',
  xpsState: XPS_STATE_STORAGE_KEY,
  xpsNotes: 'b00_xps_notes_v1',
  pdfState: PDF_STATE_STORAGE_KEY,
} as const;

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function formatFocusTime(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const LEGACY_PINNED_ID_MAP: Record<string, string> = {
  math_bayes: 'fm-t6',
  chem_electro: 'fm-h3',
  bio_operon: 'fm-s2',
};

const DEFAULT_PINNED_FORMULA_IDS = ['fm-t6', 'fm-h3', 'fm-s2'];

function normalizePinnedFormulaIds(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of ids) {
    const mapped = LEGACY_PINNED_ID_MAP[raw] ?? raw;
    if (mapped && !seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppModuleId>('home');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [arenaExamLocked, setArenaExamLocked] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(STORAGE_KEYS.sidebarCollapsed) === '1';
    } catch {
      return false;
    }
  });

  // Header Focus Timer (45:00)
  const [focusSec, setFocusSec] = useState(FOCUS_DEFAULT_SEC);
  const [focusRunning, setFocusRunning] = useState(false);

  // Feynman quick jump context
  const [feynmanContext, setFeynmanContext] = useState<{
    subject: B00Subject;
    topic?: string;
    nonce: number;
  }>({ subject: 'Hóa học', nonce: 0 });

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEYS.theme);
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [persistentConfig, setPersistentConfig] = useState<PersistentConfig>(() =>
    loadPersistentConfigWithMigration()
  );
  const [pwaUpdating, setPwaUpdating] = useState(false);

  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>(() =>
    readLocalJson<DriveFileItem[]>(STORAGE_KEYS.driveFiles, [])
  );
  const [customCases, setCustomCases] = useState<DetectiveCase[]>(() =>
    readLocalJson<DetectiveCase[]>(STORAGE_KEYS.customCases, [])
  );
  const [errorLogs, setErrorLogs] = useState<ErrorLogEntry[]>(() =>
    readLocalJson<ErrorLogEntry[]>(STORAGE_KEYS.errorLogs, [])
  );
  const [retestSchedule, setRetestSchedule] = useState<
    Record<string, RetestScheduleItem>
  >(() => {
    const today = getTodayIsoDate();
    const saved = readLocalJson<Record<string, RetestScheduleItem>>(
      STORAGE_KEYS.retestSchedule,
      {}
    );
    if (Object.keys(saved).length > 0) return saved;
    // Migrate legacy retestStreaks into 1-3-7 spaced schedule
    const legacy = readLocalJson<Record<string, number>>(
      STORAGE_KEYS.retestStreaks,
      { 'b00-h2': 0, 'b00-s2': 0 }
    );
    const migrated: Record<string, RetestScheduleItem> = {};
    Object.entries(legacy).forEach(([qId, streak]) => {
      const stage = (Math.min(2, Math.max(0, Number(streak) || 0)) as 0 | 1 | 2);
      migrated[qId] = {
        streak: Number(streak) || 0,
        stage,
        nextReviewDate: today,
        lastMissedAt: today,
      };
    });
    return migrated;
  });
  const [microVideos, setMicroVideos] = useState<Record<string, string>>(() =>
    readLocalJson<Record<string, string>>(STORAGE_KEYS.microVideos, {})
  );
  const [microNotes, setMicroNotes] = useState<Record<string, MicroLessonNote5>>(() =>
    readLocalJson<Record<string, MicroLessonNote5>>(STORAGE_KEYS.microNotes, {})
  );
  const [microQuestions, setMicroQuestions] = useState<Record<string, ArenaQuestion[]>>(() =>
    readLocalJson<Record<string, ArenaQuestion[]>>(STORAGE_KEYS.microQuestions, {})
  );
  const [completedLessonIds, setCompletedLessonIds] = useState<string[]>(() =>
    readLocalJson<string[]>(STORAGE_KEYS.completedLessons, [])
  );
  const [customHacks, setCustomHacks] = useState<MemoryHack[]>(() =>
    readLocalJson<MemoryHack[]>(STORAGE_KEYS.customHacks, [])
  );
  const [xpsState, setXpsState] = useState<XpsPersistentState>(() =>
    loadXpsPersistentState()
  );
  const [pdfState, setPdfState] = useState<PdfPersistentState>(() =>
    loadPdfPersistentState()
  );
  const [pendingPdfOpen, setPendingPdfOpen] = useState<PdfReaderTarget | null>(null);
  const [xpsNotes, setXpsNotes] = useState<Record<string, MicroLessonNote5>>(() =>
    readLocalJson<Record<string, MicroLessonNote5>>(STORAGE_KEYS.xpsNotes, {})
  );
  const [stats, setStats] = useState<{ xp: number; todayDate: string; todayCount: number }>(() => {
    const today = new Date().toISOString().slice(0, 10);
    const saved = readLocalJson<{ xp?: number; todayDate?: string; todayCount?: number }>(
      STORAGE_KEYS.stats,
      {}
    );
    return {
      xp: typeof saved.xp === 'number' ? saved.xp : 120,
      todayDate: today,
      todayCount: saved.todayDate === today && typeof saved.todayCount === 'number' ? saved.todayCount : 0,
    };
  });

  const [customFormulas, setCustomFormulas] = useState<FormulaItem[]>(() =>
    readLocalJson<FormulaItem[]>(STORAGE_KEYS.customFormulas, [])
  );
  const [pinnedIds, setPinnedIds] = useState<string[]>(() =>
    normalizePinnedFormulaIds(
      readLocalJson<string[]>(STORAGE_KEYS.pinnedIds, DEFAULT_PINNED_FORMULA_IDS)
    )
  );
  const [ankiCards, setAnkiCards] = useState<AnkiCard[]>(() =>
    readLocalJson<AnkiCard[]>(STORAGE_KEYS.ankiCards, [])
  );
  const [customArenaQuestions, setCustomArenaQuestions] = useState<ArenaQuestion[]>(() =>
    readLocalJson<ArenaQuestion[]>(STORAGE_KEYS.customArenaQuestions, [])
  );
  const [aiExplanations, setAiExplanations] = useState<
    Record<string, FormulaAiExplanation>
  >(() => loadFormulaExplanationsFromCache());

  const [aiLoadingId, setAiLoadingId] = useState<string | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>(
    () =>
      persistentConfig.appsScriptUrl && persistentConfig.lastSyncAt ? 'synced' : 'idle'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [formulaFilter, setFormulaFilter] = useState<FormulaFilter>('Tất cả');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToastMsg(message);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  // Focus Timer 45:00 interval
  useEffect(() => {
    if (!focusRunning) return;
    const id = window.setInterval(() => {
      setFocusSec((prev) => {
        if (prev <= 1) {
          setFocusRunning(false);
          showToast('⏱️ Hoàn thành phiên Focus 45 phút! (+50 XP)');
          setStats((st) => ({ ...st, xp: st.xp + 50 }));
          return FOCUS_DEFAULT_SEC;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [focusRunning, showToast]);

  // Sync theme
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(STORAGE_KEYS.theme, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.sidebarCollapsed,
        sidebarCollapsed ? '1' : '0'
      );
    } catch {
      // Ignore storage errors
    }
  }, [sidebarCollapsed]);

  // Persist state to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.persistentConfig, JSON.stringify(persistentConfig));
    } catch { /* ignore */ }
  }, [persistentConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.driveFiles, JSON.stringify(driveFiles));
    } catch { /* ignore */ }
  }, [driveFiles]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.customCases, JSON.stringify(customCases));
    } catch { /* ignore */ }
  }, [customCases]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.errorLogs, JSON.stringify(errorLogs));
    } catch { /* ignore */ }
  }, [errorLogs]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.retestSchedule,
        JSON.stringify(retestSchedule)
      );
    } catch { /* ignore */ }
  }, [retestSchedule]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.microVideos, JSON.stringify(microVideos));
    } catch { /* ignore */ }
  }, [microVideos]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.microNotes, JSON.stringify(microNotes));
    } catch { /* ignore */ }
  }, [microNotes]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.microQuestions, JSON.stringify(microQuestions));
    } catch { /* ignore */ }
  }, [microQuestions]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.completedLessons, JSON.stringify(completedLessonIds));
    } catch { /* ignore */ }
  }, [completedLessonIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.customHacks, JSON.stringify(customHacks));
    } catch { /* ignore */ }
  }, [customHacks]);

  useEffect(() => {
    saveXpsPersistentState(xpsState);
  }, [xpsState]);

  useEffect(() => {
    savePdfPersistentState(pdfState);
  }, [pdfState]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.xpsNotes, JSON.stringify(xpsNotes));
    } catch { /* ignore */ }
  }, [xpsNotes]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.stats, JSON.stringify(stats));
    } catch { /* ignore */ }
  }, [stats]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.customFormulas, JSON.stringify(customFormulas));
    } catch { /* ignore */ }
  }, [customFormulas]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.pinnedIds, JSON.stringify(pinnedIds));
    } catch { /* ignore */ }
  }, [pinnedIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.ankiCards, JSON.stringify(ankiCards));
    } catch { /* ignore */ }
  }, [ankiCards]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.customArenaQuestions,
        JSON.stringify(customArenaQuestions)
      );
    } catch { /* ignore */ }
  }, [customArenaQuestions]);

  useEffect(() => {
    saveFormulaExplanationsToCache(aiExplanations);
  }, [aiExplanations]);

  const isFormulaDrawerLocked = activeTab === 'arena' && arenaExamLocked;

  // Reset exam lock whenever leaving Đấu Trường B00
  useEffect(() => {
    if (activeTab !== 'arena' && arenaExamLocked) {
      setArenaExamLocked(false);
    }
  }, [activeTab, arenaExamLocked]);

  const handleToggleFormulaDrawer = useCallback(() => {
    if (isFormulaDrawerLocked && !drawerOpen) {
      showToast('🔒 Chế độ Thi thử đang khóa Tra nhanh — Bấm Nộp bài để tự động mở khóa!');
      return;
    }
    setDrawerOpen((prev) => !prev);
  }, [isFormulaDrawerLocked, drawerOpen, showToast]);

  // Global keyboard shortcuts: F toggles FormulaDrawer, Escape closes open overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (drawerOpen) setDrawerOpen(false);
        if (settingsOpen) setSettingsOpen(false);
        if (syncOpen) setSyncOpen(false);
        if (mobileMenuOpen) setMobileMenuOpen(false);
        return;
      }
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;
      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        handleToggleFormulaDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, settingsOpen, syncOpen, mobileMenuOpen, handleToggleFormulaDrawer]);

  const allFormulas = useMemo(
    () => [...customFormulas, ...DEFAULT_B00_FORMULAS],
    [customFormulas]
  );

  const allCases = useMemo(
    () => [...customCases, ...DEFAULT_DETECTIVE_CASES],
    [customCases]
  );

  const allHacks = useMemo(
    () => [...customHacks, ...DEFAULT_MEMORY_HACKS],
    [customHacks]
  );

  const allArenaQuestions = useMemo(
    () => [...customArenaQuestions, ...DEFAULT_ARENA_QUESTIONS],
    [customArenaQuestions]
  );

  const savedFronts = useMemo(
    () => new Set(ankiCards.map((c) => c.front.trim().toLowerCase())),
    [ankiCards]
  );

  const awardXp = useCallback(
    (amount: number, reason: string) => {
      setStats((prev) => ({ ...prev, xp: prev.xp + amount }));
      showToast(`+${amount} XP · ${reason}`);
    },
    [showToast]
  );

  const handleArenaAnswerRecorded = useCallback((questionId: string, correct: boolean) => {
    const today = getTodayIsoDate();
    setStats((prev) => ({
      xp: prev.xp + (correct ? 15 : 5),
      todayDate: today,
      todayCount: prev.todayDate === today ? prev.todayCount + 1 : 1,
    }));
    if (!correct) {
      setRetestSchedule((prev) => ({
        ...prev,
        [questionId]: {
          streak: 0,
          stage: 0,
          nextReviewDate: today,
          lastMissedAt: today,
        },
      }));
    }
  }, []);

  const handleUpdateRetestResult = useCallback(
    (questionId: string, passed: boolean) => {
      const today = getTodayIsoDate();
      setRetestSchedule((prev) => {
        const cur = prev[questionId] ?? {
          streak: 0,
          stage: 0 as const,
          nextReviewDate: today,
          lastMissedAt: today,
        };
        if (passed) {
          if (cur.stage >= 2) {
            const next = { ...prev };
            delete next[questionId];
            showToast(
              '🎉 Đã vượt đủ lộ trình 1–3–7 ngày! Xóa sổ câu sai khỏi hàng đợi (+30 XP).'
            );
            setStats((st) => ({ ...st, xp: st.xp + 30 }));
            return next;
          }
          const nextStage = (cur.stage + 1) as 1 | 2;
          const waitDays = SPACED_REVIEW_DAYS[cur.stage];
          const nextDate = addDaysIsoDate(today, waitDays);
          showToast(
            `🔥 Chính xác! Đã nâng lên mốc +${SPACED_REVIEW_DAYS[nextStage]} ngày · Hẹn ôn lại: ${nextDate}.`
          );
          setStats((st) => ({ ...st, xp: st.xp + 10 }));
          return {
            ...prev,
            [questionId]: {
              streak: cur.streak + 1,
              stage: nextStage,
              nextReviewDate: nextDate,
              lastMissedAt: cur.lastMissedAt,
            },
          };
        }
        return {
          ...prev,
          [questionId]: {
            streak: 0,
            stage: 0,
            nextReviewDate: today,
            lastMissedAt: today,
          },
        };
      });
    },
    [showToast]
  );

  const handleAddVariantToRetest = useCallback((variant: ArenaQuestion) => {
    const today = getTodayIsoDate();
    setCustomArenaQuestions((prev) => [variant, ...prev].slice(0, 150));
    setRetestSchedule((prev) => ({
      [variant.id]: {
        streak: 0,
        stage: 0,
        nextReviewDate: today,
        lastMissedAt: today,
      },
      ...prev,
    }));
  }, []);

  const handleTogglePin = useCallback(
    (id: string) => {
      setPinnedIds((prev) => {
        const exists = prev.includes(id);
        if (exists) {
          showToast('Đã bỏ ghim công thức.');
          return prev.filter((item) => item !== id);
        }
        showToast('Đã ghim vào danh sách 📌 Đã ghim.');
        return [id, ...prev];
      });
    },
    [showToast]
  );

  const handleSaveToAnki = useCallback(
    (formula: FormulaItem) => {
      const normalizedFront = formula.name.trim().toLowerCase();
      if (savedFronts.has(normalizedFront)) {
        showToast('Công thức này đã có trong Bộ thẻ Anki.');
        return;
      }
      const subjectTag = formula.subject
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, '_');
      const card: AnkiCard = {
        id: `anki_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: formula.subject,
        topic: formula.topic,
        front: formula.name,
        back: `${formula.formula}\n\nĐơn vị: ${formula.units}\n\n⚠️ Bẫy đề thi: ${formula.trap}`,
        tags: `B00 ${subjectTag}`,
        createdAt: new Date().toLocaleDateString('vi-VN'),
      };
      setAnkiCards((prev) => [card, ...prev]);
      showToast(`Đã lưu "${formula.name}" vào Bộ thẻ Anki.`);
    },
    [savedFronts, showToast]
  );

  const handleSaveConceptToAnki = useCallback(
    (concept: ConceptLookupResult) => {
      const normalizedFront = concept.ankiFront.trim().toLowerCase();
      if (savedFronts.has(normalizedFront)) {
        showToast('Khái niệm này đã có trong Bộ thẻ Anki.');
        return;
      }
      const subjectTag = concept.subject
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, '_');
      const card: AnkiCard = {
        id: `anki_concept_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: concept.subject,
        topic: 'Khái niệm B00',
        front: concept.ankiFront,
        back: `${concept.ankiBack}\n\n⚠️ Bẫy đề thi: ${concept.examTrap}`,
        tags: `B00 ${subjectTag} KhaiNiem`,
        createdAt: new Date().toLocaleDateString('vi-VN'),
      };
      setAnkiCards((prev) => [card, ...prev]);
      showToast(`Đã nạp 1 chạm "${concept.term}" vào Bộ thẻ Anki.`);
    },
    [savedFronts, showToast]
  );

  const handleSaveHackToAnki = useCallback(
    (hack: MemoryHack) => {
      const normalizedFront = hack.title.trim().toLowerCase();
      if (savedFronts.has(normalizedFront)) {
        showToast('Mẹo nhớ này đã có trong Bộ thẻ Anki.');
        return;
      }
      const subjectTag = hack.subject
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, '_');
      const card: AnkiCard = {
        id: `anki_hack_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        subject: hack.subject,
        topic: 'Hack Nhớ B00',
        front: hack.title,
        back: hack.rule,
        tags: `B00 ${subjectTag} HackNho`,
        createdAt: new Date().toLocaleDateString('vi-VN'),
      };
      setAnkiCards((prev) => [card, ...prev]);
      showToast(`Đã lưu mẹo "${hack.title}" vào Bộ thẻ Anki.`);
    },
    [savedFronts, showToast]
  );

  const handleAddAnkiCardsBatch = useCallback(
    (incoming: Omit<AnkiCard, 'id' | 'createdAt'>[]): number => {
      if (incoming.length === 0) return 0;
      const existingSet = new Set(ankiCards.map((c) => c.front.trim().toLowerCase()));
      const createdAt = new Date().toLocaleDateString('vi-VN');
      const uniqueNew: AnkiCard[] = [];
      incoming.forEach((item, idx) => {
        const key = item.front.trim().toLowerCase();
        if (!key || existingSet.has(key)) return;
        existingSet.add(key);
        uniqueNew.push({
          ...item,
          id: `anki_batch_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          createdAt,
        });
      });
      if (uniqueNew.length > 0) {
        setAnkiCards((prev) => [...uniqueNew, ...prev]);
      }
      return uniqueNew.length;
    },
    [ankiCards]
  );

  const handleRecordErrorLog = useCallback(
    (entryInput: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>) => {
      const today = getTodayIsoDate();
      const created: ErrorLogEntry = {
        ...entryInput,
        id: `err_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        date: today,
        reviewStage: 0,
        nextReviewDate: addDaysIsoDate(today, SPACED_REVIEW_DAYS[0]),
        synced: false,
        resolved: false,
      };
      setErrorLogs((prev) => [created, ...prev].slice(0, 200));

      if (persistentConfig.appsScriptUrl) {
        void pushErrorLogToAppsScript(persistentConfig, created).then((ok) => {
          if (ok) {
            setErrorLogs((prev) =>
              prev.map((item) =>
                item.id === created.id ? { ...item, synced: true } : item
              )
            );
          }
        });
      }
    },
    [persistentConfig]
  );

  const buildSyncPayload = useCallback(
    () => ({
      youtubeApiKey: persistentConfig.youtubeApiKey || '',
      xpsMasterSheetUrl: persistentConfig.xpsMasterSheetUrl || '',
      driveFolders: persistentConfig.driveFolders,
      vsatDate: persistentConfig.vsatDate,
      thptDate: persistentConfig.thptDate,
      dailyGoal: persistentConfig.dailyGoal,
      pinnedIds,
      customFormulas,
      customHacks,
      ankiCards,
      errorLogs: errorLogs.slice(0, 120),
      retestSchedule,
      microVideos,
      microNotes,
      xpsState,
      xpsPinnedCourseIds: xpsState.pinnedCourses,
      xpsNotes,
      pdfState,
      completedLessonIds,
      stats,
    }),
    [
      persistentConfig,
      pinnedIds,
      customFormulas,
      customHacks,
      ankiCards,
      errorLogs,
      retestSchedule,
      microVideos,
      microNotes,
      xpsState,
      xpsNotes,
      pdfState,
      completedLessonIds,
      stats,
    ]
  );

  const applySyncPayload = useCallback((parsed: Record<string, unknown>) => {
    const nowStr = new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setPersistentConfig((prev) => ({
      ...prev,
      youtubeApiKey:
        typeof parsed.youtubeApiKey === 'string' && parsed.youtubeApiKey.trim()
          ? parsed.youtubeApiKey.trim().slice(0, 120)
          : prev.youtubeApiKey,
      xpsMasterSheetUrl:
        typeof parsed.xpsMasterSheetUrl === 'string' && parsed.xpsMasterSheetUrl.trim()
          ? parsed.xpsMasterSheetUrl.trim().slice(0, 400)
          : prev.xpsMasterSheetUrl,
      driveFolders: Array.isArray(parsed.driveFolders)
        ? (parsed.driveFolders as PersistentConfig['driveFolders'])
        : prev.driveFolders,
      vsatDate: typeof parsed.vsatDate === 'string' ? parsed.vsatDate : prev.vsatDate,
      thptDate: typeof parsed.thptDate === 'string' ? parsed.thptDate : prev.thptDate,
      dailyGoal:
        typeof parsed.dailyGoal === 'number' && parsed.dailyGoal > 0
          ? parsed.dailyGoal
          : prev.dailyGoal,
      lastSyncAt: nowStr,
    }));
    if (Array.isArray(parsed.pinnedIds))
      setPinnedIds(normalizePinnedFormulaIds(parsed.pinnedIds as string[]));
    if (Array.isArray(parsed.customFormulas))
      setCustomFormulas(parsed.customFormulas as FormulaItem[]);
    if (Array.isArray(parsed.customHacks))
      setCustomHacks(parsed.customHacks as MemoryHack[]);
    if (Array.isArray(parsed.ankiCards)) setAnkiCards(parsed.ankiCards as AnkiCard[]);
    if (Array.isArray(parsed.errorLogs))
      setErrorLogs(parsed.errorLogs as ErrorLogEntry[]);
    if (parsed.retestSchedule && typeof parsed.retestSchedule === 'object') {
      setRetestSchedule(parsed.retestSchedule as Record<string, RetestScheduleItem>);
    } else if (parsed.retestStreaks && typeof parsed.retestStreaks === 'object') {
      const today = getTodayIsoDate();
      const migrated: Record<string, RetestScheduleItem> = {};
      Object.entries(parsed.retestStreaks as Record<string, number>).forEach(([qId, streak]) => {
        const st = Math.min(2, Math.max(0, Number(streak) || 0)) as 0 | 1 | 2;
        migrated[qId] = {
          streak: Number(streak) || 0,
          stage: st,
          nextReviewDate: today,
          lastMissedAt: today,
        };
      });
      setRetestSchedule(migrated);
    }
    if (parsed.microVideos && typeof parsed.microVideos === 'object') {
      setMicroVideos((prev) => ({
        ...prev,
        ...(parsed.microVideos as Record<string, string>),
      }));
    }
    if (parsed.microNotes && typeof parsed.microNotes === 'object') {
      setMicroNotes((prev) => ({
        ...prev,
        ...(parsed.microNotes as Record<string, MicroLessonNote5>),
      }));
    }
    if (parsed.xpsState && typeof parsed.xpsState === 'object') {
      const incoming = normalizeXpsPersistentState(parsed.xpsState);
      setXpsState((prev) => mergeXpsStates(prev, incoming));
    } else if (Array.isArray(parsed.xpsPinnedCourseIds)) {
      const legacyPinned = (parsed.xpsPinnedCourseIds as unknown[])
        .map((v) => String(v))
        .filter(Boolean);
      if (legacyPinned.length > 0) {
        setXpsState((prev) => ({
          ...prev,
          pinnedCourses: Array.from(new Set([...prev.pinnedCourses, ...legacyPinned])),
        }));
      }
    }
    if (parsed.xpsNotes && typeof parsed.xpsNotes === 'object') {
      setXpsNotes((prev) => ({
        ...prev,
        ...(parsed.xpsNotes as Record<string, MicroLessonNote5>),
      }));
    }
    if (parsed.pdfState && typeof parsed.pdfState === 'object') {
      const incomingPdf = normalizePdfPersistentState(parsed.pdfState);
      setPdfState((prev) => mergePdfStates(prev, incomingPdf));
    }
    if (Array.isArray(parsed.completedLessonIds)) {
      const incomingLessons = (parsed.completedLessonIds as unknown[])
        .map((v) => String(v))
        .filter(Boolean);
      setCompletedLessonIds((prev) =>
        Array.from(new Set([...prev, ...incomingLessons]))
      );
    }
  }, []);

  const latestSyncPayloadRef = useRef(buildSyncPayload());
  useEffect(() => {
    latestSyncPayloadRef.current = buildSyncPayload();
  }, [buildSyncPayload]);

  const triggerBackgroundCloudSync = useCallback(() => {
    if (
      !persistentConfig.appsScriptUrl ||
      !persistentConfig.syncUser ||
      !persistentConfig.syncPin
    ) {
      return;
    }
    const { appsScriptUrl, syncUser, syncPin } = persistentConfig;
    window.setTimeout(() => {
      setSyncStatus('syncing');
      void callB00AppsScript(appsScriptUrl, 'saveSyncData', {
        account: syncUser,
        pin: syncPin,
        payload: latestSyncPayloadRef.current,
      })
        .then(() => {
          const nowStr = new Date().toLocaleTimeString('vi-VN', {
            hour: '2-digit',
            minute: '2-digit',
          });
          setPersistentConfig((prev) => ({ ...prev, lastSyncAt: nowStr }));
          setSyncStatus('synced');
        })
        .catch(() => {
          setSyncStatus('error');
        });
    }, 450);
  }, [persistentConfig]);

  const xpsCompletedCount = useMemo(
    () => countCompletedXpsLessons(xpsState),
    [xpsState]
  );

  const handleUpdateXpsState = useCallback(
    (
      updater: (prev: XpsPersistentState) => XpsPersistentState,
      triggerSync = false
    ) => {
      setXpsState((prev) => {
        const next = updater(prev);
        return {
          ...next,
          updatedAt: next.updatedAt || Date.now(),
        };
      });
      if (triggerSync) {
        triggerBackgroundCloudSync();
      }
    },
    [triggerBackgroundCloudSync]
  );

  const handleUpdatePdfRecord = useCallback(
    (record: PdfReadingRecord, triggerSync = false) => {
      setPdfState((prev) => ({
        records: {
          ...prev.records,
          [record.docKey]: record,
        },
        updatedAt: Math.max(prev.updatedAt || 0, record.updatedAt || Date.now()),
      }));
      if (triggerSync) {
        triggerBackgroundCloudSync();
      }
    },
    [triggerBackgroundCloudSync]
  );

  const handleResumePdfFromDashboard = useCallback((rec: PdfReadingRecord) => {
    setPendingPdfOpen({
      docKey: rec.docKey,
      title: rec.title,
      sourceType: rec.sourceType,
      subject: rec.subject,
      driveFileId: rec.driveFileId,
      openUrl: rec.openUrl,
      localFileSize: rec.localFileSize,
      mimeType: 'application/pdf',
    });
    setActiveTab('drive');
  }, []);

  const handleSyncPush = useCallback(async () => {
    if (
      !persistentConfig.appsScriptUrl ||
      !persistentConfig.syncUser ||
      !persistentConfig.syncPin
    ) {
      showToast('Nhập Apps Script URL (⚙️ Cài đặt & Key), Tài khoản và PIN trước khi Push.');
      return;
    }
    setSyncBusy(true);
    setSyncStatus('syncing');
    try {
      await callB00AppsScript(persistentConfig.appsScriptUrl, 'saveSyncData', {
        account: persistentConfig.syncUser,
        pin: persistentConfig.syncPin,
        payload: buildSyncPayload(),
      });
      const nowStr = new Date().toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      setPersistentConfig((prev) => ({ ...prev, lastSyncAt: nowStr }));
      setSyncStatus('synced');
      showToast(`Đã đẩy dữ liệu lên B00_AppSync lúc ${nowStr}.`);
    } catch (err: unknown) {
      setSyncStatus('error');
      showToast(err instanceof Error ? err.message : 'Lỗi đồng bộ B00_AppSync.');
    } finally {
      setSyncBusy(false);
    }
  }, [persistentConfig, buildSyncPayload, showToast]);

  const handleSyncPull = useCallback(async () => {
    if (
      !persistentConfig.appsScriptUrl ||
      !persistentConfig.syncUser ||
      !persistentConfig.syncPin
    ) {
      showToast('Nhập Apps Script URL (⚙️ Cài đặt & Key), Tài khoản và PIN trước khi Pull.');
      return;
    }
    setSyncBusy(true);
    setSyncStatus('syncing');
    try {
      const res = await callB00AppsScript<{
        status?: string;
        payload?: string | Record<string, unknown>;
      }>(persistentConfig.appsScriptUrl, 'getSyncData', {
        account: persistentConfig.syncUser,
        pin: persistentConfig.syncPin,
      });
      if (res.status === 'empty' || !res.payload) {
        setSyncStatus('synced');
        showToast('Chưa có dữ liệu trên B00_AppSync cho tài khoản này.');
        return;
      }
      const parsed =
        typeof res.payload === 'string'
          ? (JSON.parse(res.payload) as Record<string, unknown>)
          : res.payload;
      applySyncPayload(parsed);
      setSyncStatus('synced');
      showToast('Đã tải thành công toàn bộ tiến độ từ B00_AppSync.');
    } catch (err: unknown) {
      setSyncStatus('error');
      showToast(err instanceof Error ? err.message : 'Lỗi tải từ B00_AppSync.');
    } finally {
      setSyncBusy(false);
    }
  }, [persistentConfig, applySyncPayload, showToast]);

  const handleCopyInstantSyncCode = useCallback(async () => {
    const json = JSON.stringify(buildSyncPayload());
    const encoded = 'B00SYNC_' + btoa(unescape(encodeURIComponent(json)));
    try {
      await navigator.clipboard.writeText(encoded);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = encoded;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    showToast('Đã copy Mã Đồng Bộ Nhanh (B00SYNC_...) vào clipboard.');
  }, [buildSyncPayload, showToast]);

  const handleApplyInstantSyncCode = useCallback(
    (rawCode: string) => {
      const clean = rawCode.trim();
      if (!clean.startsWith('B00SYNC_')) {
        showToast('Mã đồng bộ phải bắt đầu bằng B00SYNC_');
        return;
      }
      try {
        const jsonStr = decodeURIComponent(escape(atob(clean.slice(8))));
        const parsed = JSON.parse(jsonStr) as Record<string, unknown>;
        applySyncPayload(parsed);
        showToast('Đã nạp toàn bộ dữ liệu từ Mã Đồng Bộ Nhanh.');
        setSyncOpen(false);
      } catch {
        showToast('Mã Đồng Bộ Nhanh không hợp lệ hoặc bị cắt thiếu ký tự.');
      }
    },
    [applySyncPayload, showToast]
  );

  const handleImportConfigPackage = useCallback(
    (rawInput: string) => {
      try {
        const patch = decodeConfigPackage(rawInput);
        setPersistentConfig((prev) => ({
          ...prev,
          ...patch,
          driveFolders: patch.driveFolders ?? prev.driveFolders,
        }));
        showToast('Đã nạp toàn bộ Gói Cấu Hình 1 Chạm vào b00_persistent_config_v1.');
      } catch (err: unknown) {
        showToast(
          err instanceof Error ? err.message : 'Gói Cấu Hình B00_CFG:: không hợp lệ.'
        );
      }
    },
    [showToast]
  );

  // Auto-detect ?cfg=B00_CFG::... on initial load and clean URL
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const cfgParam = params.get('cfg');
      if (!cfgParam) return;
      try {
        const patch = decodeConfigPackage(cfgParam);
        setPersistentConfig((prev) => ({
          ...prev,
          ...patch,
          driveFolders: patch.driveFolders ?? prev.driveFolders,
        }));
        showToast('Đã tự động nạp Gói Cấu Hình (?cfg=...) vào b00_persistent_config_v1.');
      } catch (err: unknown) {
        showToast(
          err instanceof Error ? err.message : 'Tham số ?cfg= không hợp lệ.'
        );
      } finally {
        window.history.replaceState({}, '', getAppBaseUrl());
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [showToast]);

  const handleForcePwaUpdate = useCallback(async () => {
    if (pwaUpdating) return;
    setPwaUpdating(true);
    showToast('Đang đồng bộ nền (tối đa 2s) & làm mới cache PWA...');

    const hasCloudSync = Boolean(
      persistentConfig.appsScriptUrl &&
        persistentConfig.syncUser &&
        persistentConfig.syncPin
    );

    const backgroundSync = hasCloudSync
      ? async () => {
          await callB00AppsScript(persistentConfig.appsScriptUrl, 'saveSyncData', {
            account: persistentConfig.syncUser,
            pin: persistentConfig.syncPin,
            payload: buildSyncPayload(),
          });
        }
      : undefined;

    await performPwaSafeUpdate(backgroundSync);
  }, [pwaUpdating, persistentConfig, buildSyncPayload, showToast]);

  const handleExportJsonBackup = useCallback(() => {
    const blob = new Blob([JSON.stringify(buildSyncPayload(), null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `b00-arena-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Đã tải xuống file sao lưu .JSON.');
  }, [buildSyncPayload, showToast]);

  const handleImportJsonBackup = useCallback(
    (file: File) => {
      if (file.size > 5 * 1024 * 1024) {
        showToast('File sao lưu vượt quá giới hạn 5 MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || '{}')) as Record<string, unknown>;
          applySyncPayload(parsed);
          showToast('Đã khôi phục dữ liệu từ file sao lưu .JSON.');
          setSettingsOpen(false);
        } catch {
          showToast('File JSON không đúng định dạng.');
        }
      };
      reader.readAsText(file);
    },
    [applySyncPayload, showToast]
  );

  const handleExplainWithAi = useCallback(
    async (formula: FormulaItem) => {
      if (aiExplanations[formula.id]) {
        setAiExplanations((prev) => ({
          ...prev,
          [formula.id]: { ...prev[formula.id], cached: true },
        }));
        showToast('Đã tải bản giải thích từ bộ nhớ đệm 0ms.');
        return;
      }

      setAiLoadingId(formula.id);
      try {
        const res = await fetch('/api/explain-formula', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: formula.name,
            subject: formula.subject,
            topic: formula.topic,
            formula: formula.formula,
            units: formula.units,
            trap: formula.trap,
          }),
        });
        const data = (await res.json()) as {
          explanation?: string;
          model?: string;
          error?: string;
        };
        if (!res.ok || !data.explanation) {
          throw new Error(data.error || 'Không thể lấy lời giải thích từ AI.');
        }
        setAiExplanations((prev) => ({
          ...prev,
          [formula.id]: {
            text: data.explanation as string,
            model: data.model || 'gemini-3.5-flash-lite',
            cached: false,
          },
        }));
      } catch (err: unknown) {
        showToast(err instanceof Error ? err.message : 'Lỗi kết nối AI giải thích.');
      } finally {
        setAiLoadingId(null);
      }
    },
    [aiExplanations, showToast]
  );

  const handleOpenFormulaForSubject = useCallback(
    (subject: FormulaFilter, query = '') => {
      setFormulaFilter(subject);
      setSearchQuery(query);
      setDrawerOpen(true);
    },
    []
  );

  const handleOpenFormulaHint = useCallback((query: string) => {
    setFormulaFilter('Tất cả');
    setSearchQuery(query);
    setDrawerOpen(true);
  }, []);

  const formulaWorkspaceProps = {
    formulas: allFormulas,
    pinnedIds,
    savedFronts,
    aiExplanations,
    aiLoadingId,
    searchQuery,
    onSearchChange: setSearchQuery,
    activeFilter: formulaFilter,
    onFilterChange: setFormulaFilter,
    onTogglePin: handleTogglePin,
    onSaveToAnki: handleSaveToAnki,
    onExplainWithAi: handleExplainWithAi,
    onAddCustomFormula: (item: Omit<FormulaItem, 'id' | 'custom'>) => {
      const created: FormulaItem = {
        ...item,
        id: `custom_${Date.now()}`,
        custom: true,
      };
      setCustomFormulas((prev) => [created, ...prev]);
      setPinnedIds((prev) => [created.id, ...prev]);
      showToast(`Đã thêm và ghim công thức "${created.name}".`);
    },
    onDeleteCustomFormula: (id: string) => {
      setCustomFormulas((prev) => prev.filter((item) => item.id !== id));
      setPinnedIds((prev) => prev.filter((pid) => pid !== id));
      showToast('Đã xóa công thức tự thêm.');
    },
  };

  const todayIso = getTodayIsoDate();
  const retestCount = Object.values(retestSchedule).filter((item) =>
    isDueForReview(item.nextReviewDate, todayIso)
  ).length;
  const openErrorCount = errorLogs.filter((e) => !e.resolved).length;

  const handleQuickCloudSync = useCallback(() => {
    if (
      persistentConfig.appsScriptUrl &&
      persistentConfig.syncUser &&
      persistentConfig.syncPin
    ) {
      void handleSyncPush();
    } else {
      setSyncOpen(true);
    }
  }, [persistentConfig, handleSyncPush]);

  const handleToggleSidebarOrMenu = useCallback(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setMobileMenuOpen((prev) => !prev);
      return;
    }
    setSidebarCollapsed((prev) => !prev);
  }, []);

  const handleArenaStartSolving = useCallback(() => {
    setSidebarCollapsed(true);
  }, []);

  // Grouped iPadOS Left Sidebar Navigation (preserving 100% of all existing modules!)
  type NavGroupItem = {
    id: AppModuleId;
    icon: string;
    name: string;
    label: string;
    shortLabel: string;
    badge?: string;
  };

  const navGroups: { title: string; items: NavGroupItem[] }[] = [
    {
      title: 'LUYỆN TẬP',
      items: [
        {
          id: 'home',
          icon: '🏠',
          name: 'Trung tâm',
          label: '🏠 Trung tâm',
          shortLabel: '🏠 Trung tâm',
        },
        {
          id: 'arena',
          icon: '⚔️',
          name: 'Đấu trường B00',
          label: '⚔️ Đấu trường B00',
          shortLabel: '⚔️ Đấu trường',
        },
        {
          id: 'cases',
          icon: '🕵️',
          name: 'Phá án B00',
          label: '🕵️ Phá án B00',
          shortLabel: '🕵️ Phá án',
        },
      ],
    },
    {
      title: 'HỌC SÂU',
      items: [
        {
          id: 'micro',
          icon: '🎬',
          name: 'Học vi mô',
          label: '🎬 Học vi mô qua Video',
          shortLabel: '🎬 Học vi mô',
        },
        {
          id: 'xps',
          icon: '🎓',
          name: 'Kho 2K9 XPS',
          label: '🎓 Kho Khóa 2K9 XPS',
          shortLabel: '🎓 2K9 XPS',
          badge:
            xpsCompletedCount > 0
              ? `✓${xpsCompletedCount}`
              : xpsState.pinnedCourses.length > 0
                ? `⭐${xpsState.pinnedCourses.length}`
                : undefined,
        },
        {
          id: 'feynman',
          icon: '🐣',
          name: 'Feynman',
          label: '🐣 Feynman & Hỏi Đáp Trọng Tâm',
          shortLabel: '🐣 Feynman',
        },
        {
          id: 'retest',
          icon: '🔥',
          name: 'Error Log',
          label: '🔥 Trả Thù Lỗi Cũ & Error Log',
          shortLabel: '🔥 Error Log',
          badge:
            retestCount + openErrorCount > 0
              ? String(retestCount + openErrorCount)
              : undefined,
        },
        {
          id: 'hacks',
          icon: '🧠',
          name: 'Hack nhớ',
          label: '🧠 Hack nhớ',
          shortLabel: '🧠 Hack nhớ',
        },
      ],
    },
    {
      title: 'TÀI NGUYÊN',
      items: [
        {
          id: 'formulas',
          icon: '📐',
          name: 'Công thức',
          label: '📐 Bảng Công Thức',
          shortLabel: '📐 Công thức',
        },
        {
          id: 'drive',
          icon: '📂',
          name: 'Thư viện Drive',
          label: '📂 Thư viện Drive',
          shortLabel: '📂 Drive',
          badge: driveFiles.length > 0 ? String(driveFiles.length) : undefined,
        },
        {
          id: 'simlab',
          icon: '🔬',
          name: 'Mô phỏng',
          label: '🔬 Phòng Mô Phỏng',
          shortLabel: '🔬 Mô phỏng',
        },
        {
          id: 'anki',
          icon: '🗂️',
          name: 'Thẻ Anki',
          label: '🗂️ Thẻ Anki',
          shortLabel: '🗂️ Anki',
          badge: ankiCards.length > 0 ? String(ankiCards.length) : undefined,
        },
      ],
    },
  ];

  const allNavItems = navGroups.flatMap((g) => g.items);
  const activeNavMeta = allNavItems.find((item) => item.id === activeTab) ?? allNavItems[0];

  const STUDY_GROUP_TABS: { id: AppModuleId; icon: string; label: string }[] = [
    { id: 'micro', icon: '🎬', label: 'Học vi mô' },
    { id: 'xps', icon: '🎓', label: 'Kho 2K9 XPS' },
    { id: 'drive', icon: '📂', label: 'Drive' },
    { id: 'hacks', icon: '🧠', label: 'Hack nhớ' },
    { id: 'formulas', icon: '📐', label: 'Công thức' },
    { id: 'simlab', icon: '🔬', label: 'Mô phỏng' },
    { id: 'anki', icon: '🗂️', label: 'Anki' },
  ];

  const DETECTIVE_GROUP_TABS: { id: AppModuleId; icon: string; label: string }[] = [
    { id: 'cases', icon: '🕵️', label: 'Phá án B00' },
    { id: 'feynman', icon: '🐣', label: 'Feynman & Hỏi Đáp' },
  ];

  const inStudyGroup = STUDY_GROUP_TABS.some((t) => t.id === activeTab);
  const inDetectiveGroup = DETECTIVE_GROUP_TABS.some((t) => t.id === activeTab);

  // 5-Tab Bottom Bar & Core Notebook Navigation
  const bottomFiveTabs: {
    key: 'today' | 'study' | 'arena' | 'cases' | 'progress';
    targetTab: AppModuleId;
    label: string;
    active: boolean;
    badge?: string;
    renderIcon: (cls: string) => React.ReactNode;
  }[] = [
    {
      key: 'today',
      targetTab: 'home',
      label: 'Hôm nay',
      active: activeTab === 'home',
      renderIcon: (cls) => <NavSunIcon className={cls} />,
    },
    {
      key: 'study',
      targetTab: inStudyGroup ? activeTab : 'micro',
      label: 'Học',
      active: inStudyGroup,
      renderIcon: (cls) => <NavBookIcon className={cls} />,
    },
    {
      key: 'arena',
      targetTab: 'arena',
      label: 'Đấu trường',
      active: activeTab === 'arena',
      renderIcon: (cls) => <NavArenaIcon className={cls} />,
    },
    {
      key: 'cases',
      targetTab: inDetectiveGroup ? activeTab : 'cases',
      label: 'Phá án',
      active: inDetectiveGroup,
      renderIcon: (cls) => <NavDetectiveIcon className={cls} />,
    },
    {
      key: 'progress',
      targetTab: 'retest',
      label: 'Tiến độ',
      active: activeTab === 'retest',
      badge:
        retestCount + openErrorCount > 0
          ? String(retestCount + openErrorCount)
          : undefined,
      renderIcon: (cls) => <NavProgressIcon className={cls} />,
    },
  ];

  const renderSidebarIcon = (id: AppModuleId, fallbackEmoji: string) => {
    switch (id) {
      case 'home':
        return <NavSunIcon className="w-5 h-5 shrink-0" />;
      case 'micro':
        return <NavBookIcon className="w-5 h-5 shrink-0" />;
      case 'arena':
        return <NavArenaIcon className="w-5 h-5 shrink-0" />;
      case 'cases':
        return <NavDetectiveIcon className="w-5 h-5 shrink-0" />;
      case 'retest':
        return <NavProgressIcon className="w-5 h-5 shrink-0" />;
      default:
        return (
          <span className="text-[17px] leading-none shrink-0 w-5 text-center">
            {fallbackEmoji}
          </span>
        );
    }
  };

  const syncDotClass =
    syncBusy || syncStatus === 'syncing'
      ? 'bg-amber-400 animate-pulse'
      : syncStatus === 'error'
        ? 'bg-[#E11D48]'
        : persistentConfig.appsScriptUrl &&
            (syncStatus === 'synced' || Boolean(persistentConfig.lastSyncAt))
          ? 'bg-[#16A34A]'
          : persistentConfig.appsScriptUrl
            ? 'bg-amber-400'
            : 'bg-slate-400';

  return (
    <div className="min-h-screen flex flex-col">
      {/* PLAYFUL NEO-BRUTALIST NOTEBOOK HEADER */}
      <header className="sticky top-0 z-40 h-[58px] bg-[#FCF9F2] dark:bg-[#171B22] border-b-2 border-[#1B2430] dark:border-[#3E4A5E]">
        <div className="h-full px-3 sm:px-4 flex items-center justify-between gap-2">
          {/* Left: Sidebar Toggle (md+) + Bold B00 + Forest-Green Mascot */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleToggleSidebarOrMenu}
              title={
                sidebarCollapsed
                  ? 'Mở rộng thanh điều hướng'
                  : 'Thu gọn thanh điều hướng'
              }
              aria-label="Đóng/mở thanh điều hướng bên trái"
              className="hidden md:inline-flex nb-btn nb-btn-soft w-10 h-10 !rounded-[12px] items-center justify-center text-base leading-none shrink-0"
            >
              ◧
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('home')}
              aria-label="Về trang Hôm nay B00 Arena"
              className="inline-flex items-center gap-1.5 cursor-pointer shrink-0 group py-1"
            >
              <span className="font-display font-extrabold text-[22px] sm:text-[24px] tracking-[-0.03em] leading-none text-[#1B2430] dark:text-[#F1EFE9]">
                B00
              </span>
              <B00MascotSvg
                variant="logo"
                className="w-8 h-8 sm:w-9 sm:h-9 transition-transform duration-150 group-hover:-rotate-6"
              />
            </button>

            <span
              aria-hidden="true"
              className="hidden lg:inline text-[#1B2430]/35 dark:text-[#AEB7C4]/40 font-bold select-none shrink-0"
            >
              /
            </span>

            <span className="hidden lg:inline-block text-xs font-display font-bold text-[#4A5568] dark:text-[#AEB7C4] truncate max-w-[200px]">
              {activeNavMeta.name}
            </span>
          </div>

          {/* Right: Sticker Focus Timer + 📐 Tra công thức + ⚙️ Cài đặt */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* 1. Sticker Focus Timer (45:00) */}
            <button
              type="button"
              onClick={() => setFocusRunning((prev) => !prev)}
              onDoubleClick={() => {
                setFocusRunning(false);
                setFocusSec(FOCUS_DEFAULT_SEC);
                showToast('⏱️ Đã đặt lại Focus Timer về 45:00.');
              }}
              title={
                focusRunning
                  ? 'Đang chạy · Chạm để tạm dừng · Nhấn đúp để đặt lại 45:00'
                  : 'Focus Timer · Chạm để bắt đầu 45:00 · Nhấn đúp để đặt lại'
              }
              aria-label={
                focusRunning
                  ? `Tạm dừng Focus Timer (${formatFocusTime(focusSec)})`
                  : `Chạy Focus Timer (${formatFocusTime(focusSec)})`
              }
              className={`nb-btn h-10 px-2.5 sm:px-3.5 !rounded-full inline-flex items-center gap-1.5 text-xs font-mono font-bold tabular-nums whitespace-nowrap shrink-0 ${
                focusRunning ? 'nb-btn-yellow' : 'nb-btn-soft'
              }`}
            >
              <span aria-hidden="true">⏱️</span>
              <span>{formatFocusTime(focusSec)}</span>
              {focusRunning ? (
                <Pause className="w-3 h-3 shrink-0" />
              ) : (
                <Play className="w-3 h-3 shrink-0" />
              )}
            </button>

            {/* 2. 📐 Tra công thức */}
            <button
              type="button"
              onClick={handleToggleFormulaDrawer}
              title={
                isFormulaDrawerLocked
                  ? 'Chế độ Thi thử đang khóa Tra nhanh — Bấm Nộp bài để mở lại'
                  : 'Mở ngăn kéo Tra nhanh Công thức (Phím F)'
              }
              aria-label="Tra công thức nhanh"
              className={`nb-btn h-10 px-2.5 sm:px-3.5 inline-flex items-center gap-1.5 text-xs font-display font-bold whitespace-nowrap shrink-0 ${
                isFormulaDrawerLocked
                  ? 'nb-btn-soft opacity-60'
                  : 'nb-btn-primary'
              }`}
            >
              <span aria-hidden="true">{isFormulaDrawerLocked ? '🔒' : '📐'}</span>
              <span className="hidden sm:inline">Tra công thức</span>
            </button>

            {/* 3. ⚙️ Cài đặt */}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              title="Cài đặt & API Key (b00_persistent_config_v1)"
              aria-label="Mở Cài đặt và API Key"
              className="nb-btn nb-btn-soft h-10 px-2.5 sm:px-3 inline-flex items-center justify-center gap-1.5 text-xs font-display font-bold shrink-0"
            >
              <span aria-hidden="true" className="text-sm leading-none">
                ⚙️
              </span>
              <span className="hidden sm:inline">Cài đặt</span>
            </button>
          </div>
        </div>
      </header>

      {/* BODY SHELL: NOTEBOOK LEFT SIDEBAR (>= 768px) + MAIN WORKSPACE */}
      <div className="flex-1 flex min-w-0">
        {/* Left Collapsible Neo-Brutalist Sidebar on iPad (>= 768px) & Desktop */}
        <aside
          aria-label="Thanh điều hướng bên trái B00 Arena"
          className={`hidden md:flex flex-col justify-between shrink-0 sticky top-[58px] h-[calc(100vh-58px)] bg-[#FCF9F2] dark:bg-[#171B22] border-r-2 border-[#1B2430] dark:border-[#3E4A5E] transition-[width] duration-200 z-30 ${
            sidebarCollapsed ? 'w-[70px]' : 'w-[224px]'
          }`}
        >
          <nav className="flex-1 overflow-y-auto py-3.5 px-2.5 space-y-4">
            {navGroups.map((group, gIdx) => (
              <div
                key={group.title}
                className={
                  gIdx > 0 && sidebarCollapsed
                    ? 'pt-2.5 border-t-2 border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E] space-y-1.5'
                    : 'space-y-1.5'
                }
              >
                {!sidebarCollapsed && (
                  <div className="px-2 pb-0.5 nb-eyebrow text-[#4A5568] dark:text-[#AEB7C4] select-none">
                    {group.title}
                  </div>
                )}

                {group.items.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveTab(item.id)}
                      title={item.name}
                      aria-label={item.name}
                      aria-current={active ? 'page' : undefined}
                      className={`group relative w-full min-h-[44px] rounded-[14px] flex items-center transition-all cursor-pointer ${
                        sidebarCollapsed
                          ? 'justify-center px-0'
                          : 'justify-between gap-2 px-3'
                      } ${
                        active
                          ? 'bg-white dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#E5C54A] shadow-[3px_3px_0_0_#FDE46B] dark:shadow-[3px_3px_0_0_#0E1116] text-[#1B2430] dark:text-[#F1EFE9] font-extrabold'
                          : 'border-2 border-transparent text-[#1B2430] dark:text-[#F1EFE9] hover:bg-[#F3EEE2] dark:hover:bg-[#262D38] font-semibold'
                      }`}
                    >
                      <span
                        className={`flex items-center ${
                          sidebarCollapsed ? 'justify-center' : 'gap-2.5 min-w-0'
                        }`}
                      >
                        {renderSidebarIcon(item.id, item.icon)}
                        {!sidebarCollapsed && (
                          <span
                            className={`text-[13.5px] font-display truncate ${
                              active ? 'mark-yellow' : ''
                            }`}
                          >
                            {item.name}
                          </span>
                        )}
                      </span>

                      {!sidebarCollapsed && item.badge && (
                        <span className="font-mono text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-[8px] border-[1.5px] border-[#1B2430] dark:border-[#3E4A5E] bg-[#FDE46B] text-[#1B2430] shrink-0">
                          {item.badge}
                        </span>
                      )}

                      {sidebarCollapsed && item.badge && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1 right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#E11D48] border border-[#1B2430] text-white font-mono text-[9px] font-bold flex items-center justify-center tabular-nums"
                        >
                          {item.badge}
                        </span>
                      )}

                      {sidebarCollapsed && (
                        <span
                          role="tooltip"
                          className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity absolute left-[64px] z-50 px-2.5 py-1.5 rounded-[10px] bg-[#1B2430] text-[#FCF9F2] border-2 border-[#1B2430] text-xs font-display font-bold whitespace-nowrap"
                        >
                          {item.name}
                          {item.badge ? ` (${item.badge})` : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Sidebar Footer: B00_AppSync Manager + Theme Switch */}
          <div className="p-2.5 border-t-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-2">
            <button
              type="button"
              onClick={handleQuickCloudSync}
              onContextMenu={(e) => {
                e.preventDefault();
                setSyncOpen(true);
              }}
              title="Đồng bộ đám mây B00_AppSync (Chạm để đồng bộ · Bấm nút quản lý trong Cài đặt)"
              className={`nb-btn nb-btn-soft w-full min-h-[42px] flex items-center text-xs font-display font-bold ${
                sidebarCollapsed ? 'justify-center px-0' : 'justify-between px-3'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <span aria-hidden="true">☁️</span>
                {!sidebarCollapsed && <span className="truncate">B00_AppSync</span>}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-[#4A5568] dark:text-[#AEB7C4]">
                <span className={`w-2.5 h-2.5 rounded-full border border-[#1B2430] ${syncDotClass}`} />
                {!sidebarCollapsed && (persistentConfig.lastSyncAt || 'Cài đặt')}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title={theme === 'dark' ? 'Chuyển Sổ Tay Sáng' : 'Chuyển Sổ Tay Đêm'}
              className={`nb-btn nb-btn-soft w-full min-h-[40px] flex items-center text-xs font-display font-bold ${
                sidebarCollapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
              }`}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 text-[#E5C54A] shrink-0" />
                  {!sidebarCollapsed && <span>Sổ tay Sáng</span>}
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 text-[#2F6F4E] shrink-0" />
                  {!sidebarCollapsed && <span>Sổ tay Đêm</span>}
                </>
              )}
            </button>
          </div>
        </aside>

        {/* MAIN WORKSPACE */}
        <main className="flex-1 min-w-0 w-full px-3 sm:px-5 lg:px-7 py-4 sm:py-6 pb-28 md:pb-10">
          <div className="max-w-[1380px] mx-auto space-y-4">
            {/* Compact Sub-Tab Switcher for "Học" umbrella group */}
            {inStudyGroup && (
              <div
                aria-label="Chuyển nhanh trong mục Học"
                className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar"
              >
                {STUDY_GROUP_TABS.map((sub) => {
                  const isSubActive = activeTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setActiveTab(sub.id)}
                      className={`nb-btn px-3.5 py-2 text-xs font-display font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                        isSubActive ? 'nb-btn-yellow' : 'nb-btn-soft'
                      }`}
                    >
                      <span aria-hidden="true">{sub.icon}</span>
                      <span>{sub.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Compact Sub-Tab Switcher for "Phá án" umbrella group */}
            {inDetectiveGroup && (
              <div
                aria-label="Chuyển nhanh trong mục Phá án"
                className="flex items-center gap-2 overflow-x-auto pb-1"
              >
                {DETECTIVE_GROUP_TABS.map((sub) => {
                  const isSubActive = activeTab === sub.id;
                  return (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => setActiveTab(sub.id)}
                      className={`nb-btn px-3.5 py-2 text-xs font-display font-bold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                        isSubActive ? 'nb-btn-yellow' : 'nb-btn-soft'
                      }`}
                    >
                      <span aria-hidden="true">{sub.icon}</span>
                      <span>{sub.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

        {activeTab === 'home' && (
          <HubDashboardWorkspace
            config={persistentConfig}
            xp={stats.xp}
            todayCount={stats.todayCount}
            errorLogs={errorLogs}
            retestCount={retestCount}
            ankiCount={ankiCards.length}
            driveFilesCount={driveFiles.length}
            pinnedCount={pinnedIds.length}
            xpsCompletedCount={xpsCompletedCount}
            microCompletedCount={completedLessonIds.length}
            microTotalCount={DEFAULT_MICRO_LESSONS.length}
            pdfState={pdfState}
            onResumePdf={handleResumePdfFromDashboard}
            onNavigate={setActiveTab}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenSync={() => setSyncOpen(true)}
            onAwardXp={awardXp}
            onNotify={showToast}
          />
        )}

        {activeTab === 'micro' && (
          <MicroVideoWorkspace
            lessons={DEFAULT_MICRO_LESSONS}
            config={persistentConfig}
            savedVideos={microVideos}
            savedNotes={microNotes}
            lessonQuestions={microQuestions}
            completedLessonIds={completedLessonIds}
            ankiCards={ankiCards}
            savedFronts={savedFronts}
            onSaveVideoUrl={(lessonId, url) =>
              setMicroVideos((prev) => ({ ...prev, [lessonId]: url }))
            }
            onSaveLessonNote={(lessonId, note) =>
              setMicroNotes((prev) => ({ ...prev, [lessonId]: note }))
            }
            onAppendLessonQuestions={(lessonId, items) =>
              setMicroQuestions((prev) => ({
                ...prev,
                [lessonId]: [...(prev[lessonId] ?? []), ...items].slice(-40),
              }))
            }
            onPushQuestionsToArena={(items) =>
              setCustomArenaQuestions((prev) => [...items, ...prev].slice(0, 150))
            }
            onToggleLessonCompleted={(lessonId) => {
              setCompletedLessonIds((prev) => {
                const exists = prev.includes(lessonId);
                if (exists) return prev.filter((id) => id !== lessonId);
                awardXp(20, 'Hoàn thành bài Học Vi Mô');
                return [...prev, lessonId];
              });
              triggerBackgroundCloudSync();
            }}
            onAddAnkiCardsBatch={handleAddAnkiCardsBatch}
            onDeleteAnkiCard={(id) => {
              setAnkiCards((prev) => prev.filter((c) => c.id !== id));
              showToast('Đã xóa thẻ khỏi bộ Anki bài học.');
            }}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onJumpToFeynman={(subj, topic) => {
              setFeynmanContext({ subject: subj, topic, nonce: Date.now() });
              setActiveTab('feynman');
            }}
            onJumpToArena={() => setActiveTab('arena')}
            onOpenSettings={() => setSettingsOpen(true)}
            onTriggerBackgroundSync={triggerBackgroundCloudSync}
            onNotify={showToast}
          />
        )}

        {activeTab === 'xps' && (
          <XpsCoursesWorkspace
            config={persistentConfig}
            xpsState={xpsState}
            pdfState={pdfState}
            savedNotes={xpsNotes}
            savedFronts={savedFronts}
            onUpdateXpsState={handleUpdateXpsState}
            onUpdatePdfRecord={handleUpdatePdfRecord}
            onSaveLessonNote={(lessonKey, note) =>
              setXpsNotes((prev) => ({ ...prev, [lessonKey]: note }))
            }
            onAddAnkiCardsBatch={handleAddAnkiCardsBatch}
            onSaveConceptToAnki={handleSaveConceptToAnki}
            onPushQuestionsToArena={(items) =>
              setCustomArenaQuestions((prev) => [...items, ...prev].slice(0, 150))
            }
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onOpenSettings={() => setSettingsOpen(true)}
            onTriggerBackgroundSync={triggerBackgroundCloudSync}
            onNotify={showToast}
          />
        )}

        {activeTab === 'arena' && (
          <ArenaWorkspace
            questions={allArenaQuestions}
            errorLogs={errorLogs}
            onImportQuestions={(items) =>
              setCustomArenaQuestions((prev) => [...items, ...prev].slice(0, 150))
            }
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onExamLockChange={setArenaExamLocked}
            onStartSolving={handleArenaStartSolving}
            onRecordErrorLog={handleRecordErrorLog}
            onAnswerRecorded={handleArenaAnswerRecorded}
            onNotify={showToast}
          />
        )}

        {activeTab === 'retest' && (
          <RetestErrorLogWorkspace
            questions={allArenaQuestions}
            retestSchedule={retestSchedule}
            errorLogs={errorLogs}
            config={persistentConfig}
            onUpdateRetestResult={handleUpdateRetestResult}
            onAddVariantQuestion={handleAddVariantToRetest}
            onAddManualError={handleRecordErrorLog}
            onToggleResolveError={(id) =>
              setErrorLogs((prev) =>
                prev.map((e) => (e.id === id ? { ...e, resolved: !e.resolved } : e))
              )
            }
            onDeleteError={(id) => {
              setErrorLogs((prev) => prev.filter((e) => e.id !== id));
              showToast('Đã xóa dòng khỏi Error_Log.');
            }}
            onMarkErrorsSynced={(ids) => {
              const idSet = new Set(ids);
              setErrorLogs((prev) =>
                prev.map((e) => (idSet.has(e.id) ? { ...e, synced: true } : e))
              );
            }}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onJumpToArena={() => setActiveTab('arena')}
            onNotify={showToast}
          />
        )}

        {activeTab === 'feynman' && (
          <FeynmanWorkspace
            key={`${feynmanContext.subject}_${feynmanContext.topic ?? ''}_${feynmanContext.nonce}`}
            initialSubject={feynmanContext.subject}
            initialTopic={feynmanContext.topic}
            onAwardXp={awardXp}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onSaveGapToAnki={(card) => {
              const added = handleAddAnkiCardsBatch([card]);
              if (added > 0) {
                showToast(`➕ Đã lưu điểm hổng "${card.front.slice(0, 40)}" thành thẻ Anki!`);
                triggerBackgroundCloudSync();
                return true;
              }
              showToast('Thẻ Anki với mặt trước này đã tồn tại.');
              return false;
            }}
            onNotify={showToast}
          />
        )}

        {activeTab === 'hacks' && (
          <MemoryHacksWorkspace
            hacks={allHacks}
            savedFronts={savedFronts}
            onAddCustomHack={(hack) => {
              setCustomHacks((prev) => [
                { ...hack, id: `hack_custom_${Date.now()}`, custom: true },
                ...prev,
              ]);
              showToast(`Đã lưu mẹo nhớ "${hack.title}".`);
            }}
            onDeleteCustomHack={(id) => {
              setCustomHacks((prev) => prev.filter((h) => h.id !== id));
              showToast('Đã xóa mẹo nhớ tự thêm.');
            }}
            onSaveHackToAnki={handleSaveHackToAnki}
          />
        )}

        {activeTab === 'cases' && (
          <DetectiveCaseWorkspace
            cases={allCases}
            onAddCase={(cs) => setCustomCases((prev) => [cs, ...prev])}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onRecordErrorLog={handleRecordErrorLog}
            onSaveConceptToAnki={handleSaveConceptToAnki}
            savedFronts={savedFronts}
            onNotify={showToast}
          />
        )}

        {activeTab === 'drive' && (
          <DriveLibraryWorkspace
            config={persistentConfig}
            driveFiles={driveFiles}
            pdfState={pdfState}
            pendingPdfOpen={pendingPdfOpen}
            onClearPendingPdfOpen={() => setPendingPdfOpen(null)}
            savedFronts={savedFronts}
            onUpdateConfig={setPersistentConfig}
            onUpdateDriveFiles={setDriveFiles}
            onUpdatePdfRecord={handleUpdatePdfRecord}
            onSaveConceptToAnki={handleSaveConceptToAnki}
            onAddAnkiCardsBatch={handleAddAnkiCardsBatch}
            onPushQuestionsToArena={(items) =>
              setCustomArenaQuestions((prev) => [...items, ...prev].slice(0, 150))
            }
            onSyncPush={handleSyncPush}
            onSyncPull={handleSyncPull}
            syncBusy={syncBusy}
            onOpenFormulaForSubject={handleOpenFormulaForSubject}
            onNotify={showToast}
          />
        )}

        {activeTab === 'formulas' && <FormulaWorkspace {...formulaWorkspaceProps} />}

        {activeTab === 'simlab' && (
          <SimLabWorkspace onOpenFormulaHint={handleOpenFormulaHint} />
        )}

        {activeTab === 'anki' && (
          <AnkiDeckView
            cards={ankiCards}
            onDeleteCard={(id) => {
              setAnkiCards((prev) => prev.filter((c) => c.id !== id));
              showToast('Đã xóa thẻ Anki.');
            }}
            onClearAll={() => {
              setAnkiCards([]);
              showToast('Đã xóa toàn bộ thẻ Anki.');
            }}
            onOpenFormulas={() => setActiveTab('formulas')}
          />
        )}
          </div>
        </main>
      </div>

      {/* 5-TAB NOTEBOOK BOTTOM BAR (< 768px) */}
      <nav
        aria-label="Điều hướng 5 tab chính B00 Arena"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FCF9F2] dark:bg-[#171B22] border-t-2 border-[#1B2430] dark:border-[#3E4A5E] px-1.5 pt-1.5 pb-2"
      >
        <div className="grid grid-cols-5 gap-1">
          {bottomFiveTabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.targetTab)}
              aria-current={tab.active ? 'page' : undefined}
              className="relative min-h-[52px] flex flex-col items-center justify-center py-1 rounded-[12px] text-[#1B2430] dark:text-[#F1EFE9] transition-transform active:translate-y-0.5 cursor-pointer"
            >
              <span className="relative">
                {tab.renderIcon('w-6 h-6')}
                {tab.badge && (
                  <span className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#E11D48] border border-[#1B2430] text-white font-mono text-[9px] font-bold flex items-center justify-center tabular-nums">
                    {tab.badge}
                  </span>
                )}
              </span>
              <span
                className={`mt-1 text-[10.5px] font-display leading-none truncate max-w-full ${
                  tab.active
                    ? 'mark-yellow font-extrabold text-[#1B2430]'
                    : 'font-bold text-[#4A5568] dark:text-[#AEB7C4]'
                }`}
              >
                {tab.label}
              </span>
            </button>
          ))}
        </div>
      </nav>

      {/* Slide-over Quick Formula Drawer — preserves active page timer & answers */}
      <FormulaDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onOpenFullTab={() => {
          setDrawerOpen(false);
          setActiveTab('formulas');
        }}
        {...formulaWorkspaceProps}
      />

      {/* Header Modals: ⚙️ Cài đặt & Key, ☁️ Đồng bộ B00_AppSync, ☰ Thêm (Menu đầy đủ) */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        config={persistentConfig}
        theme={theme}
        pwaUpdating={pwaUpdating}
        onToggleTheme={() =>
          setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
        }
        onUpdateConfig={setPersistentConfig}
        onImportConfigPackage={handleImportConfigPackage}
        onForcePwaUpdate={handleForcePwaUpdate}
        onExportBackup={handleExportJsonBackup}
        onImportBackup={handleImportJsonBackup}
        onNotify={showToast}
      />

      <CloudSyncModal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        config={persistentConfig}
        syncBusy={syncBusy}
        onUpdateConfig={setPersistentConfig}
        onSyncPush={handleSyncPush}
        onSyncPull={handleSyncPull}
        onCopyInstantCode={handleCopyInstantSyncCode}
        onApplyInstantCode={handleApplyInstantSyncCode}
        onNotify={showToast}
      />

      <MobileFullMenuDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        activeTab={activeTab}
        items={allNavItems}
        groups={navGroups}
        onSelect={setActiveTab}
        onOpenSync={() => {
          setMobileMenuOpen(false);
          setSyncOpen(true);
        }}
        onOpenSettings={() => {
          setMobileMenuOpen(false);
          setSettingsOpen(true);
        }}
        theme={theme}
        onToggleTheme={() =>
          setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))
        }
      />

      {/* Neo-Brutalist Sticker Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-24 md:bottom-5 right-4 z-50 max-w-sm px-4 py-2.5 rounded-[14px] bg-[#FDE46B] dark:bg-[#212731] text-[#1B2430] dark:text-[#F1EFE9] border-2 border-[#1B2430] dark:border-[#E5C54A] shadow-[4px_4px_0_0_#1B2430] text-xs font-display font-bold"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
