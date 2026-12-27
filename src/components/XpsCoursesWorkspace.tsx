import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileText,
  Folder,
  GraduationCap,
  Loader2,
  Maximize2,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { MathText } from './MathText';
import { PdfCanvasReader } from './PdfCanvasReader';
import type {
  AnkiCard,
  ArenaQuestion,
  B00Subject,
  ConceptLookupResult,
  FormulaFilter,
  MicroLessonNote5,
  PdfPersistentState,
  PdfReadingRecord,
  PersistentConfig,
  XpsCourseDetail,
  XpsCourseItem,
  XpsDriveAsset,
  XpsDriveAssetsBundle,
  XpsLessonItem,
  XpsPersistentState,
  XpsSubjectCategory,
} from '../types/b00';
import { isValidAppsScriptUrl } from '../utils/appsScript';
import {
  buildExamJsonExtractPrompt,
  getCachedConceptLookup,
  saveConceptLookupToCache,
} from '../utils/aiCache';
import {
  buildDrivePdfDocKey,
  formatPdfProgressBadge,
} from '../utils/pdfStorage';
import {
  XPS_APPS_SCRIPT_SNIPPET,
  extractShortTeacherName,
  fetchXpsCatalog,
  fetchXpsCourseDetail,
  fetchXpsDriveAssets,
  getCachedXpsCatalog,
  getXpsAssetKey,
  getXpsCourseKey,
  getXpsLessonKey,
  isXpsAssetCompleted,
  isXpsLessonCompleted,
  toB00SubjectOrDefault,
} from '../utils/xpsCourses';

interface XpsCoursesWorkspaceProps {
  config: PersistentConfig;
  xpsState: XpsPersistentState;
  pdfState: PdfPersistentState;
  savedNotes: Record<string, MicroLessonNote5>;
  savedFronts: Set<string>;
  onUpdateXpsState: (
    updater: (prev: XpsPersistentState) => XpsPersistentState,
    triggerSync?: boolean
  ) => void;
  onUpdatePdfRecord: (record: PdfReadingRecord, triggerSync?: boolean) => void;
  onSaveLessonNote: (lessonKey: string, note: MicroLessonNote5) => void;
  onAddAnkiCardsBatch: (cards: Omit<AnkiCard, 'id' | 'createdAt'>[]) => number;
  onSaveConceptToAnki: (concept: ConceptLookupResult) => void;
  onPushQuestionsToArena?: (items: ArenaQuestion[]) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onOpenSettings: () => void;
  onTriggerBackgroundSync?: () => void;
  onNotify: (msg: string) => void;
}

type XpsFilterKey = 'B00' | 'Toán học' | 'Hóa học' | 'Sinh học' | 'Khác' | 'PINNED';
type LessonProgressFilter = 'all' | 'todo' | 'done';

const FILTER_OPTIONS: { key: XpsFilterKey; label: string }[] = [
  { key: 'B00', label: 'B00 (Toán·Hóa·Sinh)' },
  { key: 'Toán học', label: 'Toán' },
  { key: 'Hóa học', label: 'Hoá' },
  { key: 'Sinh học', label: 'Sinh' },
  { key: 'Khác', label: 'Khác' },
  { key: 'PINNED', label: '⭐ Đã ghim' },
];

const LESSON_PROGRESS_FILTERS: { key: LessonProgressFilter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'todo', label: 'Chưa học' },
  { key: 'done', label: 'Đã xong' },
];

interface FolderStackEntry {
  url: string;
  title: string;
  bundle: XpsDriveAssetsBundle | null;
}

function normalizeSearchText(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

function stripTagsPlain(text: string): string {
  return text.replace(/<\/?[^>]+>/g, '');
}

async function copyTextSafe(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

function subjectCardAccent(subject: XpsSubjectCategory): {
  cardClass: string;
  badgeBg: string;
  textColor: string;
} {
  if (subject === 'Toán học') {
    return {
      cardClass: 'nb-card-math',
      badgeBg: 'bg-[#BDDDFB]/80 dark:bg-[#335C81]/40 text-[#1B2430] dark:text-[#BDDDFB]',
      textColor: 'text-[#335C81] dark:text-[#BDDDFB]',
    };
  }
  if (subject === 'Hóa học') {
    return {
      cardClass: 'nb-card-chem',
      badgeBg: 'bg-[#FFD5B8]/80 dark:bg-[#8A4B2A]/40 text-[#1B2430] dark:text-[#FFD5B8]',
      textColor: 'text-[#8A4B2A] dark:text-[#FFD5B8]',
    };
  }
  if (subject === 'Sinh học') {
    return {
      cardClass: 'nb-card-bio',
      badgeBg: 'bg-[#B8F0A8]/80 dark:bg-[#3F6A44]/40 text-[#1B2430] dark:text-[#B8F0A8]',
      textColor: 'text-[#3F6A44] dark:text-[#B8F0A8]',
    };
  }
  return {
    cardClass: '',
    badgeBg: 'bg-[#F3EEE2] dark:bg-[#2A3240] text-[#4A5568] dark:text-[#CBD5E1]',
    textColor: 'text-[#4A5568] dark:text-[#CBD5E1]',
  };
}

export const XpsCoursesWorkspace: React.FC<XpsCoursesWorkspaceProps> = ({
  config,
  xpsState,
  pdfState,
  savedNotes,
  savedFronts,
  onUpdateXpsState,
  onUpdatePdfRecord,
  onSaveLessonNote,
  onAddAnkiCardsBatch,
  onSaveConceptToAnki,
  onPushQuestionsToArena,
  onOpenFormulaForSubject,
  onOpenSettings,
  onTriggerBackgroundSync,
  onNotify,
}) => {
  const hasValidScript = Boolean(
    config.appsScriptUrl && isValidAppsScriptUrl(config.appsScriptUrl)
  );
  const masterSheetUrl = (config.xpsMasterSheetUrl || '').trim();
  const isConfigured = hasValidScript && Boolean(masterSheetUrl);

  // Navigation Level: 1 = Catalog, 2 = Course Tabs & Lessons, 3 = Lesson Drive Assets (+ subfolders)
  const [navLevel, setNavLevel] = useState<1 | 2 | 3>(1);

  // Level 1 state
  const [courses, setCourses] = useState<XpsCourseItem[]>(() => {
    const cached = getCachedXpsCatalog(masterSheetUrl);
    return cached?.courses ?? [];
  });
  const [catalogFetchedAt, setCatalogFetchedAt] = useState<string>(() => {
    const cached = getCachedXpsCatalog(masterSheetUrl);
    return cached?.fetchedAt ?? '';
  });
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<XpsFilterKey>('B00');
  const [searchQuery, setSearchQuery] = useState('');
  const [showScriptHint, setShowScriptHint] = useState(false);

  // Level 2 state
  const [activeCourse, setActiveCourse] = useState<XpsCourseItem | null>(null);
  const [courseDetail, setCourseDetail] = useState<XpsCourseDetail | null>(null);
  const [courseLoading, setCourseLoading] = useState(false);
  const [courseError, setCourseError] = useState('');
  const [activeCourseTabName, setActiveCourseTabName] = useState<string>('');
  const [lessonSearch, setLessonSearch] = useState('');
  const [lessonProgressFilter, setLessonProgressFilter] =
    useState<LessonProgressFilter>('all');

  // Teacher dropdown & inline alias editor state
  const [teacherDropdownZone, setTeacherDropdownZone] = useState<'left' | 'right' | null>(
    null
  );
  const [editingAliasCourseKey, setEditingAliasCourseKey] = useState<string | null>(null);
  const [aliasDraft, setAliasDraft] = useState('');

  // Inline confirmation for bulk unticking a chapter (never use window.confirm)
  const [confirmUntickChapter, setConfirmUntickChapter] = useState<{
    chapter: string;
    lessons: XpsLessonItem[];
  } | null>(null);

  // Level 3 state (with subfolder navigation stack)
  const [activeLesson, setActiveLesson] = useState<XpsLessonItem | null>(null);
  const [folderStack, setFolderStack] = useState<FolderStackEntry[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(false);
  const [assetsError, setAssetsError] = useState('');

  // Right Pane: Viewer state
  const [activeAsset, setActiveAsset] = useState<XpsDriveAsset | null>(null);
  const [viewerTallMode, setViewerTallMode] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  // Right Pane: Bottom 2 tabs (Note 5 tầng | Tra khái niệm & Nạp Anki 1 chạm)
  const [bottomTab, setBottomTab] = useState<'note5' | 'lookup'>('note5');
  const [showPasteContext, setShowPasteContext] = useState(false);
  const [pastedSummaryText, setPastedSummaryText] = useState('');
  const [aiNoteLoading, setAiNoteLoading] = useState(false);
  const [aiNoteError, setAiNoteError] = useState('');
  const [blurMode, setBlurMode] = useState(false);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});

  // Tab 2: Concept Lookup + Quick Anki state
  const [lookupInput, setLookupInput] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupError, setLookupError] = useState('');
  const [lookupResult, setLookupResult] = useState<ConceptLookupResult | null>(null);
  const [lookupMeta, setLookupMeta] = useState<{ model?: string; cached?: boolean } | null>(
    null
  );
  const [manualFront, setManualFront] = useState('');
  const [manualBack, setManualBack] = useState('');

  const xpsStateRef = useRef(xpsState);
  useEffect(() => {
    xpsStateRef.current = xpsState;
  }, [xpsState]);

  // Close teacher dropdown on outside Escape
  useEffect(() => {
    if (!teacherDropdownZone) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTeacherDropdownZone(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [teacherDropdownZone]);

  const pinnedSet = useMemo(() => new Set(xpsState.pinnedCourses), [xpsState.pinnedCourses]);

  const isCoursePinned = useCallback(
    (course: XpsCourseItem): boolean => {
      const cKey = getXpsCourseKey(course);
      return pinnedSet.has(cKey) || pinnedSet.has(course.id);
    },
    [pinnedSet]
  );

  const handleTogglePinCourse = useCallback(
    (course: XpsCourseItem) => {
      const cKey = getXpsCourseKey(course);
      const shortName = extractShortTeacherName(course, xpsStateRef.current.customTeacherAliases);
      const currentlyPinned =
        xpsStateRef.current.pinnedCourses.includes(cKey) ||
        xpsStateRef.current.pinnedCourses.includes(course.id);

      onUpdateXpsState((prev) => {
        const cleaned = prev.pinnedCourses.filter(
          (id) => id !== cKey && id !== course.id
        );
        return {
          ...prev,
          pinnedCourses: currentlyPinned ? cleaned : [cKey, ...cleaned],
          updatedAt: Date.now(),
        };
      }, true);

      onNotify(
        currentlyPinned
          ? `Đã bỏ ghim "${shortName}".`
          : `⭐ Đã ghim "${shortName}" lên đầu danh sách!`
      );
    },
    [onUpdateXpsState, onNotify]
  );

  const handleSaveAlias = useCallback(
    (courseKey: string) => {
      const trimmed = aliasDraft.trim().slice(0, 40);
      onUpdateXpsState((prev) => {
        const nextAliases = { ...prev.customTeacherAliases };
        if (trimmed) {
          nextAliases[courseKey] = trimmed;
        } else {
          delete nextAliases[courseKey];
        }
        return {
          ...prev,
          customTeacherAliases: nextAliases,
          updatedAt: Date.now(),
        };
      }, true);
      setEditingAliasCourseKey(null);
      setAliasDraft('');
      onNotify(
        trimmed
          ? `✏️ Đã đặt tên hiển thị ngắn: "${trimmed}".`
          : 'Đã khôi phục tên giáo viên tự động.'
      );
    },
    [aliasDraft, onUpdateXpsState, onNotify]
  );

  const currentFolderEntry =
    folderStack.length > 0 ? folderStack[folderStack.length - 1] : null;
  const currentAssetsBundle = currentFolderEntry?.bundle ?? null;

  const activeCourseKey = useMemo(
    () => (activeCourse ? getXpsCourseKey(activeCourse) : ''),
    [activeCourse]
  );

  const activeCourseShortName = useMemo(
    () =>
      activeCourse
        ? extractShortTeacherName(activeCourse, xpsState.customTeacherAliases)
        : '',
    [activeCourse, xpsState.customTeacherAliases]
  );

  // Same-subject teachers for the 1-tap "👨‍🏫 Đổi thầy/cô" dropdown (pinned courses first)
  const sameSubjectCourses = useMemo(() => {
    if (!activeCourse) return [];
    const list = courses.filter((c) => c.subject === activeCourse.subject);
    if (!list.some((c) => getXpsCourseKey(c) === activeCourseKey)) {
      list.unshift(activeCourse);
    }
    return [...list].sort((a, b) => {
      const aPin = isCoursePinned(a) ? 1 : 0;
      const bPin = isCoursePinned(b) ? 1 : 0;
      if (bPin !== aPin) return bPin - aPin;
      return extractShortTeacherName(a, xpsState.customTeacherAliases).localeCompare(
        extractShortTeacherName(b, xpsState.customTeacherAliases),
        'vi'
      );
    });
  }, [activeCourse, activeCourseKey, courses, isCoursePinned, xpsState.customTeacherAliases]);

  const activeB00Subject: B00Subject = useMemo(
    () => toB00SubjectOrDefault(activeCourse?.subject ?? 'Hóa học', 'Hóa học'),
    [activeCourse]
  );

  const activeFormulaSubjectFilter: FormulaFilter = useMemo(() => {
    if (!activeCourse) return 'Tất cả';
    if (
      activeCourse.subject === 'Toán học' ||
      activeCourse.subject === 'Hóa học' ||
      activeCourse.subject === 'Sinh học'
    ) {
      return activeCourse.subject;
    }
    return 'Tất cả';
  }, [activeCourse]);

  // Stable unique lesson key: courseKey + tabName + normalizedLessonTitle
  const activeLessonStableKey = useMemo(() => {
    if (activeCourseKey && activeLesson) {
      return getXpsLessonKey(
        activeCourseKey,
        activeLesson.tabName || activeCourseTabName || 'tab',
        activeLesson.title
      );
    }
    if (activeCourseKey) return `${activeCourseKey}::course`;
    return 'xps::general';
  }, [activeCourseKey, activeLesson, activeCourseTabName]);

  const activeLessonCompleted = useMemo(() => {
    if (!activeLesson || !activeCourseKey) return false;
    return isXpsLessonCompleted(xpsState, activeLessonStableKey);
  }, [activeLesson, activeCourseKey, xpsState, activeLessonStableKey]);

  const activeNote5: MicroLessonNote5 | undefined =
    savedNotes[activeLessonStableKey] ||
    (activeCourse && activeLesson
      ? savedNotes[`xps::${activeCourse.id}::${activeLesson.id}`]
      : undefined);

  // Course-level completion stats across ALL tabs of the currently open course
  const courseProgressStats = useMemo(() => {
    if (!courseDetail || !activeCourseKey) {
      return { done: 0, total: 0, pct: 0 };
    }
    let total = 0;
    let done = 0;
    const seen = new Set<string>();
    courseDetail.tabs.forEach((tab) => {
      tab.lessons.forEach((lesson) => {
        const key = getXpsLessonKey(activeCourseKey, tab.name, lesson.title);
        if (seen.has(key)) return;
        seen.add(key);
        total += 1;
        if (isXpsLessonCompleted(xpsState, key)) done += 1;
      });
    });
    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    return { done, total, pct };
  }, [courseDetail, activeCourseKey, xpsState]);

  // Toggle single lesson completion (direct checkbox or right-pane big button)
  const handleToggleLessonCompleted = useCallback(
    (lesson: XpsLessonItem, tabNameOverride?: string) => {
      if (!activeCourseKey) return;
      const tabName = tabNameOverride || lesson.tabName || activeCourseTabName || 'tab';
      const lessonKey = getXpsLessonKey(activeCourseKey, tabName, lesson.title);
      const nextCompleted = !isXpsLessonCompleted(xpsStateRef.current, lessonKey);
      const now = Date.now();

      onUpdateXpsState(
        (prev) => ({
          ...prev,
          completedLessons: {
            ...prev.completedLessons,
            [lessonKey]: { completed: nextCompleted, updatedAt: now },
          },
          updatedAt: now,
        }),
        true
      );

      onNotify(
        nextCompleted
          ? `✅ Đã hoàn thành: ${lesson.title}`
          : `⬜ Đã bỏ đánh dấu: ${lesson.title}`
      );
    },
    [activeCourseKey, activeCourseTabName, onUpdateXpsState, onNotify]
  );

  // Bulk tick / untick an entire chapter
  const applyChapterBulkTick = useCallback(
    (chapterName: string, lessons: XpsLessonItem[], targetCompleted: boolean) => {
      if (!activeCourseKey || lessons.length === 0) return;
      const now = Date.now();
      onUpdateXpsState((prev) => {
        const nextCompletedLessons = { ...prev.completedLessons };
        lessons.forEach((lesson) => {
          const key = getXpsLessonKey(
            activeCourseKey,
            lesson.tabName || activeCourseTabName || 'tab',
            lesson.title
          );
          nextCompletedLessons[key] = { completed: targetCompleted, updatedAt: now };
        });
        return {
          ...prev,
          completedLessons: nextCompletedLessons,
          updatedAt: now,
        };
      }, true);
      setConfirmUntickChapter(null);
      onNotify(
        targetCompleted
          ? `✅ Đã tick hoàn thành cả chương "${chapterName}" (${lessons.length} bài)!`
          : `⬜ Đã bỏ tick ${lessons.length} bài trong chương "${chapterName}".`
      );
    },
    [activeCourseKey, activeCourseTabName, onUpdateXpsState, onNotify]
  );

  // Toggle individual Video / PDF asset tick in Level 3 + auto-tick parent lesson when all playable assets are done
  const handleToggleAssetCompleted = useCallback(
    (asset: XpsDriveAsset) => {
      if (!activeCourseKey || !activeLesson) return;
      const lessonKey = activeLessonStableKey;
      const assetKey = getXpsAssetKey(lessonKey, asset);
      const nextCompleted = !isXpsAssetCompleted(xpsStateRef.current, assetKey);
      const now = Date.now();

      // Check whether all playable assets (videos + pdfs) in the active lesson's current folder will be done
      const playableList = currentAssetsBundle
        ? [...currentAssetsBundle.videos, ...currentAssetsBundle.pdfs]
        : [];
      let autoCompletedParent = false;

      onUpdateXpsState((prev) => {
        const nextAssets = {
          ...prev.completedAssets,
          [assetKey]: { completed: nextCompleted, updatedAt: now },
        };

        let nextLessons = prev.completedLessons;
        if (nextCompleted && playableList.length > 0 && folderStack.length <= 1) {
          const allPlayableDone = playableList.every((item) => {
            const k = getXpsAssetKey(lessonKey, item);
            return Boolean(nextAssets[k]?.completed);
          });
          if (allPlayableDone && !prev.completedLessons[lessonKey]?.completed) {
            autoCompletedParent = true;
            nextLessons = {
              ...prev.completedLessons,
              [lessonKey]: { completed: true, updatedAt: now },
            };
          }
        }

        return {
          ...prev,
          completedAssets: nextAssets,
          completedLessons: nextLessons,
          updatedAt: now,
        };
      }, true);

      if (autoCompletedParent) {
        onNotify(
          `🎉 Đã xong toàn bộ Video & PDF của bài — Tự động tick hoàn thành "${activeLesson.title}"!`
        );
      }
    },
    [
      activeCourseKey,
      activeLesson,
      activeLessonStableKey,
      currentAssetsBundle,
      folderStack.length,
      onUpdateXpsState,
      onNotify,
    ]
  );

  // Auto-load catalog when configured and empty
  const loadCatalog = useCallback(
    async (forceRefresh = false) => {
      if (!hasValidScript) {
        setCatalogError(
          'Chưa gắn Google Apps Script URL (/exec) hợp lệ trong ⚙️ Cài đặt.'
        );
        return;
      }
      if (!masterSheetUrl) {
        setCatalogError('Chưa gắn Link Sheet tổng 2K9 XPS trong ⚙️ Cài đặt.');
        return;
      }
      setCatalogLoading(true);
      setCatalogError('');
      try {
        const res = await fetchXpsCatalog(
          config.appsScriptUrl,
          masterSheetUrl,
          forceRefresh
        );
        setCourses(res.courses);
        setCatalogFetchedAt(res.fetchedAt);
        if (forceRefresh) {
          onNotify(`🔄 Đã cập nhật ${res.courses.length} khóa học từ Sheet tổng 2K9 XPS.`);
        }
      } catch (err: unknown) {
        setCatalogError(
          err instanceof Error
            ? err.message
            : 'Không thể tải danh sách khóa học (getXpsCatalog).'
        );
      } finally {
        setCatalogLoading(false);
      }
    },
    [config.appsScriptUrl, hasValidScript, masterSheetUrl, onNotify]
  );

  useEffect(() => {
    if (!isConfigured) return;
    const cached = getCachedXpsCatalog(masterSheetUrl);
    if (cached && cached.courses.length > 0) {
      setCourses(cached.courses);
      setCatalogFetchedAt(cached.fetchedAt || '');
      return;
    }
    void loadCatalog(false);
  }, [isConfigured, masterSheetUrl, loadCatalog]);

  const handleOpenCourse = useCallback(
    async (course: XpsCourseItem, forceRefresh = false) => {
      const cKey = getXpsCourseKey(course);
      setActiveCourse(course);
      setNavLevel(2);
      setCourseError('');
      setLessonSearch('');
      setConfirmUntickChapter(null);
      setTeacherDropdownZone(null);
      setCourseLoading(true);

      // Remember default teacher for this subject (activeCourseBySubject)
      const now = Date.now();
      onUpdateXpsState((prev) => ({
        ...prev,
        activeCourseBySubject: {
          ...prev.activeCourseBySubject,
          [course.subject]: cKey,
        },
        updatedAt: now,
      }), true);

      try {
        const { detail, fromCache } = await fetchXpsCourseDetail(
          config.appsScriptUrl,
          course,
          forceRefresh
        );
        setCourseDetail(detail);

        // Restore last saved position (tab + last opened lesson) for this specific teacher!
        const savedPos = xpsStateRef.current.lastPositionByCourse[cKey];
        const restoredTabName =
          savedPos?.tabName && detail.tabs.some((t) => t.name === savedPos.tabName)
            ? savedPos.tabName
            : (detail.tabs[0]?.name ?? '');
        setActiveCourseTabName(restoredTabName);

        // Restore activeLesson highlight if it exists in the restored tab
        if (savedPos?.lessonKey) {
          const targetTab = detail.tabs.find((t) => t.name === restoredTabName);
          const matchedLesson = targetTab?.lessons.find(
            (l) => getXpsLessonKey(cKey, restoredTabName, l.title) === savedPos.lessonKey
          );
          if (matchedLesson) {
            setActiveLesson(matchedLesson);
          } else {
            setActiveLesson(null);
          }
        } else {
          setActiveLesson(null);
        }

        const shortName = extractShortTeacherName(
          course,
          xpsStateRef.current.customTeacherAliases
        );
        if (forceRefresh) {
          onNotify(`🔄 Đã làm mới bài học của ${shortName}.`);
        } else if (savedPos?.lessonTitle) {
          onNotify(
            `👨‍🏫 Đã mở ${shortName} · Khôi phục vị trí "${savedPos.tabName || restoredTabName}"`
          );
        } else if (!fromCache) {
          onNotify(`📚 Đã nạp ${detail.tabs.length} tab bài giảng của ${shortName}.`);
        }
      } catch (err: unknown) {
        setCourseDetail(null);
        setCourseError(
          err instanceof Error
            ? err.message
            : 'Không thể tải nội dung khóa học (getXpsCourse).'
        );
      } finally {
        setCourseLoading(false);
      }
    },
    [config.appsScriptUrl, onUpdateXpsState, onNotify]
  );

  // Clicking subject filter tab on Level 1: if user clicks Toán / Hoá / Sinh and already has a saved default teacher in activeCourseBySubject, jump straight into that course!
  const handleSelectCatalogFilter = useCallback(
    (key: XpsFilterKey) => {
      setSubjectFilter(key);
      if (key === 'Toán học' || key === 'Hóa học' || key === 'Sinh học') {
        const savedCourseKey = xpsStateRef.current.activeCourseBySubject[key];
        if (savedCourseKey) {
          const found = courses.find(
            (c) => getXpsCourseKey(c) === savedCourseKey || c.id === savedCourseKey
          );
          if (found) {
            void handleOpenCourse(found, false);
          }
        }
      }
    },
    [courses, handleOpenCourse]
  );

  // Save tab switch into lastPositionByCourse for the current teacher
  const handleSelectCourseTab = useCallback(
    (tabName: string) => {
      setActiveCourseTabName(tabName);
      setConfirmUntickChapter(null);
      if (!activeCourseKey) return;
      const now = Date.now();
      onUpdateXpsState((prev) => {
        const curPos = prev.lastPositionByCourse[activeCourseKey];
        return {
          ...prev,
          lastPositionByCourse: {
            ...prev.lastPositionByCourse,
            [activeCourseKey]: {
              ...curPos,
              tabName,
              updatedAt: now,
            },
          },
          updatedAt: now,
        };
      }, false);
    },
    [activeCourseKey, onUpdateXpsState]
  );

  const loadAssetsForEntry = useCallback(
    async (
      url: string,
      title: string,
      mode: 'replace' | 'push',
      meta?: { videoUrl?: string; pdfUrl?: string },
      forceRefresh = false
    ) => {
      setAssetsLoading(true);
      setAssetsError('');
      try {
        const { bundle } = await fetchXpsDriveAssets(
          config.appsScriptUrl,
          url,
          { lessonTitle: title, videoUrl: meta?.videoUrl, pdfUrl: meta?.pdfUrl },
          forceRefresh
        );
        const nextEntry: FolderStackEntry = {
          url,
          title: bundle.folderName || title,
          bundle,
        };
        setFolderStack((prev) => {
          if (mode === 'replace') return [nextEntry];
          return [...prev, nextEntry];
        });

        const firstPlayable = bundle.videos[0] ?? bundle.pdfs[0] ?? null;
        if (firstPlayable) {
          setActiveAsset(firstPlayable);
          setViewerTallMode(firstPlayable.kind === 'pdf');
        }
        if (forceRefresh) {
          onNotify(`🔄 Đã làm mới tài nguyên trong "${nextEntry.title}".`);
        }
      } catch (err: unknown) {
        setAssetsError(
          err instanceof Error
            ? err.message
            : 'Không thể đọc thư mục Drive bài học (getDriveAssets).'
        );
      } finally {
        setAssetsLoading(false);
      }
    },
    [config.appsScriptUrl, onNotify]
  );

  const handleOpenLesson = useCallback(
    async (lesson: XpsLessonItem) => {
      setActiveLesson(lesson);
      setNavLevel(3);
      setFolderStack([]);
      setActiveAsset(null);
      setRevealedKeys({});
      setAiNoteError('');
      setConfirmUntickChapter(null);

      // Persist lastPositionByCourse (tab + lesson) for this teacher
      if (activeCourseKey) {
        const tabName = lesson.tabName || activeCourseTabName || 'tab';
        const lessonKey = getXpsLessonKey(activeCourseKey, tabName, lesson.title);
        const now = Date.now();
        onUpdateXpsState((prev) => ({
          ...prev,
          lastPositionByCourse: {
            ...prev.lastPositionByCourse,
            [activeCourseKey]: {
              tabName,
              lessonKey,
              lessonTitle: lesson.title,
              updatedAt: now,
            },
          },
          updatedAt: now,
        }), true);
      }

      await loadAssetsForEntry(
        lesson.driveUrl,
        lesson.title,
        'replace',
        { videoUrl: lesson.videoUrl, pdfUrl: lesson.pdfUrl },
        false
      );
    },
    [activeCourseKey, activeCourseTabName, onUpdateXpsState, loadAssetsForEntry]
  );

  const handleOpenSubfolder = useCallback(
    async (folder: XpsDriveAsset) => {
      await loadAssetsForEntry(folder.url, folder.name, 'push', undefined, false);
    },
    [loadAssetsForEntry]
  );

  const handleNavigateBack = useCallback(() => {
    setConfirmUntickChapter(null);
    setTeacherDropdownZone(null);
    if (navLevel === 3) {
      if (folderStack.length > 1) {
        setFolderStack((prev) => prev.slice(0, -1));
        setAssetsError('');
        return;
      }
      setNavLevel(2);
      setAssetsError('');
      return;
    }
    if (navLevel === 2) {
      setNavLevel(1);
      setCourseError('');
    }
  }, [navLevel, folderStack.length]);

  const handleRefreshCurrentLevel = useCallback(() => {
    if (navLevel === 1) {
      void loadCatalog(true);
      return;
    }
    if (navLevel === 2 && activeCourse) {
      void handleOpenCourse(activeCourse, true);
      return;
    }
    if (navLevel === 3 && currentFolderEntry) {
      const isRoot = folderStack.length <= 1;
      void (async () => {
        setAssetsLoading(true);
        setAssetsError('');
        try {
          const { bundle } = await fetchXpsDriveAssets(
            config.appsScriptUrl,
            currentFolderEntry.url,
            isRoot && activeLesson
              ? {
                  lessonTitle: activeLesson.title,
                  videoUrl: activeLesson.videoUrl,
                  pdfUrl: activeLesson.pdfUrl,
                }
              : { lessonTitle: currentFolderEntry.title },
            true
          );
          setFolderStack((prev) =>
            prev.map((entry, idx) =>
              idx === prev.length - 1 ? { ...entry, bundle } : entry
            )
          );
          onNotify(`🔄 Đã cập nhật lại danh sách Video/PDF của "${currentFolderEntry.title}".`);
        } catch (err: unknown) {
          setAssetsError(
            err instanceof Error ? err.message : 'Lỗi làm mới thư mục Drive.'
          );
        } finally {
          setAssetsLoading(false);
        }
      })();
    }
  }, [
    navLevel,
    loadCatalog,
    activeCourse,
    handleOpenCourse,
    currentFolderEntry,
    folderStack.length,
    config.appsScriptUrl,
    activeLesson,
    onNotify,
  ]);

  // Level 1 filtered courses
  const filteredCourses = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    return courses
      .filter((c) => {
        if (subjectFilter === 'B00') {
          if (
            c.subject !== 'Toán học' &&
            c.subject !== 'Hóa học' &&
            c.subject !== 'Sinh học'
          ) {
            return false;
          }
        } else if (subjectFilter === 'PINNED') {
          if (!isCoursePinned(c)) return false;
        } else if (c.subject !== subjectFilter) {
          return false;
        }
        if (!q) return true;
        const shortName = extractShortTeacherName(c, xpsState.customTeacherAliases);
        return normalizeSearchText(
          `${c.title} ${c.teacher} ${shortName} ${c.subject} ${c.subjectRaw || ''}`
        ).includes(q);
      })
      .sort((a, b) => {
        const aPin = isCoursePinned(a) ? 1 : 0;
        const bPin = isCoursePinned(b) ? 1 : 0;
        return bPin - aPin;
      });
  }, [courses, subjectFilter, searchQuery, isCoursePinned, xpsState.customTeacherAliases]);

  // Saved default teachers for quick 1-tap jump on Level 1
  const savedDefaultShortcuts = useMemo(() => {
    const subjects: B00Subject[] = ['Toán học', 'Hóa học', 'Sinh học'];
    return subjects
      .map((subj) => {
        const savedKey = xpsState.activeCourseBySubject[subj];
        if (!savedKey) return null;
        const found = courses.find(
          (c) => getXpsCourseKey(c) === savedKey || c.id === savedKey
        );
        if (!found) return null;
        return {
          subject: subj,
          course: found,
          shortName: extractShortTeacherName(found, xpsState.customTeacherAliases),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [courses, xpsState.activeCourseBySubject, xpsState.customTeacherAliases]);

  // Level 2 current tab & lesson counts + chapter grouping
  const activeTabObj = useMemo(() => {
    if (!courseDetail) return null;
    return (
      courseDetail.tabs.find((t) => t.name === activeCourseTabName) ??
      courseDetail.tabs[0] ??
      null
    );
  }, [courseDetail, activeCourseTabName]);

  const activeTabCounts = useMemo(() => {
    if (!activeTabObj || !activeCourseKey) return { all: 0, todo: 0, done: 0 };
    let done = 0;
    activeTabObj.lessons.forEach((l) => {
      const k = getXpsLessonKey(activeCourseKey, activeTabObj.name, l.title);
      if (isXpsLessonCompleted(xpsState, k)) done += 1;
    });
    return {
      all: activeTabObj.lessons.length,
      done,
      todo: activeTabObj.lessons.length - done,
    };
  }, [activeTabObj, activeCourseKey, xpsState]);

  const activeTabLessonsGrouped = useMemo(() => {
    if (!activeTabObj || !activeCourseKey) return [];
    const q = normalizeSearchText(lessonSearch);

    // Group ALL lessons by chapter first so chapter progress bar reflects true chapter total
    const rawGroups = new Map<string, XpsLessonItem[]>();
    activeTabObj.lessons.forEach((lesson) => {
      const ch = lesson.chapter || 'Chuyên đề chính';
      const arr = rawGroups.get(ch) ?? [];
      arr.push(lesson);
      rawGroups.set(ch, arr);
    });

    const result: {
      chapter: string;
      allLessons: XpsLessonItem[];
      visibleLessons: XpsLessonItem[];
      doneCount: number;
      totalCount: number;
      pct: number;
    }[] = [];

    rawGroups.forEach((allLessons, chapter) => {
      let doneCount = 0;
      allLessons.forEach((l) => {
        const k = getXpsLessonKey(activeCourseKey, activeTabObj.name, l.title);
        if (isXpsLessonCompleted(xpsState, k)) doneCount += 1;
      });

      const visibleLessons = allLessons.filter((lesson) => {
        const k = getXpsLessonKey(activeCourseKey, activeTabObj.name, lesson.title);
        const isDone = isXpsLessonCompleted(xpsState, k);
        if (lessonProgressFilter === 'done' && !isDone) return false;
        if (lessonProgressFilter === 'todo' && isDone) return false;
        if (!q) return true;
        return normalizeSearchText(
          `${lesson.title} ${lesson.chapter} ${lesson.note || ''}`
        ).includes(q);
      });

      if (visibleLessons.length > 0) {
        result.push({
          chapter,
          allLessons,
          visibleLessons,
          doneCount,
          totalCount: allLessons.length,
          pct: allLessons.length > 0 ? Math.round((doneCount / allLessons.length) * 100) : 0,
        });
      }
    });

    return result;
  }, [activeTabObj, activeCourseKey, lessonSearch, lessonProgressFilter, xpsState]);

  // Last remembered lessonKey for this course (to visually highlight where user left off)
  const lastSavedLessonKey = activeCourseKey
    ? xpsState.lastPositionByCourse[activeCourseKey]?.lessonKey
    : undefined;

  // AI Note 5 tầng & Anki generator
  const handleGenerateAiNoteAndAnki = useCallback(async () => {
    const lessonTitle =
      activeLesson?.title || activeAsset?.name || activeCourse?.title || '';
    if (!lessonTitle) {
      onNotify('Hãy chọn 1 khóa học hoặc bài học trước khi gọi AI tạo Note 5 tầng.');
      return;
    }
    setBottomTab('note5');
    setAiNoteLoading(true);
    setAiNoteError('');
    try {
      const res = await fetch('/api/summarize-micro-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: activeB00Subject,
          topic: activeLesson?.chapter || activeCourse?.title || activeB00Subject,
          lessonTitle,
          videoTitle: activeAsset?.name || lessonTitle,
          channelTitle: activeCourseShortName || activeCourse?.teacher || '2K9 XPS',
          extraTranscript: pastedSummaryText.trim().slice(0, 2600),
        }),
      });
      const data = (await res.json()) as {
        note5?: MicroLessonNote5;
        ankiCards?: { front: string; back: string }[];
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.note5) {
        throw new Error(data.error || 'Không thể tạo Note 5 tầng từ AI.');
      }

      onSaveLessonNote(activeLessonStableKey, data.note5);

      const subjectTag = activeB00Subject
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, '_');

      const incomingCards: Omit<AnkiCard, 'id' | 'createdAt'>[] = (
        data.ankiCards ?? []
      ).map((c) => ({
        subject: activeB00Subject,
        topic: activeLesson?.chapter || activeCourse?.title || 'Kho 2K9 XPS',
        lessonId: activeLessonStableKey,
        front: c.front,
        back: c.back,
        tags: `B00 ${subjectTag} XPS_2K9`,
      }));

      const addedCount = onAddAnkiCardsBatch(incomingCards);
      onTriggerBackgroundSync?.();
      onNotify(
        `✨ Đã tạo Note 5 tầng (${data.model || 'gemini-3.5-flash-lite'}) & nạp ${addedCount} thẻ Anki mới vào kho B00!`
      );
    } catch (err: unknown) {
      setAiNoteError(
        err instanceof Error ? err.message : 'Lỗi khi gọi Gemini AI tạo Note 5 tầng.'
      );
    } finally {
      setAiNoteLoading(false);
    }
  }, [
    activeLesson,
    activeAsset,
    activeCourse,
    activeCourseShortName,
    activeB00Subject,
    pastedSummaryText,
    onSaveLessonNote,
    activeLessonStableKey,
    onAddAnkiCardsBatch,
    onTriggerBackgroundSync,
    onNotify,
  ]);

  // Copy Prompt bóc đề sang Gemini Pro
  const handleCopyExtractPrompt = useCallback(async () => {
    const label = activeAsset?.name || activeLesson?.title || activeCourse?.title || 'Đề 2K9 XPS';
    const prompt = buildExamJsonExtractPrompt(
      label,
      activeCourse?.subject === 'Khác' ? undefined : activeCourse?.subject
    );
    await copyTextSafe(prompt);
    setCopiedPrompt(true);
    onNotify(`📋 Đã copy Prompt bóc đề JSON cho "${label}" — dán ngay sang Gemini Pro!`);
    window.setTimeout(() => setCopiedPrompt(false), 2200);
  }, [activeAsset, activeLesson, activeCourse, onNotify]);

  // Concept lookup (0ms cache via b00_ai_cache_v1 -> /api/lookup-concept)
  const handleLookupConcept = useCallback(
    async (e?: React.FormEvent) => {
      if (e) e.preventDefault();
      const term = lookupInput.trim();
      if (!term) {
        onNotify('Nhập thuật ngữ / khái niệm cần tra nhanh trước nhé.');
        return;
      }

      const cached = getCachedConceptLookup(activeB00Subject, term);
      if (cached) {
        setLookupResult(cached);
        setLookupMeta({ model: 'cache 0ms', cached: true });
        setLookupError('');
        onNotify(`⚡ Trả kết quả "${cached.term}" từ bộ nhớ đệm 0ms (b00_ai_cache_v1).`);
        return;
      }

      setLookupBusy(true);
      setLookupError('');
      try {
        const res = await fetch('/api/lookup-concept', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            term,
            subject: activeB00Subject,
            contextTitle:
              activeLesson?.title || activeCourse?.title || 'Kho Khóa 2K9 XPS',
          }),
        });
        const data = (await res.json()) as {
          concept?: ConceptLookupResult;
          model?: string;
          error?: string;
        };
        if (!res.ok || !data.concept) {
          throw new Error(data.error || 'Không thể tra cứu khái niệm.');
        }
        saveConceptLookupToCache(activeB00Subject, term, data.concept);
        setLookupResult(data.concept);
        setLookupMeta({ model: data.model || 'gemini-3.5-flash-lite', cached: false });
      } catch (err: unknown) {
        setLookupError(
          err instanceof Error ? err.message : 'Lỗi kết nối AI tra cứu khái niệm.'
        );
      } finally {
        setLookupBusy(false);
      }
    },
    [lookupInput, activeB00Subject, activeLesson, activeCourse, onNotify]
  );

  // Quick manual 1-tap Anki card push
  const handleAddManualAnki = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const f = manualFront.trim();
      const b = manualBack.trim();
      if (!f || !b) {
        onNotify('Nhập đủ Mặt trước và Mặt sau thẻ Anki nhé.');
        return;
      }
      const subjectTag = activeB00Subject
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/\s+/g, '_');
      const added = onAddAnkiCardsBatch([
        {
          subject: activeB00Subject,
          topic: activeLesson?.chapter || activeCourse?.title || 'Kho 2K9 XPS',
          lessonId: activeLessonStableKey,
          front: f,
          back: b,
          tags: `B00 ${subjectTag} XPS_2K9`,
        },
      ]);
      if (added > 0) {
        setManualFront('');
        setManualBack('');
        onTriggerBackgroundSync?.();
        onNotify('➕ Đã nạp 1 thẻ mới thẳng vào bộ thẻ Anki B00!');
      } else {
        onNotify('Thẻ Anki với mặt trước này đã có trong kho.');
      }
    },
    [
      manualFront,
      manualBack,
      activeB00Subject,
      activeLesson,
      activeCourse,
      activeLessonStableKey,
      onAddAnkiCardsBatch,
      onTriggerBackgroundSync,
      onNotify,
    ]
  );

  // Cloze Blur renderer for Note 5 tầng
  const renderClozeText = (text: string, layerKey: string): React.ReactNode => {
    const hasStrongTag = /<strong>[\s\S]*?<\/strong>/i.test(text);
    if (!hasStrongTag) {
      return <MathText text={stripTagsPlain(text)} />;
    }
    const segments = text.split(/(<strong>[\s\S]*?<\/strong>)/gi);
    return segments.map((seg, idx) => {
      const match = seg.match(/^<strong>([\s\S]*?)<\/strong>$/i);
      if (!match) {
        return <MathText key={`${layerKey}_t_${idx}`} text={stripTagsPlain(seg)} />;
      }
      const inner = stripTagsPlain(match[1]);
      const keyId = `${activeLessonStableKey}_${layerKey}_st_${idx}`;
      if (!blurMode) {
        return (
          <strong
            key={keyId}
            className="font-bold text-[#1B2430] dark:text-[#F1EFE9] bg-[#FDE46B]/55 dark:bg-[#E5C54A]/25 px-1 rounded"
          >
            <MathText text={inner} />
          </strong>
        );
      }
      const revealed = Boolean(revealedKeys[keyId]);
      return (
        <button
          key={keyId}
          type="button"
          onClick={() =>
            setRevealedKeys((prev) => ({ ...prev, [keyId]: !prev[keyId] }))
          }
          title="Chạm để hiện/ẩn từ khóa"
          className={`inline mx-0.5 px-1.5 py-0.5 rounded font-bold transition-all cursor-pointer ${
            revealed
              ? 'bg-[#2F6F4E]/15 text-[#2F6F4E] dark:text-[#6EE7A8]'
              : 'bg-[#FDE46B]/65 dark:bg-[#E5C54A]/30 text-[#1B2430] dark:text-[#F1EFE9] select-none blur-[4.5px] hover:blur-[2px]'
          }`}
        >
          <MathText text={inner} />
        </button>
      );
    });
  };

  // Reusable 1-Tap Teacher Switcher Dropdown (used at top of Left Column & Right Column lesson header)
  const renderTeacherSwitcher = (zone: 'left' | 'right') => {
    if (!activeCourse) return null;
    const isOpen = teacherDropdownZone === zone;
    const isEditingActive = editingAliasCourseKey === activeCourseKey;

    return (
      <div className="relative">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setTeacherDropdownZone(isOpen ? null : zone)}
            className="nb-btn nb-btn-yellow px-2.5 py-1.5 text-xs min-h-[36px] max-w-full inline-flex items-center gap-1.5"
            title="Đổi nhanh thầy/cô cùng môn (nhớ vị trí học dở từng người)"
          >
            <span aria-hidden="true">👨‍🏫</span>
            <span className="font-bold text-[#1B2430]/75 hidden sm:inline">
              Đổi thầy/cô:
            </span>
            <span className="font-extrabold text-[#1B2430] truncate max-w-[165px]">
              {activeCourseShortName}
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                isOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              if (isEditingActive) {
                setEditingAliasCourseKey(null);
              } else {
                setEditingAliasCourseKey(activeCourseKey);
                setAliasDraft(
                  xpsState.customTeacherAliases[activeCourseKey] || activeCourseShortName
                );
              }
            }}
            title="Đặt tên ngắn hiển thị cho thầy/cô này"
            aria-label="Sửa tên hiển thị ngắn cho khóa này"
            className="nb-btn nb-btn-soft w-9 h-9 p-0 flex items-center justify-center shrink-0"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Inline Short Name Editor */}
        {isEditingActive && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveAlias(activeCourseKey);
            }}
            className="mt-2 p-2.5 rounded-xl bg-white dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#E5C54A] shadow-[3px_3px_0_0_#1B2430] flex items-center gap-1.5"
          >
            <input
              type="text"
              value={aliasDraft}
              onChange={(e) => setAliasDraft(e.target.value)}
              placeholder="VD: Cô Ngọc Huyền, Thầy Phạm Thắng..."
              maxLength={40}
              autoFocus
              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg surface-soft border border-[#1B2430]/30 dark:border-[#3E4A5E] text-xs font-semibold"
            />
            <button
              type="submit"
              className="nb-btn nb-btn-primary px-2.5 py-1.5 text-[11px] shrink-0"
            >
              Lưu
            </button>
            <button
              type="button"
              onClick={() => setEditingAliasCourseKey(null)}
              aria-label="Hủy sửa tên"
              className="nb-btn nb-btn-soft p-1.5 shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        )}

        {/* Same-Subject Teacher Dropdown Menu */}
        {isOpen && (
          <div className="mt-2 absolute left-0 right-0 sm:right-auto sm:min-w-[300px] max-w-[340px] z-30 rounded-2xl bg-[#FCF9F2] dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#E5C54A] shadow-[5px_5px_0_0_#1B2430] overflow-hidden">
            <div className="px-3 py-2 border-b-2 border-[#1B2430]/20 dark:border-[#3E4A5E] bg-[#F3EEE2] dark:bg-[#171B22] flex items-center justify-between text-[11px] font-extrabold text-[#1B2430] dark:text-[#F1EFE9]">
              <span>
                Thầy/Cô môn {activeCourse.subject} ({sameSubjectCourses.length})
              </span>
              <button
                type="button"
                onClick={() => setTeacherDropdownZone(null)}
                aria-label="Đóng danh sách thầy cô"
                className="p-0.5 hover:opacity-70 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="max-h-[280px] overflow-y-auto p-1.5 space-y-1">
              {sameSubjectCourses.map((c) => {
                const cKey = getXpsCourseKey(c);
                const isSelected = cKey === activeCourseKey;
                const pinned = isCoursePinned(c);
                const shortName = extractShortTeacherName(
                  c,
                  xpsState.customTeacherAliases
                );
                const savedPos = xpsState.lastPositionByCourse[cKey];
                return (
                  <button
                    key={cKey}
                    type="button"
                    onClick={() => {
                      setTeacherDropdownZone(null);
                      if (!isSelected) {
                        void handleOpenCourse(c, false);
                      }
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded-xl border-2 transition-all cursor-pointer flex items-start justify-between gap-2 ${
                      isSelected
                        ? 'bg-[#FDE46B]/70 dark:bg-[#2F6F4E]/40 border-[#1B2430] dark:border-[#E5C54A]'
                        : 'bg-white dark:bg-[#171B22] border-transparent hover:border-[#1B2430]/40'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 text-xs font-display font-extrabold text-[#1B2430] dark:text-[#F1EFE9]">
                        {pinned && (
                          <span aria-hidden="true" className="text-[11px]">
                            ⭐
                          </span>
                        )}
                        <span className="truncate">{shortName}</span>
                      </div>
                      <div className="text-[10.5px] text-[#596473] dark:text-[#A8B2C1] line-clamp-1">
                        {c.title}
                      </div>
                      {savedPos?.tabName && (
                        <div className="text-[10px] font-mono text-[#2F6F4E] dark:text-[#6EE7A8] truncate">
                          Đang dở: {savedPos.tabName}
                          {savedPos.lessonTitle ? ` · ${savedPos.lessonTitle}` : ''}
                        </div>
                      )}
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="p-2 border-t border-[#1B2430]/15 dark:border-[#3E4A5E] bg-[#F3EEE2]/70 dark:bg-[#171B22]">
              <button
                type="button"
                onClick={() => {
                  setTeacherDropdownZone(null);
                  setNavLevel(1);
                }}
                className="w-full py-1.5 px-2.5 rounded-lg text-[11px] font-bold text-[#2F6F4E] dark:text-[#6EE7A8] hover:bg-white dark:hover:bg-[#212731] transition-colors cursor-pointer text-left"
              >
                ← Tất cả khóa trong Sheet tổng
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const originalDriveHref =
    activeAsset?.url ||
    currentFolderEntry?.url ||
    activeLesson?.driveUrl ||
    activeCourse?.sheetUrl ||
    masterSheetUrl ||
    '';

  const activeSubjectAccent = subjectCardAccent(activeCourse?.subject ?? 'Hóa học');

  return (
    <div className="space-y-4">
      {/* Compact Top Workspace Header */}
      <div
        className={`nb-card-sm ${activeSubjectAccent.cardClass} p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3`}
      >
        <div className="min-w-0 space-y-1">
          <div className="nb-eyebrow text-[#2F6F4E] dark:text-[#6EE7A8]">
            KHO KHÓA HỌC 2K9 XPS · SHEET TỔNG → KHÓA → DRIVE VIDEO &amp; PDF
          </div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl tracking-tight text-[#1B2430] dark:text-[#F1EFE9]">
            🎓 <mark className="mark-yellow">Kho Khóa 2K9 XPS</mark>
          </h1>
          <p className="text-xs sm:text-sm text-[#4A5568] dark:text-[#AEB7C4]">
            Đổi nhanh thầy/cô cùng môn, tick hoàn thành từng bài/Video/PDF và đồng bộ tiến độ xuyên thiết bị qua <code className="font-mono">B00_AppSync</code>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowScriptHint((prev) => !prev)}
            className="nb-btn nb-btn-soft px-3 py-2 text-xs whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
            <span>{showScriptHint ? 'Ẩn API Schema' : '3 Action Apps Script'}</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="nb-btn nb-btn-soft px-3 py-2 text-xs whitespace-nowrap"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Cấu hình Sheet tổng</span>
          </button>
        </div>
      </div>

      {/* Optional Apps Script Contract Helper */}
      {showScriptHint && (
        <div className="nb-card-sm p-4 space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
              Định dạng POST (text/plain;charset=utf-8) cho 3 Action Apps Script
            </span>
            <button
              type="button"
              onClick={() => {
                void copyTextSafe(XPS_APPS_SCRIPT_SNIPPET);
                onNotify('Đã sao chép mẫu cấu trúc 3 action XPS.');
              }}
              className="nb-btn nb-btn-soft px-2.5 py-1 text-[11px]"
            >
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </button>
          </div>
          <pre className="p-3 rounded-xl surface-soft border border-[#1B2430]/20 dark:border-[#3E4A5E] font-mono text-[11px] overflow-x-auto leading-relaxed">
            {XPS_APPS_SCRIPT_SNIPPET}
          </pre>
        </div>
      )}

      {/* Unconfigured Banner */}
      {!isConfigured && (
        <div className="nb-card nb-card-math p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="font-display font-extrabold text-base text-[#1B2430] dark:text-[#F1EFE9]">
              Chưa gắn đủ Link kết nối Kho Khóa 2K9 XPS
            </div>
            <p className="text-xs sm:text-sm text-[#4A5568] dark:text-[#AEB7C4] leading-relaxed">
              Vào <strong>⚙️ Cài đặt</strong> để dán <strong>Google Apps Script URL (/exec)</strong>
              {!hasValidScript ? ' (chưa có)' : ' (đã có ✓)'} và{' '}
              <strong>Link Sheet tổng 2K9 XPS</strong>
              {!masterSheetUrl ? ' (chưa có)' : ' (đã có ✓)'}. Cấu hình tự lưu vào{' '}
              <code className="font-mono">b00_persistent_config_v1</code> và đồng bộ{' '}
              <code className="font-mono">B00_AppSync</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="nb-btn nb-btn-primary px-4 py-2.5 text-xs whitespace-nowrap shrink-0"
          >
            <Settings className="w-4 h-4" />
            <span>Mở Cài đặt gắn Link ngay</span>
          </button>
        </div>
      )}

      {/* SPLIT-PANE IPADOS WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT PANE: 3-LEVEL BROWSER WITH TEACHER SWITCHER, CHECKBOXES & PROGRESS */}
        <section
          aria-label="Bộ duyệt 3 tầng Kho Khóa 2K9 XPS"
          className="lg:col-span-5 xl:col-span-4 nb-card-sm flex flex-col overflow-hidden lg:sticky lg:top-[74px] lg:max-h-[calc(100vh-96px)]"
        >
          {/* Left Pane Navigation Bar */}
          <div className="p-3 border-b-2 border-[#1B2430] dark:border-[#3E4A5E] bg-[#F3EEE2] dark:bg-[#1C222B] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {navLevel > 1 ? (
                  <button
                    type="button"
                    onClick={handleNavigateBack}
                    className="nb-btn nb-btn-soft px-2.5 py-1.5 text-xs shrink-0 whitespace-nowrap"
                    title={navLevel === 2 ? 'Quay về Tất cả khóa' : 'Quay lại cấp trước'}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>{navLevel === 2 ? 'Tất cả khóa' : 'Quay lại'}</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-[10px] bg-[#FDE46B] border-2 border-[#1B2430] text-[#1B2430] shrink-0">
                    <GraduationCap className="w-4 h-4" />
                  </span>
                )}
                <div className="min-w-0">
                  <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#596473] dark:text-[#A8B2C1]">
                    {navLevel === 1
                      ? 'Cấp 1 · Danh sách khóa'
                      : navLevel === 2
                        ? 'Cấp 2 · Danh sách bài học'
                        : folderStack.length > 1
                          ? `Cấp 3 · Thư mục con (${folderStack.length - 1})`
                          : 'Cấp 3 · Video & PDF bài học'}
                  </div>
                  <div className="font-display font-extrabold text-xs text-[#1B2430] dark:text-[#F1EFE9] truncate">
                    {navLevel === 1
                      ? `${courses.length} khóa 2K9 XPS${catalogFetchedAt ? ` · ${catalogFetchedAt}` : ''}`
                      : navLevel === 2
                        ? activeCourse?.title || 'Chi tiết khóa'
                        : currentFolderEntry?.title || activeLesson?.title || 'Tài nguyên bài học'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRefreshCurrentLevel}
                disabled={catalogLoading || courseLoading || assetsLoading || !isConfigured}
                title="Làm mới từ Apps Script (bỏ qua cache)"
                className="nb-btn nb-btn-soft px-2.5 py-1.5 text-xs shrink-0 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    catalogLoading || courseLoading || assetsLoading ? 'animate-spin' : ''
                  }`}
                />
              </button>
            </div>

            {/* Pinned Teacher Switcher Bar at top of Left Pane when viewing a course/lesson */}
            {navLevel > 1 && activeCourse && (
              <div className="space-y-2">
                {renderTeacherSwitcher('left')}

                {/* Thin Course Completion Progress Bar */}
                {courseProgressStats.total > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-mono font-bold tabular-nums">
                      <span className="text-[#16A34A] dark:text-[#4ADE80]">
                        Tiến độ khóa: {courseProgressStats.done}/{courseProgressStats.total} bài
                      </span>
                      <span className="text-[#1B2430] dark:text-[#F1EFE9]">
                        {courseProgressStats.pct}%
                      </span>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#1B2430]/10 dark:bg-[#3E4A5E]/60 overflow-hidden">
                      <div
                        className="h-full bg-[#16A34A] transition-all duration-200"
                        style={{ width: `${courseProgressStats.pct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* LEVEL 1: COURSE CATALOG */}
          {navLevel === 1 && (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="p-3 border-b border-[#1B2430]/15 dark:border-[#3E4A5E] space-y-2.5 bg-[#FCF9F2] dark:bg-[#171B22]">
                {/* Quick Subject Filter Pills (Toán / Hoá / Sinh jumps to saved default teacher if set) */}
                <div className="flex flex-wrap gap-1.5">
                  {FILTER_OPTIONS.map((opt) => {
                    const active = subjectFilter === opt.key;
                    const pinnedCount =
                      opt.key === 'PINNED' ? xpsState.pinnedCourses.length : null;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleSelectCatalogFilter(opt.key)}
                        className={`px-2.5 py-1.5 rounded-[10px] border-2 text-[11px] font-display font-bold transition-all cursor-pointer whitespace-nowrap ${
                          active
                            ? 'bg-[#FDE46B] text-[#1B2430] border-[#1B2430] shadow-[2px_2px_0_0_#1B2430]'
                            : 'bg-white dark:bg-[#212731] text-[#4A5568] dark:text-[#CBD5E1] border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                        }`}
                      >
                        {opt.label}
                        {pinnedCount !== null && pinnedCount > 0 ? ` (${pinnedCount})` : ''}
                      </button>
                    );
                  })}
                </div>

                {/* Quick Resume Default Teacher per Subject Strip */}
                {savedDefaultShortcuts.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-[10.5px] font-bold text-[#596473] dark:text-[#A8B2C1]">
                      Đang theo học:
                    </span>
                    {savedDefaultShortcuts.map((item) => (
                      <button
                        key={item.subject}
                        type="button"
                        onClick={() => void handleOpenCourse(item.course, false)}
                        className="px-2 py-1 rounded-lg bg-[#2F6F4E]/10 dark:bg-[#2F6F4E]/30 border border-[#2F6F4E]/40 text-[10.5px] font-bold text-[#2F6F4E] dark:text-[#6EE7A8] hover:bg-[#2F6F4E]/20 transition-colors cursor-pointer truncate max-w-[180px]"
                        title={`Mở thẳng khóa ${item.subject}: ${item.shortName}`}
                      >
                        {item.subject.replace(' học', '')}: {item.shortName} →
                      </button>
                    ))}
                  </div>
                )}

                {/* Teacher / Course Search Box */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#596473] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên khóa học, thầy/cô..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-medium"
                  />
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-2 max-h-[520px] lg:max-h-none">
                {catalogLoading && courses.length === 0 && (
                  <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#596473] dark:text-[#A8B2C1]">
                    <Loader2 className="w-5 h-5 animate-spin text-[#2F6F4E]" />
                    <span>Đang tải danh sách khóa từ Sheet tổng 2K9 XPS...</span>
                  </div>
                )}

                {catalogError && (
                  <div className="nb-trap-box text-xs space-y-2">
                    <div className="font-bold text-[#E11D48] dark:text-rose-400">
                      ⚠️ Không tải được danh sách khóa
                    </div>
                    <p className="text-[#4C0519] dark:text-rose-100 leading-relaxed">
                      {catalogError}
                    </p>
                  </div>
                )}

                {!catalogLoading && !catalogError && filteredCourses.length === 0 && (
                  <div className="py-10 px-4 text-center space-y-2 text-xs text-[#596473] dark:text-[#A8B2C1]">
                    <div className="font-display font-bold text-sm text-[#1B2430] dark:text-[#F1EFE9]">
                      {courses.length === 0
                        ? 'Chưa có khóa học nào được nạp'
                        : subjectFilter === 'PINNED'
                          ? 'Chưa ghim khóa học nào'
                          : 'Không tìm thấy khóa phù hợp bộ lọc'}
                    </div>
                    <p>
                      {courses.length === 0
                        ? 'Hãy gắn Link Sheet tổng 2K9 XPS trong Cài đặt rồi bấm Làm mới.'
                        : subjectFilter === 'PINNED'
                          ? 'Bấm nút ⭐ trên các khóa bạn đang theo học để ghim lên đầu.'
                          : 'Thử đổi môn lọc hoặc xóa từ khóa tìm kiếm.'}
                    </p>
                  </div>
                )}

                {filteredCourses.map((course) => {
                  const cKey = getXpsCourseKey(course);
                  const isPinned = isCoursePinned(course);
                  const accent = subjectCardAccent(course.subject);
                  const shortName = extractShortTeacherName(
                    course,
                    xpsState.customTeacherAliases
                  );
                  const isDefaultForSubj =
                    xpsState.activeCourseBySubject[course.subject] === cKey;
                  const savedPos = xpsState.lastPositionByCourse[cKey];
                  const isEditingThis = editingAliasCourseKey === cKey;

                  return (
                    <div
                      key={cKey}
                      className="rounded-[16px] bg-white dark:bg-[#171B22] border-2 border-[#1B2430]/80 dark:border-[#3E4A5E] hover:border-[#1B2430] hover:shadow-[3px_3px_0_0_#1B2430] dark:hover:shadow-[3px_3px_0_0_#0E1116] transition-all overflow-hidden"
                    >
                      <div
                        onClick={() => void handleOpenCourse(course, false)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            void handleOpenCourse(course, false);
                          }
                        }}
                        className="group w-full text-left p-3 cursor-pointer flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-1 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                            <span className={accent.textColor}>
                              {course.subjectRaw || course.subject}
                            </span>
                            <span aria-hidden="true" className="text-[#94A3B8]">
                              ·
                            </span>
                            <span className="text-[#1B2430] dark:text-[#F1EFE9] font-extrabold truncate">
                              {shortName}
                            </span>
                            {isDefaultForSubj && (
                              <span className="text-[10px] font-bold text-[#16A34A] dark:text-[#4ADE80]">
                                · Mặc định
                              </span>
                            )}
                          </div>
                          <div className="font-display font-bold text-[12.5px] leading-snug text-[#4A5568] dark:text-[#CBD5E1] group-hover:text-[#2F6F4E] dark:group-hover:text-[#6EE7A8] transition-colors line-clamp-2">
                            {course.title}
                          </div>
                          {savedPos?.tabName && (
                            <div className="text-[10.5px] font-mono text-[#2F6F4E] dark:text-[#6EE7A8] truncate">
                              Đang dở: {savedPos.tabName}
                              {savedPos.lessonTitle ? ` · ${savedPos.lessonTitle}` : ''}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingAliasCourseKey(isEditingThis ? null : cKey);
                              setAliasDraft(
                                xpsState.customTeacherAliases[cKey] || shortName
                              );
                            }}
                            title="Sửa tên hiển thị ngắn"
                            aria-label="Sửa tên hiển thị ngắn"
                            className="w-8 h-8 rounded-[10px] border-2 bg-[#FCF9F2] dark:bg-[#212731] border-[#1B2430]/20 dark:border-[#3E4A5E] text-[#64748B] hover:border-[#1B2430] flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleTogglePinCourse(course);
                            }}
                            title={isPinned ? 'Bỏ ghim khóa này' : 'Ghim khóa đang học'}
                            aria-label={isPinned ? 'Bỏ ghim khóa này' : 'Ghim khóa đang học'}
                            className={`w-8 h-8 rounded-[10px] border-2 flex items-center justify-center transition-colors cursor-pointer ${
                              isPinned
                                ? 'bg-[#FDE46B] border-[#1B2430] text-[#1B2430]'
                                : 'bg-[#FCF9F2] dark:bg-[#212731] border-[#1B2430]/25 dark:border-[#3E4A5E] text-[#64748B] hover:border-[#1B2430]'
                            }`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${isPinned ? 'fill-current' : ''}`}
                            />
                          </button>
                          <ChevronRight className="w-4 h-4 text-[#64748B] group-hover:translate-x-0.5 transition-transform" />
                        </div>
                      </div>

                      {isEditingThis && (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            handleSaveAlias(cKey);
                          }}
                          className="px-3 pb-3 pt-1 flex items-center gap-1.5 border-t border-dashed border-[#1B2430]/15 dark:border-[#3E4A5E]"
                        >
                          <input
                            type="text"
                            value={aliasDraft}
                            onChange={(e) => setAliasDraft(e.target.value)}
                            placeholder="Đặt tên ngắn (VD: Cô Ngọc Huyền)..."
                            maxLength={40}
                            autoFocus
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg surface-soft border border-[#1B2430]/30 dark:border-[#3E4A5E] text-xs"
                          />
                          <button
                            type="submit"
                            className="nb-btn nb-btn-primary px-2.5 py-1.5 text-[11px]"
                          >
                            Lưu
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingAliasCourseKey(null)}
                            className="nb-btn nb-btn-soft p-1.5"
                            aria-label="Hủy"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* LEVEL 2: COURSE TABS (STEP 1, LIVE C, CHUYÊN ĐỀ...) & CHAPTER-GROUPED LESSONS WITH CHECKBOXES */}
          {navLevel === 2 && (
            <div className="flex-1 flex flex-col min-h-0">
              {activeCourse && (
                <div className="p-3 border-b border-[#1B2430]/15 dark:border-[#3E4A5E] bg-[#FCF9F2] dark:bg-[#171B22] space-y-2.5">
                  {/* Pill Tab Bar (STEP 1, LIVE C, CHUYÊN ĐỀ...) */}
                  {courseDetail && courseDetail.tabs.length > 0 && (
                    <div
                      aria-label="Chuyển nhanh tab trong khóa học"
                      className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
                    >
                      {courseDetail.tabs.map((tab) => {
                        const isActive =
                          (activeCourseTabName || courseDetail.tabs[0]?.name) === tab.name;
                        return (
                          <button
                            key={tab.name}
                            type="button"
                            onClick={() => handleSelectCourseTab(tab.name)}
                            className={`px-3 py-1.5 rounded-full border-2 text-[11px] font-display font-extrabold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                              isActive
                                ? 'bg-[#2F6F4E] text-white border-[#1B2430] shadow-[2px_2px_0_0_#1B2430]'
                                : 'bg-white dark:bg-[#212731] text-[#1B2430] dark:text-[#F1EFE9] border-[#1B2430]/30 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                            }`}
                          >
                            {tab.name}{' '}
                            <span className="font-mono opacity-80">({tab.lessons.length})</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 3 Progress Filter Pills: Tất cả | Chưa học | Đã xong */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F3EEE2] dark:bg-[#212731] border border-[#1B2430]/20 dark:border-[#3E4A5E]">
                      {LESSON_PROGRESS_FILTERS.map((f) => {
                        const active = lessonProgressFilter === f.key;
                        const count =
                          f.key === 'all'
                            ? activeTabCounts.all
                            : f.key === 'done'
                              ? activeTabCounts.done
                              : activeTabCounts.todo;
                        return (
                          <button
                            key={f.key}
                            type="button"
                            onClick={() => setLessonProgressFilter(f.key)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-display font-bold transition-all cursor-pointer whitespace-nowrap ${
                              active
                                ? 'bg-white dark:bg-[#171B22] text-[#1B2430] dark:text-[#F1EFE9] shadow-xs border border-[#1B2430]/30 dark:border-[#E5C54A]'
                                : 'text-[#596473] dark:text-[#A8B2C1] hover:text-[#1B2430]'
                            }`}
                          >
                            {f.label}{' '}
                            <span className="font-mono text-[10px] tabular-nums opacity-80">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleTogglePinCourse(activeCourse)}
                      className={`px-2.5 py-1 rounded-[10px] border-2 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
                        isCoursePinned(activeCourse)
                          ? 'bg-[#FDE46B] border-[#1B2430] text-[#1B2430]'
                          : 'bg-white dark:bg-[#212731] border-[#1B2430]/30 dark:border-[#3E4A5E]'
                      }`}
                    >
                      <Star
                        className={`w-3 h-3 ${
                          isCoursePinned(activeCourse) ? 'fill-current' : ''
                        }`}
                      />
                      <span>{isCoursePinned(activeCourse) ? 'Đã ghim' : 'Ghim'}</span>
                    </button>
                  </div>

                  {/* Quick filter lessons inside tab */}
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#596473] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={lessonSearch}
                      onChange={(e) => setLessonSearch(e.target.value)}
                      placeholder="Lọc bài học hoặc tên chương..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Inline Confirmation Bar for Bulk Unticking a Chapter */}
              {confirmUntickChapter && (
                <div className="mx-3 mt-3 p-3 rounded-xl border-2 border-dashed border-[#E11D48] bg-rose-50 dark:bg-rose-950/35 text-xs space-y-2">
                  <div className="font-bold text-[#9F1239] dark:text-rose-200">
                    Bỏ tick toàn bộ {confirmUntickChapter.lessons.length} bài trong chương &ldquo;{confirmUntickChapter.chapter}&rdquo;?
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        applyChapterBulkTick(
                          confirmUntickChapter.chapter,
                          confirmUntickChapter.lessons,
                          false
                        )
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#E11D48] text-white font-bold text-[11px] cursor-pointer"
                    >
                      Xác nhận bỏ tick
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmUntickChapter(null)}
                      className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#212731] border border-[#1B2430]/30 font-bold text-[11px] cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-3 space-y-4 max-h-[540px] lg:max-h-none">
                {courseLoading && (
                  <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#596473] dark:text-[#A8B2C1]">
                    <Loader2 className="w-5 h-5 animate-spin text-[#2F6F4E]" />
                    <span>Đang tải các tab &amp; danh sách bài học (getXpsCourse)...</span>
                  </div>
                )}

                {courseError && (
                  <div className="nb-trap-box text-xs space-y-1.5">
                    <div className="font-bold text-[#E11D48] dark:text-rose-400">
                      ⚠️ Không mở được Sheet khóa học
                    </div>
                    <p className="text-[#4C0519] dark:text-rose-100">{courseError}</p>
                  </div>
                )}

                {!courseLoading && !courseError && activeTabLessonsGrouped.length === 0 && (
                  <div className="py-10 text-center text-xs text-[#596473] dark:text-[#A8B2C1]">
                    {lessonProgressFilter === 'todo'
                      ? '🎉 Bạn đã hoàn thành hết các bài trong tab này!'
                      : lessonProgressFilter === 'done'
                        ? 'Chưa có bài nào được đánh dấu hoàn thành trong tab này.'
                        : 'Chưa có bài học nào trong tab này.'}
                  </div>
                )}

                {!courseLoading &&
                  activeTabLessonsGrouped.map((group) => {
                    const allChapterDone =
                      group.totalCount > 0 && group.doneCount === group.totalCount;
                    return (
                      <div key={group.chapter} className="space-y-2">
                        {/* Chapter Header + Progress Bar + Bulk "Tick cả chương" */}
                        <div className="px-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-[11px] font-display font-extrabold uppercase tracking-wider text-[#2F6F4E] dark:text-[#6EE7A8] truncate">
                              {group.chapter}
                            </h3>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-mono text-[10.5px] font-bold tabular-nums text-[#596473] dark:text-[#A8B2C1]">
                                {group.doneCount}/{group.totalCount} · {group.pct}%
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (allChapterDone) {
                                    setConfirmUntickChapter({
                                      chapter: group.chapter,
                                      lessons: group.allLessons,
                                    });
                                  } else {
                                    applyChapterBulkTick(
                                      group.chapter,
                                      group.allLessons,
                                      true
                                    );
                                  }
                                }}
                                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                                  allChapterDone
                                    ? 'bg-[#DCFCE7] dark:bg-emerald-950/50 border-[#16A34A] text-[#15803D] dark:text-emerald-300'
                                    : 'bg-white dark:bg-[#212731] border-[#1B2430]/25 dark:border-[#3E4A5E] text-[#4A5568] dark:text-[#CBD5E1] hover:border-[#16A34A] hover:text-[#16A34A]'
                                }`}
                              >
                                {allChapterDone ? 'Bỏ tick chương' : 'Tick cả chương'}
                              </button>
                            </div>
                          </div>
                          {/* Thin Chapter Progress Bar */}
                          <div className="w-full h-1 rounded-full bg-[#1B2430]/10 dark:bg-[#3E4A5E]/50 overflow-hidden">
                            <div
                              className="h-full bg-[#16A34A] transition-all duration-200"
                              style={{ width: `${group.pct}%` }}
                            />
                          </div>
                        </div>

                        {/* Lesson Rows with Direct 40x40px Touch Checkbox on the Left */}
                        <div className="space-y-1.5">
                          {group.visibleLessons.map((lesson, idx) => {
                            const tabName =
                              activeTabObj?.name || lesson.tabName || activeCourseTabName;
                            const lessonKey = getXpsLessonKey(
                              activeCourseKey,
                              tabName,
                              lesson.title
                            );
                            const isDone = isXpsLessonCompleted(xpsState, lessonKey);
                            const isCurrent =
                              activeLesson?.id === lesson.id ||
                              lastSavedLessonKey === lessonKey;

                            return (
                              <div
                                key={`${lessonKey}_${idx}`}
                                className={`rounded-[14px] border-2 transition-all flex items-stretch overflow-hidden ${
                                  isCurrent
                                    ? 'bg-[#FDE46B]/45 dark:bg-[#2F6F4E]/30 border-[#1B2430] dark:border-[#E5C54A] shadow-[2px_2px_0_0_#1B2430]'
                                    : isDone
                                      ? 'bg-[#F0FDF4]/85 dark:bg-emerald-950/20 border-[#16A34A]/50 dark:border-emerald-700/60'
                                      : 'bg-white dark:bg-[#171B22] border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                                }`}
                              >
                                {/* Direct 40x40px iPad / Apple Pencil Checkbox */}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleLessonCompleted(lesson, tabName);
                                  }}
                                  aria-label={
                                    isDone
                                      ? `Bỏ đánh dấu hoàn thành bài ${lesson.title}`
                                      : `Đánh dấu hoàn thành bài ${lesson.title}`
                                  }
                                  aria-pressed={isDone}
                                  title={isDone ? 'Đã học xong (chạm để bỏ tick)' : 'Chạm để tick đã học xong'}
                                  className="min-w-[42px] min-h-[42px] w-[42px] shrink-0 flex items-center justify-center cursor-pointer hover:bg-[#16A34A]/10 transition-colors"
                                >
                                  <span
                                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-colors ${
                                      isDone
                                        ? 'bg-[#16A34A] border-[#16A34A] text-white'
                                        : 'bg-white dark:bg-[#212731] border-[#1B2430]/45 dark:border-[#64748B]'
                                    }`}
                                  >
                                    {isDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                  </span>
                                </button>

                                {/* Clickable Lesson Body */}
                                <button
                                  type="button"
                                  onClick={() => void handleOpenLesson(lesson)}
                                  className="flex-1 min-w-0 text-left py-2.5 pr-2.5 pl-0.5 flex items-center justify-between gap-2 cursor-pointer"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div
                                      className={`text-xs font-display leading-snug ${
                                        isDone
                                          ? 'font-semibold text-[#15803D] dark:text-[#86EFAC]'
                                          : 'font-bold text-[#1B2430] dark:text-[#F1EFE9]'
                                      }`}
                                    >
                                      {lesson.title}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-[#596473] dark:text-[#A8B2C1]">
                                      {lesson.note && (
                                        <span className="truncate">{lesson.note}</span>
                                      )}
                                      {lastSavedLessonKey === lessonKey && (
                                        <span className="font-bold text-[#2F6F4E] dark:text-[#6EE7A8]">
                                          · Đang học dở
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* LEVEL 3: LESSON ASSETS (🎬 Video giảng | 📄 Tài liệu PDF | 📁 Thư mục con) WITH PER-ASSET TICKS */}
          {navLevel === 3 && (
            <div className="flex-1 overflow-y-auto p-3 space-y-4 max-h-[540px] lg:max-h-none">
              {/* Subfolder breadcrumb if drilled down */}
              {folderStack.length > 1 && (
                <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#596473] dark:text-[#A8B2C1] px-1">
                  {folderStack.map((entry, idx) => (
                    <React.Fragment key={`${entry.url}_${idx}`}>
                      {idx > 0 && <span aria-hidden="true">/</span>}
                      <button
                        type="button"
                        onClick={() => setFolderStack((prev) => prev.slice(0, idx + 1))}
                        className={`hover:underline cursor-pointer truncate max-w-[140px] ${
                          idx === folderStack.length - 1
                            ? 'font-bold text-[#1B2430] dark:text-[#F1EFE9]'
                            : ''
                        }`}
                      >
                        {entry.title}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              )}

              {assetsLoading && (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[#596473] dark:text-[#A8B2C1]">
                  <Loader2 className="w-5 h-5 animate-spin text-[#2F6F4E]" />
                  <span>Đang quét Video, PDF &amp; Thư mục con (getDriveAssets)...</span>
                </div>
              )}

              {assetsError && (
                <div className="nb-trap-box text-xs space-y-1.5">
                  <div className="font-bold text-[#E11D48] dark:text-rose-400">
                    ⚠️ Lỗi đọc tài nguyên Drive
                  </div>
                  <p className="text-[#4C0519] dark:text-rose-100">{assetsError}</p>
                </div>
              )}

              {!assetsLoading && currentAssetsBundle && (
                <div className="space-y-4">
                  {/* 1. 🎬 Video giảng */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs font-display font-extrabold text-[#1B2430] dark:text-[#F1EFE9]">
                        🎬 Video giảng
                      </h3>
                      <span className="px-2 py-0.5 rounded-[8px] border-[1.5px] border-[#1B2430] dark:border-[#3E4A5E] bg-[#FDE46B] text-[#1B2430] font-mono text-[10.5px] font-bold tabular-nums">
                        {currentAssetsBundle.videos.length}
                      </span>
                    </div>
                    {currentAssetsBundle.videos.length === 0 ? (
                      <div className="px-3 py-2 rounded-xl surface-soft text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                        Không có video trực tiếp trong thư mục này.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {currentAssetsBundle.videos.map((vid) => {
                          const selected = activeAsset?.id === vid.id && activeAsset.kind === 'video';
                          const aKey = getXpsAssetKey(activeLessonStableKey, vid);
                          const assetDone = isXpsAssetCompleted(xpsState, aKey);

                          return (
                            <div
                              key={vid.id}
                              className={`rounded-[14px] border-2 transition-all flex items-stretch overflow-hidden ${
                                selected
                                  ? 'bg-[#2F6F4E] text-white border-[#1B2430] shadow-[3px_3px_0_0_#1B2430]'
                                  : assetDone
                                    ? 'bg-[#F0FDF4]/85 dark:bg-emerald-950/20 text-[#15803D] dark:text-[#86EFAC] border-[#16A34A]/50'
                                    : 'bg-white dark:bg-[#171B22] text-[#1B2430] dark:text-[#F1EFE9] border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleAssetCompleted(vid);
                                }}
                                aria-label={`Tick hoàn thành video ${vid.name}`}
                                aria-pressed={assetDone}
                                className="min-w-[40px] min-h-[40px] w-[40px] shrink-0 flex items-center justify-center cursor-pointer hover:bg-black/5"
                              >
                                <span
                                  className={`w-5 h-5 rounded-md border-2 flex items-center justify-center ${
                                    assetDone
                                      ? 'bg-[#16A34A] border-[#16A34A] text-white'
                                      : selected
                                        ? 'bg-white/15 border-white/80'
                                        : 'bg-white dark:bg-[#212731] border-[#1B2430]/45 dark:border-[#64748B]'
                                  }`}
                                >
                                  {assetDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setActiveAsset(vid);
                                  setViewerTallMode(false);
                                }}
                                className="flex-1 min-w-0 text-left py-2.5 pr-2.5 pl-0.5 flex items-center gap-2 cursor-pointer"
                              >
                                <PlayCircle className="w-4 h-4 shrink-0" />
                                <span className="text-xs font-semibold leading-snug line-clamp-2 flex-1">
                                  {vid.name}
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. 📄 Tài liệu PDF */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs font-display font-extrabold text-[#1B2430] dark:text-[#F1EFE9]">
                        📄 Tài liệu PDF
                      </h3>
                      <span className="px-2 py-0.5 rounded-[8px] border-[1.5px] border-[#1B2430] dark:border-[#3E4A5E] bg-[#BDDDFB] text-[#1B2430] font-mono text-[10.5px] font-bold tabular-nums">
                        {currentAssetsBundle.pdfs.length}
                      </span>
                    </div>
                    {currentAssetsBundle.pdfs.length === 0 ? (
                      <div className="px-3 py-2 rounded-xl surface-soft text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                        Không có file PDF / tài liệu trực tiếp trong thư mục này.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {currentAssetsBundle.pdfs.map((doc) => {
                          const selected = activeAsset?.id === doc.id && activeAsset.kind === 'pdf';
                          const aKey = getXpsAssetKey(activeLessonStableKey, doc);
                          const assetDone = isXpsAssetCompleted(xpsState, aKey);
                          const pdfDocKey = buildDrivePdfDocKey(doc.id, doc.url);
                          const pdfBadge = formatPdfProgressBadge(pdfState.records[pdfDocKey]);

                          return (
                            <div
                              key={doc.id}
                              className={`rounded-[14px] border-2 transition-all flex items-stretch overflow-hidden ${
                                selected
                                  ? 'bg-[#FDE46B] text-[#1B2430] border-[#1B2430] shadow-[3px_3px_0_0_#1B2430]'
                                  : assetDone
                                    ? 'bg-[#F0FDF4]/85 dark:bg-emerald-950/20 text-[#15803D] dark:text-[#86EFAC] border-[#16A34A]/50'
                                    : 'bg-white dark:bg-[#171B22] text-[#1B2430] dark:text-[#F1EFE9] border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleAssetCompleted(doc);
                                }}
                                aria-label={`Tick hoàn thành PDF ${doc.name}`}
                                aria-pressed={assetDone}
                                className="min-w-[40px] min-h-[40px] w-[40px] shrink-0 flex items-center justify-center cursor-pointer hover:bg-black/5"
                              >
                                <span
                                  className={`w-5 h-5 rounded-md border-2 flex items-center justify-center ${
                                    assetDone
                                      ? 'bg-[#16A34A] border-[#16A34A] text-white'
                                      : 'bg-white dark:bg-[#212731] border-[#1B2430]/45 dark:border-[#64748B]'
                                  }`}
                                >
                                  {assetDone && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setActiveAsset(doc);
                                  setViewerTallMode(true);
                                }}
                                className="flex-1 min-w-0 text-left py-2 pr-2.5 pl-0.5 flex flex-col justify-center gap-1 cursor-pointer"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <FileText className="w-4 h-4 shrink-0" />
                                  <span className="text-xs font-semibold leading-snug line-clamp-2 flex-1">
                                    {doc.name}
                                  </span>
                                </div>
                                {pdfBadge && (
                                  <div className="pl-6">
                                    <span
                                      className={`inline-block px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-bold tabular-nums ${
                                        pdfBadge.done
                                          ? 'bg-[#DCFCE7] dark:bg-emerald-950/60 border-[#16A34A] text-[#15803D] dark:text-emerald-300'
                                          : 'bg-[#CCFBF1] dark:bg-teal-950/60 border-[#0D9488] text-[#0F766E] dark:text-teal-300'
                                      }`}
                                    >
                                      {pdfBadge.label}
                                    </span>
                                  </div>
                                )}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 3. 📁 Thư mục con (drill down 1 more level) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="text-xs font-display font-extrabold text-[#1B2430] dark:text-[#F1EFE9]">
                        📁 Thư mục con
                      </h3>
                      <span className="px-2 py-0.5 rounded-[8px] border-[1.5px] border-[#1B2430] dark:border-[#3E4A5E] bg-[#FFD5B8] text-[#1B2430] font-mono text-[10.5px] font-bold tabular-nums">
                        {currentAssetsBundle.folders.length}
                      </span>
                    </div>
                    {currentAssetsBundle.folders.length === 0 ? (
                      <div className="px-3 py-2 rounded-xl surface-soft text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                        Không có thư mục con.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {currentAssetsBundle.folders.map((fld) => (
                          <button
                            key={fld.id}
                            type="button"
                            onClick={() => void handleOpenSubfolder(fld)}
                            className="w-full text-left p-2.5 rounded-[14px] border-2 bg-white dark:bg-[#171B22] text-[#1B2430] dark:text-[#F1EFE9] border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430] hover:bg-[#FCF9F2] dark:hover:bg-[#212731] transition-all cursor-pointer flex items-center justify-between gap-2"
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Folder className="w-4 h-4 text-[#D97706] shrink-0" />
                              <span className="text-xs font-bold truncate">{fld.name}</span>
                            </span>
                            <ChevronRight className="w-4 h-4 text-[#64748B] shrink-0" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        {/* RIGHT PANE: DIRECT LEARNING VIEWER + TEACHER SWITCHER + BIG TICK BUTTON + NOTE 5 TẦNG */}
        <section
          aria-label="Trình học trực tiếp 2K9 XPS"
          className="lg:col-span-7 xl:col-span-8 space-y-4 min-w-0"
        >
          {/* Top Quick Action Toolbar */}
          <div className="nb-card-sm p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-[11px] font-bold text-[#596473] dark:text-[#A8B2C1] truncate">
                  {activeCourse
                    ? `${activeCourse.subject} · ${activeCourseShortName}${activeLesson ? ` · ${activeLesson.chapter}` : ''}`
                    : 'Chọn khóa học & bài giảng ở cột trái để bắt đầu học trực tiếp'}
                </div>
                <h2 className="font-display font-extrabold text-sm sm:text-base text-[#1B2430] dark:text-[#F1EFE9] truncate">
                  {activeAsset?.name ||
                    activeLesson?.title ||
                    activeCourse?.title ||
                    'Khung xem Video giảng & Tài liệu PDF'}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {activeCourse && renderTeacherSwitcher('right')}
                {activeAsset && (
                  <button
                    type="button"
                    onClick={() => setViewerTallMode((prev) => !prev)}
                    className="nb-btn nb-btn-soft px-2.5 py-1.5 min-h-[36px] text-[11px] whitespace-nowrap shrink-0"
                    title="Đổi chiều cao khung xem giữa Video 16:9 và Đọc PDF cao"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>{viewerTallMode ? 'Khung 16:9' : 'Mở cao đọc PDF'}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick Action Buttons + Prominent 1-Tap Lesson Completion Button */}
            <div className="flex flex-wrap items-center gap-2">
              {activeLesson && (
                <button
                  type="button"
                  onClick={() => handleToggleLessonCompleted(activeLesson)}
                  className={`nb-btn min-h-[40px] px-3.5 py-2 text-xs font-extrabold whitespace-nowrap transition-colors ${
                    activeLessonCompleted
                      ? 'bg-[#16A34A] hover:bg-[#15803D] text-white border-[#1B2430]'
                      : 'nb-btn-soft text-[#1B2430] dark:text-[#F1EFE9]'
                  }`}
                >
                  <span>
                    {activeLessonCompleted ? '✅ Đã hoàn thành' : '⬜ Đánh dấu đã học'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => onOpenFormulaForSubject(activeFormulaSubjectFilter, '')}
                className="nb-btn nb-btn-soft min-h-[40px] px-3 py-2 text-xs whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
                <span>
                  📐 Tra công thức
                  {activeFormulaSubjectFilter !== 'Tất cả'
                    ? ` (${activeFormulaSubjectFilter.replace(' học', '')})`
                    : ''}
                </span>
              </button>

              <button
                type="button"
                disabled={aiNoteLoading}
                onClick={() => void handleGenerateAiNoteAndAnki()}
                className="nb-btn nb-btn-primary min-h-[40px] px-3.5 py-2 text-xs whitespace-nowrap disabled:opacity-60"
              >
                {aiNoteLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>✨ AI tạo Note 5 tầng &amp; Anki</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyExtractPrompt()}
                className="nb-btn nb-btn-yellow min-h-[40px] px-3 py-2 text-xs whitespace-nowrap"
              >
                {copiedPrompt ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedPrompt
                    ? 'Đã copy Prompt!'
                    : '✨ Copy Prompt bóc đề sang Gemini Pro'}
                </span>
              </button>

              {originalDriveHref ? (
                <a
                  href={originalDriveHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nb-btn nb-btn-soft min-h-[40px] px-3 py-2 text-xs whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>↗️ Mở Drive gốc</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="nb-btn nb-btn-soft min-h-[40px] px-3 py-2 text-xs whitespace-nowrap opacity-50 cursor-not-allowed"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>↗️ Mở Drive gốc</span>
                </button>
              )}
            </div>

            {/* Collapsible Paste Area for Extra Notes / PDF Text fed into AI Note 5 tầng */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowPasteContext((prev) => !prev)}
                className="text-[11px] font-bold text-[#2F6F4E] dark:text-[#6EE7A8] hover:underline cursor-pointer"
              >
                {showPasteContext
                  ? '▾ Ẩn ô dán nội dung bài giảng / tóm tắt PDF cho AI'
                  : '▸ Dán thêm nội dung bài giảng / đoạn PDF tóm tắt để AI tạo Note 5 tầng sát bài hơn'}
              </button>
              {showPasteContext && (
                <div className="mt-2 space-y-2">
                  <textarea
                    rows={3}
                    value={pastedSummaryText}
                    onChange={(e) => setPastedSummaryText(e.target.value)}
                    placeholder="Dán dàn ý bài học, ghi chú thầy cô hoặc đoạn trích PDF tại đây rồi bấm '✨ AI tạo Note 5 tầng & Anki'..."
                    className="w-full px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs leading-relaxed resize-y"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Embedded Video Player (Drive iframe) OR Internal PDF.js Canvas Reader for PDFs */}
          <div className="nb-card-sm overflow-hidden bg-white dark:bg-[#171B22]">
            {activeAsset && activeAsset.kind === 'pdf' ? (
              <PdfCanvasReader
                key={buildDrivePdfDocKey(activeAsset.id, activeAsset.url)}
                target={{
                  docKey: buildDrivePdfDocKey(activeAsset.id, activeAsset.url),
                  title: activeAsset.name,
                  sourceType: 'drive',
                  subject: activeCourse?.subject ?? 'Khác',
                  driveFileId: activeAsset.id,
                  openUrl: activeAsset.url,
                  previewUrl: activeAsset.previewUrl,
                  mimeType: activeAsset.mimeType,
                }}
                appsScriptUrl={config.appsScriptUrl}
                savedRecord={
                  pdfState.records[buildDrivePdfDocKey(activeAsset.id, activeAsset.url)]
                }
                savedFronts={savedFronts}
                heightClass={viewerTallMode ? 'h-[72vh] sm:h-[760px]' : 'h-[560px] sm:h-[640px]'}
                onUpdateRecord={(rec, triggerSync) => {
                  onUpdatePdfRecord(rec, triggerSync);
                }}
                onOpenFormulaForSubject={onOpenFormulaForSubject}
                onSaveConceptToAnki={onSaveConceptToAnki}
                onAddAnkiCardsBatch={onAddAnkiCardsBatch}
                onPushQuestionsToArena={onPushQuestionsToArena}
                onNotify={onNotify}
              />
            ) : activeAsset?.previewUrl ? (
              <div
                className={`w-full bg-[#1B2430]/5 dark:bg-[#0E1116] ${
                  viewerTallMode
                    ? 'h-[560px] sm:h-[640px]'
                    : 'aspect-video min-h-[320px] sm:min-h-[420px]'
                }`}
              >
                <iframe
                  key={activeAsset.previewUrl}
                  src={activeAsset.previewUrl}
                  title={activeAsset.name}
                  allow="autoplay; fullscreen; encrypted-media"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <div className="py-16 px-6 text-center space-y-3 bg-[#FCF9F2] dark:bg-[#1C222B]">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-[#FDE46B] border-2 border-[#1B2430] shadow-[3px_3px_0_0_#1B2430] flex items-center justify-center text-[#1B2430]">
                  <PlayCircle className="w-6 h-6" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h3 className="font-display font-extrabold text-base text-[#1B2430] dark:text-[#F1EFE9]">
                    Khung học trực tiếp Video &amp; Trình Đọc PDF.js 2K9 XPS
                  </h3>
                  <p className="text-xs text-[#596473] dark:text-[#A8B2C1] leading-relaxed">
                    Chọn một <strong>Khóa học</strong> → <strong>Bài học</strong> → bấm vào{' '}
                    <strong>🎬 Video giảng</strong> hoặc <strong>📄 Tài liệu PDF</strong> ở cột trái để mở trực tiếp tại đây (PDF tự lưu đúng trang đang đọc!).
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* BOTTOM 2 SWITCHABLE TABS: 📝 Note 5 tầng | 🔍 Tra khái niệm & Nạp Anki 1 chạm */}
          <div className="nb-card-sm overflow-hidden">
            {/* Tab Bar */}
            <div className="p-2.5 border-b-2 border-[#1B2430] dark:border-[#3E4A5E] bg-[#F3EEE2] dark:bg-[#1C222B] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBottomTab('note5')}
                  className={`nb-btn px-3.5 py-2 text-xs whitespace-nowrap ${
                    bottomTab === 'note5' ? 'nb-btn-yellow' : 'nb-btn-soft'
                  }`}
                >
                  📝 Note 5 tầng (Che từ khóa)
                </button>
                <button
                  type="button"
                  onClick={() => setBottomTab('lookup')}
                  className={`nb-btn px-3.5 py-2 text-xs whitespace-nowrap ${
                    bottomTab === 'lookup' ? 'nb-btn-yellow' : 'nb-btn-soft'
                  }`}
                >
                  🔍 Tra khái niệm &amp; Nạp Anki 1 chạm
                </button>
              </div>

              {bottomTab === 'note5' && activeNote5 && (
                <button
                  type="button"
                  onClick={() => {
                    setBlurMode((prev) => !prev);
                    setRevealedKeys({});
                  }}
                  className={`nb-btn px-3 py-1.5 text-xs whitespace-nowrap ${
                    blurMode ? 'nb-btn-primary' : 'nb-btn-soft'
                  }`}
                >
                  {blurMode ? (
                    <>
                      <Eye className="w-3.5 h-3.5" />
                      <span>Đang che từ khóa</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>👁️ Che từ khóa ôn bài</span>
                    </>
                  )}
                </button>
              )}
            </div>

            {/* TAB 1: NOTE 5 TẦNG WITH CLOZE BLUR */}
            {bottomTab === 'note5' && (
              <div className="p-4 sm:p-5 bg-white dark:bg-[#171B22]">
                {aiNoteError && (
                  <div className="nb-trap-box text-xs mb-4">
                    <div className="font-bold text-[#E11D48] dark:text-rose-400">
                      ⚠️ Không tạo được Note 5 tầng
                    </div>
                    <p className="mt-1 text-[#4C0519] dark:text-rose-100">{aiNoteError}</p>
                  </div>
                )}

                {activeNote5 ? (
                  <div className="nb-reading-zone space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#596473] dark:text-[#A8B2C1] pb-2 border-b border-[#E6DFCF] dark:border-[#3E4A5E]">
                      <span>
                        Chủ đề:{' '}
                        <strong className="text-[#1B2430] dark:text-[#F1EFE9]">
                          {activeLesson?.title || activeCourse?.title}
                        </strong>
                      </span>
                      {activeNote5.updatedAt && (
                        <span className="font-mono text-[11px]">{activeNote5.updatedAt}</span>
                      )}
                    </div>

                    <div className="space-y-3 text-sm leading-relaxed text-[#1B2430] dark:text-[#F1EFE9]">
                      <div className="p-3.5 rounded-xl bg-[#FCF9F2] dark:bg-[#212731] border border-[#E6DFCF] dark:border-[#3E4A5E] space-y-1">
                        <div className="text-xs font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                          1. Tổng quan &amp; Bản chất cốt lõi
                        </div>
                        <div>{renderClozeText(activeNote5.overview, 'overview')}</div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FCF9F2] dark:bg-[#212731] border border-[#E6DFCF] dark:border-[#3E4A5E] space-y-1">
                        <div className="text-xs font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                          2. Cơ chế / Quy luật &amp; Công thức trọng tâm
                        </div>
                        <div>{renderClozeText(activeNote5.mechanism, 'mechanism')}</div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FCF9F2] dark:bg-[#212731] border border-[#E6DFCF] dark:border-[#3E4A5E] space-y-1">
                        <div className="text-xs font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                          3. Phân dạng bài tập &amp; Giải nhanh
                        </div>
                        <div>{renderClozeText(activeNote5.problemTypes, 'problemTypes')}</div>
                      </div>

                      <div className="nb-trap-box space-y-1">
                        <div className="text-xs font-extrabold text-[#E11D48] dark:text-rose-400">
                          4. ⚠️ Bẫy đề thi THPTQG &amp; VSAT
                        </div>
                        <div className="text-[#4C0519] dark:text-rose-100">
                          {renderClozeText(activeNote5.examTraps, 'examTraps')}
                        </div>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FDE46B]/30 dark:bg-[#E5C54A]/15 border border-[#1B2430]/20 dark:border-[#E5C54A]/40 space-y-1">
                        <div className="text-xs font-extrabold text-[#1B2430] dark:text-[#FDE46B]">
                          5. Tóm tắt 3 dòng chốt hạ
                        </div>
                        <div className="whitespace-pre-line">
                          {renderClozeText(activeNote5.threeLineTakeaway, 'takeaway')}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="py-8 text-center space-y-3">
                    <p className="text-xs sm:text-sm text-[#596473] dark:text-[#A8B2C1] max-w-md mx-auto">
                      Chưa có Note 5 tầng cho bài học này. Bấm{' '}
                      <strong>✨ AI tạo Note 5 tầng &amp; Anki</strong> ở thanh trên (có thể dán thêm nội dung PDF/ghi chú) để AI đóng gói sẵn từ khóa ôn bài và tự nạp thẻ Anki!
                    </p>
                    <button
                      type="button"
                      disabled={aiNoteLoading}
                      onClick={() => void handleGenerateAiNoteAndAnki()}
                      className="nb-btn nb-btn-primary px-4 py-2 text-xs"
                    >
                      {aiNoteLoading ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      <span>✨ Tạo Note 5 tầng &amp; Anki ngay</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* TAB 2: TRA KHÁI NIỆM & NẠP ANKI 1 CHẠM */}
            {bottomTab === 'lookup' && (
              <div className="p-4 sm:p-5 bg-white dark:bg-[#171B22] space-y-5">
                <form onSubmit={(e) => void handleLookupConcept(e)} className="space-y-2.5">
                  <label className="block text-xs font-extrabold text-[#1B2430] dark:text-[#F1EFE9]">
                    Tra nhanh khái niệm / định luật môn{' '}
                    <span className={activeSubjectAccent.textColor}>{activeB00Subject}</span>{' '}
                    (Cache 0ms <code className="font-mono font-normal">b00_ai_cache_v1</code>)
                  </label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={lookupInput}
                      onChange={(e) => setLookupInput(e.target.value)}
                      placeholder="VD: Pin điện hóa Daniell, Xác suất toàn phần, Operon Lac..."
                      className="flex-1 px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                    />
                    <button
                      type="submit"
                      disabled={lookupBusy}
                      className="nb-btn nb-btn-primary px-4 py-2 text-xs whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      {lookupBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Search className="w-3.5 h-3.5" />
                      )}
                      <span>Tra cứu 0ms / AI</span>
                    </button>
                  </div>
                </form>

                {lookupError && (
                  <div className="nb-trap-box text-xs text-[#4C0519] dark:text-rose-100">
                    ⚠️ {lookupError}
                  </div>
                )}

                {lookupResult && (
                  <div className="nb-reading-zone p-4 rounded-2xl bg-[#FCF9F2] dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-3 text-xs sm:text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="font-display font-extrabold text-base text-[#1B2430] dark:text-[#F1EFE9]">
                          {lookupResult.term}
                        </h4>
                        <div className="text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                          {lookupResult.subject}
                          {lookupMeta?.model ? ` · ${lookupMeta.model}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSaveConceptToAnki(lookupResult);
                          onTriggerBackgroundSync?.();
                        }}
                        className={`nb-btn px-3.5 py-2 text-xs whitespace-nowrap ${
                          savedFronts.has(lookupResult.ankiFront.trim().toLowerCase())
                            ? 'nb-btn-soft'
                            : 'nb-btn-yellow'
                        }`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {savedFronts.has(lookupResult.ankiFront.trim().toLowerCase())
                            ? 'Đã có trong Anki'
                            : '➕ Nạp Anki 1 chạm'}
                        </span>
                      </button>
                    </div>

                    <div className="space-y-2 leading-relaxed">
                      <div>
                        <span className="font-bold text-[#2F6F4E] dark:text-[#6EE7A8]">
                          Định nghĩa:{' '}
                        </span>
                        <MathText text={lookupResult.definition} />
                      </div>
                      <div>
                        <span className="font-bold text-[#2F6F4E] dark:text-[#6EE7A8]">
                          Cơ chế / Công thức:{' '}
                        </span>
                        <MathText text={lookupResult.mechanism} />
                      </div>
                      <div className="nb-trap-box text-xs">
                        <strong className="text-[#E11D48] dark:text-rose-400">
                          ⚠️ Bẫy đề thi:{' '}
                        </strong>
                        <MathText text={lookupResult.examTrap} />
                      </div>
                    </div>
                  </div>
                )}

                {/* Quick 1-Tap Manual Anki Push while studying */}
                <form
                  onSubmit={handleAddManualAnki}
                  className="pt-4 border-t-2 border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E] space-y-2.5"
                >
                  <div className="text-xs font-extrabold text-[#1B2430] dark:text-[#F1EFE9]">
                    ➕ Ghi nhanh 1 thẻ Anki từ bài đang xem (đẩy thẳng vào kho Anki B00)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={manualFront}
                      onChange={(e) => setManualFront(e.target.value)}
                      placeholder="Mặt trước (Câu hỏi / Khái niệm)..."
                      className="px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                    />
                    <input
                      type="text"
                      value={manualBack}
                      onChange={(e) => setManualBack(e.target.value)}
                      placeholder="Mặt sau (Đáp án / Công thức / Bẫy)..."
                      className="px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    className="nb-btn nb-btn-soft px-3.5 py-2 text-xs"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
                    <span>Nạp thẳng vào bộ Anki B00</span>
                  </button>
                </form>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
