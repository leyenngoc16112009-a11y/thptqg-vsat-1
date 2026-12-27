import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderPlus,
  RefreshCw,
  Search,
  ExternalLink,
  Copy,
  Trash2,
  CloudUpload,
  CloudDownload,
  FileText,
  Settings2,
  Code2,
  Check,
  FileUp,
  HardDrive,
} from 'lucide-react';
import { PdfCanvasReader } from './PdfCanvasReader';
import type {
  AnkiCard,
  ArenaQuestion,
  B00Subject,
  ConceptLookupResult,
  DriveFileItem,
  DriveFolderConfig,
  FormulaFilter,
  PdfPersistentState,
  PdfReaderTarget,
  PdfReadingRecord,
  PersistentConfig,
} from '../types/b00';
import {
  APPS_SCRIPT_SNIPPET,
  buildGeminiProExtractPrompt,
  callB00AppsScript,
  extractDriveFolderId,
  inferSubjectFromText,
  isValidAppsScriptUrl,
  normalizeDriveFilesResponse,
} from '../utils/appsScript';
import { GEMINI_PRO_APP_URL } from '../utils/aiCache';
import {
  buildDrivePdfDocKey,
  buildLocalPdfDocKey,
  clearAllLocalPdfBlobs,
  deleteLocalPdfBlob,
  extractSafeDriveId,
  formatBytesCompact,
  formatPdfProgressBadge,
  listLocalPdfBlobsMeta,
  saveLocalPdfBlob,
  type LocalPdfBlobMeta,
} from '../utils/pdfStorage';

interface DriveLibraryWorkspaceProps {
  config: PersistentConfig;
  driveFiles: DriveFileItem[];
  pdfState: PdfPersistentState;
  pendingPdfOpen?: PdfReaderTarget | null;
  onClearPendingPdfOpen?: () => void;
  savedFronts: Set<string>;
  onUpdateConfig: (next: PersistentConfig) => void;
  onUpdateDriveFiles: (files: DriveFileItem[]) => void;
  onUpdatePdfRecord: (record: PdfReadingRecord, triggerSync?: boolean) => void;
  onSaveConceptToAnki: (concept: ConceptLookupResult) => void;
  onAddAnkiCardsBatch: (cards: Omit<AnkiCard, 'id' | 'createdAt'>[]) => number;
  onPushQuestionsToArena: (items: ArenaQuestion[]) => void;
  onSyncPush: () => Promise<void>;
  onSyncPull: () => Promise<void>;
  syncBusy: boolean;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onNotify: (msg: string) => void;
}

type DriveSubjectFilter = 'Tất cả' | B00Subject;
type LibraryViewMode = 'all' | 'reading';

const SUBJECT_FILTERS: DriveSubjectFilter[] = [
  'Tất cả',
  'Toán học',
  'Hóa học',
  'Sinh học',
];

interface UnifiedLibraryDoc {
  docKey: string;
  title: string;
  sourceType: 'drive' | 'local';
  subject: B00Subject | 'Khác';
  folder: string;
  driveFileId?: string;
  openUrl?: string;
  previewUrl?: string;
  mimeType: string;
  localFileSize?: number;
  hasLocalBlob: boolean;
  driveFileRef?: DriveFileItem;
  record?: PdfReadingRecord;
}

function normalizeSearch(str: string): string {
  return str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();
}

export const DriveLibraryWorkspace: React.FC<DriveLibraryWorkspaceProps> = ({
  config,
  driveFiles,
  pdfState,
  pendingPdfOpen,
  onClearPendingPdfOpen,
  savedFronts,
  onUpdateConfig,
  onUpdateDriveFiles,
  onUpdatePdfRecord,
  onSaveConceptToAnki,
  onAddAnkiCardsBatch,
  onPushQuestionsToArena,
  onSyncPush,
  onSyncPull,
  syncBusy,
  onOpenFormulaForSubject,
  onNotify,
}) => {
  const localFileInputRef = useRef<HTMLInputElement | null>(null);

  const [selectedDocKey, setSelectedDocKey] = useState<string | null>(() => {
    if (pendingPdfOpen?.docKey) return pendingPdfOpen.docKey;
    if (driveFiles[0]) return buildDrivePdfDocKey(driveFiles[0].id, driveFiles[0].url);
    const recent = Object.values(pdfState.records).sort((a, b) => b.lastReadAt - a.lastReadAt)[0];
    return recent?.docKey ?? null;
  });
  const [adHocTarget, setAdHocTarget] = useState<PdfReaderTarget | null>(pendingPdfOpen ?? null);
  const [viewMode, setViewMode] = useState<LibraryViewMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState<DriveSubjectFilter>('Tất cả');
  const [folderFilter, setFolderFilter] = useState<string>('Tất cả');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');

  // IndexedDB local PDFs metadata
  const [localBlobs, setLocalBlobs] = useState<LocalPdfBlobMeta[]>([]);
  const [confirmClearLocal, setConfirmClearLocal] = useState(false);

  const refreshLocalBlobs = useCallback(async () => {
    const metas = await listLocalPdfBlobsMeta();
    setLocalBlobs(metas);
  }, []);

  useEffect(() => {
    void refreshLocalBlobs();
  }, [refreshLocalBlobs]);

  // Handle jump from Dashboard "📖 Đang đọc dở"
  useEffect(() => {
    if (!pendingPdfOpen) return;
    setAdHocTarget(pendingPdfOpen);
    setSelectedDocKey(pendingPdfOpen.docKey);
    setViewMode('reading');
    setSearchQuery('');
    setSubjectFilter('Tất cả');
    setFolderFilter('Tất cả');
    onClearPendingPdfOpen?.();
  }, [pendingPdfOpen, onClearPendingPdfOpen]);

  const [showConfigPanel, setShowConfigPanel] = useState(false);
  const [showScriptHelper, setShowScriptHelper] = useState(false);

  const [scriptUrlInput, setScriptUrlInput] = useState(config.appsScriptUrl);
  const [syncUserInput, setSyncUserInput] = useState(config.syncUser);
  const [syncPinInput, setSyncPinInput] = useState(config.syncPin);

  useEffect(() => {
    setScriptUrlInput(config.appsScriptUrl);
    setSyncUserInput(config.syncUser);
    setSyncPinInput(config.syncPin);
  }, [config.appsScriptUrl, config.syncUser, config.syncPin]);

  const [newFolderUrl, setNewFolderUrl] = useState('');
  const [newFolderLabel, setNewFolderLabel] = useState('');
  const [newFolderSubject, setNewFolderSubject] = useState<B00Subject | 'Tất cả'>('Tất cả');
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);

  const localBlobMap = useMemo(() => {
    const m = new Map<string, LocalPdfBlobMeta>();
    localBlobs.forEach((b) => m.set(b.docKey, b));
    return m;
  }, [localBlobs]);

  const localTotalBytes = useMemo(
    () => localBlobs.reduce((sum, b) => sum + (b.size || 0), 0),
    [localBlobs]
  );

  // Build unified document catalog: Drive files + IndexedDB local blobs + saved reading records
  const allUnifiedDocs = useMemo<UnifiedLibraryDoc[]>(() => {
    const byKey = new Map<string, UnifiedLibraryDoc>();

    // 1. Drive scanned files
    driveFiles.forEach((file) => {
      const docKey = buildDrivePdfDocKey(file.id, file.url);
      const rec = pdfState.records[docKey];
      const blob = localBlobMap.get(docKey);
      byKey.set(docKey, {
        docKey,
        title: file.name,
        sourceType: 'drive',
        subject: file.subject,
        folder: file.folder,
        driveFileId: file.id,
        openUrl: file.url,
        previewUrl: file.previewUrl,
        mimeType: file.mimeType || 'application/pdf',
        hasLocalBlob: Boolean(blob),
        driveFileRef: file,
        record: rec,
      });
    });

    // 2. Local PDFs stored in IndexedDB (b00_pdf_blobs_v1)
    localBlobs.forEach((blob) => {
      if (byKey.has(blob.docKey)) {
        const existing = byKey.get(blob.docKey)!;
        existing.hasLocalBlob = true;
        return;
      }
      const rec = pdfState.records[blob.docKey];
      const isDriveOverride = blob.docKey.startsWith('drive:');
      byKey.set(blob.docKey, {
        docKey: blob.docKey,
        title: rec?.title || blob.fileName,
        sourceType: isDriveOverride ? 'drive' : 'local',
        subject: rec?.subject || inferSubjectFromText(blob.fileName),
        folder: isDriveOverride ? 'Drive (Đã lưu bản cục bộ)' : 'PDF từ máy (IndexedDB)',
        driveFileId: rec?.driveFileId || (isDriveOverride ? blob.docKey.slice(6) : undefined),
        openUrl: rec?.openUrl,
        mimeType: 'application/pdf',
        localFileSize: blob.size,
        hasLocalBlob: true,
        record: rec,
      });
    });

    // 3. Any additional reading records in b00_pdf_state_v1 (e.g. from Kho 2K9 XPS or synced from iPhone/iPad)
    Object.values(pdfState.records).forEach((rec) => {
      if (byKey.has(rec.docKey)) return;
      byKey.set(rec.docKey, {
        docKey: rec.docKey,
        title: rec.title,
        sourceType: rec.sourceType,
        subject: rec.subject,
        folder:
          rec.sourceType === 'local'
            ? 'PDF từ máy (Đồng bộ)'
            : 'Drive / Kho 2K9 XPS',
        driveFileId: rec.driveFileId || extractSafeDriveId(rec.docKey.replace(/^drive:/, ''), rec.openUrl),
        openUrl: rec.openUrl,
        mimeType: 'application/pdf',
        localFileSize: rec.localFileSize,
        hasLocalBlob: localBlobMap.has(rec.docKey),
        record: rec,
      });
    });

    const list = Array.from(byKey.values());
    list.sort((a, b) => {
      const timeA = a.record?.lastReadAt || 0;
      const timeB = b.record?.lastReadAt || 0;
      if (timeA !== timeB) return timeB - timeA;
      if (a.hasLocalBlob !== b.hasLocalBlob) return a.hasLocalBlob ? -1 : 1;
      return a.title.localeCompare(b.title, 'vi');
    });
    return list;
  }, [driveFiles, localBlobs, localBlobMap, pdfState.records]);

  const savedReadingCount = useMemo(
    () => allUnifiedDocs.filter((d) => Boolean(d.record) || d.hasLocalBlob).length,
    [allUnifiedDocs]
  );

  const availableFolders = useMemo(() => {
    const names = Array.from(new Set(allUnifiedDocs.map((f) => f.folder).filter(Boolean)));
    return ['Tất cả', ...names];
  }, [allUnifiedDocs]);

  const filteredDocs = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    return allUnifiedDocs.filter((doc) => {
      if (viewMode === 'reading' && !doc.record && !doc.hasLocalBlob) return false;
      if (folderFilter !== 'Tất cả' && doc.folder !== folderFilter) return false;
      if (subjectFilter !== 'Tất cả' && doc.subject !== subjectFilter) return false;
      if (!q) return true;
      return normalizeSearch(`${doc.title} ${doc.folder} ${doc.subject}`).includes(q);
    });
  }, [allUnifiedDocs, viewMode, folderFilter, subjectFilter, searchQuery]);

  const activeDoc = useMemo<UnifiedLibraryDoc | null>(() => {
    if (selectedDocKey) {
      const exact = allUnifiedDocs.find((d) => d.docKey === selectedDocKey);
      if (exact) return exact;
      if (adHocTarget && adHocTarget.docKey === selectedDocKey) {
        return {
          docKey: adHocTarget.docKey,
          title: adHocTarget.title,
          sourceType: adHocTarget.sourceType,
          subject: adHocTarget.subject,
          folder: adHocTarget.sourceType === 'local' ? 'PDF từ máy' : 'Google Drive / 2K9 XPS',
          driveFileId: adHocTarget.driveFileId,
          openUrl: adHocTarget.openUrl,
          previewUrl: adHocTarget.previewUrl,
          mimeType: adHocTarget.mimeType || 'application/pdf',
          localFileSize: adHocTarget.localFileSize,
          hasLocalBlob: localBlobMap.has(adHocTarget.docKey),
          record: pdfState.records[adHocTarget.docKey],
        };
      }
    }
    return filteredDocs[0] ?? null;
  }, [selectedDocKey, allUnifiedDocs, adHocTarget, filteredDocs, localBlobMap, pdfState.records]);

  // Open local PDF file from iPad Files / PC and persist binary in IndexedDB b00_pdf_blobs_v1
  const handlePickLocalPdf = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') && file.type !== 'application/pdf') {
      onNotify('Vui lòng chọn tệp định dạng .PDF.');
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const docKey = buildLocalPdfDocKey(file.name, file.size);
      await saveLocalPdfBlob(docKey, file.name, file.size, buf);
      await refreshLocalBlobs();

      const existing = pdfState.records[docKey];
      const now = Date.now();
      const subject = existing?.subject || inferSubjectFromText(file.name);

      onUpdatePdfRecord(
        {
          docKey,
          title: existing?.title || file.name,
          sourceType: 'local',
          subject,
          localFileSize: file.size,
          currentPage: existing?.currentPage || 1,
          totalPages: existing?.totalPages || 0,
          percent: existing?.percent || 0,
          zoomScale: existing?.zoomScale || 1,
          bookmarks: existing?.bookmarks || [],
          completed: existing?.completed || false,
          lastReadAt: now,
          updatedAt: now,
        },
        true
      );

      setSelectedDocKey(docKey);
      setAdHocTarget({
        docKey,
        title: file.name,
        sourceType: 'local',
        subject,
        localFileSize: file.size,
        mimeType: 'application/pdf',
      });
      setViewMode('reading');
      setSearchQuery('');
      setFolderFilter('Tất cả');
      setSubjectFilter('Tất cả');

      onNotify(
        existing && existing.currentPage > 1
          ? `📂 Đã nạp "${file.name}" — tự khôi phục đúng trang ${existing.currentPage}!`
          : `📂 Đã lưu "${file.name}" (${formatBytesCompact(file.size)}) vào máy để lần sau đọc tiếp ngay!`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Không thể mở hoặc lưu file PDF từ máy.');
    }
  };

  const handleClearLocalStorageConfirmed = async () => {
    try {
      await clearAllLocalPdfBlobs();
      await refreshLocalBlobs();
      setConfirmClearLocal(false);
      onNotify('🗑️ Đã dọn toàn bộ file PDF cục bộ trong IndexedDB (tiến trình đọc & bookmark vẫn được giữ nguyên).');
    } catch {
      onNotify('Không thể dọn bộ nhớ cục bộ.');
    }
  };

  const handleDeleteSingleLocalBlob = async (docKey: string, title: string) => {
    try {
      await deleteLocalPdfBlob(docKey);
      await refreshLocalBlobs();
      onNotify(`Đã xóa bản lưu cục bộ của "${title}" (vẫn giữ tiến trình đọc).`);
    } catch {
      onNotify('Không thể xóa file cục bộ.');
    }
  };

  const handleSaveConnection = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = scriptUrlInput.trim();
    if (cleaned && !isValidAppsScriptUrl(cleaned)) {
      onNotify('URL Apps Script phải bắt đầu bằng https://script.google.com/...');
      return;
    }
    onUpdateConfig({
      ...config,
      appsScriptUrl: cleaned,
      syncUser: syncUserInput.trim().toLowerCase(),
      syncPin: syncPinInput.trim(),
    });
    onNotify('Đã lưu cấu hình Apps Script & B00_AppSync vào b00_persistent_config_v1.');
  };

  const handleAddFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const folderId = extractDriveFolderId(newFolderUrl);
    if (!folderId) {
      onNotify('Vui lòng dán link thư mục Google Drive hoặc Folder ID hợp lệ.');
      return;
    }
    if (config.driveFolders.some((f) => f.folderId === folderId)) {
      onNotify('Thư mục Drive này đã có trong danh sách.');
      return;
    }
    const created: DriveFolderConfig = {
      id: `fld_${Date.now()}`,
      rawInput: newFolderUrl.trim(),
      folderId,
      label:
        newFolderLabel.trim() ||
        (newFolderSubject !== 'Tất cả'
          ? `Tài liệu ${newFolderSubject}`
          : `Thư mục ${folderId.slice(0, 8)}`),
      subjectHint: newFolderSubject,
    };
    onUpdateConfig({
      ...config,
      driveFolders: [...config.driveFolders, created],
    });
    setNewFolderUrl('');
    setNewFolderLabel('');
    onNotify(`Đã thêm thư mục "${created.label}" vào b00_persistent_config_v1.`);
  };

  const handleRemoveFolder = (id: string) => {
    onUpdateConfig({
      ...config,
      driveFolders: config.driveFolders.filter((f) => f.id !== id),
    });
    onNotify('Đã xóa link thư mục Drive.');
  };

  const handleScanDrive = async () => {
    const activeUrl = scriptUrlInput.trim() || config.appsScriptUrl.trim();
    if (!activeUrl) {
      setShowConfigPanel(true);
      setScanError('Vui lòng nhập Google Apps Script Web App URL (/exec) trước khi quét.');
      return;
    }
    if (!isValidAppsScriptUrl(activeUrl)) {
      setShowConfigPanel(true);
      setScanError('URL Apps Script không hợp lệ (phải dùng https://script.google.com/...).');
      return;
    }
    if (config.driveFolders.length === 0) {
      setShowConfigPanel(true);
      setScanError('Vui lòng thêm ít nhất 1 link hoặc ID thư mục Google Drive.');
      return;
    }

    setScanning(true);
    setScanError('');
    try {
      const folderInputs = config.driveFolders.map((f) => f.folderId);
      const data = await callB00AppsScript<{ files?: unknown[] }>(
        activeUrl,
        'listDriveFiles',
        {
          driveFolders: folderInputs,
          folderIds: folderInputs,
        }
      );
      const normalized = normalizeDriveFilesResponse(
        Array.isArray(data.files) ? data.files : []
      );

      const hintByFolderName = new Map<string, B00Subject>();
      config.driveFolders.forEach((cfg) => {
        if (cfg.subjectHint && cfg.subjectHint !== 'Tất cả') {
          hintByFolderName.set(cfg.label.toLowerCase(), cfg.subjectHint);
        }
      });

      const enriched = normalized.map((file) => {
        if (file.subject !== 'Khác') return file;
        const matchedHint = hintByFolderName.get(file.folder.toLowerCase());
        return matchedHint ? { ...file, subject: matchedHint } : file;
      });

      onUpdateDriveFiles(enriched);
      if (enriched.length > 0 && !selectedDocKey) {
        setSelectedDocKey(buildDrivePdfDocKey(enriched[0].id, enriched[0].url));
        setShowConfigPanel(false);
      }
      onNotify(`Đã quét thành công ${enriched.length} tài liệu từ Google Drive.`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối Apps Script.';
      setScanError(msg);
      onNotify(msg);
    } finally {
      setScanning(false);
    }
  };

  const handleCopyPrompt = async (doc: UnifiedLibraryDoc) => {
    const syntheticFile: DriveFileItem = doc.driveFileRef ?? {
      id: doc.driveFileId || doc.docKey,
      name: doc.title,
      mimeType: doc.mimeType,
      url: doc.openUrl || '',
      previewUrl: doc.previewUrl || '',
      folder: doc.folder,
      subject: doc.subject,
    };
    const prompt = buildGeminiProExtractPrompt(syntheticFile);
    try {
      await navigator.clipboard.writeText(prompt);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = prompt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedPromptId(doc.docKey);
    window.setTimeout(() => setCopiedPromptId(null), 2200);
    onNotify(`Đã copy Prompt bóc đề cho "${doc.title}" sang clipboard.`);
  };

  const activeIsVideo = Boolean(
    activeDoc &&
      activeDoc.sourceType === 'drive' &&
      activeDoc.mimeType.toLowerCase().startsWith('video/')
  );

  return (
    <div className="space-y-4">
      {/* Hidden local PDF picker */}
      <input
        ref={localFileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        onChange={(e) => void handlePickLocalPdf(e)}
        className="hidden"
      />

      {/* Top Toolbar */}
      <section className="nb-card-sm nb-card-math p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="nb-eyebrow mb-0.5">TRÌNH ĐỌC PDF.JS NỘI BỘ · LƯU TIẾN TRÌNH TỰ ĐỘNG</div>
            <h1 className="font-display font-extrabold text-base sm:text-lg tracking-tight">
              📂 Thư Viện <mark className="mark-yellow">Google Drive &amp; Đọc PDF</mark> B00
            </h1>
            <p className="text-xs text-[#596473] dark:text-[#A8B2C1] mt-0.5 tabular-nums">
              {driveFiles.length} file Drive · {localBlobs.length} PDF lưu trên máy ({formatBytesCompact(localTotalBytes)}) · Lưu tiến trình tại <code className="font-mono">b00_pdf_state_v1</code>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* 📂 Mở PDF từ máy / iPad */}
            <button
              type="button"
              onClick={() => localFileInputRef.current?.click()}
              className="nb-btn nb-btn-yellow px-3.5 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <FileUp className="w-3.5 h-3.5" />
              <span>📂 Mở PDF từ máy</span>
            </button>

            <button
              type="button"
              onClick={handleScanDrive}
              disabled={scanning}
              className="nb-btn nb-btn-primary px-3.5 py-2 text-xs whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
              <span>{scanning ? 'Đang quét Drive...' : '🔄 Quét lại Drive'}</span>
            </button>

            {/* 🗑️ Dọn file cục bộ (IndexedDB) */}
            {localBlobs.length > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearLocal((prev) => !prev)}
                className="nb-btn nb-btn-soft px-3 py-2 text-xs whitespace-nowrap shrink-0"
                title="Dọn các bản PDF lưu cục bộ trong IndexedDB để giải phóng bộ nhớ"
              >
                <Trash2 className="w-3.5 h-3.5 text-[#E11D48]" />
                <span>
                  🗑️ Dọn file cục bộ ({formatBytesCompact(localTotalBytes)})
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowConfigPanel((prev) => !prev)}
              className="nb-btn nb-btn-soft px-3 py-2 text-xs whitespace-nowrap shrink-0"
            >
              <Settings2 className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
              <span>{showConfigPanel ? 'Ẩn cấu hình' : 'Thư mục & Đồng bộ'}</span>
            </button>
          </div>
        </div>

        {/* Safe inline confirmation bar for clearing IndexedDB local PDFs */}
        {confirmClearLocal && (
          <div className="p-3 rounded-xl border-2 border-dashed border-[#E11D48] bg-rose-50 dark:bg-rose-950/35 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="font-semibold text-[#9F1239] dark:text-rose-200">
              Xóa toàn bộ {localBlobs.length} file PDF cục bộ ({formatBytesCompact(localTotalBytes)}) khỏi IndexedDB? Số trang đang đọc &amp; bookmark trong <code className="font-mono">b00_pdf_state_v1</code> vẫn được giữ nguyên.
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleClearLocalStorageConfirmed()}
                className="px-3 py-1.5 rounded-lg bg-[#E11D48] text-white font-bold text-xs cursor-pointer"
              >
                Xác nhận dọn
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearLocal(false)}
                className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#212731] border border-[#1B2430]/30 font-bold text-xs cursor-pointer"
              >
                Hủy
              </button>
            </div>
          </div>
        )}

        {scanError && (
          <div className="nb-trap-box p-3 text-xs font-semibold text-[#9F1239] dark:text-rose-200">
            ⚠️ {scanError}
          </div>
        )}

        {/* Collapsible Folder & Apps Script Configuration Panel */}
        {showConfigPanel && (
          <div className="p-4 rounded-2xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-4">
            <form onSubmit={handleSaveConnection} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                  1. Kết nối Apps Script (`listDriveFiles`, `getDriveFileBase64`) &amp; Đồng bộ `B00_AppSync`
                </h2>
                <button
                  type="button"
                  onClick={() => setShowScriptHelper((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#596473] dark:text-[#A8B2C1] hover:text-[#2F6F4E] cursor-pointer"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>{showScriptHelper ? 'Ẩn mã Apps Script' : 'Xem mẫu listDriveFiles + getDriveFileBase64'}</span>
                </button>
              </div>

              {showScriptHelper && (
                <pre className="p-3 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-[11px] overflow-x-auto text-[#1B2430] dark:text-[#F1EFE9]">
                  {APPS_SCRIPT_SNIPPET}
                </pre>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
                <input
                  type="url"
                  value={scriptUrlInput}
                  onChange={(e) => setScriptUrlInput(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="lg:col-span-6 px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
                />
                <input
                  type="text"
                  value={syncUserInput}
                  onChange={(e) => setSyncUserInput(e.target.value)}
                  placeholder="Tài khoản B00_AppSync (vd: ngoc-b00)"
                  className="lg:col-span-3 px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                />
                <input
                  type="password"
                  maxLength={8}
                  value={syncPinInput}
                  onChange={(e) => setSyncPinInput(e.target.value)}
                  placeholder="Mã PIN (4–8 số)"
                  className="lg:col-span-3 px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="nb-btn nb-btn-primary px-3.5 py-2 text-xs"
                >
                  Lưu cấu hình (`b00_persistent_config_v1`)
                </button>
                <button
                  type="button"
                  onClick={onSyncPush}
                  disabled={syncBusy}
                  className="nb-btn nb-btn-soft px-3 py-2 text-xs disabled:opacity-50"
                >
                  <CloudUpload className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
                  <span>Push lên B00_AppSync</span>
                </button>
                <button
                  type="button"
                  onClick={onSyncPull}
                  disabled={syncBusy}
                  className="nb-btn nb-btn-soft px-3 py-2 text-xs disabled:opacity-50"
                >
                  <CloudDownload className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
                  <span>Pull từ B00_AppSync</span>
                </button>
                {config.lastSyncAt && (
                  <span className="text-[11px] font-mono text-[#596473] dark:text-[#A8B2C1]">
                    Đồng bộ gần nhất: {config.lastSyncAt}
                  </span>
                )}
              </div>
            </form>

            {/* Manage Multiple Drive Folders */}
            <div className="pt-3 border-t-2 border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E] space-y-3">
              <h2 className="text-xs font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                2. Quản lý nhiều thư mục Google Drive (`driveFolders`)
              </h2>

              <form
                onSubmit={handleAddFolder}
                className="grid grid-cols-1 lg:grid-cols-12 gap-2"
              >
                <input
                  type="text"
                  value={newFolderUrl}
                  onChange={(e) => setNewFolderUrl(e.target.value)}
                  placeholder="Dán link thư mục https://drive.google.com/drive/folders/... hoặc Folder ID"
                  className="lg:col-span-6 px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
                />
                <input
                  type="text"
                  value={newFolderLabel}
                  onChange={(e) => setNewFolderLabel(e.target.value)}
                  placeholder="Tên gợi nhớ (vd: Đề Hóa 12)"
                  className="lg:col-span-2 px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                />
                <select
                  value={newFolderSubject}
                  onChange={(e) =>
                    setNewFolderSubject(e.target.value as B00Subject | 'Tất cả')
                  }
                  className="lg:col-span-2 px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-bold"
                >
                  <option value="Tất cả">Tự nhận diện môn</option>
                  <option value="Toán học">Toán học</option>
                  <option value="Hóa học">Hóa học</option>
                  <option value="Sinh học">Sinh học</option>
                </select>
                <button
                  type="submit"
                  className="lg:col-span-2 nb-btn nb-btn-primary px-3 py-2 text-xs"
                >
                  <FolderPlus className="w-3.5 h-3.5" />
                  <span>Thêm thư mục</span>
                </button>
              </form>

              {config.driveFolders.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {config.driveFolders.map((fld) => (
                    <div
                      key={fld.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate">{fld.label}</div>
                        <div className="font-mono text-[11px] text-[#596473] dark:text-[#A8B2C1] truncate">
                          {fld.folderId}
                          {fld.subjectHint && fld.subjectHint !== 'Tất cả'
                            ? ` · ${fld.subjectHint}`
                            : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveFolder(fld.id)}
                        aria-label={`Xóa thư mục ${fld.label}`}
                        className="p-1.5 rounded-lg text-[#596473] hover:text-[#E11D48] hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Split-Pane Document Reader (Active on iPad Portrait & Landscape >= 768px) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* Left Column: Unified Drive + Local + Reading History List */}
        <aside className="md:col-span-4 md:sticky md:top-[76px] nb-card-sm p-4 space-y-3 flex flex-col md:h-[calc(100vh-116px)]">
          {/* Quick View Filter: Tất cả vs 📚 Đang đọc / PDF đã lưu */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F3EEE2] dark:bg-[#1C222B] border border-[#1B2430]/20 dark:border-[#3E4A5E]">
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-display font-bold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'all'
                  ? 'bg-white dark:bg-[#212731] text-[#1B2430] dark:text-[#F1EFE9] border border-[#1B2430]/35 dark:border-[#E5C54A]'
                  : 'text-[#596473] dark:text-[#A8B2C1]'
              }`}
            >
              Tất cả ({allUnifiedDocs.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('reading')}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-display font-bold transition-all cursor-pointer whitespace-nowrap ${
                viewMode === 'reading'
                  ? 'bg-[#FDE46B] text-[#1B2430] border border-[#1B2430]'
                  : 'text-[#596473] dark:text-[#A8B2C1]'
              }`}
            >
              📚 Đang đọc / Đã lưu ({savedReadingCount})
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#596473] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm nhanh tên file PDF, đề thi..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs focus:border-[#2F6F4E] transition-colors"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Lọc theo thư mục"
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
              className="min-h-[40px] px-2.5 py-1.5 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-bold"
            >
              {availableFolders.map((fld) => (
                <option key={fld} value={fld}>
                  {fld === 'Tất cả' ? 'Tất cả nguồn' : fld}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo môn học"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value as DriveSubjectFilter)}
              className="min-h-[40px] px-2.5 py-1.5 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-bold"
            >
              {SUBJECT_FILTERS.map((s) => (
                <option key={s} value={s}>
                  {s === 'Tất cả' ? 'Tất cả môn B00' : s}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-[#596473] dark:text-[#A8B2C1] pt-0.5">
            <span className="tabular-nums">Hiển thị {filteredDocs.length} tài liệu</span>
            <button
              type="button"
              onClick={() => localFileInputRef.current?.click()}
              className="text-[#2F6F4E] dark:text-[#6EE7A8] font-bold hover:underline cursor-pointer"
            >
              + PDF từ máy
            </button>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pr-0.5 max-h-[52vh] md:max-h-none">
            {filteredDocs.length === 0 ? (
              <div className="p-6 rounded-xl surface-soft border-2 border-dashed border-[#1B2430]/30 dark:border-[#3E4A5E] text-center space-y-2.5">
                <FileText className="w-6 h-6 mx-auto text-[#596473]" />
                <p className="text-xs font-bold">
                  {viewMode === 'reading'
                    ? 'Chưa có PDF nào đang đọc dở hoặc lưu cục bộ'
                    : allUnifiedDocs.length === 0
                      ? 'Chưa có tài liệu nào'
                      : 'Không tìm thấy tài liệu khớp bộ lọc'}
                </p>
                <p className="text-[11px] text-[#596473] dark:text-[#A8B2C1] leading-relaxed">
                  Bấm <strong>📂 Mở PDF từ máy</strong> để đọc ngay ebook/đề thi trên iPad hoặc gắn thư mục Drive và bấm <strong>🔄 Quét lại Drive</strong>.
                </p>
                <button
                  type="button"
                  onClick={() => localFileInputRef.current?.click()}
                  className="nb-btn nb-btn-yellow px-3 py-1.5 text-xs"
                >
                  📂 Mở PDF từ máy ngay
                </button>
              </div>
            ) : (
              filteredDocs.map((doc) => {
                const selected = activeDoc?.docKey === doc.docKey;
                const badge = formatPdfProgressBadge(doc.record);

                return (
                  <div
                    key={doc.docKey}
                    className={`rounded-xl border-2 transition-all overflow-hidden flex items-stretch ${
                      selected
                        ? 'bg-[#FDE46B]/45 dark:bg-[#2F6F4E]/35 border-[#1B2430] dark:border-[#E5C54A] shadow-[2px_2px_0_#1B2430] text-[#1B2430] dark:text-[#F1EFE9]'
                        : 'surface-soft border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430] dark:hover:border-[#E5C54A] text-[#1B2430] dark:text-[#F1EFE9]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedDocKey(doc.docKey)}
                      className="flex-1 min-w-0 min-h-[56px] text-left p-3 cursor-pointer space-y-1"
                    >
                      <div className="flex items-start gap-2">
                        {doc.sourceType === 'local' ? (
                          <HardDrive className="w-4 h-4 shrink-0 mt-0.5 text-[#0D9488] dark:text-teal-300" />
                        ) : (
                          <FileText
                            className={`w-4 h-4 shrink-0 mt-0.5 ${
                              selected
                                ? 'text-[#2F6F4E] dark:text-[#E5C54A]'
                                : 'text-[#596473]'
                            }`}
                          />
                        )}
                        <span className="text-xs font-extrabold leading-snug line-clamp-2 flex-1">
                          {doc.title}
                        </span>
                      </div>

                      <div className="pl-6 flex flex-wrap items-center gap-1.5 text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                        <span className="font-bold text-[#2F6F4E] dark:text-[#6EE7A8]">
                          {doc.subject}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[110px]">{doc.folder}</span>

                        {badge && (
                          <span
                            className={`ml-auto px-1.5 py-0.5 rounded-md border font-mono text-[10px] font-bold tabular-nums whitespace-nowrap ${
                              badge.done
                                ? 'bg-[#DCFCE7] dark:bg-emerald-950/60 border-[#16A34A] text-[#15803D] dark:text-emerald-300'
                                : 'bg-[#CCFBF1] dark:bg-teal-950/60 border-[#0D9488] text-[#0F766E] dark:text-teal-300'
                            }`}
                          >
                            {badge.label}
                          </span>
                        )}
                      </div>
                    </button>

                    {doc.hasLocalBlob && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteSingleLocalBlob(doc.docKey, doc.title)}
                        title="Xóa bản lưu trong IndexedDB (vẫn giữ trang đang đọc)"
                        aria-label={`Xóa bản lưu cục bộ ${doc.title}`}
                        className="px-2.5 flex items-center justify-center text-[#596473] hover:text-[#E11D48] hover:bg-rose-500/10 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Column: Internal PDF.js Lazy-Render Reader Pane */}
        <section className="md:col-span-8 nb-card-sm overflow-hidden flex flex-col min-h-[72vh] md:h-[calc(100vh-116px)]">
          {activeDoc ? (
            <>
              <div className="px-4 py-3 border-b-2 border-[#1B2430] dark:border-[#3E4A5E] bg-[#FCF9F2] dark:bg-[#212731] flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-[#596473] dark:text-[#A8B2C1] flex items-center gap-1.5">
                    <span className="font-bold text-[#2F6F4E] dark:text-[#6EE7A8]">
                      {activeDoc.subject}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="truncate">{activeDoc.folder}</span>
                    {activeDoc.localFileSize ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          {formatBytesCompact(activeDoc.localFileSize)}
                        </span>
                      </>
                    ) : null}
                  </div>
                  <h2 className="font-display font-extrabold text-sm sm:text-base truncate">
                    {activeDoc.title}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <a
                    href={GEMINI_PRO_APP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => void handleCopyPrompt(activeDoc)}
                    className="nb-btn nb-btn-primary min-h-[38px] px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
                  >
                    {copiedPromptId === activeDoc.docKey ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedPromptId === activeDoc.docKey
                        ? 'Đã copy Prompt!'
                        : '✨ Copy Prompt bóc đề Gemini Pro'}
                    </span>
                  </a>
                </div>
              </div>

              {activeIsVideo && activeDoc.previewUrl ? (
                <div className="flex-1 bg-[#FAF7F0] dark:bg-[#171B22] relative">
                  <iframe
                    key={activeDoc.previewUrl}
                    src={activeDoc.previewUrl}
                    title={`Xem video ${activeDoc.title}`}
                    className="w-full h-full min-h-[64vh] border-0"
                    allow="autoplay; fullscreen"
                  />
                </div>
              ) : (
                <PdfCanvasReader
                  key={activeDoc.docKey}
                  target={{
                    docKey: activeDoc.docKey,
                    title: activeDoc.title,
                    sourceType: activeDoc.sourceType,
                    subject: activeDoc.subject,
                    driveFileId: activeDoc.driveFileId,
                    openUrl: activeDoc.openUrl,
                    previewUrl: activeDoc.previewUrl,
                    mimeType: activeDoc.mimeType,
                    localFileSize: activeDoc.localFileSize,
                  }}
                  appsScriptUrl={config.appsScriptUrl}
                  savedRecord={pdfState.records[activeDoc.docKey]}
                  savedFronts={savedFronts}
                  heightClass="flex-1 min-h-0"
                  onUpdateRecord={onUpdatePdfRecord}
                  onLocalBlobSaved={() => void refreshLocalBlobs()}
                  onOpenFormulaForSubject={onOpenFormulaForSubject}
                  onSaveConceptToAnki={onSaveConceptToAnki}
                  onAddAnkiCardsBatch={onAddAnkiCardsBatch}
                  onPushQuestionsToArena={onPushQuestionsToArena}
                  onNotify={onNotify}
                />
              )}
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-10 text-center space-y-3.5 bg-[#FFFFFF] dark:bg-[#212731]">
              <FileText className="w-10 h-10 text-[#2F6F4E] dark:text-[#6EE7A8]" />
              <h2 className="font-display font-extrabold text-base">
                Trình Đọc PDF.js Nội Bộ Chuẩn iPad
              </h2>
              <p className="text-xs text-[#596473] dark:text-[#A8B2C1] max-w-md leading-relaxed">
                Chọn <strong>📂 Mở PDF từ máy</strong> (tự lưu trong IndexedDB để lần sau mở lại đọc tiếp đúng trang) hoặc quét thư mục Google Drive của bạn để đọc mượt ebook dày hàng trăm trang kèm trích chữ AI &amp; Tra công thức 0ms.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => localFileInputRef.current?.click()}
                  className="nb-btn nb-btn-yellow px-4 py-2 text-xs"
                >
                  <FileUp className="w-4 h-4" />
                  <span>📂 Mở PDF từ máy ngay</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenFormulaForSubject('Tất cả', '')}
                  className="nb-btn nb-btn-soft px-4 py-2 text-xs"
                >
                  <span>📐 Mở trước Bảng Tra Công Thức</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
