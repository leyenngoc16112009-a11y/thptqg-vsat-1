import React, { useEffect, useState } from 'react';
import {
  X,
  CloudUpload,
  CloudDownload,
  Copy,
  Download,
  Upload,
  Sun,
  Moon,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Link2,
  ClipboardPaste,
} from 'lucide-react';
import type { PersistentConfig } from '../types/b00';
import type { AppModuleId } from './HubDashboardWorkspace';
import { isValidAppsScriptUrl } from '../utils/appsScript';
import {
  buildConfigShareUrl,
  driveFoldersToMultilineText,
  encodeConfigPackage,
  normalizeDriveFoldersInput,
} from '../utils/persistentConfig';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  config: PersistentConfig;
  theme: 'dark' | 'light';
  pwaUpdating?: boolean;
  onToggleTheme: () => void;
  onUpdateConfig: (next: PersistentConfig) => void;
  onImportConfigPackage: (raw: string) => void;
  onForcePwaUpdate: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onNotify: (msg: string) => void;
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

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  config,
  theme,
  pwaUpdating = false,
  onToggleTheme,
  onUpdateConfig,
  onImportConfigPackage,
  onForcePwaUpdate,
  onExportBackup,
  onImportBackup,
  onNotify,
}) => {
  const [vsatDate, setVsatDate] = useState(config.vsatDate || '2026-05-17');
  const [thptDate, setThptDate] = useState(config.thptDate || '2026-06-25');
  const [dailyGoal, setDailyGoal] = useState(String(config.dailyGoal || 20));
  const [youtubeApiKey, setYoutubeApiKey] = useState(config.youtubeApiKey || '');
  const [ytTestBusy, setYtTestBusy] = useState(false);
  const [ytTestStatus, setYtTestStatus] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [appsScriptUrl, setAppsScriptUrl] = useState(config.appsScriptUrl || '');
  const [xpsMasterSheetUrl, setXpsMasterSheetUrl] = useState(
    config.xpsMasterSheetUrl || ''
  );
  const [driveFoldersText, setDriveFoldersText] = useState(() =>
    driveFoldersToMultilineText(config.driveFolders || [])
  );
  const [pkgInput, setPkgInput] = useState('');

  useEffect(() => {
    if (!open) return;
    setVsatDate(config.vsatDate || '2026-05-17');
    setThptDate(config.thptDate || '2026-06-25');
    setDailyGoal(String(config.dailyGoal || 20));
    setYoutubeApiKey(config.youtubeApiKey || '');
    setYtTestStatus(null);
    setAppsScriptUrl(config.appsScriptUrl || '');
    setXpsMasterSheetUrl(config.xpsMasterSheetUrl || '');
    setDriveFoldersText(driveFoldersToMultilineText(config.driveFolders || []));
  }, [open, config]);

  if (!open) return null;

  const buildDraftConfig = (): PersistentConfig | null => {
    const cleanedUrl = appsScriptUrl.trim();
    if (cleanedUrl && !isValidAppsScriptUrl(cleanedUrl)) {
      onNotify('URL Apps Script phải bắt đầu bằng https://script.google.com/...');
      return null;
    }
    const parsedGoal = Math.min(200, Math.max(1, parseInt(dailyGoal, 10) || 20));
    const parsedFolders = normalizeDriveFoldersInput(driveFoldersText);
    return {
      ...config,
      youtubeApiKey: youtubeApiKey.trim().slice(0, 120),
      vsatDate,
      thptDate,
      dailyGoal: parsedGoal,
      appsScriptUrl: cleanedUrl,
      xpsMasterSheetUrl: xpsMasterSheetUrl.trim().slice(0, 400),
      driveFolders: parsedFolders,
    };
  };

  const handleTestYoutubeKey = async () => {
    setYtTestBusy(true);
    setYtTestStatus(null);
    try {
      const res = await fetch('/api/youtube/test-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ youtubeApiKey: youtubeApiKey.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (res.ok && data.ok) {
        setYtTestStatus({
          ok: true,
          message: data.message || 'YouTube Data API v3 Key hợp lệ!',
        });
        onNotify('✅ YouTube Data API v3 Key hoạt động tốt!');
      } else {
        setYtTestStatus({
          ok: false,
          message: data.error || 'Key không hợp lệ hoặc đã hết quota.',
        });
      }
    } catch {
      setYtTestStatus({
        ok: false,
        message: 'Không thể kết nối máy chủ kiểm tra YouTube Key.',
      });
    } finally {
      setYtTestBusy(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const draft = buildDraftConfig();
    if (!draft) return;
    onUpdateConfig(draft);
    onNotify('Đã lưu cấu hình vĩnh viễn vào b00_persistent_config_v1.');
    onClose();
  };

  const handleCopyConfigPackage = async () => {
    const draft = buildDraftConfig();
    if (!draft) return;
    onUpdateConfig(draft);
    const pkg = encodeConfigPackage(draft);
    await copyTextSafe(pkg);
    onNotify('Đã sao chép Gói Cấu Hình (B00_CFG::...) vào clipboard.');
  };

  const handleCopyShareUrl = async () => {
    const draft = buildDraftConfig();
    if (!draft) return;
    onUpdateConfig(draft);
    const url = buildConfigShareUrl(draft);
    await copyTextSafe(url);
    onNotify('Đã sao chép Link Nạp Cấu Hình 1 Chạm (?cfg=...) vào clipboard.');
  };

  const handleImportPackageClick = async () => {
    let raw = pkgInput.trim();
    if (!raw && navigator.clipboard?.readText) {
      try {
        raw = (await navigator.clipboard.readText()).trim();
      } catch {
        // Clipboard permission unavailable
      }
    }
    if (!raw) {
      onNotify('Hãy dán chuỗi B00_CFG::... hoặc link ?cfg=... vào ô trước khi nạp.');
      return;
    }
    onImportConfigPackage(raw);
    setPkgInput('');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2430]/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Cài đặt và cấu hình B00 Arena"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pwaUpdating) onClose();
      }}
    >
      <div className="nb-card bg-[#FCF9F2] dark:bg-[#212731] max-w-xl w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b-2 border-[#1B2430] dark:border-[#3E4A5E] bg-[#F3EEE2] dark:bg-[#1C222B] flex items-center justify-between gap-2">
          <h2 className="font-display font-extrabold text-base">
            ⚙️ Cài đặt &amp; Key (<mark className="mark-yellow">b00_persistent_config_v1</mark>)
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={pwaUpdating}
            aria-label="Đóng cài đặt"
            className="nb-btn nb-btn-soft p-2 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* 1. Exam Dates & Daily Goal */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#171B22] border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-3">
            <div className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
              1. Mốc thi &amp; Mục tiêu hằng ngày
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-[#596473] dark:text-[#A8B2C1] mb-1">
                  Ngày thi VSAT
                </label>
                <input
                  type="date"
                  value={vsatDate}
                  onChange={(e) => setVsatDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#596473] dark:text-[#A8B2C1] mb-1">
                  Ngày thi THPTQG
                </label>
                <input
                  type="date"
                  value={thptDate}
                  onChange={(e) => setThptDate(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#596473] dark:text-[#A8B2C1] mb-1">
                  Mục tiêu câu/ngày
                </label>
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={dailyGoal}
                  onChange={(e) => setDailyGoal(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
                />
              </div>
            </div>
          </div>

          {/* 2. Gemini AI Server Managed Status + Apps Script URL + Drive Folders */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#171B22] border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-3">
            <div className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
              2. Kết nối Gemini AI, Google Apps Script &amp; Thư mục Drive
            </div>

            <div className="p-3 rounded-xl bg-[#B8F0A8]/35 dark:bg-[#2F6F4E]/25 border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#2F6F4E] dark:text-[#6EE7A8] shrink-0 mt-0.5" />
              <div className="text-[#1B2430] dark:text-[#F1EFE9] leading-relaxed space-y-1">
                <div>
                  <strong>Gemini AI đã được tối ưu tự động phía máy chủ:</strong> tác vụ nhanh dùng <code className="font-mono">gemini-3.5-flash-lite</code> (800–1500 tokens), đọc PDF/Ảnh dùng <code className="font-mono">gemini-3.8-flash</code> tự lùi model khi gặp 404/503 và cache 0ms (<code className="font-mono">b00_ai_cache_v1</code>).
                </div>
                <div className="text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                  Hỗ trợ xoay vòng nhiều API Key chống lỗi 429 an toàn qua bảng <strong>Settings &gt; Secrets</strong> (<code className="font-mono">GEMINI_API_KEY</code> / <code className="font-mono">GEMINI_API_KEYS</code> cách nhau bằng dấu phẩy hoặc xuống dòng).
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] text-[#1B2430] dark:text-[#F1EFE9] font-bold">
                YouTube Data API v3 Key (Tìm video trực quan 3D/Thí nghiệm &amp; lấy mô tả cho AI tóm tắt):
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  value={youtubeApiKey}
                  onChange={(e) => {
                    setYoutubeApiKey(e.target.value);
                    setYtTestStatus(null);
                  }}
                  placeholder="AIzaSy... (Lưu chung vào b00_persistent_config_v1 & gói B00_CFG::)"
                  className="flex-1 px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
                />
                <button
                  type="button"
                  disabled={ytTestBusy}
                  onClick={() => void handleTestYoutubeKey()}
                  className="nb-btn nb-btn-yellow px-3 py-2 shrink-0 disabled:opacity-60"
                >
                  {ytTestBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1B2430]" />
                  ) : null}
                  <span>🧪 Kiểm tra Key</span>
                </button>
              </div>
              {ytTestStatus && (
                <div
                  className={`text-[11px] font-bold px-3 py-2 rounded-xl border-2 ${
                    ytTestStatus.ok
                      ? 'bg-[#DCFCE7] dark:bg-emerald-950/40 border-[#16A34A] text-[#166534] dark:text-emerald-300'
                      : 'nb-trap-box text-[#9F1239] dark:text-rose-300'
                  }`}
                >
                  {ytTestStatus.ok ? '✅ ' : '⚠️ '}
                  {ytTestStatus.message}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-[#1B2430] dark:text-[#F1EFE9] mb-1 font-bold">
                Google Apps Script Web App URL (/exec) cho B00_AppSync, Error_Log, Drive &amp; 2K9 XPS:
              </label>
              <input
                type="url"
                value={appsScriptUrl}
                onChange={(e) => setAppsScriptUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="w-full px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#1B2430] dark:text-[#F1EFE9] mb-1 font-bold">
                🎓 Link Sheet tổng 2K9 XPS (<code className="font-mono font-normal">xpsMasterSheetUrl</code>):
              </label>
              <input
                type="url"
                value={xpsMasterSheetUrl}
                onChange={(e) => setXpsMasterSheetUrl(e.target.value)}
                placeholder="https://docs.google.com/spreadsheets/d/.../edit"
                className="w-full px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
              />
            </div>

            <div>
              <label className="block text-[11px] text-[#1B2430] dark:text-[#F1EFE9] mb-1 font-bold">
                Danh sách Link / ID Thư mục Google Drive (mỗi dòng 1 thư mục, lưu chung trong b00_persistent_config_v1):
              </label>
              <textarea
                rows={3}
                value={driveFoldersText}
                onChange={(e) => setDriveFoldersText(e.target.value)}
                placeholder={'https://drive.google.com/drive/folders/1AbC...\n1XyZ...'}
                className="w-full px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-[11px] leading-relaxed resize-y"
              />
            </div>
          </div>

          {/* 3. Gói Cấu Hình 1 Chạm (B00_CFG:: & ?cfg=...) */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#171B22] border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-3">
            <div className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
              3. 📦 Gói Cấu Hình 1 Chạm (Chuyển nhanh giữa PC / iPad / iPhone)
            </div>
            <p className="text-[11px] text-[#596473] dark:text-[#A8B2C1] leading-relaxed">
              Đóng gói toàn bộ <code className="font-mono">b00_persistent_config_v1</code> (YouTube Data API v3 Key, Apps Script URL, Link Sheet tổng 2K9 XPS, danh sách thư mục Drive, tài khoản đồng bộ &amp; mốc thi) thành mã <code className="font-mono">B00_CFG::...</code> hoặc link tự nhận diện <code className="font-mono">?cfg=...</code> trên chính domain hiện tại.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyConfigPackage}
                className="nb-btn nb-btn-primary px-3 py-2"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>📋 Sao chép Gói Cấu Hình</span>
              </button>
              <button
                type="button"
                onClick={handleCopyShareUrl}
                className="nb-btn nb-btn-soft px-3 py-2"
              >
                <Link2 className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
                <span>🔗 Copy Link ?cfg=...</span>
              </button>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={pkgInput}
                onChange={(e) => setPkgInput(e.target.value)}
                placeholder="Dán chuỗi B00_CFG::... hoặc link ?cfg=... (để trống sẽ tự đọc clipboard)"
                className="flex-1 px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={handleImportPackageClick}
                className="nb-btn nb-btn-yellow px-3.5 py-2 shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>📥 Nạp Gói Cấu Hình 1 Chạm</span>
              </button>
            </div>
          </div>

          {/* 4. Theme & JSON Backup */}
          <div className="p-4 rounded-2xl bg-white dark:bg-[#171B22] border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-3">
            <div className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
              4. Giao diện &amp; Sao lưu dữ liệu (.JSON)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleTheme}
                className="nb-btn nb-btn-soft px-3 py-2"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="w-3.5 h-3.5 text-[#E5C54A]" />
                    <span>Chuyển Chế độ Sáng (Ivory)</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5 text-[#2F6F4E]" />
                    <span>Chuyển Chế độ Tối (Night)</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onExportBackup}
                className="nb-btn nb-btn-soft px-3 py-2"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải Backup (.JSON)</span>
              </button>

              <label className="nb-btn nb-btn-soft px-3 py-2 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Khôi phục JSON</span>
                <input
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onImportBackup(f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          {/* 5. Cập nhật phiên bản mới (Xóa cache PWA an toàn, bảo toàn 100% localStorage) */}
          <div className="p-4 rounded-2xl border-2 border-dashed border-[#D97706] bg-[#FEF3C7]/60 dark:bg-amber-950/25 space-y-2.5">
            <div className="font-extrabold text-[#B45309] dark:text-[#FDE46B]">
              5. Cập nhật ứng dụng PWA (Không mất dữ liệu)
            </div>
            <p className="text-[11px] text-[#1B2430] dark:text-[#F1EFE9] leading-relaxed">
              Tự động đồng bộ nền lên Apps Script (tối đa 2 giây nếu đã cấu hình), xóa bộ nhớ đệm Cache/Service Worker cũ và tải lại bản mới nhất mà <strong>giữ nguyên 100% localStorage &amp; b00_persistent_config_v1</strong>.
            </p>
            <button
              type="button"
              disabled={pwaUpdating}
              onClick={() => void onForcePwaUpdate()}
              className="nb-btn nb-btn-yellow w-full px-4 py-2.5 disabled:opacity-60"
            >
              {pwaUpdating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <RefreshCw className="w-4 h-4" />
              )}
              <span>
                {pwaUpdating
                  ? 'Đang đồng bộ nền & xóa cache PWA...'
                  : '🔄 Cập nhật phiên bản mới (Xóa cache PWA)'}
              </span>
            </button>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={pwaUpdating}
              className="nb-btn nb-btn-soft px-4 py-2 disabled:opacity-50"
            >
              Đóng
            </button>
            <button
              type="submit"
              disabled={pwaUpdating}
              className="nb-btn nb-btn-primary px-5 py-2 disabled:opacity-50"
            >
              Lưu cấu hình
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface CloudSyncModalProps {
  open: boolean;
  onClose: () => void;
  config: PersistentConfig;
  syncBusy: boolean;
  onUpdateConfig: (next: PersistentConfig) => void;
  onSyncPush: () => Promise<void>;
  onSyncPull: () => Promise<void>;
  onCopyInstantCode: () => void;
  onApplyInstantCode: (code: string) => void;
  onNotify: (msg: string) => void;
}

export const CloudSyncModal: React.FC<CloudSyncModalProps> = ({
  open,
  onClose,
  config,
  syncBusy,
  onUpdateConfig,
  onSyncPush,
  onSyncPull,
  onCopyInstantCode,
  onApplyInstantCode,
  onNotify,
}) => {
  const [user, setUser] = useState(config.syncUser || '');
  const [pin, setPin] = useState(config.syncPin || '');
  const [instantCode, setInstantCode] = useState('');

  useEffect(() => {
    if (!open) return;
    setUser(config.syncUser || '');
    setPin(config.syncPin || '');
  }, [open, config]);

  if (!open) return null;

  const handleSaveAccount = (e: React.FormEvent) => {
    e.preventDefault();
    const u = user.trim().toLowerCase();
    const p = pin.trim();
    if (!u || p.length < 4) {
      onNotify('Nhập tên tài khoản và mã PIN từ 4–8 ký tự nhé.');
      return;
    }
    onUpdateConfig({ ...config, syncUser: u, syncPin: p });
    onNotify(`Đã lưu thông tin đồng bộ @${u} cho B00_AppSync.`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1B2430]/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Đồng bộ xuyên thiết bị B00_AppSync"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="nb-card bg-[#FCF9F2] dark:bg-[#212731] max-w-lg w-full max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b-2 border-[#1B2430] dark:border-[#3E4A5E] bg-[#F3EEE2] dark:bg-[#1C222B] flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display font-extrabold text-base">
              ☁️ Đồng bộ (<mark className="mark-yellow">B00_AppSync</mark>)
            </h2>
            <p className="text-[11px] text-[#596473] dark:text-[#A8B2C1]">
              Đồng bộ xuyên thiết bị qua Google Sheet B00_AppSync hoặc Mã Đồng Bộ Nhanh
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng đồng bộ"
            className="nb-btn nb-btn-soft p-2"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          <div className="p-3.5 rounded-2xl bg-[#B8F0A8]/35 dark:bg-[#2F6F4E]/25 border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-1">
            <div className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8] flex justify-between">
              <span>
                {config.appsScriptUrl
                  ? 'Đã gắn Apps Script URL'
                  : 'Chưa gắn Apps Script URL (vào ⚙️ Cài đặt & Key)'}
              </span>
              {config.lastSyncAt && (
                <span className="font-mono text-[11px]">{config.lastSyncAt}</span>
              )}
            </div>
            <div className="text-[11px] text-[#596473] dark:text-[#A8B2C1]">
              Khóa đồng bộ: <span className="font-mono font-bold">B00_AppSync</span> · Hỗ trợ Push/Pull thư mục Drive, công thức ghim, thẻ Anki và Error_Log.
            </div>
          </div>

          <form
            onSubmit={handleSaveAccount}
            className="p-4 rounded-2xl bg-white dark:bg-[#171B22] border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-3"
          >
            <div className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
              1. Tài khoản CloudSync (B00_AppSync)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="Tài khoản (vd: ngoc-b00)"
                className="sm:col-span-2 px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-semibold"
              />
              <input
                type="password"
                maxLength={8}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                placeholder="PIN 4–8 số"
                className="px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="nb-btn nb-btn-primary px-3.5 py-2"
              >
                Lưu tài khoản
              </button>
              <button
                type="button"
                disabled={syncBusy}
                onClick={onSyncPush}
                className="nb-btn nb-btn-soft px-3 py-2 disabled:opacity-50"
              >
                {syncBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
                )}
                <span>Push Cloud</span>
              </button>
              <button
                type="button"
                disabled={syncBusy}
                onClick={onSyncPull}
                className="nb-btn nb-btn-soft px-3 py-2 disabled:opacity-50"
              >
                <CloudDownload className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
                <span>Pull Cloud</span>
              </button>
            </div>
          </form>

          <div className="p-4 rounded-2xl bg-white dark:bg-[#171B22] border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-2.5">
            <div className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
              2. Mã Đồng Bộ Nhanh (Không cần Server)
            </div>
            <button
              type="button"
              onClick={onCopyInstantCode}
              className="nb-btn nb-btn-soft px-3.5 py-2"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Mã Đồng Bộ (B00SYNC_...)</span>
            </button>
            <div className="flex gap-2">
              <input
                type="text"
                value={instantCode}
                onChange={(e) => setInstantCode(e.target.value)}
                placeholder="Dán mã B00SYNC_... từ thiết bị khác"
                className="flex-1 px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  onApplyInstantCode(instantCode);
                  setInstantCode('');
                }}
                className="nb-btn nb-btn-primary px-3.5 py-2 shrink-0"
              >
                Nạp mã
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface MobileNavGroup {
  title: string;
  items: { id: AppModuleId; label: string; shortLabel: string; badge?: string }[];
}

interface MobileFullMenuProps {
  open: boolean;
  onClose: () => void;
  activeTab: AppModuleId;
  items: { id: AppModuleId; label: string; shortLabel: string; badge?: string }[];
  groups?: MobileNavGroup[];
  onSelect: (id: AppModuleId) => void;
  onOpenSync?: () => void;
  onOpenSettings?: () => void;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
}

export const MobileFullMenuDrawer: React.FC<MobileFullMenuProps> = ({
  open,
  onClose,
  activeTab,
  items,
  groups,
  onSelect,
  onOpenSync,
  onOpenSettings,
  theme,
  onToggleTheme,
}) => {
  if (!open) return null;

  const sections: MobileNavGroup[] =
    groups && groups.length > 0 ? groups : [{ title: 'TẤT CẢ CHỨC NĂNG', items }];

  return (
    <div
      className="md:hidden fixed inset-0 z-50 flex items-end bg-[#1B2430]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Menu đầy đủ tất cả module B00 Arena"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[#FCF9F2] dark:bg-[#212731] border-t-2 border-[#1B2430] dark:border-[#3E4A5E] rounded-t-3xl w-full max-h-[85vh] flex flex-col shadow-2xl">
        <div className="w-12 h-1.5 rounded-full bg-[#1B2430]/30 dark:bg-[#3E4A5E] mx-auto mt-2.5" />
        <div className="px-5 py-3 border-b-2 border-[#1B2430] dark:border-[#3E4A5E] flex items-center justify-between">
          <h2 className="font-display font-extrabold text-sm">
            ☰ Menu đầy đủ <mark className="mark-yellow">B00 Arena</mark>
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="nb-btn nb-btn-soft min-w-[42px] min-h-[42px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 pb-8">
          {sections.map((section) => (
            <div key={section.title} className="space-y-2">
              <div className="nb-eyebrow px-1">{section.title}</div>
              <div className="grid grid-cols-1 gap-2">
                {section.items.map((item) => {
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        onClose();
                      }}
                      className={`w-full min-h-[46px] text-left px-4 py-3 rounded-xl border-2 text-xs font-extrabold flex items-center justify-between transition-all cursor-pointer ${
                        active
                          ? 'bg-[#FDE46B] text-[#1B2430] border-[#1B2430] shadow-[3px_3px_0_#1B2430]'
                          : 'bg-white dark:bg-[#171B22] border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430] text-[#1B2430] dark:text-[#F1EFE9]'
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.badge && (
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            active ? 'text-[#1B2430]' : 'text-[#2F6F4E] dark:text-[#6EE7A8]'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}

          {(onOpenSync || onOpenSettings || onToggleTheme) && (
            <div className="pt-3 border-t-2 border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E] grid grid-cols-1 sm:grid-cols-3 gap-2">
              {onOpenSync && (
                <button
                  type="button"
                  onClick={onOpenSync}
                  className="nb-btn nb-btn-soft min-h-[44px] px-3.5 py-2.5 text-xs"
                >
                  ☁️ Quản lý B00_AppSync
                </button>
              )}
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="nb-btn nb-btn-soft min-h-[44px] px-3.5 py-2.5 text-xs"
                >
                  ⚙️ Cài đặt &amp; Key
                </button>
              )}
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="nb-btn nb-btn-soft min-h-[44px] px-3.5 py-2.5 text-xs"
                >
                  {theme === 'dark' ? '☀️ Chế độ Sáng' : '🌙 Chế độ Tối'}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
