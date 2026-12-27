import type { DriveFolderConfig, PersistentConfig } from '../types/b00';
import {
  PERSISTENT_CONFIG_KEY,
  extractDriveFolderId,
  isValidAppsScriptUrl,
} from './appsScript';

export { PERSISTENT_CONFIG_KEY };
export const CONFIG_PKG_PREFIX = 'B00_CFG::';

export function getAppBaseUrl(): string {
  return window.location.origin + window.location.pathname;
}

function utf8ToBase64(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

function base64ToUtf8(b64: string): string {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function normalizeDriveFoldersInput(raw: unknown): DriveFolderConfig[] {
  const items: DriveFolderConfig[] = [];
  const seen = new Set<string>();

  const pushEntry = (
    rawInput: string,
    label?: string,
    subjectHint?: DriveFolderConfig['subjectHint'],
    existingId?: string
  ) => {
    const folderId = extractDriveFolderId(rawInput);
    if (!folderId || seen.has(folderId)) return;
    seen.add(folderId);
    items.push({
      id: existingId || `fld_${folderId.slice(0, 10)}`,
      rawInput: rawInput.trim(),
      folderId,
      label: (label || '').trim() || `Thư mục ${folderId.slice(0, 8)}`,
      subjectHint: subjectHint || 'Tất cả',
    });
  };

  if (typeof raw === 'string') {
    raw
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((line) => pushEntry(line));
  } else if (Array.isArray(raw)) {
    raw.forEach((entry) => {
      if (typeof entry === 'string') {
        pushEntry(entry);
      } else if (entry && typeof entry === 'object') {
        const obj = entry as Partial<DriveFolderConfig>;
        const src = String(obj.rawInput || obj.folderId || '').trim();
        if (src) {
          pushEntry(src, obj.label, obj.subjectHint, obj.id);
        }
      }
    });
  }

  return items;
}

export function driveFoldersToMultilineText(folders: DriveFolderConfig[]): string {
  return folders.map((f) => f.rawInput || f.folderId).join('\n');
}

function isValidIsoDate(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

export function loadPersistentConfigWithMigration(): PersistentConfig {
  let saved: Record<string, unknown> = {};
  try {
    const raw = window.localStorage.getItem(PERSISTENT_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        saved = parsed as Record<string, unknown>;
      }
    }
  } catch {
    saved = {};
  }

  const readLegacyString = (keys: string[]): string => {
    for (const k of keys) {
      try {
        const v = window.localStorage.getItem(k);
        if (v && v.trim()) return v.trim();
      } catch {
        // Ignore storage read errors
      }
    }
    return '';
  };

  const legacyAppsScript = readLegacyString([
    'b00_apps_script_url',
    'b00_sheets_url',
    'appsScriptUrl',
  ]);
  const legacySyncUser = readLegacyString(['b00_sync_user', 'syncUser']);
  const legacySyncPin = readLegacyString(['b00_sync_pin', 'syncPin']);
  const legacyDriveRaw = readLegacyString(['b00_drive_folders', 'driveFolders']);
  const legacyYoutubeKey = readLegacyString([
    'b00_youtube_api_key',
    'youtubeApiKey',
    'ytApiKey',
  ]);
  const legacyXpsSheetUrl = readLegacyString([
    'b00_xps_master_sheet_url',
    'xpsMasterSheetUrl',
  ]);

  let legacyDriveParsed: unknown = legacyDriveRaw;
  if (legacyDriveRaw.startsWith('[')) {
    try {
      legacyDriveParsed = JSON.parse(legacyDriveRaw);
    } catch {
      legacyDriveParsed = legacyDriveRaw;
    }
  }

  const rawUrl = String(
    saved.appsScriptUrl || saved.sheetsUrl || legacyAppsScript || ''
  ).trim();
  const safeAppsScriptUrl =
    rawUrl && isValidAppsScriptUrl(rawUrl) ? rawUrl : '';

  const mergedFolders = normalizeDriveFoldersInput(
    Array.isArray(saved.driveFolders) && saved.driveFolders.length > 0
      ? saved.driveFolders
      : legacyDriveParsed
  );

  const dailyGoalNum = Number(saved.dailyGoal);
  const safeYoutubeKey = String(saved.youtubeApiKey || legacyYoutubeKey || '')
    .trim()
    .slice(0, 120);
  const safeXpsMasterSheetUrl = String(
    saved.xpsMasterSheetUrl || legacyXpsSheetUrl || ''
  )
    .trim()
    .slice(0, 400);
  const config: PersistentConfig = {
    youtubeApiKey: safeYoutubeKey,
    appsScriptUrl: safeAppsScriptUrl,
    xpsMasterSheetUrl: safeXpsMasterSheetUrl,
    syncUser: String(saved.syncUser || legacySyncUser || '').trim().toLowerCase(),
    syncPin: String(saved.syncPin || legacySyncPin || '').trim().slice(0, 8),
    driveFolders: mergedFolders,
    vsatDate: isValidIsoDate(saved.vsatDate) ? saved.vsatDate.trim() : '2026-05-17',
    thptDate: isValidIsoDate(saved.thptDate) ? saved.thptDate.trim() : '2026-06-25',
    dailyGoal:
      Number.isFinite(dailyGoalNum) && dailyGoalNum >= 1 && dailyGoalNum <= 200
        ? Math.round(dailyGoalNum)
        : 20,
    lastSyncAt: typeof saved.lastSyncAt === 'string' ? saved.lastSyncAt : undefined,
  };

  try {
    window.localStorage.setItem(PERSISTENT_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage write errors
  }

  return config;
}

export function encodeConfigPackage(config: PersistentConfig): string {
  const payload = {
    v: 1,
    youtubeApiKey: (config.youtubeApiKey || '').trim(),
    appsScriptUrl: config.appsScriptUrl || '',
    xpsMasterSheetUrl: (config.xpsMasterSheetUrl || '').trim(),
    syncUser: config.syncUser || '',
    syncPin: config.syncPin || '',
    driveFolders: config.driveFolders || [],
    vsatDate: config.vsatDate || '2026-05-17',
    thptDate: config.thptDate || '2026-06-25',
    dailyGoal: config.dailyGoal || 20,
  };
  return CONFIG_PKG_PREFIX + utf8ToBase64(JSON.stringify(payload));
}

export function buildConfigShareUrl(config: PersistentConfig): string {
  const pkg = encodeConfigPackage(config);
  return `${getAppBaseUrl()}?cfg=${encodeURIComponent(pkg)}`;
}

export function decodeConfigPackage(rawInput: string): Partial<PersistentConfig> {
  let token = rawInput.trim();
  if (!token) {
    throw new Error('Chuỗi Gói Cấu Hình đang trống.');
  }

  // Extract ?cfg=... if user pasted a full URL
  if (/^https?:\/\//i.test(token) || token.includes('?cfg=') || token.includes('&cfg=')) {
    try {
      const parsedUrl = new URL(
        token.startsWith('http') ? token : `https://example.invalid/${token}`
      );
      const fromQuery = parsedUrl.searchParams.get('cfg');
      if (fromQuery) {
        token = fromQuery.trim();
      }
    } catch {
      const m = token.match(/[?&]cfg=([^&#]+)/);
      if (m) token = decodeURIComponent(m[1]).trim();
    }
  }

  if (token.startsWith(CONFIG_PKG_PREFIX)) {
    token = token.slice(CONFIG_PKG_PREFIX.length).trim();
  } else {
    throw new Error('Gói Cấu Hình phải bắt đầu bằng B00_CFG:: hoặc link ?cfg=...');
  }

  let parsed: Record<string, unknown>;
  try {
    const jsonStr = base64ToUtf8(token);
    const obj = JSON.parse(jsonStr);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
      throw new Error('Dữ liệu gói không hợp lệ.');
    }
    parsed = obj as Record<string, unknown>;
  } catch {
    throw new Error('Không giải mã được Gói Cấu Hình B00_CFG:: (sai định dạng Base64/JSON).');
  }

  const patch: Partial<PersistentConfig> = {};

  if (typeof parsed.appsScriptUrl === 'string' || typeof parsed.sheetsUrl === 'string') {
    const candidate = String(parsed.appsScriptUrl || parsed.sheetsUrl || '').trim();
    if (!candidate) {
      patch.appsScriptUrl = '';
    } else if (isValidAppsScriptUrl(candidate)) {
      patch.appsScriptUrl = candidate;
    } else {
      throw new Error('appsScriptUrl trong Gói Cấu Hình không thuộc https://script.google.com/...');
    }
  }

  if (typeof parsed.youtubeApiKey === 'string') {
    patch.youtubeApiKey = parsed.youtubeApiKey.trim().slice(0, 120);
  }
  if (typeof parsed.xpsMasterSheetUrl === 'string') {
    patch.xpsMasterSheetUrl = parsed.xpsMasterSheetUrl.trim().slice(0, 400);
  }
  if (typeof parsed.syncUser === 'string') {
    patch.syncUser = parsed.syncUser.trim().toLowerCase().slice(0, 60);
  }
  if (typeof parsed.syncPin === 'string') {
    patch.syncPin = parsed.syncPin.trim().slice(0, 8);
  }
  if (parsed.driveFolders !== undefined) {
    patch.driveFolders = normalizeDriveFoldersInput(parsed.driveFolders);
  }
  if (isValidIsoDate(parsed.vsatDate)) {
    patch.vsatDate = parsed.vsatDate.trim();
  }
  if (isValidIsoDate(parsed.thptDate)) {
    patch.thptDate = parsed.thptDate.trim();
  }
  if (parsed.dailyGoal !== undefined) {
    const n = Number(parsed.dailyGoal);
    if (Number.isFinite(n) && n >= 1 && n <= 200) {
      patch.dailyGoal = Math.round(n);
    }
  }

  return patch;
}

export async function performPwaSafeUpdate(
  backgroundSync?: () => Promise<void>
): Promise<void> {
  // 1. Optional background sync to Apps Script capped strictly at 2000ms timeout
  if (backgroundSync) {
    try {
      await Promise.race([
        backgroundSync(),
        new Promise<void>((resolve) => window.setTimeout(resolve, 2000)),
      ]);
    } catch {
      // Never block PWA update on network timeout/error
    }
  }

  // 2. Clear Cache Storage (NEVER touch localStorage!)
  if ('caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
    } catch {
      // Ignore cache API errors
    }
  }

  // 3. Unregister all Service Workers
  if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((reg) => reg.unregister()));
    } catch {
      // Ignore SW errors
    }
  }

  // 4. Hard reload using dynamic origin + pathname + cache-busting timestamp
  window.location.replace(`${getAppBaseUrl()}?v=${Date.now()}`);
}
