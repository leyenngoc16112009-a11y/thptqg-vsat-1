import type {
  B00Subject,
  XpsCompletionRecord,
  XpsCourseDetail,
  XpsCourseItem,
  XpsCoursePosition,
  XpsCourseTab,
  XpsDriveAsset,
  XpsDriveAssetsBundle,
  XpsLessonItem,
  XpsPersistentState,
  XpsSubjectCategory,
} from '../types/b00';
import {
  buildSafeDrivePreviewUrl,
  callB00AppsScript,
  extractDriveFolderId,
  inferSubjectFromText,
  sanitizeGoogleDriveUrl,
} from './appsScript';

export const XPS_CACHE_KEY = 'b00_xps_cache_v1';
export const XPS_STATE_STORAGE_KEY = 'b00_xps_state_v1';

interface XpsLocalCache {
  catalogKey?: string;
  catalog?: XpsCourseItem[];
  catalogFetchedAt?: string;
  courses: Record<string, XpsCourseDetail>;
  assets: Record<string, XpsDriveAssetsBundle>;
}

function readXpsCache(): XpsLocalCache {
  try {
    const raw = window.localStorage.getItem(XPS_CACHE_KEY);
    if (!raw) return { courses: {}, assets: {} };
    const parsed = JSON.parse(raw) as Partial<XpsLocalCache>;
    return {
      catalogKey: typeof parsed.catalogKey === 'string' ? parsed.catalogKey : undefined,
      catalog: Array.isArray(parsed.catalog) ? parsed.catalog : undefined,
      catalogFetchedAt:
        typeof parsed.catalogFetchedAt === 'string' ? parsed.catalogFetchedAt : undefined,
      courses:
        parsed.courses && typeof parsed.courses === 'object' ? parsed.courses : {},
      assets: parsed.assets && typeof parsed.assets === 'object' ? parsed.assets : {},
    };
  } catch {
    return { courses: {}, assets: {} };
  }
}

function writeXpsCache(cache: XpsLocalCache): void {
  try {
    // Keep cache lean to stay safely under localStorage quota
    const trimmedCourses = Object.fromEntries(
      Object.entries(cache.courses).slice(-25)
    );
    const trimmedAssets = Object.fromEntries(
      Object.entries(cache.assets).slice(-80)
    );
    window.localStorage.setItem(
      XPS_CACHE_KEY,
      JSON.stringify({
        ...cache,
        courses: trimmedCourses,
        assets: trimmedAssets,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedXpsCatalog(masterSheetUrl: string): {
  courses: XpsCourseItem[];
  fetchedAt?: string;
} | null {
  const key = masterSheetUrl.trim();
  if (!key) return null;
  const cache = readXpsCache();
  if (cache.catalogKey === key && Array.isArray(cache.catalog)) {
    return { courses: cache.catalog, fetchedAt: cache.catalogFetchedAt };
  }
  return null;
}

export function getCachedXpsCourse(sheetUrl: string): XpsCourseDetail | null {
  const key = sheetUrl.trim();
  if (!key) return null;
  const cache = readXpsCache();
  return cache.courses[key] ?? null;
}

export function getCachedDriveAssets(sourceUrl: string): XpsDriveAssetsBundle | null {
  const key = sourceUrl.trim();
  if (!key) return null;
  const cache = readXpsCache();
  return cache.assets[key] ?? null;
}

export function normalizeXpsSubject(
  rawSubject: unknown,
  fallbackText = ''
): XpsSubjectCategory {
  const combined = `${String(rawSubject || '')} ${fallbackText}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

  // Check explicit subject string first to avoid false matches
  const subjOnly = String(rawSubject || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .trim();

  if (/\btoan\b|math/.test(subjOnly)) return 'Toán học';
  if (/\bhoa\b|chem/.test(subjOnly)) return 'Hóa học';
  if (/\bsinh\b|bio/.test(subjOnly)) return 'Sinh học';
  if (/\b(ly|vat li|vat ly|anh|english|van|ngu van|su|dia|gdktpl|tin)\b/.test(subjOnly)) {
    return 'Khác';
  }

  const inferred = inferSubjectFromText(combined);
  if (inferred !== 'Khác') return inferred;
  return 'Khác';
}

export function toB00SubjectOrDefault(
  subject: XpsSubjectCategory,
  fallback: B00Subject = 'Hóa học'
): B00Subject {
  return subject === 'Toán học' || subject === 'Hóa học' || subject === 'Sinh học'
    ? subject
    : fallback;
}

export function sanitizeSafeHttpsUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Allow bare Google Drive / Sheet IDs to be resolved later
  }
  return '';
}

function buildEmbedPreviewUrl(
  rawPreviewUrl: unknown,
  rawUrl: unknown,
  fileId?: string,
  kind: 'video' | 'pdf' | 'folder' = 'pdf'
): string {
  const urlStr = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  const prevStr = typeof rawPreviewUrl === 'string' ? rawPreviewUrl.trim() : '';

  // Support YouTube URLs gracefully if a lesson embeds a YouTube lecture
  const ytCandidate = prevStr || urlStr;
  const ytMatch = ytCandidate.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/|live\/))([a-zA-Z0-9_-]{11})/
  );
  if (ytMatch) {
    return `https://www.youtube.com/embed/${ytMatch[1]}?rel=0`;
  }

  if (kind === 'folder') {
    const fid = extractDriveFolderId(urlStr || fileId || '');
    return fid ? `https://drive.google.com/drive/folders/${fid}` : sanitizeSafeHttpsUrl(urlStr);
  }

  const drivePreview = buildSafeDrivePreviewUrl(prevStr || undefined, fileId, urlStr || undefined);
  if (drivePreview) return drivePreview;

  // Fallback for direct Google Docs/Slides/Sheets URLs
  const safePrev = sanitizeSafeHttpsUrl(prevStr);
  if (safePrev) return safePrev;
  return sanitizeSafeHttpsUrl(urlStr);
}

function inferAssetKind(obj: Record<string, unknown>, url: string, name: string): 'video' | 'pdf' | 'folder' {
  const typeHint = String(obj.kind || obj.type || obj.category || '')
    .toLowerCase()
    .trim();
  const mime = String(obj.mimeType || obj.mime || '')
    .toLowerCase()
    .trim();
  const lowerName = name.toLowerCase();
  const lowerUrl = url.toLowerCase();

  if (
    typeHint === 'folder' ||
    typeHint === 'dir' ||
    mime === 'application/vnd.google-apps.folder' ||
    /\/drive\/folders\/|\/folders\//.test(lowerUrl)
  ) {
    return 'folder';
  }
  if (
    typeHint === 'video' ||
    mime.startsWith('video/') ||
    /\.(mp4|mkv|mov|webm|avi|m4v|flv)(\?|$)/i.test(lowerName) ||
    /(youtube\.com|youtu\.be|vimeo\.com)/i.test(lowerUrl)
  ) {
    return 'video';
  }
  return 'pdf';
}

function normalizeAssetEntry(
  raw: unknown,
  idx: number,
  forcedKind?: 'video' | 'pdf' | 'folder'
): XpsDriveAsset | null {
  if (typeof raw === 'string' && raw.trim()) {
    const url = sanitizeSafeHttpsUrl(raw);
    if (!url) return null;
    const kind = forcedKind ?? inferAssetKind({}, url, url);
    const id = extractDriveFolderId(url) || `asset_${idx}`;
    return {
      id,
      name:
        kind === 'video'
          ? `Video bài giảng #${idx + 1}`
          : kind === 'folder'
            ? `Thư mục con #${idx + 1}`
            : `Tài liệu PDF #${idx + 1}`,
      kind,
      mimeType:
        kind === 'video'
          ? 'video/mp4'
          : kind === 'folder'
            ? 'application/vnd.google-apps.folder'
            : 'application/pdf',
      url,
      previewUrl: buildEmbedPreviewUrl(undefined, url, id, kind),
    };
  }

  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const rawId = String(obj.id || obj.fileId || obj.folderId || '').trim();
  const name = String(obj.name || obj.title || obj.label || 'Tài liệu chưa đặt tên').trim();
  const rawUrl = String(obj.url || obj.webViewLink || obj.driveUrl || obj.link || '').trim();
  const kind = forcedKind ?? inferAssetKind(obj, rawUrl, name);

  const safeId = (rawId || extractDriveFolderId(rawUrl) || `xps_asset_${idx}`).replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
  const url =
    kind === 'folder'
      ? sanitizeSafeHttpsUrl(rawUrl) ||
        (safeId ? `https://drive.google.com/drive/folders/${safeId}` : '')
      : sanitizeGoogleDriveUrl(rawUrl || undefined, rawId || undefined) ||
        sanitizeSafeHttpsUrl(rawUrl);

  const previewUrl = buildEmbedPreviewUrl(
    obj.previewUrl || obj.embedUrl,
    url || rawUrl,
    rawId || undefined,
    kind
  );

  if (!url && !previewUrl) return null;

  return {
    id: safeId || `xps_asset_${idx}`,
    name,
    kind,
    mimeType: String(
      obj.mimeType ||
        obj.mime ||
        (kind === 'video'
          ? 'video/mp4'
          : kind === 'folder'
            ? 'application/vnd.google-apps.folder'
            : 'application/pdf')
    ),
    url: url || previewUrl,
    previewUrl: previewUrl || url,
    size: typeof obj.size === 'string' && obj.size.trim() ? obj.size.trim() : undefined,
    updatedAt:
      typeof obj.updatedAt === 'string' && obj.updatedAt.trim()
        ? obj.updatedAt.trim()
        : undefined,
  };
}

export function normalizeXpsCatalogResponse(data: Record<string, unknown>): XpsCourseItem[] {
  const rawList = Array.isArray(data.courses)
    ? data.courses
    : Array.isArray(data.catalog)
      ? data.catalog
      : Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.data)
          ? data.data
          : [];

  const seen = new Set<string>();
  const out: XpsCourseItem[] = [];

  rawList.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const title = String(
      obj.title || obj.name || obj.courseName || obj.tenKhoa || ''
    ).trim();
    const rawSheetUrl = String(
      obj.sheetUrl || obj.spreadsheetUrl || obj.url || obj.link || ''
    ).trim();
    const rawSheetId = String(obj.sheetId || obj.spreadsheetId || '').trim();
    const sheetUrl =
      sanitizeSafeHttpsUrl(rawSheetUrl) ||
      (rawSheetId ? `https://docs.google.com/spreadsheets/d/${rawSheetId}/edit` : '');

    if (!title && !sheetUrl) return;

    const teacher = String(
      obj.teacher || obj.instructor || obj.giaoVien || obj.thayCo || ''
    ).trim();
    const subjectRaw = String(obj.subject || obj.mon || obj.category || '').trim();
    const subject = normalizeXpsSubject(subjectRaw, `${title} ${teacher}`);
    const baseId = String(obj.id || rawSheetId || `xps_course_${idx}`).trim();
    const uniqueId = seen.has(baseId) ? `${baseId}_${idx}` : baseId;
    seen.add(uniqueId);

    out.push({
      id: uniqueId,
      title: title || `Khóa học #${idx + 1}`,
      teacher: teacher || 'Đội ngũ 2K9 XPS',
      subject,
      subjectRaw: subjectRaw || undefined,
      sheetUrl,
      description:
        typeof obj.description === 'string' && obj.description.trim()
          ? obj.description.trim()
          : typeof obj.note === 'string' && obj.note.trim()
            ? obj.note.trim()
            : undefined,
    });
  });

  return out;
}

function normalizeLessonEntry(
  raw: unknown,
  tabName: string,
  fallbackChapter: string,
  idx: number
): XpsLessonItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const title = String(
    obj.title || obj.name || obj.lessonName || obj.baiHoc || ''
  ).trim();
  const driveUrl = String(
    obj.driveUrl || obj.folderUrl || obj.url || obj.link || obj.assetUrl || ''
  ).trim();
  const videoUrl = String(obj.videoUrl || obj.videoLink || '').trim();
  const pdfUrl = String(obj.pdfUrl || obj.docUrl || obj.taiLieuUrl || '').trim();

  if (!title && !driveUrl && !videoUrl && !pdfUrl) return null;

  const chapter = String(
    obj.chapter || obj.topic || obj.section || obj.chuong || fallbackChapter || 'Chuyên đề chính'
  ).trim();

  return {
    id: String(obj.id || `lesson_${tabName}_${idx}`),
    title: title || `Bài học #${idx + 1}`,
    chapter: chapter || 'Chuyên đề chính',
    tabName,
    driveUrl: sanitizeSafeHttpsUrl(driveUrl) || driveUrl,
    videoUrl: sanitizeSafeHttpsUrl(videoUrl) || undefined,
    pdfUrl: sanitizeSafeHttpsUrl(pdfUrl) || undefined,
    note:
      typeof obj.note === 'string' && obj.note.trim()
        ? obj.note.trim()
        : typeof obj.date === 'string' && obj.date.trim()
          ? obj.date.trim()
          : undefined,
  };
}

export function normalizeXpsCourseResponse(
  course: XpsCourseItem,
  data: Record<string, unknown>
): XpsCourseDetail {
  const tabs: XpsCourseTab[] = [];

  const rawTabs = Array.isArray(data.tabs)
    ? data.tabs
    : Array.isArray(data.sheets)
      ? data.sheets
      : Array.isArray(data.sections)
        ? data.sections
        : null;

  if (rawTabs) {
    rawTabs.forEach((rawTab, tIdx) => {
      if (!rawTab || typeof rawTab !== 'object') return;
      const tObj = rawTab as Record<string, unknown>;
      const tabName = String(
        tObj.name || tObj.title || tObj.sheetName || `TAB ${tIdx + 1}`
      ).trim();

      const lessons: XpsLessonItem[] = [];

      if (Array.isArray(tObj.chapters)) {
        tObj.chapters.forEach((ch, cIdx) => {
          if (!ch || typeof ch !== 'object') return;
          const chObj = ch as Record<string, unknown>;
          const chName = String(
            chObj.name || chObj.title || chObj.chapter || `Chương ${cIdx + 1}`
          ).trim();
          const chLessons = Array.isArray(chObj.lessons)
            ? chObj.lessons
            : Array.isArray(chObj.items)
              ? chObj.items
              : [];
          chLessons.forEach((l, lIdx) => {
            const norm = normalizeLessonEntry(l, tabName, chName, cIdx * 100 + lIdx);
            if (norm) lessons.push(norm);
          });
        });
      } else {
        const rawLessons = Array.isArray(tObj.lessons)
          ? tObj.lessons
          : Array.isArray(tObj.items)
            ? tObj.items
            : Array.isArray(tObj.rows)
              ? tObj.rows
              : [];
        rawLessons.forEach((l, lIdx) => {
          const norm = normalizeLessonEntry(l, tabName, 'Chuyên đề chính', lIdx);
          if (norm) lessons.push(norm);
        });
      }

      if (lessons.length > 0 || tabName) {
        tabs.push({ name: tabName, lessons });
      }
    });
  } else {
    // Handle flat array of lessons grouped by tabName / sheetName
    const flatRaw = Array.isArray(data.lessons)
      ? data.lessons
      : Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.data)
          ? data.data
          : [];
    const byTab = new Map<string, XpsLessonItem[]>();
    flatRaw.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return;
      const obj = entry as Record<string, unknown>;
      const tName = String(obj.tab || obj.tabName || obj.sheetName || 'CHƯƠNG TRÌNH').trim();
      const norm = normalizeLessonEntry(obj, tName, 'Chuyên đề chính', idx);
      if (!norm) return;
      const arr = byTab.get(tName) ?? [];
      arr.push(norm);
      byTab.set(tName, arr);
    });
    byTab.forEach((lessons, name) => {
      tabs.push({ name, lessons });
    });
  }

  return {
    courseId: course.id,
    courseTitle: String(data.courseTitle || data.title || course.title),
    tabs,
    fetchedAt: new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

export function normalizeDriveAssetsResponse(
  sourceUrl: string,
  data: Record<string, unknown>
): XpsDriveAssetsBundle {
  const videos: XpsDriveAsset[] = [];
  const pdfs: XpsDriveAsset[] = [];
  const folders: XpsDriveAsset[] = [];
  const seenIds = new Set<string>();

  const pushUnique = (item: XpsDriveAsset | null) => {
    if (!item) return;
    const dedupKey = `${item.kind}::${item.id}::${item.url}`;
    if (seenIds.has(dedupKey)) return;
    seenIds.add(dedupKey);
    if (item.kind === 'video') videos.push(item);
    else if (item.kind === 'folder') folders.push(item);
    else pdfs.push(item);
  };

  if (Array.isArray(data.videos)) {
    data.videos.forEach((v, i) => pushUnique(normalizeAssetEntry(v, i, 'video')));
  }
  if (Array.isArray(data.pdfs)) {
    data.pdfs.forEach((p, i) => pushUnique(normalizeAssetEntry(p, i, 'pdf')));
  }
  if (Array.isArray(data.documents)) {
    data.documents.forEach((p, i) => pushUnique(normalizeAssetEntry(p, i, 'pdf')));
  }
  if (Array.isArray(data.folders)) {
    data.folders.forEach((f, i) => pushUnique(normalizeAssetEntry(f, i, 'folder')));
  }
  if (Array.isArray(data.subfolders)) {
    data.subfolders.forEach((f, i) => pushUnique(normalizeAssetEntry(f, i, 'folder')));
  }

  const genericList = Array.isArray(data.assets)
    ? data.assets
    : Array.isArray(data.files)
      ? data.files
      : Array.isArray(data.items)
        ? data.items
        : Array.isArray(data.data)
          ? data.data
          : [];
  genericList.forEach((item, i) => pushUnique(normalizeAssetEntry(item, i)));

  return {
    sourceUrl,
    folderName:
      typeof data.folderName === 'string' && data.folderName.trim()
        ? data.folderName.trim()
        : typeof data.title === 'string' && data.title.trim()
          ? data.title.trim()
          : undefined,
    videos,
    pdfs,
    folders,
    fetchedAt: new Date().toLocaleTimeString('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

export async function fetchXpsCatalog(
  appsScriptUrl: string,
  masterSheetUrl: string,
  forceRefresh = false
): Promise<{ courses: XpsCourseItem[]; fromCache: boolean; fetchedAt: string }> {
  const cleanSheet = masterSheetUrl.trim();
  if (!cleanSheet) {
    throw new Error('Chưa gắn Link Sheet tổng 2K9 XPS trong ⚙️ Cài đặt.');
  }

  if (!forceRefresh) {
    const cached = getCachedXpsCatalog(cleanSheet);
    if (cached && cached.courses.length > 0) {
      return {
        courses: cached.courses,
        fromCache: true,
        fetchedAt: cached.fetchedAt || '',
      };
    }
  }

  const data = await callB00AppsScript<Record<string, unknown>>(
    appsScriptUrl,
    'getXpsCatalog',
    {
      masterSheetUrl: cleanSheet,
      sheetUrl: cleanSheet,
      spreadsheetUrl: cleanSheet,
      url: cleanSheet,
    }
  );

  const courses = normalizeXpsCatalogResponse(data);
  const fetchedAt = new Date().toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const cache = readXpsCache();
  writeXpsCache({
    ...cache,
    catalogKey: cleanSheet,
    catalog: courses,
    catalogFetchedAt: fetchedAt,
  });

  return { courses, fromCache: false, fetchedAt };
}

export async function fetchXpsCourseDetail(
  appsScriptUrl: string,
  course: XpsCourseItem,
  forceRefresh = false
): Promise<{ detail: XpsCourseDetail; fromCache: boolean }> {
  const cleanSheet = course.sheetUrl.trim();
  if (!cleanSheet) {
    throw new Error(`Khóa "${course.title}" chưa có link Sheet chi tiết.`);
  }

  if (!forceRefresh) {
    const cached = getCachedXpsCourse(cleanSheet);
    if (cached) {
      return { detail: cached, fromCache: true };
    }
  }

  const data = await callB00AppsScript<Record<string, unknown>>(
    appsScriptUrl,
    'getXpsCourse',
    {
      courseId: course.id,
      courseTitle: course.title,
      courseSheetUrl: cleanSheet,
      sheetUrl: cleanSheet,
      spreadsheetUrl: cleanSheet,
      url: cleanSheet,
    }
  );

  const detail = normalizeXpsCourseResponse(course, data);
  const cache = readXpsCache();
  writeXpsCache({
    ...cache,
    courses: {
      ...cache.courses,
      [cleanSheet]: detail,
    },
  });

  return { detail, fromCache: false };
}

export async function fetchXpsDriveAssets(
  appsScriptUrl: string,
  sourceUrl: string,
  meta?: { lessonTitle?: string; videoUrl?: string; pdfUrl?: string },
  forceRefresh = false
): Promise<{ bundle: XpsDriveAssetsBundle; fromCache: boolean }> {
  const cleanUrl = sourceUrl.trim();
  if (!cleanUrl && !meta?.videoUrl && !meta?.pdfUrl) {
    throw new Error('Bài học này chưa có link thư mục hoặc tài liệu Google Drive.');
  }

  const cacheKey = cleanUrl || `${meta?.videoUrl || ''}|${meta?.pdfUrl || ''}`;
  if (!forceRefresh) {
    const cached = getCachedDriveAssets(cacheKey);
    if (cached) {
      return { bundle: cached, fromCache: true };
    }
  }

  // If the lesson only points directly to a file (not a folder) and has no folder URL,
  // still call Apps Script if it looks like a Drive link, otherwise construct bundle directly.
  let bundle: XpsDriveAssetsBundle;
  if (cleanUrl) {
    const folderId = extractDriveFolderId(cleanUrl);
    const data = await callB00AppsScript<Record<string, unknown>>(
      appsScriptUrl,
      'getDriveAssets',
      {
        url: cleanUrl,
        driveUrl: cleanUrl,
        folderUrl: cleanUrl,
        folderId,
        lessonTitle: meta?.lessonTitle || '',
      }
    );
    bundle = normalizeDriveAssetsResponse(cleanUrl, data);
  } else {
    bundle = {
      sourceUrl: cacheKey,
      folderName: meta?.lessonTitle,
      videos: [],
      pdfs: [],
      folders: [],
      fetchedAt: new Date().toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      }),
    };
  }

  // Also merge inline videoUrl / pdfUrl from the course sheet if provided and not already included
  if (meta?.videoUrl) {
    const v = normalizeAssetEntry(
      { name: `${meta.lessonTitle || 'Bài giảng'} (Video)`, url: meta.videoUrl },
      901,
      'video'
    );
    if (v && !bundle.videos.some((item) => item.url === v.url)) {
      bundle.videos.unshift(v);
    }
  }
  if (meta?.pdfUrl) {
    const p = normalizeAssetEntry(
      { name: `${meta.lessonTitle || 'Tài liệu'} (PDF)`, url: meta.pdfUrl },
      902,
      'pdf'
    );
    if (p && !bundle.pdfs.some((item) => item.url === p.url)) {
      bundle.pdfs.unshift(p);
    }
  }

  const cache = readXpsCache();
  writeXpsCache({
    ...cache,
    assets: {
      ...cache.assets,
      [cacheKey]: bundle,
    },
  });

  return { bundle, fromCache: false };
}

export const XPS_APPS_SCRIPT_SNIPPET = `// 3 action chuẩn cho Kho Khóa 2K9 XPS (nhận POST text/plain JSON):
// 1) action === 'getXpsCatalog' -> { masterSheetUrl }
//    Trả về: { status: 'ok', courses: [{ id, title, teacher, subject, sheetUrl }] }
// 2) action === 'getXpsCourse'  -> { courseSheetUrl }
//    Trả về: { status: 'ok', tabs: [{ name: 'STEP 1', lessons: [{ id, title, chapter, driveUrl, videoUrl, pdfUrl }] }] }
// 3) action === 'getDriveAssets' -> { url, folderId }
//    Trả về: { status: 'ok', folderName, videos: [...], pdfs: [...], folders: [...] }`;

// ---------------------------------------------------------------------------
// Stable Unique Keys, Short Teacher Display Names & b00_xps_state_v1 Sync
// ---------------------------------------------------------------------------

export function normalizeXpsKeySegment(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 140);
}

/**
 * Stable unique key for a course derived from its Google Sheet URL (or Drive URL),
 * falling back to course.id so ticks & teacher preferences never break across rescans.
 */
export function getXpsCourseKey(
  course: Pick<XpsCourseItem, 'id' | 'sheetUrl' | 'title'>
): string {
  const url = (course.sheetUrl || '').trim();
  if (url) {
    const sheetMatch = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetMatch) return `sheet:${sheetMatch[1]}`;
    const driveMatch = url.match(/\/(?:folders|d)\/([a-zA-Z0-9_-]+)/);
    if (driveMatch) return `drive:${driveMatch[1]}`;
    return `url:${url.replace(/[#?].*$/, '').toLowerCase()}`;
  }
  return `id:${normalizeXpsKeySegment(course.id || course.title) || 'course'}`;
}

/**
 * Safe unique lesson key: courseKey + tabName + normalizedLessonTitle
 */
export function getXpsLessonKey(
  courseKey: string,
  tabName: string,
  lessonTitle: string
): string {
  const tabSeg = normalizeXpsKeySegment(tabName) || 'tab';
  const titleSeg = normalizeXpsKeySegment(lessonTitle) || 'lesson';
  return `${courseKey}::${tabSeg}::${titleSeg}`;
}

/**
 * Safe unique asset key for Video/PDF inside a lesson
 */
export function getXpsAssetKey(lessonKey: string, asset: Pick<XpsDriveAsset, 'id' | 'url' | 'name'>): string {
  const assetSeg =
    (asset.id && asset.id.replace(/[^a-zA-Z0-9_-]/g, '')) ||
    normalizeXpsKeySegment(asset.url || asset.name) ||
    'asset';
  return `${lessonKey}::asset::${assetSeg}`;
}

/**
 * Extracts a crisp, readable teacher display name (e.g. "Cô Ngọc Huyền", "Thầy Phạm Thắng")
 * from custom aliases first, then from teacher/title strings.
 */
export function extractShortTeacherName(
  course: XpsCourseItem,
  customAliases?: Record<string, string>
): string {
  const cKey = getXpsCourseKey(course);
  const custom = (customAliases?.[cKey] || customAliases?.[course.id] || '').trim();
  if (custom) return custom;

  const teacherClean = (course.teacher || '').trim();
  const titleClean = (course.title || '').trim();
  const isGenericTeacher =
    !teacherClean || /^(đội ngũ|2k9|xps|admin|khác|chưa rõ)/i.test(teacherClean);

  const matchVietnameseTeacher = (src: string): string | null => {
    const m = src.match(
      /(?:Thầy|Cô|Thay|Co|GV\.?)\s+([A-ZÀ-ỸĐ][a-zà-ỹđ]+(?:\s+[A-ZÀ-ỸĐ][a-zà-ỹđ]+){1,3})/u
    );
    if (m) {
      const prefix = /^(cô|co)/i.test(m[0]) ? 'Cô' : 'Thầy';
      return `${prefix} ${m[1].trim()}`;
    }
    const looser = src.match(
      /(?:thầy|cô)\s+([\p{L}]+(?:\s+[\p{L}]+){1,2})/iu
    );
    if (looser) {
      const prefix = /^cô/i.test(looser[0]) ? 'Cô' : 'Thầy';
      const capitalized = looser[1]
        .trim()
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      return `${prefix} ${capitalized}`;
    }
    return null;
  };

  if (!isGenericTeacher) {
    const fromTeacher = matchVietnameseTeacher(teacherClean);
    if (fromTeacher) return fromTeacher;
    if (teacherClean.length <= 28) return teacherClean;
  }

  const fromTitle = matchVietnameseTeacher(titleClean);
  if (fromTitle) return fromTitle;

  // Strip common course boilerplate tags like [2K9], XPS, LIVE, 2025-2026
  const stripped = titleClean
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\b(2k\d|xps|thptqg|vsat|live\s*[a-z]?|step\s*\d|202\d|khóa học|môn|toán|hóa|hoá|sinh)\b/gi, ' ')
    .replace(/[-–—|•·:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (stripped.length >= 3) {
    return stripped.length > 28 ? `${stripped.slice(0, 26).trim()}…` : stripped;
  }
  return titleClean.length > 28 ? `${titleClean.slice(0, 26).trim()}…` : titleClean || 'Khóa 2K9 XPS';
}

export function createEmptyXpsState(): XpsPersistentState {
  return {
    activeCourseBySubject: {},
    customTeacherAliases: {},
    pinnedCourses: [],
    lastPositionByCourse: {},
    completedLessons: {},
    completedAssets: {},
    updatedAt: 0,
  };
}

function normalizeCompletionMap(
  raw: unknown,
  fallbackTimestamp: number
): Record<string, XpsCompletionRecord> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, XpsCompletionRecord> = {};
  Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
    if (!k) return;
    if (typeof v === 'boolean') {
      out[k] = { completed: v, updatedAt: fallbackTimestamp };
    } else if (v && typeof v === 'object') {
      const obj = v as Record<string, unknown>;
      out[k] = {
        completed: Boolean(obj.completed),
        updatedAt: Number.isFinite(Number(obj.updatedAt))
          ? Number(obj.updatedAt)
          : fallbackTimestamp,
      };
    }
  });
  return out;
}

function normalizePositionsMap(
  raw: unknown,
  fallbackTimestamp: number
): Record<string, XpsCoursePosition> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, XpsCoursePosition> = {};
  Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
    if (!k || !v || typeof v !== 'object') return;
    const obj = v as Record<string, unknown>;
    const tabName = String(obj.tabName || '').trim();
    if (!tabName && !obj.lessonKey) return;
    out[k] = {
      tabName,
      lessonKey: typeof obj.lessonKey === 'string' ? obj.lessonKey : undefined,
      lessonTitle: typeof obj.lessonTitle === 'string' ? obj.lessonTitle : undefined,
      updatedAt: Number.isFinite(Number(obj.updatedAt))
        ? Number(obj.updatedAt)
        : fallbackTimestamp,
    };
  });
  return out;
}

function normalizeStringRecord(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  Object.entries(raw as Record<string, unknown>).forEach(([k, v]) => {
    if (k && typeof v === 'string' && v.trim()) {
      out[k] = v.trim();
    }
  });
  return out;
}

export function normalizeXpsPersistentState(raw: unknown): XpsPersistentState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createEmptyXpsState();
  }
  const obj = raw as Record<string, unknown>;
  const updatedAt = Number.isFinite(Number(obj.updatedAt)) ? Number(obj.updatedAt) : 0;
  const pinnedRaw = Array.isArray(obj.pinnedCourses) ? obj.pinnedCourses : [];
  const pinnedCourses = Array.from(
    new Set(pinnedRaw.map((x) => String(x || '').trim()).filter(Boolean))
  );

  return {
    activeCourseBySubject: normalizeStringRecord(obj.activeCourseBySubject),
    customTeacherAliases: normalizeStringRecord(obj.customTeacherAliases),
    pinnedCourses,
    lastPositionByCourse: normalizePositionsMap(obj.lastPositionByCourse, updatedAt),
    completedLessons: normalizeCompletionMap(obj.completedLessons, updatedAt),
    completedAssets: normalizeCompletionMap(obj.completedAssets, updatedAt),
    updatedAt,
  };
}

export function loadXpsPersistentState(): XpsPersistentState {
  try {
    const raw = window.localStorage.getItem(XPS_STATE_STORAGE_KEY);
    if (raw) {
      return normalizeXpsPersistentState(JSON.parse(raw));
    }
  } catch {
    // Fall through to legacy migration
  }

  // Migrate legacy b00_xps_pinned_v1 if present
  const base = createEmptyXpsState();
  try {
    const legacyPins = window.localStorage.getItem('b00_xps_pinned_v1');
    if (legacyPins) {
      const parsed = JSON.parse(legacyPins);
      if (Array.isArray(parsed)) {
        base.pinnedCourses = Array.from(
          new Set(parsed.map((x) => String(x || '').trim()).filter(Boolean))
        );
        base.updatedAt = Date.now();
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return base;
}

export function saveXpsPersistentState(state: XpsPersistentState): void {
  try {
    window.localStorage.setItem(XPS_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Conflict-free Cloud Merge for B00_AppSync:
 * Merges completedLessons, completedAssets, lastPositionByCourse, pinnedCourses,
 * activeCourseBySubject, and customTeacherAliases based on per-item updatedAt timestamps
 * so ticks from iPad and iPhone never overwrite or erase each other.
 */
export function mergeXpsStates(
  local: XpsPersistentState,
  incomingCloud: unknown
): XpsPersistentState {
  const cloud = normalizeXpsPersistentState(incomingCloud);
  if (
    cloud.updatedAt === 0 &&
    cloud.pinnedCourses.length === 0 &&
    Object.keys(cloud.completedLessons).length === 0 &&
    Object.keys(cloud.completedAssets).length === 0 &&
    Object.keys(cloud.activeCourseBySubject).length === 0
  ) {
    return local;
  }

  const mergeCompletionMaps = (
    a: Record<string, XpsCompletionRecord>,
    b: Record<string, XpsCompletionRecord>
  ): Record<string, XpsCompletionRecord> => {
    const merged: Record<string, XpsCompletionRecord> = { ...a };
    Object.entries(b).forEach(([key, recB]) => {
      const recA = merged[key];
      if (!recA) {
        merged[key] = recB;
      } else if (recB.updatedAt > recA.updatedAt) {
        merged[key] = recB;
      } else if (recB.updatedAt === recA.updatedAt) {
        // Tie-breaker: preserve completed=true so no tick is ever silently lost
        merged[key] = {
          completed: recA.completed || recB.completed,
          updatedAt: Math.max(recA.updatedAt, recB.updatedAt),
        };
      }
    });
    return merged;
  };

  const mergedPositions: Record<string, XpsCoursePosition> = {
    ...local.lastPositionByCourse,
  };
  Object.entries(cloud.lastPositionByCourse).forEach(([cKey, posB]) => {
    const posA = mergedPositions[cKey];
    if (!posA || posB.updatedAt >= posA.updatedAt) {
      mergedPositions[cKey] = posB;
    }
  });

  const cloudIsNewer = cloud.updatedAt >= local.updatedAt;
  const mergedActiveCourseBySubject = cloudIsNewer
    ? { ...local.activeCourseBySubject, ...cloud.activeCourseBySubject }
    : { ...cloud.activeCourseBySubject, ...local.activeCourseBySubject };

  const mergedAliases = cloudIsNewer
    ? { ...local.customTeacherAliases, ...cloud.customTeacherAliases }
    : { ...cloud.customTeacherAliases, ...local.customTeacherAliases };

  const mergedPinned = Array.from(
    new Set([...local.pinnedCourses, ...cloud.pinnedCourses])
  );

  return {
    activeCourseBySubject: mergedActiveCourseBySubject,
    customTeacherAliases: mergedAliases,
    pinnedCourses: mergedPinned,
    lastPositionByCourse: mergedPositions,
    completedLessons: mergeCompletionMaps(
      local.completedLessons,
      cloud.completedLessons
    ),
    completedAssets: mergeCompletionMaps(local.completedAssets, cloud.completedAssets),
    updatedAt: Math.max(local.updatedAt, cloud.updatedAt, Date.now()),
  };
}

export function isXpsLessonCompleted(
  state: XpsPersistentState,
  lessonKey: string
): boolean {
  return Boolean(state.completedLessons[lessonKey]?.completed);
}

export function isXpsAssetCompleted(
  state: XpsPersistentState,
  assetKey: string
): boolean {
  return Boolean(state.completedAssets[assetKey]?.completed);
}

export function countCompletedXpsLessons(state: XpsPersistentState): number {
  return Object.values(state.completedLessons).filter((rec) => rec?.completed).length;
}

