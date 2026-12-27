import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileUp,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { MathText } from './MathText';
import type {
  AnkiCard,
  ArenaQuestion,
  B00Subject,
  ConceptLookupResult,
  FormulaFilter,
  PdfBookmark,
  PdfReaderTarget,
  PdfReadingRecord,
} from '../types/b00';
import { sanitizeGoogleDriveUrl } from '../utils/appsScript';
import { getCachedConceptLookup, saveConceptLookupToCache } from '../utils/aiCache';
import {
  PDFJS_CDN_VERSION,
  ensurePdfJsLoaded,
  extractSafeDriveId,
  fetchDrivePdfBytesViaAppsScript,
  getLocalPdfBlob,
  saveLocalPdfBlob,
  type PdfJsDocumentProxy,
  type PdfJsRenderTask,
} from '../utils/pdfStorage';

interface PdfCanvasReaderProps {
  target: PdfReaderTarget;
  appsScriptUrl: string;
  savedRecord?: PdfReadingRecord;
  savedFronts: Set<string>;
  heightClass?: string;
  onUpdateRecord: (record: PdfReadingRecord, triggerCloudSync?: boolean) => void;
  onLocalBlobSaved?: () => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onSaveConceptToAnki?: (concept: ConceptLookupResult) => void;
  onAddAnkiCardsBatch?: (cards: Omit<AnkiCard, 'id' | 'createdAt'>[]) => number;
  onPushQuestionsToArena?: (items: ArenaQuestion[]) => void;
  onNotify: (msg: string) => void;
}

interface PageSummaryResult {
  headline: string;
  keyPoints: string[];
  examTraps: string;
  keywords: string[];
  ankiCards: { front: string; back: string }[];
  model?: string;
}

interface PdfPageSlotProps {
  pdfDoc: PdfJsDocumentProxy;
  pageNumber: number;
  scale: number;
  defaultWidth: number;
  defaultHeight: number;
  shouldRender: boolean;
  isCurrent: boolean;
  hasBookmark: boolean;
  onRegisterEl: (pageNumber: number, el: HTMLDivElement | null) => void;
}

const PdfPageCanvasSlot: React.FC<PdfPageSlotProps> = React.memo(
  ({
    pdfDoc,
    pageNumber,
    scale,
    defaultWidth,
    defaultHeight,
    shouldRender,
    isCurrent,
    hasBookmark,
    onRegisterEl,
  }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);
    const [rendering, setRendering] = useState(false);

    const displayWidth = Math.max(200, Math.round((naturalDims?.w ?? defaultWidth) * scale));
    const displayHeight = Math.max(260, Math.round((naturalDims?.h ?? defaultHeight) * scale));

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!shouldRender) {
        // Release GPU canvas bitmap memory when far outside viewport (critical for iPad RAM)
        if (canvas && (canvas.width > 0 || canvas.height > 0)) {
          canvas.width = 0;
          canvas.height = 0;
        }
        return;
      }

      let cancelled = false;
      let renderTask: PdfJsRenderTask | null = null;
      setRendering(true);

      void (async () => {
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const unscaled = page.getViewport({ scale: 1 });
          setNaturalDims((prev) => {
            if (
              prev &&
              Math.abs(prev.w - unscaled.width) < 1 &&
              Math.abs(prev.h - unscaled.height) < 1
            ) {
              return prev;
            }
            return { w: unscaled.width, h: unscaled.height };
          });

          const targetCanvas = canvasRef.current;
          if (!targetCanvas || cancelled) return;
          const ctx = targetCanvas.getContext('2d', { alpha: false });
          if (!ctx) return;

          // Cap DPR at 2 for crisp retina text without excessive iPad memory usage
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const cssViewport = page.getViewport({ scale });
          const renderViewport = page.getViewport({ scale: scale * dpr });

          targetCanvas.width = Math.max(1, Math.floor(renderViewport.width));
          targetCanvas.height = Math.max(1, Math.floor(renderViewport.height));
          targetCanvas.style.width = `${Math.floor(cssViewport.width)}px`;
          targetCanvas.style.height = `${Math.floor(cssViewport.height)}px`;

          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);

          renderTask = page.render({
            canvasContext: ctx,
            viewport: renderViewport,
          });
          await renderTask.promise;
        } catch (err: unknown) {
          // Ignore RenderingCancelledException on fast zoom/scroll
          const name =
            typeof err === 'object' && err !== null && 'name' in err
              ? String((err as { name?: unknown }).name)
              : '';
          if (name !== 'RenderingCancelledException' && !cancelled) {
            // Keep clean placeholder without crashing
          }
        } finally {
          if (!cancelled) setRendering(false);
        }
      })();

      return () => {
        cancelled = true;
        try {
          renderTask?.cancel();
        } catch {
          // Ignore cancel error
        }
      };
    }, [pdfDoc, pageNumber, scale, shouldRender]);

    return (
      <div
        ref={(el) => onRegisterEl(pageNumber, el)}
        data-pdf-page={pageNumber}
        style={{ width: `${displayWidth}px`, minHeight: `${displayHeight}px` }}
        className={`relative mx-auto bg-white rounded-[8px] border-2 transition-shadow shrink-0 overflow-hidden ${
          isCurrent
            ? 'border-[#2F6F4E] shadow-[0_6px_22px_rgba(27,36,48,0.16)]'
            : 'border-[#1B2430]/20 shadow-sm'
        }`}
      >
        <canvas ref={canvasRef} className="block mx-auto" />

        {(!shouldRender || rendering) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-white/85 text-[#596473] text-xs pointer-events-none">
            {shouldRender && <Loader2 className="w-4 h-4 animate-spin text-[#2F6F4E]" />}
            <span className="font-mono font-bold">Trang {pageNumber}</span>
          </div>
        )}

        {/* Subtle page corner indicator */}
        <div className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-[#1B2430]/75 text-white font-mono text-[10px] font-bold pointer-events-none tabular-nums">
          {hasBookmark ? '🔖 ' : ''}
          {pageNumber}
        </div>
      </div>
    );
  }
);
PdfPageCanvasSlot.displayName = 'PdfPageCanvasSlot';

function toB00SubjectOrChem(subject: B00Subject | 'Khác'): B00Subject {
  if (subject === 'Toán học' || subject === 'Hóa học' || subject === 'Sinh học') {
    return subject;
  }
  return 'Hóa học';
}

export const PdfCanvasReader: React.FC<PdfCanvasReaderProps> = ({
  target,
  appsScriptUrl,
  savedRecord,
  savedFronts,
  heightClass = 'h-[72vh] md:h-[calc(100vh-190px)]',
  onUpdateRecord,
  onLocalBlobSaved,
  onOpenFormulaForSubject,
  onSaveConceptToAnki,
  onAddAnkiCardsBatch,
  onPushQuestionsToArena,
  onNotify,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pageElementsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const localAttachInputRef = useRef<HTMLInputElement | null>(null);

  const [pdfDoc, setPdfDoc] = useState<PdfJsDocumentProxy | null>(null);
  const [totalPages, setTotalPages] = useState<number>(savedRecord?.totalPages ?? 0);
  const [baseDims, setBaseDims] = useState<{ w: number; h: number }>({ w: 595, h: 842 });
  const [loading, setLoading] = useState(true);
  const [loadingLabel, setLoadingLabel] = useState('Đang chuẩn bị trình đọc PDF.js...');
  const [fallbackInfo, setFallbackInfo] = useState<{
    reason: string;
    isMissingLocal?: boolean;
  } | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  // Viewport & Zoom
  const [containerWidth, setContainerWidth] = useState(760);
  const [fitWidthMode, setFitWidthMode] = useState<boolean>(
    !savedRecord?.zoomScale || savedRecord.zoomScale === 1
  );
  const [manualScale, setManualScale] = useState<number>(
    savedRecord?.zoomScale && savedRecord.zoomScale !== 1 ? savedRecord.zoomScale : 1
  );

  // Page tracking & Lazy rendering window
  const [currentPage, setCurrentPage] = useState<number>(savedRecord?.currentPage || 1);
  const [pageInput, setPageInput] = useState<string>(String(savedRecord?.currentPage || 1));
  const [nearPages, setNearPages] = useState<Set<number>>(() => {
    const start = savedRecord?.currentPage || 1;
    return new Set([Math.max(1, start - 1), start, start + 1, start + 2]);
  });

  // Bookmarks popover
  const [bookmarkOpen, setBookmarkOpen] = useState(false);
  const [bookmarkNote, setBookmarkNote] = useState('');

  // Deep Study Panel (✨ Trích chữ trang này)
  const [studyOpen, setStudyOpen] = useState(false);
  const [extractBusy, setExtractBusy] = useState(false);
  const [extractedPageNum, setExtractedPageNum] = useState<number>(1);
  const [extractedText, setExtractedText] = useState<string>('');
  const [studyTab, setStudyTab] = useState<'text' | 'summary' | 'quiz' | 'lookup'>('text');

  const [summaryBusy, setSummaryBusy] = useState(false);
  const [summaryResult, setSummaryResult] = useState<PageSummaryResult | null>(null);
  const [summaryError, setSummaryError] = useState('');

  const [quizBusy, setQuizBusy] = useState(false);
  const [quizItems, setQuizItems] = useState<ArenaQuestion[]>([]);
  const [quizAnswers, setQuizAnswers] = useState<Record<number, number>>({});
  const [quizError, setQuizError] = useState('');

  const [lookupTerm, setLookupTerm] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupResult, setLookupResult] = useState<ConceptLookupResult | null>(null);
  const [lookupError, setLookupError] = useState('');

  // Refs to keep latest state inside debounced/lifecycle callbacks without re-triggering effects
  const savedRecordRef = useRef<PdfReadingRecord | undefined>(savedRecord);
  useEffect(() => {
    savedRecordRef.current = savedRecord;
  }, [savedRecord]);

  const currentPageRef = useRef(currentPage);
  useEffect(() => {
    currentPageRef.current = currentPage;
    setPageInput(String(currentPage));
  }, [currentPage]);

  const totalPagesRef = useRef(totalPages);
  useEffect(() => {
    totalPagesRef.current = totalPages;
  }, [totalPages]);

  const suppressScrollTrackingUntilRef = useRef<number>(0);
  const debounceTimerRef = useRef<number | null>(null);
  const hasRestoredPositionRef = useRef<boolean>(false);

  const safeOpenUrl = useMemo(() => {
    if (target.sourceType !== 'drive') return '';
    return sanitizeGoogleDriveUrl(target.openUrl, target.driveFileId);
  }, [target.sourceType, target.openUrl, target.driveFileId]);

  const fitScale = useMemo(() => {
    const usable = Math.max(280, containerWidth - 36);
    const computed = usable / Math.max(200, baseDims.w);
    return Math.round(Math.max(0.45, Math.min(2.4, computed)) * 100) / 100;
  }, [containerWidth, baseDims.w]);

  const effectiveScale = fitWidthMode ? fitScale : manualScale;
  const effectiveScaleRef = useRef(effectiveScale);
  useEffect(() => {
    effectiveScaleRef.current = effectiveScale;
  }, [effectiveScale]);

  const bookmarks = savedRecord?.bookmarks ?? [];
  const isCompleted = Boolean(savedRecord?.completed);
  const bookmarkPageSet = useMemo(() => new Set(bookmarks.map((b) => b.page)), [bookmarks]);

  // Helper to build and persist updated reading record
  const persistProgress = useCallback(
    (
      overrides: Partial<PdfReadingRecord> = {},
      triggerCloudSync = false
    ) => {
      const prev = savedRecordRef.current;
      const tot = overrides.totalPages ?? (totalPagesRef.current || prev?.totalPages || 0);
      const rawPg = overrides.currentPage ?? currentPageRef.current ?? prev?.currentPage ?? 1;
      const page = tot > 0 ? Math.min(tot, Math.max(1, rawPg)) : Math.max(1, rawPg);
      const completed = overrides.completed ?? prev?.completed ?? false;
      const percent = completed
        ? 100
        : tot > 0
          ? Math.min(100, Math.max(0, Math.round((page / tot) * 100)))
          : prev?.percent ?? 0;
      const now = Date.now();

      const nextRecord: PdfReadingRecord = {
        docKey: target.docKey,
        title: target.title,
        sourceType: target.sourceType,
        subject: target.subject,
        openUrl: safeOpenUrl || prev?.openUrl,
        driveFileId: target.driveFileId || prev?.driveFileId,
        localFileSize: target.localFileSize || prev?.localFileSize,
        currentPage: page,
        totalPages: tot,
        percent,
        zoomScale: overrides.zoomScale ?? (fitWidthMode ? 1 : effectiveScaleRef.current),
        bookmarks: overrides.bookmarks ?? prev?.bookmarks ?? [],
        completed,
        lastReadAt: now,
        updatedAt: now,
      };
      onUpdateRecord(nextRecord, triggerCloudSync);
    },
    [target, safeOpenUrl, fitWidthMode, onUpdateRecord]
  );

  const scheduleDebouncedSave = useCallback(
    (page: number) => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        persistProgress({ currentPage: page }, true);
      }, 800);
    },
    [persistProgress]
  );

  // Flush immediately on visibilitychange / pagehide / unmount
  useEffect(() => {
    const flushNow = () => {
      if (totalPagesRef.current <= 0) return;
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      persistProgress({ currentPage: currentPageRef.current }, true);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushNow();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', flushNow);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', flushNow);
      flushNow();
    };
  }, [persistProgress]);

  // Measure scroll container width responsively (ResizeObserver)
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const updateWidth = () => {
      const w = container.clientWidth;
      if (w > 120) setContainerWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(container);
    return () => ro.disconnect();
  }, [loading, fallbackInfo]);

  // Load PDF binary + open PDF.js document whenever target or reloadNonce changes
  useEffect(() => {
    let cancelled = false;
    let loadedDoc: PdfJsDocumentProxy | null = null;

    pageElementsRef.current.clear();
    hasRestoredPositionRef.current = false;
    setPdfDoc(null);
    setFallbackInfo(null);
    setLoading(true);
    setStudyOpen(false);
    setSummaryResult(null);
    setQuizItems([]);
    setQuizAnswers({});
    setLookupResult(null);

    const initialSavedPage = savedRecordRef.current?.currentPage || 1;
    setCurrentPage(initialSavedPage);
    setPageInput(String(initialSavedPage));
    setNearPages(
      new Set([
        Math.max(1, initialSavedPage - 1),
        initialSavedPage,
        initialSavedPage + 1,
        initialSavedPage + 2,
      ])
    );

    void (async () => {
      try {
        let bytes: Uint8Array | null = null;

        if (target.sourceType === 'local') {
          setLoadingLabel('Đang nạp PDF cục bộ từ IndexedDB (b00_pdf_blobs_v1)...');
          const blobRec = await getLocalPdfBlob(target.docKey);
          if (cancelled) return;
          if (!blobRec || !blobRec.data || blobRec.data.byteLength === 0) {
            setLoading(false);
            setFallbackInfo({
              isMissingLocal: true,
              reason:
                'Tài liệu này là file PDF từ máy (được đồng bộ tiến trình đọc từ thiết bị khác hoặc đã dọn bộ nhớ cục bộ). Hãy chọn lại đúng file PDF đó từ máy để tiếp tục tại trang đang dừng!',
            });
            return;
          }
          bytes = new Uint8Array(blobRec.data.slice(0));
        } else {
          const driveId = extractSafeDriveId(target.driveFileId, target.openUrl);
          if (!driveId) {
            setLoading(false);
            setFallbackInfo({
              reason: 'Không tìm thấy Google Drive File ID hợp lệ để tải PDF.',
            });
            return;
          }
          setLoadingLabel('Đang tải PDF từ Google Drive qua Apps Script (RAM cache 3 file)...');
          const res = await fetchDrivePdfBytesViaAppsScript(
            appsScriptUrl,
            target.docKey,
            driveId,
            target.openUrl
          );
          if (cancelled) return;
          if (!res.ok || !res.bytes) {
            setLoading(false);
            setFallbackInfo({
              reason:
                res.reason ||
                'Không tải được dữ liệu PDF qua Apps Script. Hãy mở Drive gốc hoặc nạp bản PDF đã tải về từ máy.',
            });
            return;
          }
          bytes = res.bytes;
        }

        setLoadingLabel(`Đang khởi tạo PDF.js ${PDFJS_CDN_VERSION}...`);
        const pdfjsLib = await ensurePdfJsLoaded();
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          data: bytes,
          cMapUrl: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_CDN_VERSION}/cmaps/`,
          cMapPacked: true,
          useSystemFonts: true,
        });
        const doc = await loadingTask.promise;
        if (cancelled) {
          void doc.destroy();
          return;
        }
        loadedDoc = doc;

        const firstPage = await doc.getPage(1);
        const vp1 = firstPage.getViewport({ scale: 1 });
        if (cancelled) {
          void doc.destroy();
          return;
        }

        setBaseDims({ w: vp1.width || 595, h: vp1.height || 842 });
        setTotalPages(doc.numPages);
        totalPagesRef.current = doc.numPages;

        const clampedPage = Math.min(doc.numPages, Math.max(1, initialSavedPage));
        setCurrentPage(clampedPage);
        currentPageRef.current = clampedPage;
        setNearPages(
          new Set([
            Math.max(1, clampedPage - 2),
            Math.max(1, clampedPage - 1),
            clampedPage,
            Math.min(doc.numPages, clampedPage + 1),
            Math.min(doc.numPages, clampedPage + 2),
          ])
        );

        setPdfDoc(doc);
        setLoading(false);

        // Record totalPages immediately in b00_pdf_state_v1
        persistProgress({ currentPage: clampedPage, totalPages: doc.numPages }, false);
      } catch (err: unknown) {
        if (cancelled) return;
        setLoading(false);
        setFallbackInfo({
          reason:
            err instanceof Error
              ? err.message
              : 'Lỗi đọc tệp PDF bằng PDF.js. Thử mở Drive gốc hoặc nạp lại bản PDF cục bộ.',
        });
      }
    })();

    return () => {
      cancelled = true;
      if (loadedDoc) {
        void loadedDoc.destroy().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.docKey, target.sourceType, target.driveFileId, appsScriptUrl, reloadNonce]);

  // Register page element reference
  const handleRegisterPageEl = useCallback((pageNum: number, el: HTMLDivElement | null) => {
    if (el) {
      pageElementsRef.current.set(pageNum, el);
    } else {
      pageElementsRef.current.delete(pageNum);
    }
  }, []);

  // Scroll to a specific page cleanly
  const scrollToPage = useCallback(
    (pageNum: number, behavior: ScrollBehavior = 'smooth', saveImmediate = true) => {
      const clamped = Math.min(Math.max(1, totalPagesRef.current || 1), Math.max(1, pageNum));
      suppressScrollTrackingUntilRef.current = Date.now() + 500;
      setCurrentPage(clamped);
      setNearPages((prev) => {
        const next = new Set(prev);
        for (let p = Math.max(1, clamped - 2); p <= Math.min(totalPagesRef.current || clamped, clamped + 2); p++) {
          next.add(p);
        }
        return next;
      });

      const el = pageElementsRef.current.get(clamped);
      const container = scrollContainerRef.current;
      if (el && container) {
        const topOffset = el.offsetTop - 16;
        container.scrollTo({ top: Math.max(0, topOffset), behavior });
      }
      if (saveImmediate && totalPagesRef.current > 0) {
        scheduleDebouncedSave(clamped);
      }
    },
    [scheduleDebouncedSave]
  );

  // Restore saved reading page once pdfDoc renders its page slots
  useEffect(() => {
    if (!pdfDoc || totalPages <= 0 || hasRestoredPositionRef.current) return;
    hasRestoredPositionRef.current = true;
    const targetPage = Math.min(totalPages, Math.max(1, savedRecordRef.current?.currentPage || 1));
    if (targetPage > 1) {
      const timer = window.setTimeout(() => {
        scrollToPage(targetPage, 'auto', false);
        onNotify(`📖 Đã mở lại tại trang ${targetPage} / ${totalPages}`);
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, [pdfDoc, totalPages, scrollToPage, onNotify]);

  // Dual IntersectionObservers:
  // 1) Lazy render observer (rootMargin 900px) -> decides which pages mount canvas bitmaps (+/- 2 pages)
  // 2) Active page observer -> tracks currentPage while scrolling & debounces save (800ms)
  useEffect(() => {
    if (!pdfDoc || totalPages <= 0) return;
    const root = scrollContainerRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;

    const visibleNow = new Set<number>();
    const ratios = new Map<number, number>();

    const lazyObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const p = Number((entry.target as HTMLElement).dataset.pdfPage);
          if (!Number.isInteger(p)) return;
          if (entry.isIntersecting) {
            visibleNow.add(p);
          } else {
            visibleNow.delete(p);
          }
        });
        const windowSet = new Set<number>();
        visibleNow.forEach((p) => {
          for (let k = Math.max(1, p - 2); k <= Math.min(totalPages, p + 2); k++) {
            windowSet.add(k);
          }
        });
        // Always keep current page buffered
        if (windowSet.size === 0) {
          const cur = currentPageRef.current || 1;
          for (let k = Math.max(1, cur - 1); k <= Math.min(totalPages, cur + 2); k++) {
            windowSet.add(k);
          }
        }
        setNearPages(windowSet);
      },
      { root, rootMargin: '900px 0px', threshold: 0.01 }
    );

    const activeObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const p = Number((entry.target as HTMLElement).dataset.pdfPage);
          if (!Number.isInteger(p)) return;
          if (entry.isIntersecting) {
            ratios.set(p, entry.intersectionRatio);
          } else {
            ratios.delete(p);
          }
        });

        if (Date.now() < suppressScrollTrackingUntilRef.current) return;

        let bestPage = currentPageRef.current;
        let bestRatio = 0;
        ratios.forEach((ratio, p) => {
          if (ratio > bestRatio || (ratio === bestRatio && p < bestPage)) {
            bestRatio = ratio;
            bestPage = p;
          }
        });

        if (bestRatio > 0 && bestPage !== currentPageRef.current) {
          setCurrentPage(bestPage);
          scheduleDebouncedSave(bestPage);
        }
      },
      { root, threshold: [0.15, 0.35, 0.6, 0.85] }
    );

    // Observe all rendered slot containers
    pageElementsRef.current.forEach((el) => {
      lazyObserver.observe(el);
      activeObserver.observe(el);
    });

    return () => {
      lazyObserver.disconnect();
      activeObserver.disconnect();
    };
  }, [pdfDoc, totalPages, scheduleDebouncedSave]);

  // Handle attaching a local downloaded PDF right onto this docKey (fallback or missing local blob)
  const handleAttachLocalFallbackFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      onNotify('Vui lòng chọn tệp định dạng .PDF.');
      return;
    }
    try {
      const buf = await file.arrayBuffer();
      await saveLocalPdfBlob(target.docKey, file.name, file.size, buf);
      onLocalBlobSaved?.();
      onNotify(`📂 Đã nạp bản PDF "${file.name}" vào bộ nhớ cục bộ — tiếp tục đọc ngay!`);
      setReloadNonce((n) => n + 1);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Không thể lưu file PDF cục bộ.');
    }
  };

  // Zoom controls
  const handleZoomStep = (delta: number) => {
    const next = Math.round(Math.max(0.5, Math.min(2.6, effectiveScale + delta)) * 100) / 100;
    setFitWidthMode(false);
    setManualScale(next);
    persistProgress({ zoomScale: next }, false);
  };

  const handleFitWidth = () => {
    setFitWidthMode(true);
    persistProgress({ zoomScale: 1 }, false);
  };

  // Page jump input submit
  const handlePageInputSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageInput, 10);
    if (!Number.isNaN(parsed) && totalPages > 0) {
      scrollToPage(parsed, 'smooth', true);
    } else {
      setPageInput(String(currentPage));
    }
  };

  // Bookmarks
  const handleAddBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    const note = bookmarkNote.trim() || `Trang ${currentPage}`;
    const newBm: PdfBookmark = {
      page: currentPage,
      note: note.slice(0, 160),
      createdAt: Date.now(),
    };
    const nextList = [
      ...bookmarks.filter((b) => !(b.page === currentPage && b.note === newBm.note)),
      newBm,
    ].sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
    persistProgress({ bookmarks: nextList }, true);
    setBookmarkNote('');
    onNotify(`🔖 Đã đánh dấu trang ${currentPage}.`);
  };

  const handleRemoveBookmark = (bm: PdfBookmark) => {
    const nextList = bookmarks.filter(
      (b) => !(b.page === bm.page && b.createdAt === bm.createdAt)
    );
    persistProgress({ bookmarks: nextList }, true);
  };

  // Toggle completed
  const handleToggleCompleted = () => {
    const nextDone = !isCompleted;
    persistProgress({ completed: nextDone }, true);
    onNotify(
      nextDone
        ? `✅ Đã đánh dấu đọc xong "${target.title}".`
        : `Đã bỏ đánh dấu hoàn thành "${target.title}".`
    );
  };

  // ✨ Extract text from current page via PDF.js page.getTextContent()
  const handleExtractCurrentPageText = async () => {
    if (!pdfDoc) return;
    setStudyOpen(true);
    setStudyTab('text');
    setExtractBusy(true);
    setSummaryResult(null);
    setSummaryError('');
    setQuizItems([]);
    setQuizAnswers({});
    setQuizError('');
    setLookupResult(null);
    setLookupError('');

    try {
      const page = await pdfDoc.getPage(currentPage);
      const textContent = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';

      for (const item of textContent.items) {
        const piece = typeof item.str === 'string' ? item.str : '';
        if (piece) {
          currentLine += (currentLine && !currentLine.endsWith(' ') ? ' ' : '') + piece;
        }
        if (item.hasEOL) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = '';
        }
      }
      if (currentLine.trim()) lines.push(currentLine.trim());

      const joined = lines.join('\n').trim();
      setExtractedPageNum(currentPage);
      setExtractedText(joined);

      if (!joined) {
        onNotify(
          `Trang ${currentPage} là ảnh scan nên chưa tách được chữ trực tiếp — bạn có thể dán đoạn cần hỏi vào ô bên dưới.`
        );
      } else {
        onNotify(`✨ Đã trích ${joined.length} ký tự từ trang ${currentPage}.`);
      }
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Không trích được chữ từ trang PDF này.');
    } finally {
      setExtractBusy(false);
    }
  };

  // AI Summarize current page (gemini-3.5-flash-lite)
  const handleAiSummarizePage = async () => {
    if (extractedText.trim().length < 20) {
      setSummaryError('Nội dung trang quá ngắn. Hãy trích trang có văn bản hoặc dán thêm nội dung.');
      setStudyTab('summary');
      return;
    }
    setStudyTab('summary');
    setSummaryBusy(true);
    setSummaryError('');
    try {
      const res = await fetch('/api/pdf-page-study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'summary',
          subject: toB00SubjectOrChem(target.subject),
          title: target.title,
          page: extractedPageNum,
          text: extractedText,
        }),
      });
      const data = (await res.json()) as {
        summary?: PageSummaryResult;
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.summary) {
        throw new Error(data.error || 'Chưa tóm tắt được nội dung trang PDF.');
      }
      setSummaryResult({ ...data.summary, model: data.model });
    } catch (err: unknown) {
      setSummaryError(err instanceof Error ? err.message : 'Lỗi gọi AI tóm tắt trang PDF.');
    } finally {
      setSummaryBusy(false);
    }
  };

  // AI Generate 3 review questions from current page (gemini-3.5-flash-lite)
  const handleAiQuizPage = async () => {
    if (extractedText.trim().length < 20) {
      setQuizError('Nội dung trang quá ngắn. Hãy trích trang có văn bản hoặc dán thêm nội dung.');
      setStudyTab('quiz');
      return;
    }
    setStudyTab('quiz');
    setQuizBusy(true);
    setQuizError('');
    setQuizAnswers({});
    try {
      const res = await fetch('/api/pdf-page-study', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'quiz',
          subject: toB00SubjectOrChem(target.subject),
          title: target.title,
          page: extractedPageNum,
          text: extractedText,
        }),
      });
      const data = (await res.json()) as {
        items?: ArenaQuestion[];
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.items) || data.items.length === 0) {
        throw new Error(data.error || 'AI chưa tạo được 3 câu hỏi ôn tập.');
      }
      setQuizItems(data.items);
    } catch (err: unknown) {
      setQuizError(err instanceof Error ? err.message : 'Lỗi tạo 3 câu hỏi ôn tập từ trang PDF.');
    } finally {
      setQuizBusy(false);
    }
  };

  // Concept lookup -> 1-tap Anki
  const handleLookupTerm = async (termOverride?: string) => {
    const clean = (termOverride ?? lookupTerm).trim();
    if (!clean) {
      setLookupError('Nhập 1 từ khóa / khái niệm từ trang PDF để tra nhanh.');
      return;
    }
    setStudyTab('lookup');
    setLookupTerm(clean);
    setLookupBusy(true);
    setLookupError('');
    const subj = toB00SubjectOrChem(target.subject);

    const cached = getCachedConceptLookup(subj, clean);
    if (cached) {
      setLookupResult(cached);
      setLookupBusy(false);
      onNotify(`Đã lấy "${clean}" từ bộ nhớ đệm 0ms.`);
      return;
    }

    try {
      const res = await fetch('/api/lookup-concept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          term: clean,
          subject: subj,
          contextTitle: `${target.title} (Trang ${extractedPageNum})`,
        }),
      });
      const data = (await res.json()) as {
        concept?: ConceptLookupResult;
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.concept) {
        throw new Error(data.error || 'Không tra cứu được khái niệm này.');
      }
      saveConceptLookupToCache(subj, clean, data.concept);
      setLookupResult(data.concept);
    } catch (err: unknown) {
      setLookupError(err instanceof Error ? err.message : 'Lỗi tra cứu khái niệm.');
    } finally {
      setLookupBusy(false);
    }
  };

  const progressPct =
    isCompleted
      ? 100
      : totalPages > 0
        ? Math.min(100, Math.max(0, Math.round((currentPage / totalPages) * 100)))
        : 0;

  const pageNumbers = useMemo(
    () => Array.from({ length: totalPages }, (_, i) => i + 1),
    [totalPages]
  );

  return (
    <div className={`flex flex-col bg-[#F3EEE2] dark:bg-[#13171D] ${heightClass} relative`}>
      {/* Hidden input for attaching a downloaded PDF to this docKey */}
      <input
        ref={localAttachInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => void handleAttachLocalFallbackFile(e)}
        className="hidden"
      />

      {/* STICKY 1-ROW CONTROL TOOLBAR */}
      <div className="sticky top-0 z-20 bg-[#FCF9F2] dark:bg-[#1C222B] border-b-2 border-[#1B2430] dark:border-[#3E4A5E] px-2.5 py-2 space-y-1.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {/* Page Navigation: ‹ [input] / total › */}
          <div className="inline-flex items-center gap-1 shrink-0 bg-white dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#3E4A5E] rounded-xl px-1 py-0.5">
            <button
              type="button"
              disabled={!pdfDoc || currentPage <= 1}
              onClick={() => scrollToPage(currentPage - 1)}
              aria-label="Trang trước"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F3EEE2] dark:hover:bg-[#2A3240] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <form onSubmit={handlePageInputSubmit} className="inline-flex items-center gap-1">
              <input
                type="number"
                min={1}
                max={Math.max(1, totalPages)}
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={() => {
                  const parsed = parseInt(pageInput, 10);
                  if (!Number.isNaN(parsed) && parsed !== currentPage && totalPages > 0) {
                    scrollToPage(parsed);
                  } else {
                    setPageInput(String(currentPage));
                  }
                }}
                aria-label="Số trang hiện tại"
                className="w-12 text-center font-mono text-xs font-bold py-1 rounded-md bg-[#FCF9F2] dark:bg-[#171B22] border border-[#1B2430]/25 dark:border-[#3E4A5E] tabular-nums"
              />
              <span className="font-mono text-xs font-bold text-[#596473] dark:text-[#A8B2C1] pr-1 tabular-nums whitespace-nowrap">
                / {totalPages || '—'}
              </span>
            </form>

            <button
              type="button"
              disabled={!pdfDoc || currentPage >= totalPages}
              onClick={() => scrollToPage(currentPage + 1)}
              aria-label="Trang sau"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F3EEE2] dark:hover:bg-[#2A3240] disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Zoom Controls: − % + ↔ Vừa ngang */}
          <div className="inline-flex items-center gap-0.5 shrink-0 bg-white dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#3E4A5E] rounded-xl px-1 py-0.5">
            <button
              type="button"
              disabled={!pdfDoc}
              onClick={() => handleZoomStep(-0.15)}
              aria-label="Thu nhỏ"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F3EEE2] dark:hover:bg-[#2A3240] disabled:opacity-40 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 font-mono text-[11px] font-bold tabular-nums min-w-[42px] text-center">
              {Math.round(effectiveScale * 100)}%
            </span>
            <button
              type="button"
              disabled={!pdfDoc}
              onClick={() => handleZoomStep(0.15)}
              aria-label="Phóng to"
              className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[#F3EEE2] dark:hover:bg-[#2A3240] disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!pdfDoc}
              onClick={handleFitWidth}
              title="Thu phóng vừa chiều ngang khung đọc"
              className={`px-2 h-8 rounded-lg text-[11px] font-display font-bold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-40 ${
                fitWidthMode
                  ? 'bg-[#FDE46B] text-[#1B2430]'
                  : 'hover:bg-[#F3EEE2] dark:hover:bg-[#2A3240] text-[#4A5568] dark:text-[#CBD5E1]'
              }`}
            >
              ↔ Vừa ngang
            </button>
          </div>

          {/* 🔖 Đánh dấu trang */}
          <button
            type="button"
            disabled={!pdfDoc}
            onClick={() => setBookmarkOpen((prev) => !prev)}
            className={`nb-btn h-9 px-2.5 text-[11px] whitespace-nowrap shrink-0 disabled:opacity-40 ${
              bookmarkOpen || bookmarkPageSet.has(currentPage)
                ? 'nb-btn-yellow'
                : 'nb-btn-soft'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>
              🔖 Đánh dấu{bookmarks.length > 0 ? ` (${bookmarks.length})` : ''}
            </span>
          </button>

          {/* ✅ Đã đọc xong */}
          <button
            type="button"
            onClick={handleToggleCompleted}
            className={`nb-btn h-9 px-2.5 text-[11px] whitespace-nowrap shrink-0 ${
              isCompleted
                ? 'bg-[#16A34A] hover:bg-[#15803D] text-white border-[#1B2430]'
                : 'nb-btn-soft'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
            <span>{isCompleted ? '✅ Đã đọc xong' : 'Đánh dấu xong'}</span>
          </button>

          {/* ✨ Trích chữ trang này */}
          <button
            type="button"
            disabled={!pdfDoc || extractBusy}
            onClick={() => void handleExtractCurrentPageText()}
            className="nb-btn nb-btn-primary h-9 px-2.5 text-[11px] whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            {extractBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>✨ Trích chữ trang này</span>
          </button>

          {/* 📐 Tra công thức (preserves exact PDF page!) */}
          <button
            type="button"
            onClick={() =>
              onOpenFormulaForSubject(
                target.subject === 'Khác' ? 'Tất cả' : target.subject,
                ''
              )
            }
            className="nb-btn nb-btn-soft h-9 px-2.5 text-[11px] whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
            <span>📐 Tra công thức</span>
          </button>

          {/* ↗️ Mở Drive gốc */}
          {safeOpenUrl && (
            <a
              href={safeOpenUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="nb-btn nb-btn-soft h-9 px-2.5 text-[11px] whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>↗️ Mở Drive gốc</span>
            </a>
          )}
        </div>

        {/* Thin reading progress bar */}
        <div className="flex items-center gap-2">
          <div className="flex-1 h-1.5 rounded-full bg-[#1B2430]/10 dark:bg-[#3E4A5E]/60 overflow-hidden">
            <div
              className={`h-full transition-all duration-200 ${
                isCompleted ? 'bg-[#16A34A]' : 'bg-[#0D9488]'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <span className="font-mono text-[10.5px] font-bold tabular-nums text-[#596473] dark:text-[#A8B2C1] shrink-0">
            {isCompleted ? '✅ Hoàn thành 100%' : `${progressPct}%`}
          </span>
        </div>
      </div>

      {/* BOOKMARK POPOVER DRAWER */}
      {bookmarkOpen && (
        <div className="z-20 bg-[#FCF9F2] dark:bg-[#1C222B] border-b-2 border-[#1B2430] dark:border-[#3E4A5E] p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-display font-extrabold text-[#1B2430] dark:text-[#F1EFE9]">
              🔖 Đánh dấu trang (Trang hiện tại: {currentPage})
            </span>
            <button
              type="button"
              onClick={() => setBookmarkOpen(false)}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
              aria-label="Đóng bảng đánh dấu"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleAddBookmark} className="flex flex-wrap sm:flex-nowrap gap-2">
            <input
              type="text"
              value={bookmarkNote}
              onChange={(e) => setBookmarkNote(e.target.value)}
              placeholder={`Ghi chú ngắn cho trang ${currentPage} (VD: Công thức tích phân từng phần)...`}
              maxLength={140}
              className="flex-1 min-w-[200px] px-3 py-1.5 rounded-xl bg-white dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
            />
            <button
              type="submit"
              className="nb-btn nb-btn-yellow px-3.5 py-1.5 text-xs whitespace-nowrap"
            >
              + Lưu trang {currentPage}
            </button>
          </form>

          {bookmarks.length === 0 ? (
            <div className="text-[11px] text-[#596473] dark:text-[#A8B2C1]">
              Chưa có trang nào được đánh dấu trong tài liệu này.
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
              {bookmarks.map((bm) => (
                <div
                  key={`${bm.page}_${bm.createdAt}`}
                  className="inline-flex items-center gap-1 rounded-xl bg-white dark:bg-[#212731] border-2 border-[#1B2430]/35 dark:border-[#3E4A5E] pl-2.5 pr-1 py-1 text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      scrollToPage(bm.page, 'smooth', true);
                      setBookmarkOpen(false);
                    }}
                    className="inline-flex items-center gap-1.5 hover:text-[#2F6F4E] dark:hover:text-[#6EE7A8] cursor-pointer text-left"
                  >
                    <span className="font-mono font-extrabold text-[#0D9488] dark:text-teal-300">
                      Tr.{bm.page}
                    </span>
                    <span className="truncate max-w-[180px] font-medium">{bm.note}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveBookmark(bm)}
                    aria-label={`Xóa đánh dấu trang ${bm.page}`}
                    className="p-1 rounded-md text-[#596473] hover:text-[#E11D48] cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* DEEP STUDY DRAWER (✨ Trích chữ trang này -> Tra khái niệm / AI Tóm tắt / 3 câu hỏi ôn tập) */}
      {studyOpen && (
        <div className="z-20 bg-white dark:bg-[#171B22] border-b-2 border-[#1B2430] dark:border-[#3E4A5E] p-3.5 space-y-3 max-h-[46vh] overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-display font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8] mr-1">
                ✨ Học sâu Trang {extractedPageNum}
              </span>
              <button
                type="button"
                onClick={() => setStudyTab('text')}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  studyTab === 'text'
                    ? 'bg-[#FDE46B] border-[#1B2430] text-[#1B2430]'
                    : 'surface-soft border-[#1B2430]/25'
                }`}
              >
                Văn bản trích
              </button>
              <button
                type="button"
                disabled={summaryBusy}
                onClick={() => void handleAiSummarizePage()}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                  studyTab === 'summary'
                    ? 'bg-[#2F6F4E] border-[#1B2430] text-white'
                    : 'surface-soft border-[#1B2430]/25'
                }`}
              >
                {summaryBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>AI Tóm tắt</span>
              </button>
              <button
                type="button"
                disabled={quizBusy}
                onClick={() => void handleAiQuizPage()}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer inline-flex items-center gap-1 ${
                  studyTab === 'quiz'
                    ? 'bg-[#2F6F4E] border-[#1B2430] text-white'
                    : 'surface-soft border-[#1B2430]/25'
                }`}
              >
                {quizBusy && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>AI Tạo 3 câu hỏi</span>
              </button>
              <button
                type="button"
                onClick={() => setStudyTab('lookup')}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                  studyTab === 'lookup'
                    ? 'bg-[#FDE46B] border-[#1B2430] text-[#1B2430]'
                    : 'surface-soft border-[#1B2430]/25'
                }`}
              >
                🔍 Tra khái niệm &amp; Anki
              </button>
            </div>

            <button
              type="button"
              onClick={() => setStudyOpen(false)}
              aria-label="Đóng khung trích chữ"
              className="p-1.5 rounded-lg hover:bg-black/5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Tab 1: Raw Extracted Text */}
          {studyTab === 'text' && (
            <div className="space-y-2">
              <textarea
                rows={4}
                value={extractedText}
                onChange={(e) => setExtractedText(e.target.value)}
                placeholder="Nội dung chữ trích từ trang PDF hiện ở đây (có thể chỉnh sửa hoặc dán thêm nếu trang là ảnh scan)..."
                className="w-full p-2.5 rounded-xl surface-soft border-2 border-[#1B2430]/35 dark:border-[#3E4A5E] text-xs leading-relaxed resize-y"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={summaryBusy}
                  onClick={() => void handleAiSummarizePage()}
                  className="nb-btn nb-btn-primary px-3 py-1.5 text-xs"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Tóm tắt nhanh + Tạo thẻ Anki</span>
                </button>
                <button
                  type="button"
                  disabled={quizBusy}
                  onClick={() => void handleAiQuizPage()}
                  className="nb-btn nb-btn-yellow px-3 py-1.5 text-xs"
                >
                  <span>📝 Tạo 3 câu hỏi ôn tập</span>
                </button>
                <button
                  type="button"
                  onClick={() => setStudyTab('lookup')}
                  className="nb-btn nb-btn-soft px-3 py-1.5 text-xs"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>Tra khái niệm trong trang</span>
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: AI Summary */}
          {studyTab === 'summary' && (
            <div className="space-y-2.5 text-xs">
              {summaryBusy && (
                <div className="py-4 flex items-center justify-center gap-2 text-[#596473]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#2F6F4E]" />
                  <span>Gemini 3.5 Flash Lite đang tóm tắt trang {extractedPageNum}...</span>
                </div>
              )}
              {summaryError && (
                <div className="nb-trap-box text-xs text-[#9F1239] dark:text-rose-200">
                  ⚠️ {summaryError}
                </div>
              )}
              {summaryResult && !summaryBusy && (
                <div className="space-y-2.5 p-3 rounded-xl bg-[#FCF9F2] dark:bg-[#212731] border-2 border-[#1B2430]/25 dark:border-[#3E4A5E]">
                  <div className="font-display font-extrabold text-sm text-[#1B2430] dark:text-[#F1EFE9]">
                    {summaryResult.headline}
                  </div>
                  <ul className="list-disc pl-4 space-y-1 leading-relaxed">
                    {summaryResult.keyPoints.map((pt, i) => (
                      <li key={i}>
                        <MathText text={pt} />
                      </li>
                    ))}
                  </ul>
                  {summaryResult.examTraps && (
                    <div className="nb-trap-box text-xs">
                      <strong className="text-[#E11D48]">⚠️ Bẫy đề thi: </strong>
                      <MathText text={summaryResult.examTraps} />
                    </div>
                  )}
                  {summaryResult.keywords.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <span className="text-[11px] font-bold text-[#596473]">
                        Tra nhanh khái niệm:
                      </span>
                      {summaryResult.keywords.map((kw) => (
                        <button
                          key={kw}
                          type="button"
                          onClick={() => void handleLookupTerm(kw)}
                          className="px-2 py-0.5 rounded-lg bg-white dark:bg-[#171B22] border border-[#1B2430]/30 text-[11px] font-bold text-[#2F6F4E] dark:text-[#6EE7A8] hover:border-[#2F6F4E] cursor-pointer"
                        >
                          🔍 {kw}
                        </button>
                      ))}
                    </div>
                  )}
                  {summaryResult.ankiCards.length > 0 && onAddAnkiCardsBatch && (
                    <button
                      type="button"
                      onClick={() => {
                        const subj = toB00SubjectOrChem(target.subject);
                        const added = onAddAnkiCardsBatch(
                          summaryResult.ankiCards.map((c) => ({
                            subject: subj,
                            topic: `${target.title} · Tr.${extractedPageNum}`,
                            front: c.front,
                            back: c.back,
                            tags: `pdf_page_${extractedPageNum}`,
                          }))
                        );
                        onNotify(
                          added > 0
                            ? `➕ Đã nạp ${added} thẻ Anki từ trang ${extractedPageNum}!`
                            : 'Các thẻ Anki này đã có trong kho của bạn.'
                        );
                      }}
                      className="nb-btn nb-btn-yellow px-3 py-1.5 text-xs"
                    >
                      ➕ Nạp {summaryResult.ankiCards.length} thẻ Anki vào kho B00
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: AI 3 Review Questions */}
          {studyTab === 'quiz' && (
            <div className="space-y-3 text-xs">
              {quizBusy && (
                <div className="py-4 flex items-center justify-center gap-2 text-[#596473]">
                  <Loader2 className="w-4 h-4 animate-spin text-[#2F6F4E]" />
                  <span>Gemini 3.5 Flash Lite đang tạo 3 câu hỏi ôn tập trang {extractedPageNum}...</span>
                </div>
              )}
              {quizError && (
                <div className="nb-trap-box text-xs text-[#9F1239] dark:text-rose-200">
                  ⚠️ {quizError}
                </div>
              )}
              {quizItems.length > 0 && !quizBusy && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#2F6F4E] dark:text-[#6EE7A8]">
                      3 câu hỏi ôn tập từ Trang {extractedPageNum}
                    </span>
                    {onPushQuestionsToArena && (
                      <button
                        type="button"
                        onClick={() => {
                          onPushQuestionsToArena(quizItems);
                          onNotify(`⚔️ Đã đẩy ${quizItems.length} câu hỏi vào Đấu Trường B00!`);
                        }}
                        className="nb-btn nb-btn-soft px-2.5 py-1 text-[11px]"
                      >
                        ⚔️ Lưu vào Đấu Trường
                      </button>
                    )}
                  </div>

                  {quizItems.map((q, qIdx) => {
                    const picked = quizAnswers[qIdx];
                    const answered = picked !== undefined;
                    return (
                      <div
                        key={q.id}
                        className="p-3 rounded-xl bg-[#FCF9F2] dark:bg-[#212731] border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] space-y-2"
                      >
                        <div className="font-bold text-[#1B2430] dark:text-[#F1EFE9]">
                          Câu {qIdx + 1}: <MathText text={q.question} />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {(q.options ?? []).map((opt, optIdx) => {
                            const isCorrect = optIdx === q.correctIndex;
                            const isPicked = picked === optIdx;
                            let cls =
                              'bg-white dark:bg-[#171B22] border-[#1B2430]/30 hover:border-[#1B2430]';
                            if (answered) {
                              if (isCorrect) {
                                cls = 'bg-[#DCFCE7] dark:bg-emerald-950/50 border-[#16A34A] font-bold';
                              } else if (isPicked) {
                                cls = 'bg-[#FFE4E6] dark:bg-rose-950/50 border-[#E11D48] font-bold';
                              } else {
                                cls = 'opacity-60 bg-white/60 dark:bg-[#171B22]/60 border-[#1B2430]/20';
                              }
                            }
                            return (
                              <button
                                key={optIdx}
                                type="button"
                                disabled={answered}
                                onClick={() =>
                                  setQuizAnswers((prev) => ({ ...prev, [qIdx]: optIdx }))
                                }
                                className={`text-left px-2.5 py-2 rounded-lg border-2 cursor-pointer transition-colors ${cls}`}
                              >
                                <span className="font-mono font-bold mr-1">
                                  {String.fromCharCode(65 + optIdx)}.
                                </span>
                                <MathText text={opt} />
                              </button>
                            );
                          })}
                        </div>
                        {answered && (
                          <div className="p-2 rounded-lg bg-white dark:bg-[#171B22] border border-[#1B2430]/20 text-[11.5px] leading-relaxed">
                            <strong className="text-[#2F6F4E] dark:text-[#6EE7A8]">
                              Giải thích:{' '}
                            </strong>
                            <MathText text={q.explanation} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Tab 4: Concept Lookup & 1-Tap Anki */}
          {studyTab === 'lookup' && (
            <div className="space-y-2.5 text-xs">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleLookupTerm();
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={lookupTerm}
                  onChange={(e) => setLookupTerm(e.target.value)}
                  placeholder="Nhập khái niệm / định luật vừa gặp trên trang này..."
                  className="flex-1 px-3 py-1.5 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                />
                <button
                  type="submit"
                  disabled={lookupBusy}
                  className="nb-btn nb-btn-primary px-3 py-1.5 text-xs whitespace-nowrap"
                >
                  {lookupBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>Tra 0ms / AI</span>
                </button>
              </form>

              {lookupError && (
                <div className="nb-trap-box text-xs text-[#9F1239] dark:text-rose-200">
                  ⚠️ {lookupError}
                </div>
              )}

              {lookupResult && (
                <div className="p-3 rounded-xl bg-[#FCF9F2] dark:bg-[#212731] border-2 border-[#1B2430]/35 dark:border-[#3E4A5E] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-display font-extrabold text-sm">
                      {lookupResult.term}
                    </div>
                    {onSaveConceptToAnki && (
                      <button
                        type="button"
                        onClick={() => onSaveConceptToAnki(lookupResult)}
                        className={`nb-btn px-3 py-1 text-xs ${
                          savedFronts.has(lookupResult.ankiFront.trim().toLowerCase())
                            ? 'nb-btn-soft'
                            : 'nb-btn-yellow'
                        }`}
                      >
                        {savedFronts.has(lookupResult.ankiFront.trim().toLowerCase())
                          ? 'Đã có trong Anki'
                          : '➕ Nạp Anki 1 chạm'}
                      </button>
                    )}
                  </div>
                  <div>
                    <strong className="text-[#2F6F4E] dark:text-[#6EE7A8]">Định nghĩa: </strong>
                    <MathText text={lookupResult.definition} />
                  </div>
                  <div>
                    <strong className="text-[#2F6F4E] dark:text-[#6EE7A8]">Bản chất: </strong>
                    <MathText text={lookupResult.mechanism} />
                  </div>
                  <div className="nb-trap-box text-xs">
                    <strong className="text-[#E11D48]">⚠️ Bẫy đề: </strong>
                    <MathText text={lookupResult.examTrap} />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MAIN SCROLLABLE PDF.JS CANVAS VIEWPORT */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-auto p-3 sm:p-4 space-y-4 overscroll-contain"
      >
        {loading && (
          <div className="h-full min-h-[320px] flex flex-col items-center justify-center gap-3 text-center p-6">
            <Loader2 className="w-7 h-7 animate-spin text-[#2F6F4E] dark:text-[#6EE7A8]" />
            <div className="font-display font-bold text-sm text-[#1B2430] dark:text-[#F1EFE9]">
              {loadingLabel}
            </div>
            <p className="text-xs text-[#596473] dark:text-[#A8B2C1] max-w-sm">
              PDF.js đang chuẩn bị khung đọc từng trang Lazy Load tối ưu RAM cho iPad.
            </p>
          </div>
        )}

        {!loading && fallbackInfo && (
          <div className="max-w-lg mx-auto my-8 nb-card-sm p-5 bg-white dark:bg-[#1C222B] space-y-4">
            <div className="space-y-1.5">
              <div className="nb-eyebrow text-[#D97706]">
                {fallbackInfo.isMissingLocal
                  ? 'CẦN NẠP LẠI BẢN PDF CỤC BỘ'
                  : 'CHẾ ĐỘ DỰ PHÒNG ĐỌC PDF LỚN / DRIVE'}
              </div>
              <h3 className="font-display font-extrabold text-base text-[#1B2430] dark:text-[#F1EFE9]">
                {target.title}
              </h3>
              <p className="text-xs leading-relaxed text-[#4A5568] dark:text-[#AEB7C4]">
                {fallbackInfo.reason}
              </p>
              {savedRecord && savedRecord.currentPage > 1 && (
                <div className="text-xs font-mono font-bold text-[#0D9488] dark:text-teal-300">
                  📖 Tiến trình đã lưu sẵn: Trang {savedRecord.currentPage}
                  {savedRecord.totalPages > 0 ? ` / ${savedRecord.totalPages}` : ''} · Nạp file từ máy sẽ tự nhảy đúng trang này!
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => localAttachInputRef.current?.click()}
                className="nb-btn nb-btn-primary px-4 py-2.5 text-xs"
              >
                <FileUp className="w-4 h-4" />
                <span>📂 Nạp bản PDF tải về từ máy</span>
              </button>

              {safeOpenUrl && (
                <a
                  href={safeOpenUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="nb-btn nb-btn-yellow px-4 py-2.5 text-xs"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>↗️ Mở Drive gốc</span>
                </a>
              )}

              {target.sourceType === 'drive' && (
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  className="nb-btn nb-btn-soft px-3.5 py-2.5 text-xs"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Thử tải lại</span>
                </button>
              )}
            </div>
          </div>
        )}

        {!loading && !fallbackInfo && pdfDoc && totalPages > 0 && (
          <div className="flex flex-col items-center gap-4 pb-8 min-w-fit">
            {pageNumbers.map((pageNum) => (
              <PdfPageCanvasSlot
                key={`${target.docKey}_p_${pageNum}`}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                scale={effectiveScale}
                defaultWidth={baseDims.w}
                defaultHeight={baseDims.h}
                shouldRender={nearPages.has(pageNum)}
                isCurrent={currentPage === pageNum}
                hasBookmark={bookmarkPageSet.has(pageNum)}
                onRegisterEl={handleRegisterPageEl}
              />
            ))}
          </div>
        )}
      </div>

      {/* Subtle Floating Back-to-Fit Pill if zoomed wide */}
      {!loading && pdfDoc && !fitWidthMode && (
        <button
          type="button"
          onClick={handleFitWidth}
          className="absolute bottom-3 right-3 z-20 nb-btn nb-btn-soft px-2.5 py-1.5 text-[11px] shadow-md"
        >
          <Maximize2 className="w-3 h-3" />
          <span>Vừa ngang</span>
        </button>
      )}
    </div>
  );
};
