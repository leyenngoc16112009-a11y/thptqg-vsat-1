import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Sparkles,
  AlertTriangle,
  RefreshCw,
  Loader2,
  MapPin,
  ExternalLink,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { MathText } from './MathText';
import {
  B00MascotSvg,
  DottedStepConnector,
  SubjectHeroIllustration,
} from './NotebookArt';
import type {
  B00Subject,
  BrainWarmupQuestion,
  CalendarEventItem,
  ErrorLogEntry,
  FormulaFilter,
  PdfPersistentState,
  PdfReadingRecord,
  PersistentConfig,
} from '../types/b00';
import {
  fetchCalendarEventsFromAppsScript,
  isValidAppsScriptUrl,
  normalizeUpcomingCalendarEvents,
} from '../utils/appsScript';
import { formatPdfProgressBadge } from '../utils/pdfStorage';

export type AppModuleId =
  | 'home'
  | 'micro'
  | 'xps'
  | 'arena'
  | 'retest'
  | 'feynman'
  | 'hacks'
  | 'cases'
  | 'drive'
  | 'formulas'
  | 'simlab'
  | 'anki';

interface HubDashboardWorkspaceProps {
  config: PersistentConfig;
  xp: number;
  todayCount: number;
  errorLogs: ErrorLogEntry[];
  retestCount: number;
  ankiCount: number;
  driveFilesCount: number;
  pinnedCount: number;
  xpsCompletedCount: number;
  microCompletedCount: number;
  microTotalCount: number;
  pdfState: PdfPersistentState;
  onResumePdf: (record: PdfReadingRecord) => void;
  onNavigate: (tab: AppModuleId) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onOpenSettings: () => void;
  onOpenSync: () => void;
  onAwardXp: (amount: number, reason: string) => void;
  onNotify: (msg: string) => void;
}

const CALENDAR_CACHE_KEY = 'b00_calendar_events_v1';
const WARMUP_SUBJECTS: B00Subject[] = ['Toán học', 'Hóa học', 'Sinh học'];

const HERO_TOPIC_BY_SUBJECT: Record<
  B00Subject,
  {
    cardClass: string;
    labelColor: string;
    pillActiveBg: string;
    eyebrow: string;
    title: string;
    summary: string;
    targetTab: AppModuleId;
    ctaLabel: string;
  }
> = {
  'Hóa học': {
    cardClass: 'nb-card-chem',
    labelColor: 'text-[#8A4B2A] dark:text-[#FFD5B8]',
    pillActiveBg: 'bg-[#FFD5B8] text-[#1B2430]',
    eyebrow: 'HÓA HỌC 12 • ~10 PHÚT • THPTQG',
    title: 'Pin điện hóa Daniell & Điện phân Faraday',
    summary:
      'Phân biệt cực Anode/Cathode giữa Pin và Bình điện phân, tính nhanh khối lượng m = AIt/nF.',
    targetTab: 'arena',
    ctaLabel: 'Tiếp tục chuyên đề →',
  },
  'Toán học': {
    cardClass: 'nb-card-math',
    labelColor: 'text-[#335C81] dark:text-[#BDDDFB]',
    pillActiveBg: 'bg-[#BDDDFB] text-[#1B2430]',
    eyebrow: 'TOÁN HỌC 12 • ~12 PHÚT • THPTQG × VSAT',
    title: 'Tích phân ứng dụng & Xác suất Bayes',
    summary:
      'Rèn tốc độ bấm diện tích hình phẳng, thể tích khối tròn xoay và công thức xác suất toàn phần.',
    targetTab: 'arena',
    ctaLabel: 'Tiếp tục chuyên đề →',
  },
  'Sinh học': {
    cardClass: 'nb-card-bio',
    labelColor: 'text-[#3F6A44] dark:text-[#B8F0A8]',
    pillActiveBg: 'bg-[#B8F0A8] text-[#1B2430]',
    eyebrow: 'SINH HỌC 12 • ~10 PHÚT • THPTQG × VSAT',
    title: 'Điều hòa Operon Lac & Hoán vị gen',
    summary:
      'Bắt gọn bẫy đề thi cơ chế điều hòa biểu hiện gen, tính nhanh tần số giao tử và cân bằng quần thể.',
    targetTab: 'arena',
    ctaLabel: 'Tiếp tục chuyên đề →',
  },
};

const STARTER_WARMUP_BY_SUBJECT: Record<B00Subject, BrainWarmupQuestion[]> = {
  'Toán học': [
    {
      id: 'wu_m1',
      subject: 'Toán học',
      question:
        'Hàm số y = (ax + b)/(cx + d) (ad − bc ≠ 0) luôn đơn điệu trên từng khoảng xác định khi nào?',
      options: [
        'Luôn đơn điệu với mọi ad − bc ≠ 0',
        'Chỉ khi a > 0 và c > 0',
        'Chỉ khi ad − bc > 0',
        'Không bao giờ đơn điệu vì có tiệm cận đứng',
      ],
      correctIndex: 0,
      explain: "Đạo hàm y' = (ad − bc)/(cx + d)² luôn cùng dấu với (ad − bc) ≠ 0 trên mỗi khoảng.",
      trap: 'Cấm kết luận đồng biến trên ℝ hoặc dùng dấu hợp ∪ giữa 2 khoảng!',
    },
    {
      id: 'wu_m2',
      subject: 'Toán học',
      question:
        'Trong Oxyz, khoảng cách từ điểm M(1; 2; 2) tới mặt phẳng (P): 2x − 2y + z + 3 = 0 bằng:',
      options: ['1', '3', '1/3', '5/3'],
      correctIndex: 0,
      explain: 'd(M,(P)) = |2·1 − 2·2 + 2 + 3| / √(2² + (−2)² + 1²) = 3 / 3 = 1.',
      trap: 'Quên lấy trị tuyệt đối ở tử số hoặc quên bình phương hệ số âm (−2)² = 4.',
    },
    {
      id: 'wu_m3',
      subject: 'Toán học',
      question: 'Nếu P(A) = 0,4 và P(B|A) = 0,5 thì xác suất giao P(A ∩ B) bằng:',
      options: ['0,20', '0,90', '0,80', '0,10'],
      correctIndex: 0,
      explain: 'Công thức nhân xác suất: P(A ∩ B) = P(A) · P(B|A) = 0,4 · 0,5 = 0,20.',
      trap: 'Nhầm P(B|A) với P(A|B) rồi lấy 0,4 / 0,5.',
    },
  ],
  'Hóa học': [
    {
      id: 'wu_h1',
      subject: 'Hóa học',
      question:
        'Trong pin điện hóa Daniell Zn–Cu chuẩn (E°Zn²⁺/Zn = −0,76V; E°Cu²⁺/Cu = +0,34V), cực âm (Anode) xảy ra quá trình nào?',
      options: [
        'Zn → Zn²⁺ + 2e (Oxi hóa)',
        'Cu²⁺ + 2e → Cu (Khử)',
        'Cu → Cu²⁺ + 2e (Oxi hóa)',
        'Zn²⁺ + 2e → Zn (Khử)',
      ],
      correctIndex: 0,
      explain: 'Pin điện hóa: Anode là cực âm (kim loại mạnh hơn Zn bị oxi hóa mất e).',
      trap: 'Đảo dấu điện cực với bình điện phân (ở bình điện phân Anode lại là cực dương!).',
    },
    {
      id: 'wu_h2',
      subject: 'Hóa học',
      question:
        'Thủy phân hoàn toàn 1 mol phenyl axetat (CH₃COOC₆H₅) cần tối đa bao nhiêu mol NaOH?',
      options: ['2 mol', '1 mol', '3 mol', '0,5 mol'],
      correctIndex: 0,
      explain: 'CH₃COOC₆H₅ + 2NaOH → CH₃COONa + C₆H₅ONa + H₂O (tạo 2 muối + nước, KHÔNG tạo ancol).',
      trap: 'Nhầm este của phenol chỉ tốn 1 NaOH như este ancol thông thường.',
    },
    {
      id: 'wu_h3',
      subject: 'Hóa học',
      question: 'Trong công thức điện phân Faraday m = (A·I·t)/(n·F), đơn vị bắt buộc của thời gian t là:',
      options: ['Giây (s)', 'Phút (min)', 'Giờ (h)', 'Mili-giây (ms)'],
      correctIndex: 0,
      explain: 'F = 96500 C/mol = A·s/mol nên t bắt buộc đổi sang giây (s).',
      trap: 'Đề hay cho t theo phút (vd: 16 phút 5 giây = 965 s) để gài bẫy quên đổi đơn vị.',
    },
  ],
  'Sinh học': [
    {
      id: 'wu_s1',
      subject: 'Sinh học',
      question:
        'Trong cơ chế điều hòa Operon Lac ở E. coli, khi môi trường CÓ lactose, phân tử lactose bám vào đâu?',
      options: [
        'Protein ức chế làm bất hoạt nó',
        'Vùng vận hành O để mở khóa',
        'Vùng khởi động P để gọi RNA polymerase',
        'Gen điều hòa lacI để ngừng phiên mã',
      ],
      correctIndex: 0,
      explain: 'Allolactose liên kết với protein ức chế → biến đổi cấu hình → không bám được vào vùng O.',
      trap: 'Rất nhiều thí sinh nhầm lactose bám trực tiếp vào vùng vận hành O!',
    },
    {
      id: 'wu_s2',
      subject: 'Sinh học',
      question:
        'Quần thể giao phối ngẫu nhiên cân bằng Hardy–Weinberg có tỷ lệ kiểu hình lặn (aa) = 0,04. Tần số alen trội A bằng:',
      options: ['0,8', '0,2', '0,96', '0,32'],
      correctIndex: 0,
      explain: 'q² = 0,04 ⇒ q(a) = √0,04 = 0,2 ⇒ p(A) = 1 − 0,2 = 0,8.',
      trap: 'Quên khai căn q² mà lấy thẳng 1 − 0,04 = 0,96.',
    },
    {
      id: 'wu_s3',
      subject: 'Sinh học',
      question: 'Cơ thể có kiểu gen AB/ab với tần số hoán vị gen f = 20% tạo giao tử Ab chiếm tỷ lệ:',
      options: ['10%', '20%', '40%', '30%'],
      correctIndex: 0,
      explain: 'Ab là giao tử hoán vị nên tỷ lệ = f/2 = 20%/2 = 10% (mỗi loại giao tử liên kết AB = ab = 40%).',
      trap: 'Nhầm f = 20% là tỷ lệ của RIÊNG 1 loại giao tử hoán vị thay vì tổng cả 2 loại (Ab + aB).',
    },
  ],
};

function getDaysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.ceil((target.getTime() - today.getTime()) / 86400000));
}

function formatCalendarEventDate(ev: CalendarEventItem): string {
  const startDate = new Date(ev.start);
  if (Number.isNaN(startDate.getTime())) return ev.start;
  const dayStr = startDate.toLocaleDateString('vi-VN', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
  if (ev.allDay) return `${dayStr} · Cả ngày`;
  const startTime = startDate.toLocaleTimeString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
  });
  if (ev.end) {
    const endDate = new Date(ev.end);
    if (!Number.isNaN(endDate.getTime())) {
      const endTime = endDate.toLocaleTimeString('vi-VN', {
        hour: '2-digit',
        minute: '2-digit',
      });
      return `${dayStr} · ${startTime}–${endTime}`;
    }
  }
  return `${dayStr} · ${startTime}`;
}

export const HubDashboardWorkspace: React.FC<HubDashboardWorkspaceProps> = ({
  config,
  xp,
  todayCount,
  errorLogs,
  retestCount,
  ankiCount,
  driveFilesCount,
  pinnedCount,
  xpsCompletedCount,
  microCompletedCount,
  microTotalCount,
  pdfState,
  onResumePdf,
  onNavigate,
  onOpenFormulaForSubject,
  onOpenSettings,
  onOpenSync,
  onAwardXp,
  onNotify,
}) => {
  const dailyGoal = config.dailyGoal && config.dailyGoal > 0 ? config.dailyGoal : 20;
  const progressPct = Math.min(100, Math.round((todayCount / dailyGoal) * 100));
  const totalLessonsCompleted = xpsCompletedCount + microCompletedCount;
  const microPct =
    microTotalCount > 0 ? Math.round((microCompletedCount / microTotalCount) * 100) : 0;
  const recentPdfRecords = Object.values(pdfState.records)
    .sort((a, b) => (b.lastReadAt || 0) - (a.lastReadAt || 0))
    .slice(0, 5);
  const vsatDays = getDaysUntil(config.vsatDate || '2026-05-17');
  const thptDays = getDaysUntil(config.thptDate || '2026-06-25');
  const openErrors = errorLogs.filter((e) => !e.resolved);

  // Step 1 Hero Subject Switcher
  const [heroSubject, setHeroSubject] = useState<B00Subject>('Hóa học');
  const activeHero = HERO_TOPIC_BY_SUBJECT[heroSubject];

  // Google Calendar Upcoming Events ONLY (no fake schedule generation)
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>(() => {
    try {
      const raw = window.localStorage.getItem(CALENDAR_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? normalizeUpcomingCalendarEvents(parsed) : [];
    } catch {
      return [];
    }
  });
  const [calLoading, setCalLoading] = useState(false);
  const [calError, setCalError] = useState<string | null>(null);
  const [calLoadedOnce, setCalLoadedOnce] = useState(false);

  const loadUpcomingCalendarEvents = useCallback(
    async (silent = false) => {
      if (!config.appsScriptUrl || !isValidAppsScriptUrl(config.appsScriptUrl)) {
        setCalendarEvents([]);
        setCalError(null);
        setCalLoadedOnce(true);
        return;
      }
      setCalLoading(true);
      setCalError(null);
      try {
        const upcoming = await fetchCalendarEventsFromAppsScript(config.appsScriptUrl, 30);
        setCalendarEvents(upcoming);
        setCalLoadedOnce(true);
        try {
          window.localStorage.setItem(CALENDAR_CACHE_KEY, JSON.stringify(upcoming));
        } catch {
          // Ignore storage quota errors
        }
        if (!silent) {
          onNotify(
            upcoming.length > 0
              ? `📅 Đã tải ${upcoming.length} sự kiện sắp tới từ Google Calendar.`
              : '📅 Không có sự kiện sắp tới nào trên Google Calendar.'
          );
        }
      } catch (err: unknown) {
        const msg =
          err instanceof Error ? err.message : 'Không tải được lịch Google Calendar.';
        setCalError(msg);
        setCalLoadedOnce(true);
        if (!silent) onNotify(msg);
      } finally {
        setCalLoading(false);
      }
    },
    [config.appsScriptUrl, onNotify]
  );

  useEffect(() => {
    if (config.appsScriptUrl && isValidAppsScriptUrl(config.appsScriptUrl)) {
      void loadUpcomingCalendarEvents(true);
    }
  }, [config.appsScriptUrl, loadUpcomingCalendarEvents]);

  // ⚡ Brain Warmup (3 rapid reflex questions with Event Delegation for iPad + PC)
  const [warmupSubject, setWarmupSubject] = useState<B00Subject>('Hóa học');
  const [warmupItems, setWarmupItems] = useState<BrainWarmupQuestion[]>(
    () => STARTER_WARMUP_BY_SUBJECT['Hóa học']
  );
  const [warmupAnswers, setWarmupAnswers] = useState<Record<number, number>>({});
  const [warmupLoading, setWarmupLoading] = useState(false);
  const [warmupRewarded, setWarmupRewarded] = useState(false);

  const generateAiWarmup = useCallback(
    async (subj: B00Subject) => {
      if (warmupLoading) return;
      setWarmupLoading(true);
      setWarmupAnswers({});
      setWarmupRewarded(false);
      try {
        const res = await fetch('/api/brain-warmup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ subject: subj }),
        });
        const data = (await res.json()) as {
          items?: BrainWarmupQuestion[];
          error?: string;
        };
        if (!res.ok || !Array.isArray(data.items) || data.items.length === 0) {
          throw new Error(data.error || 'Chưa tạo được 3 câu phản xạ AI.');
        }
        setWarmupItems(data.items);
        onNotify(`⚡ Đã tạo 3 câu phản xạ ${subj} mới tinh!`);
      } catch (err: unknown) {
        onNotify(err instanceof Error ? err.message : 'Lỗi kết nối AI Khởi Động Não.');
      } finally {
        setWarmupLoading(false);
      }
    },
    [warmupLoading, onNotify]
  );

  // Single Event Delegation handler for responsive iPad Safari & PC clicks
  const handleWarmupDelegatedClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement | null)?.closest<HTMLElement>(
      '[data-warmup-action]'
    );
    if (!target) return;
    const action = target.dataset.warmupAction;

    if (action === 'subject') {
      const subj = target.dataset.subject as B00Subject | undefined;
      if (!subj || !WARMUP_SUBJECTS.includes(subj)) return;
      setWarmupSubject(subj);
      setWarmupItems(STARTER_WARMUP_BY_SUBJECT[subj]);
      setWarmupAnswers({});
      setWarmupRewarded(false);
      return;
    }

    if (action === 'generate') {
      void generateAiWarmup(warmupSubject);
      return;
    }

    if (action === 'reset') {
      setWarmupAnswers({});
      setWarmupRewarded(false);
      return;
    }

    if (action === 'answer') {
      const qIdx = Number(target.dataset.qidx);
      const optIdx = Number(target.dataset.optidx);
      if (!Number.isInteger(qIdx) || !Number.isInteger(optIdx)) return;
      if (warmupAnswers[qIdx] !== undefined) return;
      const next = { ...warmupAnswers, [qIdx]: optIdx };
      setWarmupAnswers(next);

      if (Object.keys(next).length === warmupItems.length && !warmupRewarded) {
        const correctCount = warmupItems.filter(
          (item, i) => next[i] === item.correctIndex
        ).length;
        setWarmupRewarded(true);
        onAwardXp(
          10 + correctCount * 5,
          `Khởi Động Não ${warmupSubject} (${correctCount}/${warmupItems.length})`
        );
      }
    }
  };

  const answeredCount = Object.keys(warmupAnswers).length;
  const correctWarmupCount = warmupItems.filter(
    (item, idx) => warmupAnswers[idx] === item.correctIndex
  ).length;

  const moduleCards: {
    id: AppModuleId;
    title: string;
    desc: string;
    metric: string;
    shadowTone: string;
  }[] = [
    {
      id: 'micro',
      title: '🎬 Học Vi Mô qua Video',
      desc: 'Video 16:9 / Reels 9:16 + Note 5 tầng Cloze Blur',
      metric: `${microCompletedCount}/${microTotalCount} bài xong (${microPct}%)`,
      shadowTone: 'nb-card-bio',
    },
    {
      id: 'arena',
      title: '⚔️ Đấu Trường B00',
      desc: '4 dạng đề chuẩn THPTQG 2025+ & VSAT',
      metric: 'Luyện tập / Thi thử',
      shadowTone: 'nb-card-chem',
    },
    {
      id: 'cases',
      title: '🕵️ Phá Án B00',
      desc: 'Ca bệnh, chuỗi phản ứng & bài toán thực tế',
      metric: 'Split-Pane 2 cột',
      shadowTone: 'nb-card-chem',
    },
    {
      id: 'feynman',
      title: '🐣 Feynman & Hỏi Đáp',
      desc: 'AI đặt câu hỏi xoáy bản chất & lưu Anki',
      metric: '4 chế độ tương tác',
      shadowTone: 'nb-card-math',
    },
    {
      id: 'retest',
      title: '🔥 Trả Thù Lỗi Cũ',
      desc: 'Lộ trình 1–3–7 ngày & Sheet Error_Log',
      metric: `${retestCount} đến hạn · ${openErrors.length} lỗi`,
      shadowTone: 'nb-card-chem',
    },
    {
      id: 'formulas',
      title: '📐 Bảng Công Thức',
      desc: 'Tra cứu 0ms kèm hộp ⚠️ Bẫy đề thi KaTeX',
      metric: `${pinnedCount} đã ghim`,
      shadowTone: 'nb-card-math',
    },
    {
      id: 'xps',
      title: '🎓 Kho Khóa 2K9 XPS',
      desc: 'Sheet tổng → Khóa → Video giảng & PDF trực tiếp',
      metric:
        xpsCompletedCount > 0
          ? `✅ ${xpsCompletedCount} bài đã xong`
          : config.xpsMasterSheetUrl
            ? 'Đã gắn Sheet tổng'
            : 'Gắn link trong ⚙️',
      shadowTone: 'nb-card-chem',
    },
    {
      id: 'drive',
      title: '📂 Thư Viện Drive',
      desc: 'Quét thư mục, đọc PDF & copy Prompt bóc đề',
      metric: `${driveFilesCount} tài liệu`,
      shadowTone: 'nb-card-bio',
    },
    {
      id: 'hacks',
      title: '🧠 Hack Nhớ B00',
      desc: 'Quy tắc nhớ thần tốc Toán – Hóa – Sinh',
      metric: 'Ghim & lưu Anki',
      shadowTone: 'nb-card-math',
    },
    {
      id: 'simlab',
      title: '🔬 Phòng Mô Phỏng',
      desc: '7 thí nghiệm tương tác Pin, Chuẩn độ, Operon',
      metric: 'Play / Pause / Step',
      shadowTone: 'nb-card-bio',
    },
    {
      id: 'anki',
      title: '🗂️ Bộ Thẻ Anki',
      desc: 'Ôn thẻ lật mặt & xuất .tsv 3 cột',
      metric: `${ankiCount} thẻ đã lưu`,
      shadowTone: 'nb-card-math',
    },
  ];

  return (
    <div className="max-w-[920px] mx-auto space-y-2 pb-4">
      {/* HERO GREETING */}
      <section className="pt-1 pb-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="nb-eyebrow text-[#2F6F4E] dark:text-[#B8F0A8]">
            SỔ TAY ÔN THI KHỐI B00 • TOÁN – HÓA – SINH 12
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-mono font-bold text-[#4A5568] dark:text-[#AEB7C4]">
            <button
              type="button"
              onClick={onOpenSettings}
              className="hover:text-[#2F6F4E] dark:hover:text-[#B8F0A8] cursor-pointer"
              title="Bấm để chỉnh ngày thi"
            >
              VSAT {vsatDays !== null ? `${vsatDays}d` : '—'} · THPT{' '}
              {thptDays !== null ? `${thptDays}d` : '—'}
            </button>
            <span aria-hidden="true">•</span>
            <span>
              {todayCount}/{dailyGoal} câu ({progressPct}%)
            </span>
            <span aria-hidden="true">•</span>
            <span>{xp} XP</span>
          </div>
        </div>

        <h1 className="font-display font-extrabold text-[28px] sm:text-[36px] leading-[1.18] tracking-[-0.02em] text-[#1B2430] dark:text-[#F1EFE9]">
          Bài học hôm nay đã <mark className="mark-yellow">sẵn sàng.</mark>
        </h1>
        <p className="text-[15.5px] leading-[1.6] text-[#4A5568] dark:text-[#AEB7C4] max-w-[620px]">
          Không cần chuẩn bị gì. Chọn chuyên đề rồi làm thử ngay.
        </p>

        {/* TIẾN ĐỘ HỌC TẬP (CỘNG DỒN KHO 2K9 XPS + HỌC VI MÔ + MỤC TIÊU NGÀY) */}
        <div className="nb-card-sm nb-card-bio p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="nb-eyebrow text-[#16A34A] dark:text-[#4ADE80]">
                TIẾN ĐỘ HỌC TẬP
              </span>
              <span className="font-mono text-xs font-extrabold tabular-nums text-[#1B2430] dark:text-[#F1EFE9]">
                ✅ {totalLessonsCompleted} bài đã hoàn thành
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4A5568] dark:text-[#AEB7C4] font-mono tabular-nums">
              <span>🎓 Kho 2K9 XPS: {xpsCompletedCount} bài</span>
              <span aria-hidden="true">·</span>
              <span>
                🎬 Học Vi Mô: {microCompletedCount}/{microTotalCount} bài ({microPct}%)
              </span>
              <span aria-hidden="true">·</span>
              <span>
                🎯 Mục tiêu hôm nay: {todayCount}/{dailyGoal} câu
              </span>
            </div>
            <div className="w-full max-w-md h-1.5 rounded-full bg-[#1B2430]/10 dark:bg-[#3E4A5E]/60 overflow-hidden">
              <div
                className="h-full bg-[#16A34A] transition-all duration-200"
                style={{ width: `${Math.max(microPct, progressPct)}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('xps')}
              className="nb-btn nb-btn-primary px-3 py-2 text-xs whitespace-nowrap"
            >
              🎓 Vào 2K9 XPS
            </button>
            <button
              type="button"
              onClick={() => onNavigate('micro')}
              className="nb-btn nb-btn-soft px-3 py-2 text-xs whitespace-nowrap"
            >
              🎬 Học Vi Mô
            </button>
          </div>
        </div>

        {/* 📖 ĐANG ĐỌC DỞ (PDF READING RESUME CARD) */}
        <div className="nb-card-sm nb-card-math p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="nb-eyebrow text-[#0D9488] dark:text-teal-300">
                📖 ĐANG ĐỌC DỞ · PDF.JS
              </span>
              {recentPdfRecords.length > 0 && (
                <span className="font-mono text-[11px] font-bold text-[#596473] dark:text-[#A8B2C1] tabular-nums">
                  ({recentPdfRecords.length} tài liệu gần nhất)
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('drive')}
              className="nb-link-sketch text-xs text-[#2F6F4E] dark:text-[#B8F0A8]"
            >
              📂 Mở Thư Viện PDF →
            </button>
          </div>

          {recentPdfRecords.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#4A5568] dark:text-[#AEB7C4]">
              <span>
                Chưa có tài liệu PDF nào đang đọc dở. Mở 1 đề thi / ebook trong <strong>Thư Viện Drive</strong> hoặc <strong>Kho 2K9 XPS</strong> để tự lưu trang đang xem.
              </span>
              <button
                type="button"
                onClick={() => onNavigate('drive')}
                className="nb-btn nb-btn-yellow px-3 py-1.5 text-xs whitespace-nowrap shrink-0"
              >
                📂 Mở PDF từ máy / Drive
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {recentPdfRecords.map((rec) => {
                const badge = formatPdfProgressBadge(rec);
                const pct = rec.completed
                  ? 100
                  : rec.totalPages > 0
                    ? Math.min(100, Math.max(0, Math.round((rec.currentPage / rec.totalPages) * 100)))
                    : rec.percent || 0;
                return (
                  <button
                    key={rec.docKey}
                    type="button"
                    onClick={() => onResumePdf(rec)}
                    className="text-left p-3 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-[#1B2430]/30 dark:border-[#3E4A5E] hover:border-[#1B2430] dark:hover:border-[#E5C54A] transition-all cursor-pointer space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-display font-extrabold text-[#1B2430] dark:text-[#F1EFE9] line-clamp-1">
                        {rec.title}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[#0D9488] dark:text-teal-300 mt-0.5" />
                    </div>
                    <div className="flex items-center justify-between gap-1.5 text-[10.5px] font-mono tabular-nums">
                      <span className="text-[#596473] dark:text-[#A8B2C1] truncate">
                        {rec.subject} · {rec.sourceType === 'local' ? 'Trên máy' : 'Drive'}
                      </span>
                      <span
                        className={`font-bold shrink-0 ${
                          rec.completed
                            ? 'text-[#16A34A] dark:text-emerald-300'
                            : 'text-[#0F766E] dark:text-teal-300'
                        }`}
                      >
                        {badge?.label || `Tr.${rec.currentPage}`}
                      </span>
                    </div>
                    <div className="w-full h-1 rounded-full bg-[#1B2430]/10 dark:bg-[#3E4A5E]/60 overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          rec.completed ? 'bg-[#16A34A]' : 'bg-[#0D9488]'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* BƯỚC 1 — HERO CARD WITH YELLOW BADGE "1" & PEEKING B00 MASCOT */}
      <section className="relative pt-7">
        {/* Step 1 Yellow Badge overlapping top-left corner */}
        <div
          aria-hidden="true"
          className="nb-badge nb-badge-yellow absolute top-3 left-4 sm:left-6 z-20"
        >
          1
        </div>

        {/* Cute Forest-Green B00 Mascot peeking on top-right border */}
        <div
          aria-hidden="true"
          className="absolute -top-0.5 right-5 sm:right-8 z-20 pointer-events-none"
        >
          <B00MascotSvg variant="peek" className="w-[74px] h-[54px] sm:w-[86px] sm:h-[62px]" />
        </div>

        <div className={`nb-card ${activeHero.cardClass} p-5 sm:p-7 pt-7 sm:pt-8 space-y-5`}>
          {/* Subject Switcher inside Hero Card */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="inline-flex flex-wrap items-center gap-1.5">
              {WARMUP_SUBJECTS.map((subj) => {
                const isSelected = heroSubject === subj;
                const tone = HERO_TOPIC_BY_SUBJECT[subj];
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setHeroSubject(subj)}
                    className={`px-3 py-1.5 rounded-[12px] border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-display font-bold transition-all cursor-pointer ${
                      isSelected
                        ? `${tone.pillActiveBg} shadow-[2px_2px_0_0_#1B2430]`
                        : 'bg-[#FCF9F2] dark:bg-[#171B22] text-[#4A5568] dark:text-[#AEB7C4] hover:text-[#1B2430]'
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onOpenFormulaForSubject(heroSubject, '')}
              className="nb-link-sketch text-xs text-[#1B2430] dark:text-[#F1EFE9]"
            >
              📐 Tra nhanh {heroSubject}
            </button>
          </div>

          {/* Main Illustration + Eyebrow + Topic Title */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-5">
            <div className="shrink-0 flex justify-center sm:justify-start">
              <SubjectHeroIllustration
                subject={heroSubject}
                className="w-32 h-24 sm:w-36 sm:h-28"
              />
            </div>

            <div className="space-y-2 flex-1 min-w-0">
              <div className={`nb-eyebrow ${activeHero.labelColor}`}>
                {activeHero.eyebrow}
              </div>
              <h2 className="font-display font-extrabold text-xl sm:text-[24px] leading-snug tracking-[-0.02em] text-[#1B2430] dark:text-[#F1EFE9]">
                {activeHero.title}
              </h2>
              <p className="text-[15px] leading-[1.6] text-[#4A5568] dark:text-[#AEB7C4]">
                {activeHero.summary}
              </p>
            </div>
          </div>

          {/* Full-width Primary CTA + Quick Secondary Links */}
          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={() => onNavigate(activeHero.targetTab)}
              className="nb-btn nb-btn-primary w-full py-3.5 px-5 text-[15px] font-display font-extrabold inline-flex items-center justify-center gap-2"
            >
              <span>{activeHero.ctaLabel}</span>
            </button>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('micro')}
                  className="nb-link-sketch text-[#1B2430] dark:text-[#F1EFE9]"
                >
                  🎬 Xem bài Học Vi Mô trước
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('cases')}
                  className="nb-link-sketch text-[#1B2430] dark:text-[#F1EFE9]"
                >
                  🕵️ Thử Phá Án B00
                </button>
              </div>
              <button
                type="button"
                onClick={onOpenSync}
                className="font-mono font-bold text-[#2F6F4E] dark:text-[#B8F0A8] hover:underline cursor-pointer"
              >
                ☁️ B00_AppSync{config.lastSyncAt ? ` · ${config.lastSyncAt}` : ''}
              </button>
            </div>
          </div>
        </div>
      </section>

      <DottedStepConnector />

      {/* BƯỚC 2 — ERROR LOG HÔM NAY & LỊCH GOOGLE CALENDAR SẮP TỚI */}
      <section className="relative pt-4">
        <div
          aria-hidden="true"
          className="nb-badge nb-badge-white absolute top-0 left-4 sm:left-6 z-20"
        >
          2
        </div>

        <div className="nb-card nb-card-bio p-5 sm:p-6 pt-7 grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Left Column: Error Log cần ôn hôm nay */}
          <div className="space-y-3.5">
            <div className="space-y-1">
              <div className="nb-eyebrow text-[#E11D48] dark:text-rose-300">
                NHẮC ÔN 1–3–7 NGÀY • ERROR_LOG
              </div>
              <h2 className="font-display font-extrabold text-lg text-[#1B2430] dark:text-[#F1EFE9]">
                Trả thù lỗi cũ hôm nay
              </h2>
              <p className="text-xs text-[#4A5568] dark:text-[#AEB7C4]">
                Hiện có{' '}
                <strong className="font-mono text-[#E11D48] dark:text-rose-300">
                  {retestCount} câu đến hạn
                </strong>{' '}
                và{' '}
                <strong className="font-mono text-[#1B2430] dark:text-[#F1EFE9]">
                  {openErrors.length} lỗi
                </strong>{' '}
                đang mở trong sổ.
              </p>
            </div>

            {openErrors.length > 0 ? (
              <div className="space-y-2">
                {openErrors.slice(0, 2).map((err) => (
                  <div
                    key={err.id}
                    className="p-3 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] text-xs space-y-1"
                  >
                    <div className="font-mono text-[11px] font-bold text-[#2F6F4E] dark:text-[#B8F0A8]">
                      {err.subject} · {err.source} · {err.date}
                    </div>
                    <p className="font-medium text-[#1B2430] dark:text-[#F1EFE9] line-clamp-2">
                      {err.rootCause}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3.5 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-dashed border-[#1B2430]/30 dark:border-[#3E4A5E] text-xs text-[#4A5568] dark:text-[#AEB7C4]">
                Tuyệt vời! Sổ Error_Log đang sạch bóng. Làm thử 1 đề trong Đấu Trường để phát hiện bẫy mới.
              </div>
            )}

            <div className="pt-1 flex flex-wrap items-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => onNavigate('retest')}
                className="nb-link-sketch text-[#1B2430] dark:text-[#F1EFE9]"
              >
                🔥 Mở Trả thù lỗi cũ →
              </button>
              <button
                type="button"
                onClick={() => onNavigate('anki')}
                className="nb-link-sketch text-[#4A5568] dark:text-[#AEB7C4]"
              >
                🗂️ Ôn {ankiCount} thẻ Anki
              </button>
            </div>
          </div>

          {/* Right Column: Lịch Google Calendar sắp tới (Real Upcoming Events ONLY) */}
          <div className="space-y-3.5 md:border-l-2 md:border-dashed md:border-[#1B2430]/20 dark:md:border-[#3E4A5E] md:pl-6">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <div className="nb-eyebrow text-[#335C81] dark:text-[#BDDDFB]">
                  GOOGLE CALENDAR • SỰ KIỆN THẬT
                </div>
                <h2 className="font-display font-extrabold text-lg text-[#1B2430] dark:text-[#F1EFE9] flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-[#2F6F4E] dark:text-[#B8F0A8]" />
                  <span>Lịch sắp tới</span>
                </h2>
              </div>

              <button
                type="button"
                disabled={calLoading}
                onClick={() => void loadUpcomingCalendarEvents(false)}
                className="nb-btn nb-btn-soft px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${calLoading ? 'animate-spin' : ''}`} />
                <span>Tải lịch</span>
              </button>
            </div>

            {!config.appsScriptUrl ? (
              <div className="p-3.5 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-dashed border-[#1B2430]/30 dark:border-[#3E4A5E] space-y-2.5 text-xs">
                <p className="text-[#4A5568] dark:text-[#AEB7C4] leading-relaxed">
                  Gắn Apps Script URL (<code className="font-mono">/exec</code>) trong Cài đặt để kéo sự kiện sắp tới từ <code className="font-mono">getCalendarEvents</code>.
                </p>
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="nb-link-sketch text-[#2F6F4E] dark:text-[#B8F0A8]"
                >
                  ⚙️ Mở Cài đặt &amp; Key →
                </button>
              </div>
            ) : calError ? (
              <div className="nb-trap-box p-3 text-xs space-y-1">
                <div className="font-bold text-[#E11D48]">⚠️ {calError}</div>
                <p className="text-[11px] text-[#4A5568] dark:text-[#AEB7C4]">
                  Kiểm tra Apps Script đã có action <code className="font-mono">getCalendarEvents</code> và cấp quyền Calendar chưa.
                </p>
              </div>
            ) : calendarEvents.length === 0 ? (
              <div className="p-4 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-dashed border-[#1B2430]/25 dark:border-[#3E4A5E] text-center space-y-1 text-xs">
                <p className="font-display font-bold text-[#1B2430] dark:text-[#F1EFE9]">
                  {calLoading
                    ? 'Đang tải sự kiện sắp tới...'
                    : calLoadedOnce
                      ? 'Không có sự kiện sắp tới nào.'
                      : 'Bấm "Tải lịch" để xem lịch Google Calendar.'}
                </p>
                <p className="text-[11px] text-[#4A5568] dark:text-[#AEB7C4]">
                  Chỉ hiển thị sự kiện sắp tới thật — không tự sinh lịch học ảo.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[240px] overflow-y-auto pr-0.5">
                {calendarEvents.map((ev, idx) => (
                  <div
                    key={`${ev.id}_${ev.start}_${idx}`}
                    className="p-3 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] space-y-1 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-display font-bold text-[#1B2430] dark:text-[#F1EFE9] leading-snug">
                        {ev.title}
                      </div>
                      {ev.url && (
                        <a
                          href={ev.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`Mở sự kiện ${ev.title}`}
                          className="text-[#2F6F4E] dark:text-[#B8F0A8] shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <div className="font-mono text-[11px] font-bold text-[#2F6F4E] dark:text-[#B8F0A8]">
                      {formatCalendarEventDate(ev)}
                    </div>
                    {ev.location && (
                      <div className="text-[11px] text-[#4A5568] dark:text-[#AEB7C4] inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span className="truncate">{ev.location}</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <DottedStepConnector flip />

      {/* BƯỚC 3 — ⚡ KHỞI ĐỘNG NÃO (3 CÂU PHẢN XẠ — GIỮ NGUYÊN EVENT DELEGATION) */}
      <section className="relative pt-4">
        <div
          aria-hidden="true"
          className="nb-badge nb-badge-white absolute top-0 left-4 sm:left-6 z-20"
        >
          3
        </div>

        <div
          onClick={handleWarmupDelegatedClick}
          className="nb-card nb-card-math p-5 sm:p-6 pt-7 space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="nb-eyebrow text-[#335C81] dark:text-[#BDDDFB]">
                LÀM NÓNG TƯ DUY • 3 CÂU PHẢN XẠ NHANH
              </div>
              <h2 className="font-display font-extrabold text-lg sm:text-xl text-[#1B2430] dark:text-[#F1EFE9]">
                ⚡ Khởi động não B00
              </h2>
            </div>

            {answeredCount > 0 && (
              <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-[#2F6F4E] dark:text-[#B8F0A8]">
                <span className="px-2.5 py-1 rounded-[10px] bg-[#DCFCE7] dark:bg-[#16A34A]/20 border-2 border-[#1B2430] dark:border-[#16A34A] text-[#1B2430] dark:text-[#B8F0A8]">
                  {correctWarmupCount}/{warmupItems.length} đúng
                </span>
                <button
                  type="button"
                  data-warmup-action="reset"
                  title="Làm lại 3 câu này"
                  className="nb-btn nb-btn-soft p-2 !rounded-[10px] touch-manipulation"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Subject Picker + AI Generate Button (Event Delegation intact) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="inline-flex flex-wrap items-center gap-1.5">
              {WARMUP_SUBJECTS.map((subj) => {
                const active = warmupSubject === subj;
                return (
                  <button
                    key={subj}
                    type="button"
                    data-warmup-action="subject"
                    data-subject={subj}
                    className={`nb-btn px-3.5 py-1.5 text-xs font-display font-bold touch-manipulation ${
                      active ? 'nb-btn-yellow' : 'nb-btn-soft'
                    }`}
                  >
                    {subj}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={warmupLoading}
              data-warmup-action="generate"
              className="nb-btn nb-btn-primary px-4 py-2 text-xs font-display font-bold inline-flex items-center gap-1.5 disabled:opacity-60 touch-manipulation"
            >
              {warmupLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>
                {warmupLoading ? 'AI đang tạo 3 câu...' : '✨ Tạo 3 câu phản xạ AI mới'}
              </span>
            </button>
          </div>

          {/* 3 Rapid Reflex Questions */}
          <div className="space-y-3.5">
            {warmupItems.map((item, qIdx) => {
              const picked = warmupAnswers[qIdx];
              const isAnswered = picked !== undefined;
              const isRight = picked === item.correctIndex;

              return (
                <div
                  key={item.id}
                  className="p-4 rounded-[16px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] space-y-3"
                >
                  <div className="text-[15px] font-semibold text-[#1B2430] dark:text-[#F1EFE9] leading-[1.55]">
                    <span className="font-mono font-bold text-[#2F6F4E] dark:text-[#B8F0A8] mr-1.5">
                      Câu {qIdx + 1}/3:
                    </span>
                    <MathText text={item.question} />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {item.options.map((opt, optIdx) => {
                      const isThisPicked = picked === optIdx;
                      const isCorrectOpt = optIdx === item.correctIndex;

                      let btnStyle =
                        'bg-white dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#3E4A5E] text-[#1B2430] dark:text-[#F1EFE9] hover:bg-[#F3EEE2] dark:hover:bg-[#2A3240]';
                      if (isAnswered) {
                        if (isCorrectOpt) {
                          btnStyle =
                            'bg-[#DCFCE7] dark:bg-emerald-950/50 border-2 border-[#16A34A] text-[#14532D] dark:text-emerald-200 font-bold';
                        } else if (isThisPicked) {
                          btnStyle =
                            'bg-[#FFE4E6] dark:bg-rose-950/50 border-2 border-[#E11D48] text-[#9F1239] dark:text-rose-200 font-bold';
                        } else {
                          btnStyle =
                            'bg-white/60 dark:bg-[#212731]/60 border-2 border-[#1B2430]/20 dark:border-[#3E4A5E]/50 opacity-60';
                        }
                      }

                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={isAnswered}
                          data-warmup-action="answer"
                          data-qidx={String(qIdx)}
                          data-optidx={String(optIdx)}
                          className={`text-left px-3.5 py-2.5 rounded-[14px] text-sm transition-colors cursor-pointer touch-manipulation ${btnStyle}`}
                        >
                          <span className="font-mono font-bold mr-1.5">
                            {String.fromCharCode(65 + optIdx)}.
                          </span>
                          <MathText text={opt} />
                        </button>
                      );
                    })}
                  </div>

                  {isAnswered && (
                    <div className="space-y-2 pt-1">
                      <div
                        className={`p-3 rounded-[12px] border-2 text-xs leading-relaxed space-y-1 ${
                          isRight
                            ? 'bg-[#DCFCE7]/70 dark:bg-emerald-950/25 border-[#16A34A]'
                            : 'bg-[#FFE4E6]/70 dark:bg-rose-950/25 border-[#E11D48]'
                        }`}
                      >
                        <div className="font-display font-bold flex items-center gap-1.5">
                          {isRight ? (
                            <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                          ) : (
                            <AlertTriangle className="w-4 h-4 text-[#E11D48]" />
                          )}
                          <span>
                            {isRight
                              ? 'Phản xạ chính xác!'
                              : `Đáp án chuẩn: ${String.fromCharCode(65 + item.correctIndex)}`}
                          </span>
                        </div>
                        <p className="text-[#1B2430] dark:text-[#F1EFE9]">
                          <MathText text={item.explain} />
                        </p>
                      </div>
                      <div className="nb-trap-box px-3 py-2 text-xs text-[#9F1239] dark:text-rose-200 font-semibold">
                        ⚠️ Bẫy đề thi: <MathText text={item.trap} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* COMPLETE MODULE DIRECTORY (COMPACT NOTEBOOK STICKER CARDS) */}
      <section className="pt-8 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="space-y-0.5">
            <div className="nb-eyebrow text-[#4A5568] dark:text-[#AEB7C4]">
              MỤC LỤC SỔ TAY
            </div>
            <h2 className="font-display font-extrabold text-lg text-[#1B2430] dark:text-[#F1EFE9]">
              Toàn bộ công cụ B00 Arena
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenSync}
            className="nb-link-sketch text-xs text-[#2F6F4E] dark:text-[#B8F0A8]"
          >
            ☁️ Đồng bộ B00_AppSync {config.syncUser ? `(@${config.syncUser})` : ''}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {moduleCards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.id)}
              className={`text-left nb-card-sm ${card.shadowTone} p-4 flex flex-col justify-between gap-3 transition-transform hover:-translate-y-0.5 active:translate-y-0.5 cursor-pointer group`}
            >
              <div className="space-y-1">
                <h3 className="font-display font-extrabold text-sm text-[#1B2430] dark:text-[#F1EFE9] group-hover:text-[#2F6F4E] dark:group-hover:text-[#B8F0A8] transition-colors">
                  {card.title}
                </h3>
                <p className="text-xs leading-relaxed text-[#4A5568] dark:text-[#AEB7C4]">
                  {card.desc}
                </p>
              </div>
              <div className="pt-2 border-t border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E] flex items-center justify-between text-[11px] font-mono font-bold text-[#4A5568] dark:text-[#AEB7C4]">
                <span className="truncate">{card.metric}</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[#2F6F4E] dark:text-[#B8F0A8]" />
              </div>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
