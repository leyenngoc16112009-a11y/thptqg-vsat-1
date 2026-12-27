import type {
  B00Subject,
  CalendarEventItem,
  DriveFileItem,
  ErrorLogEntry,
  PersistentConfig,
} from '../types/b00';
import { buildExamJsonExtractPrompt } from './aiCache';

export const PERSISTENT_CONFIG_KEY = 'b00_persistent_config_v1';
export const CLOUD_SYNC_KEY = 'B00_AppSync';

export function extractDriveFolderId(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (folderMatch) return folderMatch[1];
  const idParam = trimmed.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idParam) return idParam[1];
  if (/^[a-zA-Z0-9_-]{10,}$/.test(trimmed)) return trimmed;
  return trimmed;
}

export function isValidAppsScriptUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

export function sanitizeGoogleDriveUrl(rawUrl: string | undefined, fileId?: string): string {
  const safeId = (fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl.trim());
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'drive.google.com' ||
          parsed.hostname === 'docs.google.com')
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall through to ID-based URL
    }
  }
  return safeId ? `https://drive.google.com/file/d/${safeId}/view` : '';
}

export function buildSafeDrivePreviewUrl(rawPreviewUrl: string | undefined, fileId?: string, rawUrl?: string): string {
  const safeId = (fileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
  if (rawPreviewUrl) {
    try {
      const parsed = new URL(rawPreviewUrl.trim());
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'drive.google.com' ||
          parsed.hostname === 'docs.google.com')
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall through
    }
  }
  if (safeId) {
    return `https://drive.google.com/file/d/${safeId}/preview`;
  }
  if (rawUrl) {
    const match = rawUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (match) {
      return `https://drive.google.com/file/d/${match[1]}/preview`;
    }
  }
  return '';
}

export function inferSubjectFromText(text: string): B00Subject | 'Khác' {
  const norm = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (/\b(toan|math|oxyz|tich phan|dao ham|bayes|hinh hoc|giai tich)\b/.test(norm)) {
    return 'Toán học';
  }
  if (/\b(hoa|chem|este|ester|peptit|pin dien|dien phan|chuan do|huu co|vo co)\b/.test(norm)) {
    return 'Hóa học';
  }
  if (/\b(sinh|bio|adn|dna|operon|pha he|hoan vi|hardy|nephron|synapse|di truyen)\b/.test(norm)) {
    return 'Sinh học';
  }
  return 'Khác';
}

export async function callB00AppsScript<T = Record<string, unknown>>(
  appsScriptUrl: string,
  action: string,
  extraPayload: Record<string, unknown> = {}
): Promise<T> {
  const cleanUrl = appsScriptUrl.trim();
  if (!cleanUrl) {
    throw new Error('Chưa cấu hình Google Apps Script Web App URL (/exec).');
  }
  if (!isValidAppsScriptUrl(cleanUrl)) {
    throw new Error('URL Apps Script phải bắt đầu bằng https://script.google.com/...');
  }

  const res = await fetch(cleanUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action,
      syncKey: CLOUD_SYNC_KEY,
      appKey: CLOUD_SYNC_KEY,
      ...extraPayload,
    }),
  });

  if (!res.ok) {
    throw new Error(`Apps Script trả về mã lỗi HTTP ${res.status}`);
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new Error('Không đọc được JSON từ Apps Script. Kiểm tra quyền truy cập "Anyone" khi Deploy.');
  }

  if (data && data.status === 'error') {
    throw new Error(String(data.message || 'Apps Script báo lỗi xử lý.'));
  }

  return data as T;
}

export function normalizeDriveFilesResponse(rawFiles: unknown[]): DriveFileItem[] {
  return rawFiles
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item, idx) => {
      const id = String(item.id || `drive_${idx}`).replace(/[^a-zA-Z0-9_-]/g, '');
      const name = String(item.name || 'Tài liệu chưa đặt tên');
      const folder = String(item.folder || item.folderName || 'Google Drive');
      const mimeType = String(item.mimeType || 'application/pdf');
      const url = sanitizeGoogleDriveUrl(
        typeof item.url === 'string' ? item.url : undefined,
        id
      );
      const previewUrl = buildSafeDrivePreviewUrl(
        typeof item.previewUrl === 'string' ? item.previewUrl : undefined,
        id,
        url
      );
      const inferred = inferSubjectFromText(`${folder} ${name}`);
      return {
        id: id || `drive_${idx}`,
        name,
        mimeType,
        url,
        previewUrl,
        folder,
        subject: inferred,
        size: typeof item.size === 'string' ? item.size : undefined,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : undefined,
      };
    });
}

export async function pushErrorLogToAppsScript(
  config: PersistentConfig,
  entry: ErrorLogEntry
): Promise<boolean> {
  if (!config.appsScriptUrl || !isValidAppsScriptUrl(config.appsScriptUrl)) {
    return false;
  }
  try {
    await callB00AppsScript(config.appsScriptUrl, 'logError', {
      sheetName: 'Error_Log',
      rows: [
        {
          date: entry.date,
          source: entry.source,
          subject: entry.subject,
          topic: entry.topic,
          errorType: entry.errorType,
          rootCause: entry.rootCause,
          confidence: entry.confidence,
          action: entry.action,
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export function sanitizeCalendarEventUrl(rawUrl: unknown): string | undefined {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return undefined;
}

export function normalizeUpcomingCalendarEvents(rawEvents: unknown[]): CalendarEventItem[] {
  const nowMs = Date.now();
  const todayStartMs = new Date(
    new Date().getFullYear(),
    new Date().getMonth(),
    new Date().getDate()
  ).getTime();

  const items: (CalendarEventItem & { _sortMs: number })[] = [];
  const seenIds = new Set<string>();

  rawEvents.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const obj = entry as Record<string, unknown>;
    const title = String(obj.title || obj.summary || obj.name || '').trim();
    const rawStart = String(obj.start || obj.startTime || obj.date || '').trim();
    const rawEnd = String(obj.end || obj.endTime || '').trim();
    if (!title || !rawStart) return;

    const startMs = Date.parse(rawStart);
    const endMs = rawEnd ? Date.parse(rawEnd) : NaN;
    if (Number.isNaN(startMs)) return;

    const isAllDay = Boolean(obj.allDay) || /^\d{4}-\d{2}-\d{2}$/.test(rawStart);
    const effectiveEndMs = !Number.isNaN(endMs)
      ? endMs
      : isAllDay
        ? startMs + 86400000 - 1
        : startMs;

    // Strictly upcoming events ONLY (exclude past events)
    if (isAllDay ? effectiveEndMs < todayStartMs : effectiveEndMs < nowMs) {
      return;
    }

    // Recurring Google Calendar events share the same iCalUID (...@google.com),
    // so append startMs + counter to guarantee unique React keys per occurrence.
    const rawBaseId = String(obj.id || `cal_${idx}`).trim();
    let uniqueId = `${rawBaseId}__${startMs}`;
    let dupCounter = 1;
    while (seenIds.has(uniqueId)) {
      dupCounter += 1;
      uniqueId = `${rawBaseId}__${startMs}__${dupCounter}`;
    }
    seenIds.add(uniqueId);

    items.push({
      id: uniqueId,
      title,
      start: rawStart,
      end: rawEnd || undefined,
      allDay: isAllDay,
      location: typeof obj.location === 'string' && obj.location.trim() ? obj.location.trim() : undefined,
      description:
        typeof obj.description === 'string' && obj.description.trim()
          ? obj.description.trim().slice(0, 260)
          : undefined,
      url: sanitizeCalendarEventUrl(obj.url || obj.htmlLink),
      _sortMs: startMs,
    });
  });

  items.sort((a, b) => a._sortMs - b._sortMs);
  return items.slice(0, 20).map(({ _sortMs: _ignored, ...rest }) => rest);
}

export async function fetchCalendarEventsFromAppsScript(
  appsScriptUrl: string,
  daysAhead = 30
): Promise<CalendarEventItem[]> {
  const data = await callB00AppsScript<{
    events?: unknown[];
    items?: unknown[];
    data?: unknown[];
  }>(appsScriptUrl, 'getCalendarEvents', {
    daysAhead,
    onlyUpcoming: true,
    nowIso: new Date().toISOString(),
  });
  const rawList = Array.isArray(data.events)
    ? data.events
    : Array.isArray(data.items)
      ? data.items
      : Array.isArray(data.data)
        ? data.data
        : [];
  return normalizeUpcomingCalendarEvents(rawList);
}

export function buildGeminiProExtractPrompt(file: DriveFileItem): string {
  return buildExamJsonExtractPrompt(
    `${file.name} (Thư mục: ${file.folder})`,
    file.subject
  );
}

export const APPS_SCRIPT_SNIPPET = `// Hỗ trợ 6 action chuẩn: saveSyncData, getSyncData, logError, listDriveFiles, getCalendarEvents, getDriveFileBase64
function listDriveFilesByFolders_(folderIds) {
  var ids = Array.isArray(folderIds) ? folderIds : [];
  var out = [];
  ids.forEach(function(raw) {
    var s = String(raw || '').trim();
    if (!s) return;
    var m = s.match(/folders\\/([a-zA-Z0-9_-]+)/);
    var fid = m ? m[1] : s;
    try {
      var folder = DriveApp.getFolderById(fid);
      var it = folder.getFiles();
      var count = 0;
      while (it.hasNext() && count < 60) {
        var f = it.next();
        out.push({
          id: f.getId(),
          name: f.getName(),
          mimeType: f.getMimeType(),
          url: f.getUrl(),
          previewUrl: 'https://drive.google.com/file/d/' + f.getId() + '/preview',
          folder: folder.getName()
        });
        count++;
      }
    } catch (e) {}
  });
  return out;
}

function getDriveFileBase64_(fileId) {
  var f = DriveApp.getFileById(String(fileId || '').trim());
  var mime = f.getMimeType();
  if (mime.indexOf('video/') === 0) {
    return { fallbackOpen: true, reason: 'Tệp là Video, hãy xem trực tiếp trên trình phát Video hoặc Drive gốc.' };
  }
  if (f.getSize() > 15 * 1024 * 1024) {
    return { fallbackOpen: true, reason: 'Tệp lớn hơn 15 MB — tải về máy rồi bấm "Nạp bản PDF từ máy" để đọc mượt trên iPad.' };
  }
  var blob = mime === 'application/pdf' ? f.getBlob() : f.getAs('application/pdf');
  return { ok: true, mimeType: 'application/pdf', base64: Utilities.base64Encode(blob.getBytes()) };
}

function getUpcomingCalendarEvents_(daysAhead) {
  var now = new Date();
  var end = new Date(now.getTime() + (Number(daysAhead) || 30) * 86400000);
  var events = CalendarApp.getDefaultCalendar().getEvents(now, end);
  return events.map(function(ev) {
    return {
      id: ev.getId(),
      title: ev.getTitle(),
      start: ev.getStartTime().toISOString(),
      end: ev.getEndTime().toISOString(),
      allDay: ev.isAllDayEvent(),
      location: ev.getLocation() || ''
    };
  });
}`;
