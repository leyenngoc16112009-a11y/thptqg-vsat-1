import type {
  B00Subject,
  PdfBookmark,
  PdfPersistentState,
  PdfReadingRecord,
} from '../types/b00';
import { callB00AppsScript, isValidAppsScriptUrl, sanitizeGoogleDriveUrl } from './appsScript';

export const PDF_STATE_STORAGE_KEY = 'b00_pdf_state_v1';
export const PDF_BLOBS_DB_NAME = 'b00_pdf_blobs_v1';
const PDF_BLOBS_STORE_NAME = 'pdf_blobs';
const PDF_BLOBS_DB_VERSION = 1;

export const PDFJS_CDN_VERSION = '3.11.174';
export const PDFJS_LIB_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_CDN_VERSION}/build/pdf.min.js`;
export const PDFJS_WORKER_URL = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_CDN_VERSION}/build/pdf.worker.min.js`;

// ---------------------------------------------------------------------------
// 1. Stable Document Keys
// ---------------------------------------------------------------------------
export function normalizePdfFileName(name: string): string {
  return String(name || 'document.pdf')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 120);
}

export function extractSafeDriveId(rawId?: string, rawUrl?: string): string {
  const cleaned = String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (cleaned && cleaned.length >= 6) return cleaned;
  if (rawUrl) {
    const m1 = rawUrl.match(/\/d\/([a-zA-Z0-9_-]{6,})/);
    if (m1) return m1[1];
    const m2 = rawUrl.match(/[?&]id=([a-zA-Z0-9_-]{6,})/);
    if (m2) return m2[1];
  }
  return cleaned;
}

export function buildDrivePdfDocKey(fileId: string, fallbackUrl?: string): string {
  const safeId = extractSafeDriveId(fileId, fallbackUrl) || normalizePdfFileName(fileId || fallbackUrl || 'drive_pdf');
  return `drive:${safeId}`;
}

export function buildLocalPdfDocKey(fileName: string, fileSize: number): string {
  const safeSize = Number.isFinite(fileSize) && fileSize >= 0 ? Math.round(fileSize) : 0;
  return `local:${normalizePdfFileName(fileName)}:${safeSize}`;
}

// ---------------------------------------------------------------------------
// 2. Persistent Metadata State (b00_pdf_state_v1) + Conflict-Free Cloud Merge
// ---------------------------------------------------------------------------
const VALID_SUBJECTS = new Set<string>(['Toán học', 'Hóa học', 'Sinh học', 'Khác']);

export function createEmptyPdfState(): PdfPersistentState {
  return {
    records: {},
    updatedAt: 0,
  };
}

function normalizeBookmarks(raw: unknown): PdfBookmark[] {
  if (!Array.isArray(raw)) return [];
  const out: PdfBookmark[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const page = Math.max(1, Math.round(Number(obj.page) || 1));
    const note = String(obj.note || '').trim().slice(0, 180);
    const createdAt = Number(obj.createdAt) || Date.now();
    const dedupeKey = `${page}::${note.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    out.push({ page, note, createdAt });
  }
  out.sort((a, b) => a.page - b.page || a.createdAt - b.createdAt);
  return out.slice(0, 80);
}

export function normalizePdfRecord(raw: unknown, fallbackKey?: string): PdfReadingRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const docKey = String(obj.docKey || fallbackKey || '').trim();
  if (!docKey) return null;

  const sourceType: 'drive' | 'local' =
    obj.sourceType === 'local' || docKey.startsWith('local:') ? 'local' : 'drive';
  const rawSubject = String(obj.subject || 'Khác');
  const subject = (VALID_SUBJECTS.has(rawSubject) ? rawSubject : 'Khác') as B00Subject | 'Khác';

  const totalPages = Math.max(0, Math.round(Number(obj.totalPages) || 0));
  const rawPage = Math.max(1, Math.round(Number(obj.currentPage) || 1));
  const currentPage = totalPages > 0 ? Math.min(totalPages, rawPage) : rawPage;
  const computedPercent =
    totalPages > 0 ? Math.min(100, Math.max(0, Math.round((currentPage / totalPages) * 100))) : 0;
  const completed = Boolean(obj.completed);
  const percent = completed ? 100 : typeof obj.percent === 'number' && totalPages === 0
    ? Math.min(100, Math.max(0, Math.round(obj.percent)))
    : computedPercent;

  const rawZoom = Number(obj.zoomScale);
  const zoomScale =
    Number.isFinite(rawZoom) && rawZoom >= 0.4 && rawZoom <= 3.5
      ? Math.round(rawZoom * 100) / 100
      : 1;

  const updatedAt = Number(obj.updatedAt) || Number(obj.lastReadAt) || Date.now();
  const lastReadAt = Number(obj.lastReadAt) || updatedAt;

  const driveFileId =
    typeof obj.driveFileId === 'string' && obj.driveFileId.trim()
      ? extractSafeDriveId(obj.driveFileId)
      : sourceType === 'drive' && docKey.startsWith('drive:')
        ? extractSafeDriveId(docKey.slice(6))
        : undefined;

  const openUrl =
    sourceType === 'drive'
      ? sanitizeGoogleDriveUrl(
          typeof obj.openUrl === 'string' ? obj.openUrl : undefined,
          driveFileId
        ) || undefined
      : undefined;

  const localFileSize =
    typeof obj.localFileSize === 'number' && Number.isFinite(obj.localFileSize) && obj.localFileSize > 0
      ? Math.round(obj.localFileSize)
      : undefined;

  return {
    docKey,
    title: String(obj.title || 'Tài liệu PDF').trim().slice(0, 220),
    sourceType,
    subject,
    openUrl,
    driveFileId,
    localFileSize,
    currentPage,
    totalPages,
    percent,
    zoomScale,
    bookmarks: normalizeBookmarks(obj.bookmarks),
    completed,
    lastReadAt,
    updatedAt,
  };
}

export function normalizePdfPersistentState(raw: unknown): PdfPersistentState {
  if (!raw || typeof raw !== 'object') return createEmptyPdfState();
  const obj = raw as Record<string, unknown>;
  const rawRecords =
    obj.records && typeof obj.records === 'object'
      ? (obj.records as Record<string, unknown>)
      : // Allow flat map if older/external export passed records directly
        !('records' in obj) && !('updatedAt' in obj)
        ? obj
        : {};

  const records: Record<string, PdfReadingRecord> = {};
  let maxUpdated = Number(obj.updatedAt) || 0;

  Object.entries(rawRecords).forEach(([k, val]) => {
    const rec = normalizePdfRecord(val, k);
    if (rec) {
      records[rec.docKey] = rec;
      if (rec.updatedAt > maxUpdated) maxUpdated = rec.updatedAt;
    }
  });

  return {
    records,
    updatedAt: maxUpdated,
  };
}

export function loadPdfPersistentState(): PdfPersistentState {
  try {
    const raw = window.localStorage.getItem(PDF_STATE_STORAGE_KEY);
    if (!raw) return createEmptyPdfState();
    return normalizePdfPersistentState(JSON.parse(raw));
  } catch {
    return createEmptyPdfState();
  }
}

export function savePdfPersistentState(state: PdfPersistentState): void {
  try {
    // Keep at most 180 most recently read documents to ensure lightweight localStorage & Cloud Sync payload
    const entries = Object.values(state.records);
    let recordsToSave = state.records;
    if (entries.length > 180) {
      entries.sort((a, b) => b.lastReadAt - a.lastReadAt);
      recordsToSave = {};
      entries.slice(0, 180).forEach((rec) => {
        recordsToSave[rec.docKey] = rec;
      });
    }
    window.localStorage.setItem(
      PDF_STATE_STORAGE_KEY,
      JSON.stringify({
        records: recordsToSave,
        updatedAt: state.updatedAt || Date.now(),
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function mergeBookmarkLists(a: PdfBookmark[], b: PdfBookmark[]): PdfBookmark[] {
  const combined = [...a, ...b];
  return normalizeBookmarks(combined);
}

/**
 * Conflict-free Cloud Merge for b00_pdf_state_v1:
 * Merges each document by newest updatedAt timestamp while preserving union of bookmarks.
 * Never wipes local progress or calls localStorage.clear().
 */
export function mergePdfStates(
  local: PdfPersistentState,
  cloud: PdfPersistentState
): PdfPersistentState {
  const mergedRecords: Record<string, PdfReadingRecord> = { ...local.records };

  Object.entries(cloud.records).forEach(([docKey, cloudRec]) => {
    const localRec = mergedRecords[docKey];
    if (!localRec) {
      mergedRecords[docKey] = cloudRec;
      return;
    }
    const useCloudPrimary = (cloudRec.updatedAt || 0) >= (localRec.updatedAt || 0);
    const primary = useCloudPrimary ? cloudRec : localRec;
    const secondary = useCloudPrimary ? localRec : cloudRec;

    mergedRecords[docKey] = {
      ...secondary,
      ...primary,
      totalPages: Math.max(primary.totalPages || 0, secondary.totalPages || 0),
      bookmarks: mergeBookmarkLists(primary.bookmarks, secondary.bookmarks),
      openUrl: primary.openUrl || secondary.openUrl,
      driveFileId: primary.driveFileId || secondary.driveFileId,
      localFileSize: primary.localFileSize || secondary.localFileSize,
      lastReadAt: Math.max(primary.lastReadAt || 0, secondary.lastReadAt || 0),
      updatedAt: Math.max(primary.updatedAt || 0, secondary.updatedAt || 0),
    };
  });

  return {
    records: mergedRecords,
    updatedAt: Math.max(local.updatedAt || 0, cloud.updatedAt || 0, Date.now()),
  };
}

export function formatPdfProgressBadge(rec?: PdfReadingRecord | null): {
  label: string;
  done: boolean;
} | null {
  if (!rec) return null;
  if (rec.completed) {
    return { label: '✅ Xong', done: true };
  }
  if (rec.totalPages > 0) {
    const pct = Math.min(100, Math.max(0, Math.round((rec.currentPage / rec.totalPages) * 100)));
    return {
      label: `Tr.${rec.currentPage}/${rec.totalPages} · ${pct}%`,
      done: false,
    };
  }
  if (rec.currentPage > 1) {
    return { label: `Tr.${rec.currentPage}`, done: false };
  }
  return null;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ---------------------------------------------------------------------------
// 3. IndexedDB Storage for Local PDF Binaries (b00_pdf_blobs_v1)
// ---------------------------------------------------------------------------
export interface LocalPdfBlobRecord {
  docKey: string;
  fileName: string;
  size: number;
  data: ArrayBuffer;
  savedAt: number;
}

export interface LocalPdfBlobMeta {
  docKey: string;
  fileName: string;
  size: number;
  savedAt: number;
}

function openPdfBlobsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('Trình duyệt không hỗ trợ IndexedDB để lưu file PDF cục bộ.'));
      return;
    }
    const req = window.indexedDB.open(PDF_BLOBS_DB_NAME, PDF_BLOBS_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PDF_BLOBS_STORE_NAME)) {
        db.createObjectStore(PDF_BLOBS_STORE_NAME, { keyPath: 'docKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error || new Error('Không mở được kho lưu trữ PDF cục bộ (IndexedDB).'));
  });
}

export async function saveLocalPdfBlob(
  docKey: string,
  fileName: string,
  size: number,
  data: ArrayBuffer
): Promise<void> {
  const db = await openPdfBlobsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PDF_BLOBS_STORE_NAME, 'readwrite');
    const store = tx.objectStore(PDF_BLOBS_STORE_NAME);
    const record: LocalPdfBlobRecord = {
      docKey,
      fileName,
      size,
      data,
      savedAt: Date.now(),
    };
    store.put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Không thể lưu file PDF vào IndexedDB.'));
    };
  });
}

export async function getLocalPdfBlob(docKey: string): Promise<LocalPdfBlobRecord | null> {
  try {
    const db = await openPdfBlobsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(PDF_BLOBS_STORE_NAME, 'readonly');
      const store = tx.objectStore(PDF_BLOBS_STORE_NAME);
      const req = store.get(docKey);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as LocalPdfBlobRecord | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error || new Error('Lỗi đọc file PDF từ IndexedDB.'));
      };
    });
  } catch {
    return null;
  }
}

export async function listLocalPdfBlobsMeta(): Promise<LocalPdfBlobMeta[]> {
  try {
    const db = await openPdfBlobsDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(PDF_BLOBS_STORE_NAME, 'readonly');
      const store = tx.objectStore(PDF_BLOBS_STORE_NAME);
      const out: LocalPdfBlobMeta[] = [];
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          const val = cursor.value as LocalPdfBlobRecord;
          out.push({
            docKey: val.docKey,
            fileName: val.fileName,
            size: Number(val.size) || (val.data?.byteLength ?? 0),
            savedAt: Number(val.savedAt) || 0,
          });
          cursor.continue();
        } else {
          db.close();
          out.sort((a, b) => b.savedAt - a.savedAt);
          resolve(out);
        }
      };
      cursorReq.onerror = () => {
        db.close();
        reject(cursorReq.error);
      };
    });
  } catch {
    return [];
  }
}

export async function deleteLocalPdfBlob(docKey: string): Promise<void> {
  const db = await openPdfBlobsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PDF_BLOBS_STORE_NAME, 'readwrite');
    tx.objectStore(PDF_BLOBS_STORE_NAME).delete(docKey);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function clearAllLocalPdfBlobs(): Promise<void> {
  const db = await openPdfBlobsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(PDF_BLOBS_STORE_NAME, 'readwrite');
    tx.objectStore(PDF_BLOBS_STORE_NAME).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

// ---------------------------------------------------------------------------
// 4. RAM LRU Cache (max 3 Drive PDFs) + Apps Script getDriveFileBase64 Loader
// ---------------------------------------------------------------------------
const DRIVE_PDF_RAM_CACHE = new Map<string, Uint8Array>();
const DRIVE_PDF_RAM_MAX = 3;

export function getCachedDrivePdfBytes(docKey: string): Uint8Array | null {
  const hit = DRIVE_PDF_RAM_CACHE.get(docKey);
  if (!hit) return null;
  // Refresh LRU order
  DRIVE_PDF_RAM_CACHE.delete(docKey);
  DRIVE_PDF_RAM_CACHE.set(docKey, hit);
  // Return a copy of view because pdf.js worker can detach transferred ArrayBuffer
  return new Uint8Array(hit);
}

export function setCachedDrivePdfBytes(docKey: string, bytes: Uint8Array): void {
  const storedCopy = new Uint8Array(bytes);
  if (DRIVE_PDF_RAM_CACHE.has(docKey)) {
    DRIVE_PDF_RAM_CACHE.delete(docKey);
  }
  DRIVE_PDF_RAM_CACHE.set(docKey, storedCopy);
  while (DRIVE_PDF_RAM_CACHE.size > DRIVE_PDF_RAM_MAX) {
    const oldestKey = DRIVE_PDF_RAM_CACHE.keys().next().value;
    if (oldestKey !== undefined) {
      DRIVE_PDF_RAM_CACHE.delete(oldestKey);
    } else {
      break;
    }
  }
}

export function decodeBase64ToUint8Array(base64Raw: string): Uint8Array {
  const cleaned = base64Raw
    .replace(/^data:[^;]+;base64,/i, '')
    .replace(/\s+/g, '');
  const binaryString = window.atob(cleaned);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export interface DrivePdfFetchResult {
  ok: boolean;
  bytes?: Uint8Array;
  fromRamCache?: boolean;
  fallbackOpen?: boolean;
  reason?: string;
}

export async function fetchDrivePdfBytesViaAppsScript(
  appsScriptUrl: string,
  docKey: string,
  fileId: string,
  openUrl?: string
): Promise<DrivePdfFetchResult> {
  // 1. Check RAM LRU cache first (0ms)
  const ramHit = getCachedDrivePdfBytes(docKey);
  if (ramHit && ramHit.byteLength > 0) {
    return { ok: true, bytes: ramHit, fromRamCache: true };
  }

  // 2. Check if user previously attached a local downloaded copy to this exact Drive docKey in IndexedDB
  const localOverride = await getLocalPdfBlob(docKey);
  if (localOverride && localOverride.data && localOverride.data.byteLength > 0) {
    const bytes = new Uint8Array(localOverride.data.slice(0));
    return { ok: true, bytes, fromRamCache: false };
  }

  if (!appsScriptUrl || !isValidAppsScriptUrl(appsScriptUrl)) {
    return {
      ok: false,
      fallbackOpen: true,
      reason: 'Chưa cấu hình Google Apps Script URL (/exec) trong ⚙️ Cài đặt.',
    };
  }

  try {
    const res = await callB00AppsScript<{
      ok?: boolean;
      status?: string;
      fallbackOpen?: boolean;
      reason?: string;
      message?: string;
      base64?: string;
      dataBase64?: string;
      data?: string;
      content?: string;
      mimeType?: string;
    }>(appsScriptUrl, 'getDriveFileBase64', {
      id: fileId,
      url: openUrl || '',
    });

    if (res.fallbackOpen) {
      return {
        ok: false,
        fallbackOpen: true,
        reason:
          res.reason ||
          res.message ||
          'Tệp lớn hơn ~15 MB hoặc không phải PDF chuẩn nên Apps Script đề xuất mở Drive gốc.',
      };
    }

    const b64 = res.base64 || res.dataBase64 || res.data || res.content || '';
    if (!b64 || typeof b64 !== 'string') {
      return {
        ok: false,
        fallbackOpen: true,
        reason:
          res.reason ||
          res.message ||
          'Apps Script chưa trả về dữ liệu base64 (kiểm tra action getDriveFileBase64).',
      };
    }

    const bytes = decodeBase64ToUint8Array(b64);
    if (bytes.byteLength < 8) {
      return {
        ok: false,
        fallbackOpen: true,
        reason: 'Dữ liệu PDF trả về bị rỗng hoặc bị cắt ngắn.',
      };
    }

    setCachedDrivePdfBytes(docKey, bytes);
    return { ok: true, bytes: new Uint8Array(bytes), fromRamCache: false };
  } catch (err: unknown) {
    return {
      ok: false,
      fallbackOpen: true,
      reason:
        err instanceof Error
          ? err.message
          : 'Không tải được dữ liệu PDF qua Apps Script.',
    };
  }
}

// ---------------------------------------------------------------------------
// 5. PDF.js Global Loader (pdfjs-dist@3.11.174 UMD + matching Worker)
// ---------------------------------------------------------------------------
export interface PdfJsViewport {
  width: number;
  height: number;
}

export interface PdfJsTextContent {
  items: Array<{ str?: string; hasEOL?: boolean }>;
}

export interface PdfJsRenderTask {
  promise: Promise<void>;
  cancel: () => void;
}

export interface PdfJsPageProxy {
  pageNumber: number;
  getViewport: (params: { scale: number }) => PdfJsViewport;
  render: (params: {
    canvasContext: CanvasRenderingContext2D;
    viewport: PdfJsViewport;
  }) => PdfJsRenderTask;
  getTextContent: () => Promise<PdfJsTextContent>;
}

export interface PdfJsDocumentProxy {
  numPages: number;
  getPage: (pageNumber: number) => Promise<PdfJsPageProxy>;
  destroy: () => Promise<void>;
}

export interface PdfJsLibGlobal {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (src: {
    data: Uint8Array;
    cMapUrl?: string;
    cMapPacked?: boolean;
    useSystemFonts?: boolean;
  }) => { promise: Promise<PdfJsDocumentProxy>; destroy?: () => Promise<void> };
}

declare global {
  interface Window {
    pdfjsLib?: PdfJsLibGlobal;
  }
}

let pdfJsLoadPromise: Promise<PdfJsLibGlobal> | null = null;

export function ensurePdfJsLoaded(): Promise<PdfJsLibGlobal> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('PDF.js chỉ chạy trên trình duyệt.'));
  }

  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
    return Promise.resolve(window.pdfjsLib);
  }

  if (pdfJsLoadPromise) return pdfJsLoadPromise;

  pdfJsLoadPromise = new Promise<PdfJsLibGlobal>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src*="pdfjs-dist@${PDFJS_CDN_VERSION}"]`
    );

    const finalize = () => {
      if (window.pdfjsLib) {
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER_URL;
        resolve(window.pdfjsLib);
      } else {
        pdfJsLoadPromise = null;
        reject(new Error('Không khởi tạo được thư viện PDF.js (pdfjsLib).'));
      }
    };

    if (existing) {
      // Wait briefly in case head script is still finishing execution
      const checkTimer = window.setInterval(() => {
        if (window.pdfjsLib) {
          window.clearInterval(checkTimer);
          finalize();
        }
      }, 60);
      window.setTimeout(() => {
        window.clearInterval(checkTimer);
        if (window.pdfjsLib) {
          finalize();
        } else {
          // Inject a fresh fallback script tag
          const script = document.createElement('script');
          script.src = PDFJS_LIB_URL;
          script.crossOrigin = 'anonymous';
          script.onload = finalize;
          script.onerror = () => {
            pdfJsLoadPromise = null;
            reject(new Error('Không tải được PDF.js từ CDN jsDelivr. Kiểm tra kết nối mạng.'));
          };
          document.head.appendChild(script);
        }
      }, 1500);
      return;
    }

    const script = document.createElement('script');
    script.src = PDFJS_LIB_URL;
    script.crossOrigin = 'anonymous';
    script.onload = finalize;
    script.onerror = () => {
      pdfJsLoadPromise = null;
      reject(new Error('Không tải được PDF.js từ CDN jsDelivr. Kiểm tra kết nối mạng.'));
    };
    document.head.appendChild(script);
  });

  return pdfJsLoadPromise;
}
