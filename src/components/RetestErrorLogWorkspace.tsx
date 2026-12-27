import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  Flame,
  Plus,
  Trash2,
  X,
  XCircle,
  Loader2,
  CalendarClock,
  Dna,
} from 'lucide-react';
import { MathText } from './MathText';
import type {
  ArenaQuestion,
  B00Subject,
  ErrorLogEntry,
  FormulaFilter,
  PersistentConfig,
  RetestScheduleItem,
} from '../types/b00';
import { callB00AppsScript, isValidAppsScriptUrl } from '../utils/appsScript';
import {
  SPACED_REVIEW_DAYS,
  getTodayIsoDate,
  isDueForReview,
  normalizeShortAnswerValue,
} from '../utils/aiCache';

interface RetestErrorLogWorkspaceProps {
  questions: ArenaQuestion[];
  retestSchedule: Record<string, RetestScheduleItem>;
  errorLogs: ErrorLogEntry[];
  config: PersistentConfig;
  onUpdateRetestResult: (questionId: string, passed: boolean) => void;
  onAddVariantQuestion: (variant: ArenaQuestion) => void;
  onAddManualError: (entry: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>) => void;
  onToggleResolveError: (id: string) => void;
  onDeleteError: (id: string) => void;
  onMarkErrorsSynced: (ids: string[]) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onJumpToArena: () => void;
  onNotify: (msg: string) => void;
}

type LogSubjectFilter = 'Tất cả' | B00Subject;

function getDeterministicShuffleOrder(q: ArenaQuestion): number[] {
  const n = q.pairs?.length ?? 0;
  const indices = Array.from({ length: n }, (_, i) => i);
  if (n <= 1) return indices;
  let seed = 0;
  for (let i = 0; i < q.id.length; i++) {
    seed = (seed * 31 + q.id.charCodeAt(i)) >>> 0;
  }
  for (let i = n - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  if (indices.every((v, i) => v === i)) {
    const first = indices.shift()!;
    indices.push(first);
  }
  return indices;
}

function formatStageLabel(stage: number): string {
  const days = SPACED_REVIEW_DAYS[Math.min(2, Math.max(0, stage))];
  return `Mốc +${days} ngày (1–3–7)`;
}

export const RetestErrorLogWorkspace: React.FC<RetestErrorLogWorkspaceProps> = ({
  questions,
  retestSchedule,
  errorLogs,
  config,
  onUpdateRetestResult,
  onAddVariantQuestion,
  onAddManualError,
  onToggleResolveError,
  onDeleteError,
  onMarkErrorsSynced,
  onOpenFormulaForSubject,
  onJumpToArena,
  onNotify,
}) => {
  const [subView, setSubView] = useState<'retest' | 'errorlog'>('retest');
  const [dueOnly, setDueOnly] = useState<boolean>(true);
  const [retestIdx, setRetestIdx] = useState(0);
  const [mcqChoice, setMcqChoice] = useState<number | null>(null);
  const [tfChoices, setTfChoices] = useState<Record<number, boolean>>({});
  const [matchChoices, setMatchChoices] = useState<Record<number, number>>({});
  const [shortVal, setShortVal] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [passedLast, setPassedLast] = useState<boolean | null>(null);
  const [lastScoreNote, setLastScoreNote] = useState('');

  // Variant generation state
  const [variantBusyId, setVariantBusyId] = useState<string | null>(null);

  // Error log filters & manual entry form
  const [logFilter, setLogFilter] = useState<LogSubjectFilter>('Tất cả');
  const [logDueOnly, setLogDueOnly] = useState<boolean>(false);
  const [showAddLog, setShowAddLog] = useState(false);
  const [manualSubject, setManualSubject] = useState<B00Subject>('Hóa học');
  const [manualTopic, setManualTopic] = useState('');
  const [manualCause, setManualCause] = useState('');
  const [manualAction, setManualAction] = useState('');
  const [pushingLogs, setPushingLogs] = useState(false);

  const todayIso = getTodayIsoDate();

  const allRetestPool = useMemo(() => {
    return questions.filter((q) =>
      Object.prototype.hasOwnProperty.call(retestSchedule, q.id)
    );
  }, [questions, retestSchedule]);

  const dueRetestPool = useMemo(() => {
    return allRetestPool.filter((q) =>
      isDueForReview(retestSchedule[q.id]?.nextReviewDate, todayIso)
    );
  }, [allRetestPool, retestSchedule, todayIso]);

  const activePool = dueOnly ? dueRetestPool : allRetestPool;
  const safeIdx = activePool.length > 0 ? retestIdx % activePool.length : 0;
  const activeQ = activePool[safeIdx] ?? null;
  const activeSchedule = activeQ ? retestSchedule[activeQ.id] : undefined;

  const dueErrorLogsCount = useMemo(
    () =>
      errorLogs.filter(
        (e) => !e.resolved && isDueForReview(e.nextReviewDate, todayIso)
      ).length,
    [errorLogs, todayIso]
  );

  const totalDueToday = dueRetestPool.length;

  const filteredLogs = useMemo(() => {
    return errorLogs.filter((e) => {
      if (logFilter !== 'Tất cả' && e.subject !== logFilter) return false;
      if (logDueOnly && (e.resolved || !isDueForReview(e.nextReviewDate, todayIso))) {
        return false;
      }
      return true;
    });
  }, [errorLogs, logFilter, logDueOnly, todayIso]);

  const matchOrder = useMemo(
    () => (activeQ ? getDeterministicShuffleOrder(activeQ) : []),
    [activeQ]
  );

  const resetInputs = () => {
    setMcqChoice(null);
    setTfChoices({});
    setMatchChoices({});
    setShortVal('');
    setSubmitted(false);
    setPassedLast(null);
    setLastScoreNote('');
  };

  const handleSubmitRetest = () => {
    if (!activeQ || submitted) return;
    let passed = false;
    let scoreNote = '';

    if (activeQ.format === 'mcq4') {
      if (mcqChoice === null) {
        onNotify('Chọn một đáp án trước khi kiểm tra.');
        return;
      }
      passed = mcqChoice === activeQ.correctIndex;
      scoreNote = passed ? '1,0/1,0đ' : '0/1,0đ';
    } else if (activeQ.format === 'tf4') {
      const sts = activeQ.statements ?? [];
      if (Object.keys(tfChoices).length < sts.length) {
        onNotify('Chọn Đúng/Sai cho đủ 4 ý a–d.');
        return;
      }
      const rightCnt = sts.filter((st, i) => tfChoices[i] === st.answer).length;
      const ptsTable = [0, 0.1, 0.25, 0.5, 1];
      const earned = ptsTable[rightCnt] ?? 0;
      passed = rightCnt === sts.length;
      scoreNote = `Đúng ${rightCnt}/${sts.length} ý · ${earned}đ (thang Bộ GD&ĐT)`;
    } else if (activeQ.format === 'match') {
      const pairs = activeQ.pairs ?? [];
      if (Object.keys(matchChoices).length < pairs.length) {
        onNotify('Ghép đầy đủ tất cả các cặp trước khi nộp.');
        return;
      }
      const rightCnt = pairs.filter((_, i) => matchChoices[i] === i).length;
      passed = rightCnt === pairs.length;
      scoreNote = `Ghép đúng ${rightCnt}/${pairs.length} cặp`;
    } else {
      if (!shortVal.trim()) {
        onNotify('Nhập đáp số trước khi kiểm tra.');
        return;
      }
      const valid = (activeQ.acceptedAnswers ?? [activeQ.answer ?? '']).map(
        normalizeShortAnswerValue
      );
      passed = valid.includes(normalizeShortAnswerValue(shortVal));
      scoreNote = passed
        ? 'Trùng khớp đáp số chuẩn'
        : `Đáp án chuẩn: ${activeQ.answer}`;
    }

    setSubmitted(true);
    setPassedLast(passed);
    setLastScoreNote(scoreNote);
    onUpdateRetestResult(activeQ.id, passed);
  };

  const handleGenerateVariantFromQuestion = async (sourceQ: ArenaQuestion) => {
    if (variantBusyId) return;
    setVariantBusyId(sourceQ.id);
    try {
      const res = await fetch('/api/generate-variant-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: sourceQ }),
      });
      const data = (await res.json()) as {
        variant?: ArenaQuestion;
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.variant) {
        throw new Error(data.error || 'Không tạo được câu biến thể cùng bẫy.');
      }
      onAddVariantQuestion(data.variant);
      setSubView('retest');
      setDueOnly(true);
      setRetestIdx(0);
      resetInputs();
      onNotify(
        `🧬 Đã tạo câu biến thể cùng bẫy (${data.variant.format}) — Đổi số liệu & sẵn sàng luyện ngay!`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi tạo câu biến thể AI.');
    } finally {
      setVariantBusyId(null);
    }
  };

  const handleGenerateVariantFromLog = async (entry: ErrorLogEntry) => {
    if (variantBusyId) return;
    setVariantBusyId(entry.id);
    try {
      const linkedQ = entry.questionId
        ? questions.find((q) => q.id === entry.questionId)
        : undefined;
      const bodyPayload = linkedQ
        ? { question: linkedQ }
        : {
            subject: entry.subject,
            topic: entry.topic,
            format: entry.format || 'mcq4',
            rootCause: entry.rootCause,
            action: entry.action,
          };

      const res = await fetch('/api/generate-variant-question', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      });
      const data = (await res.json()) as {
        variant?: ArenaQuestion;
        error?: string;
      };
      if (!res.ok || !data.variant) {
        throw new Error(data.error || 'Không tạo được câu biến thể từ Error Log.');
      }
      onAddVariantQuestion(data.variant);
      setSubView('retest');
      setDueOnly(true);
      setRetestIdx(0);
      resetInputs();
      onNotify(
        `🧬 Đã sinh câu biến thể cùng bẫy từ Error_Log (${data.variant.subject}) để luyện ngay!`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi tạo câu biến thể AI.');
    } finally {
      setVariantBusyId(null);
    }
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCause.trim()) {
      onNotify('Vui lòng nhập nguyên nhân / nội dung lỗi sai.');
      return;
    }
    onAddManualError({
      source: 'Thủ công',
      subject: manualSubject,
      topic: manualTopic.trim() || 'Ôn tập tự ghi',
      errorType: 'Ghi chú bẫy lỗi',
      rootCause: manualCause.trim(),
      confidence: 'Low',
      action: manualAction.trim() || 'Ôn lại công thức và làm lại theo lịch 1–3–7 ngày.',
    });
    setManualTopic('');
    setManualCause('');
    setManualAction('');
    setShowAddLog(false);
    onNotify('Đã thêm mục mới vào Error_Log với lịch ôn 1–3–7 ngày.');
  };

  const handlePushAllErrorLogs = async () => {
    if (!config.appsScriptUrl || !isValidAppsScriptUrl(config.appsScriptUrl)) {
      onNotify('Chưa gắn Google Apps Script URL hợp lệ trong ⚙️ Cài đặt & Key.');
      return;
    }
    if (errorLogs.length === 0) {
      onNotify('Sổ lỗi đang trống, không có mục nào để đẩy.');
      return;
    }
    setPushingLogs(true);
    try {
      await callB00AppsScript(config.appsScriptUrl, 'logError', {
        sheetName: 'Error_Log',
        rows: errorLogs.map((e) => ({
          date: e.date,
          source: e.source,
          subject: e.subject,
          topic: e.topic,
          errorType: e.errorType,
          rootCause: e.rootCause,
          confidence: e.confidence,
          action: e.action,
          nextReviewDate: e.nextReviewDate || '',
        })),
      });
      onMarkErrorsSynced(errorLogs.map((e) => e.id));
      onNotify(`Đã đẩy ${errorLogs.length} dòng lên Google Sheet Error_Log.`);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi đẩy Error_Log lên Apps Script.');
    } finally {
      setPushingLogs(false);
    }
  };

  const handleExportCsv = () => {
    if (filteredLogs.length === 0) return;
    const header = [
      'Date',
      'NextReview(1-3-7)',
      'Source',
      'Subject',
      'Topic',
      'ErrorType',
      'RootCause',
      'Action',
    ];
    const escapeCsv = (s: string) => `"${String(s || '').replace(/"/g, '""')}"`;
    const lines = [
      header.join(','),
      ...filteredLogs.map((e) =>
        [
          e.date,
          e.nextReviewDate || '',
          e.source,
          e.subject,
          e.topic,
          e.errorType,
          e.rootCause,
          e.action,
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\n')], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `b00-error-log-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header & Mode Switch + Due Today Summary */}
      <section className="nb-card-sm nb-card-chem p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="nb-eyebrow mb-0.5">TIẾN ĐỘ &amp; ÔN LỖI 1 – 3 – 7 NGÀY</div>
            <h1 className="font-display font-extrabold text-base sm:text-lg tracking-tight">
              🔥 Trả Thù Lỗi Cũ &amp; Sổ Lỗi (<mark className="mark-yellow">Error_Log</mark>)
            </h1>
            <p className="text-xs text-[#596473] dark:text-[#A8B2C1] mt-0.5 tabular-nums">
              Lịch ôn tập giãn cách tự động <strong>1 – 3 – 7 ngày</strong> ·{' '}
              <span className="font-extrabold text-[#E11D48] dark:text-rose-400">
                📅 Cần ôn hôm nay: {totalDueToday} câu
              </span>{' '}
              ({dueErrorLogsCount} dòng Error_Log đến hạn)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="nb-badge bg-[#FFE4E6] dark:bg-rose-950/50 text-[#E11D48] dark:text-rose-300 border-[#E11D48] tabular-nums">
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Cần ôn hôm nay: {totalDueToday}</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSubView('retest')}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  subView === 'retest'
                    ? 'bg-[#E11D48] text-white border-[#1B2430]'
                    : 'nb-btn-soft'
                }`}
              >
                🔥 Trả Thù Lỗi Cũ ({allRetestPool.length})
              </button>
              <button
                type="button"
                onClick={() => setSubView('errorlog')}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  subView === 'errorlog' ? 'nb-btn-primary' : 'nb-btn-soft'
                }`}
              >
                📓 Sổ Lỗi Error_Log ({errorLogs.length})
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Sub-view 1: Revenge Retest Queue with 1-3-7 Schedule */}
      {subView === 'retest' && (
        <section className="nb-card-sm p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setDueOnly(true);
                  setRetestIdx(0);
                  resetInputs();
                }}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  dueOnly
                    ? 'bg-[#E11D48] text-white border-[#1B2430]'
                    : 'nb-btn-soft'
                }`}
              >
                📅 Đến hạn hôm nay ({dueRetestPool.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setDueOnly(false);
                  setRetestIdx(0);
                  resetInputs();
                }}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  !dueOnly ? 'nb-btn-yellow' : 'nb-btn-soft'
                }`}
              >
                Tất cả hàng đợi ({allRetestPool.length})
              </button>
            </div>

            <div className="text-[11px] font-mono text-[#596473] dark:text-[#A8B2C1]">
              Lộ trình xóa sổ: Sai → Ôn hôm nay → +1 ngày → +3 ngày → +7 ngày ✓
            </div>
          </div>

          {!activeQ ? (
            <div className="py-10 text-center space-y-3">
              <Flame className="w-8 h-8 mx-auto text-[#2F6F4E] dark:text-[#6EE7A8]" />
              <h2 className="font-display font-extrabold text-base">
                {dueOnly && allRetestPool.length > 0
                  ? 'Tuyệt vời! Bạn đã hoàn thành toàn bộ câu đến hạn ôn hôm nay.'
                  : 'Hàng đợi Trả thù lỗi cũ đang sạch bóng!'}
              </h2>
              <p className="text-xs text-[#596473] dark:text-[#A8B2C1] max-w-md mx-auto">
                {dueOnly && allRetestPool.length > 0
                  ? `Còn ${allRetestPool.length} câu đang chờ lịch ôn tiếp theo (+1 / +3 / +7 ngày). Bạn có thể chuyển sang "Tất cả hàng đợi" để ôn trước.`
                  : 'Mỗi khi làm sai một câu trong ⚔️ Đấu Trường B00, câu đó sẽ tự động gắn lịch ôn 1–3–7 ngày tại đây.'}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {dueOnly && allRetestPool.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDueOnly(false)}
                    className="nb-btn nb-btn-soft px-4 py-2 text-xs"
                  >
                    Xem tất cả ({allRetestPool.length} câu)
                  </button>
                )}
                <button
                  type="button"
                  onClick={onJumpToArena}
                  className="nb-btn nb-btn-primary px-4 py-2 text-xs"
                >
                  ⚔️ Vào Đấu Trường B00 luyện đề
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E]">
                <div className="text-xs text-[#596473] dark:text-[#A8B2C1] tabular-nums flex flex-wrap items-center gap-1.5">
                  <span className="font-extrabold text-[#E11D48] dark:text-rose-400">
                    {formatStageLabel(activeSchedule?.stage ?? 0)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px]">
                    Ôn: {activeSchedule?.nextReviewDate ?? todayIso}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-[#2F6F4E] dark:text-[#6EE7A8]">
                    {activeQ.subject}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Câu {safeIdx + 1}/{activePool.length}
                  </span>
                  {activeQ.isVariant && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#FFE4E6] dark:bg-rose-950/60 text-[#E11D48] dark:text-rose-300 border border-[#E11D48]/50 font-mono text-[10px] font-bold">
                      🧬 Biến thể cùng bẫy
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={variantBusyId !== null}
                    onClick={() => void handleGenerateVariantFromQuestion(activeQ)}
                    className="nb-btn bg-[#E11D48] text-white px-3 py-1.5 text-xs disabled:opacity-60"
                  >
                    {variantBusyId === activeQ.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Dna className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {variantBusyId === activeQ.id
                        ? 'Đang tạo biến thể...'
                        : '🧬 Tạo câu biến thể cùng bẫy'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenFormulaForSubject(activeQ.subject, activeQ.formulaHintQuery ?? '')
                    }
                    className="nb-btn nb-btn-yellow px-3 py-1.5 text-xs"
                  >
                    📐 Tra công thức ({activeQ.subject})
                  </button>
                </div>
              </div>

              {activeQ.passage && (
                <div className="nb-reading-zone p-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#171B22] border border-[#1B2430]/15 dark:border-[#3E4A5E] text-xs sm:text-sm leading-relaxed">
                  <MathText text={activeQ.passage} />
                </div>
              )}

              <h2 className="nb-reading-zone font-display font-extrabold text-base leading-snug">
                <MathText text={activeQ.question} />
              </h2>

              {activeQ.format === 'mcq4' && (
                <div className="space-y-2">
                  {(activeQ.options ?? []).map((opt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      disabled={submitted}
                      onClick={() => setMcqChoice(idx)}
                      className={`w-full text-left p-3.5 rounded-[14px] border-2 text-xs sm:text-sm transition-all cursor-pointer ${
                        submitted && idx === activeQ.correctIndex
                          ? 'bg-[#DCFCE7] dark:bg-emerald-950/50 border-[#16A34A] font-extrabold'
                          : submitted && idx === mcqChoice
                            ? 'bg-[#FFE4E6] dark:bg-rose-950/45 border-[#E11D48]'
                            : mcqChoice === idx
                              ? 'bg-[#FDE46B]/55 dark:bg-[#2F6F4E]/40 border-[#1B2430] dark:border-[#E5C54A] shadow-[2px_2px_0_#1B2430] font-extrabold'
                              : 'surface-soft border-[#1B2430]/30 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                      }`}
                    >
                      <span className="font-mono font-extrabold mr-2">
                        {String.fromCharCode(65 + idx)}.
                      </span>
                      <MathText text={opt} />
                    </button>
                  ))}
                </div>
              )}

              {activeQ.format === 'tf4' && (
                <div className="space-y-2">
                  <div className="text-[11px] font-mono text-[#596473] dark:text-[#A8B2C1]">
                    Thang điểm Bộ GD&amp;ĐT: 1 ý = 0,1đ · 2 ý = 0,25đ · 3 ý = 0,5đ · 4 ý = 1,0đ
                  </div>
                  {(activeQ.statements ?? []).map((st, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl surface-soft border-2 border-[#1B2430]/20 dark:border-[#3E4A5E] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm"
                    >
                      <span>
                        <MathText text={st.text} />
                        {submitted && (
                          <span
                            className={`ml-2 font-mono text-xs font-extrabold ${
                              st.answer
                                ? 'text-[#2F6F4E] dark:text-[#6EE7A8]'
                                : 'text-[#E11D48] dark:text-rose-400'
                            }`}
                          >
                            [{st.answer ? 'ĐÚNG' : 'SAI'}]
                          </span>
                        )}
                      </span>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={submitted}
                          onClick={() =>
                            setTfChoices((prev) => ({ ...prev, [idx]: true }))
                          }
                          className={`px-3 py-1 rounded-full border-2 text-xs font-extrabold cursor-pointer ${
                            tfChoices[idx] === true
                              ? 'bg-[#2F6F4E] text-white border-[#1B2430]'
                              : 'surface-card border-[#1B2430]/35 dark:border-[#3E4A5E]'
                          }`}
                        >
                          Đúng
                        </button>
                        <button
                          type="button"
                          disabled={submitted}
                          onClick={() =>
                            setTfChoices((prev) => ({ ...prev, [idx]: false }))
                          }
                          className={`px-3 py-1 rounded-full border-2 text-xs font-extrabold cursor-pointer ${
                            tfChoices[idx] === false
                              ? 'bg-[#E11D48] text-white border-[#1B2430]'
                              : 'surface-card border-[#1B2430]/35 dark:border-[#3E4A5E]'
                          }`}
                        >
                          Sai
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {activeQ.format === 'match' && (
                <div className="space-y-2">
                  {(activeQ.pairs ?? []).map((pair, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl surface-soft border-2 border-[#1B2430]/20 dark:border-[#3E4A5E] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="font-bold">
                        <div>
                          <MathText text={pair.left} />
                        </div>
                        {submitted && matchChoices[idx] !== idx && (
                          <div className="text-[11px] font-semibold text-[#2F6F4E] dark:text-[#6EE7A8] mt-1">
                            ✓ Đáp án ghép đúng: <MathText text={pair.right} />
                          </div>
                        )}
                      </div>
                      <select
                        disabled={submitted}
                        value={matchChoices[idx] === undefined ? '' : String(matchChoices[idx])}
                        onChange={(e) => {
                          const v = e.target.value;
                          setMatchChoices((prev) => {
                            if (v === '') {
                              const next = { ...prev };
                              delete next[idx];
                              return next;
                            }
                            return { ...prev, [idx]: Number(v) };
                          });
                        }}
                        className="px-3 py-1.5 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] font-bold sm:max-w-xs w-full"
                      >
                        <option value="">-- Chọn đáp án ghép Cột II --</option>
                        {matchOrder.map((oi) => (
                          <option key={oi} value={oi}>
                            {activeQ.pairs?.[oi]?.right}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}

              {activeQ.format === 'short' && (
                <input
                  type="text"
                  disabled={submitted}
                  value={shortVal}
                  onChange={(e) => setShortVal(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !submitted) handleSubmitRetest();
                  }}
                  placeholder="Nhập đáp số trả thù (chấp nhận cả dấu . và ,)..."
                  className="w-full sm:w-96 px-4 py-2.5 rounded-[14px] surface-soft border-2 border-[#1B2430] dark:border-[#E5C54A] font-mono text-sm font-extrabold"
                />
              )}

              {submitted && (
                <div className="nb-reading-zone p-4 rounded-2xl bg-[#FAF7F0] dark:bg-[#171B22] border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] space-y-2 text-xs sm:text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5 font-extrabold">
                      {passedLast ? (
                        <>
                          <CheckCircle2 className="w-4 h-4 text-[#2F6F4E]" />
                          <span className="text-[#2F6F4E] dark:text-[#6EE7A8]">
                            Chuẩn xác ({lastScoreNote})! Đã nâng mốc lịch ôn 1–3–7 ngày.
                          </span>
                        </>
                      ) : (
                        <>
                          <XCircle className="w-4 h-4 text-[#E11D48]" />
                          <span className="text-[#E11D48] dark:text-rose-400">
                            Chưa đúng ({lastScoreNote}) — Đã đặt lại mốc ôn hôm nay.
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <p>
                    <MathText text={activeQ.explanation} />
                  </p>
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-1">
                {!submitted ? (
                  <button
                    type="button"
                    onClick={handleSubmitRetest}
                    className="nb-btn bg-[#E11D48] text-white px-5 py-2 text-xs"
                  >
                    ✓ Kiểm tra trả thù
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRetestIdx((prev) => prev + 1);
                      resetInputs();
                    }}
                    className="nb-btn nb-btn-primary px-5 py-2 text-xs"
                  >
                    Câu trả thù tiếp theo →
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Sub-view 2: Error_Log Table & 1-3-7 Schedule + Sync */}
      {subView === 'errorlog' && (
        <section className="nb-card-sm p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['Tất cả', 'Toán học', 'Hóa học', 'Sinh học'] as LogSubjectFilter[]).map(
                  (flt) => (
                    <button
                      key={flt}
                      type="button"
                      onClick={() => setLogFilter(flt)}
                      className={`nb-btn px-3 py-1.5 text-xs ${
                        logFilter === flt ? 'nb-btn-primary' : 'nb-btn-soft'
                      }`}
                    >
                      {flt}
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                onClick={() => setLogDueOnly((prev) => !prev)}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  logDueOnly
                    ? 'bg-[#E11D48] text-white border-[#1B2430]'
                    : 'nb-btn-soft'
                }`}
              >
                📅 Đến hạn hôm nay ({dueErrorLogsCount})
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddLog((prev) => !prev)}
                className="nb-btn nb-btn-soft px-3 py-1.5 text-xs"
              >
                {showAddLog ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>Ghi lỗi thủ công</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredLogs.length === 0}
                className="nb-btn nb-btn-soft px-3 py-1.5 text-xs disabled:opacity-45"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Xuất .CSV</span>
              </button>

              <button
                type="button"
                onClick={handlePushAllErrorLogs}
                disabled={pushingLogs || errorLogs.length === 0}
                className="nb-btn nb-btn-primary px-3.5 py-1.5 text-xs disabled:opacity-50"
              >
                {pushingLogs ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <CloudUpload className="w-3.5 h-3.5" />
                )}
                <span>Đẩy lên Sheet Error_Log</span>
              </button>
            </div>
          </div>

          {showAddLog && (
            <form
              onSubmit={handleAddManual}
              className="p-4 rounded-2xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={manualSubject}
                  onChange={(e) => setManualSubject(e.target.value as B00Subject)}
                  className="px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-bold"
                >
                  <option value="Toán học">Toán học</option>
                  <option value="Hóa học">Hóa học</option>
                  <option value="Sinh học">Sinh học</option>
                </select>
                <input
                  type="text"
                  value={manualTopic}
                  onChange={(e) => setManualTopic(e.target.value)}
                  placeholder="Chuyên đề (vd: Điện phân CuSO₄)"
                  className="sm:col-span-2 px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                />
              </div>
              <input
                type="text"
                value={manualCause}
                onChange={(e) => setManualCause(e.target.value)}
                placeholder="Nguyên nhân sai / Câu hỏi bị dính bẫy..."
                className="w-full px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
              />
              <input
                type="text"
                value={manualAction}
                onChange={(e) => setManualAction(e.target.value)}
                placeholder="Quy tắc khắc phục để không lặp lại..."
                className="w-full px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  className="nb-btn nb-btn-primary px-4 py-1.5 text-xs"
                >
                  Lưu vào Error_Log
                </button>
              </div>
            </form>
          )}

          {filteredLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#596473] dark:text-[#A8B2C1]">
              Chưa có dòng lỗi nào trong bộ lọc này. Câu sai từ <strong>Đấu Trường B00</strong> và <strong>Phá Án B00</strong> sẽ tự động lưu và gắn lịch ôn 1–3–7 ngày tại đây.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredLogs.map((entry) => {
                const due = !entry.resolved && isDueForReview(entry.nextReviewDate, todayIso);
                return (
                  <article
                    key={entry.id}
                    className={`p-3.5 rounded-2xl border-2 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs ${
                      entry.resolved
                        ? 'surface-soft border-[#1B2430]/15 opacity-65'
                        : due
                          ? 'nb-trap-box'
                          : 'surface-soft border-[#1B2430]/25 dark:border-[#3E4A5E]'
                    }`}
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                        <span className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                          {entry.subject}
                        </span>
                        <span>·</span>
                        <span>{entry.source}</span>
                        <span>·</span>
                        <span>{entry.topic}</span>
                        <span>·</span>
                        <span>{entry.date}</span>
                        {!entry.resolved && entry.nextReviewDate && (
                          <span
                            className={`font-bold ${
                              due
                                ? 'text-[#E11D48] dark:text-rose-400'
                                : 'text-[#B45309] dark:text-[#FDE46B]'
                            }`}
                          >
                            · {due ? '📅 Cần ôn hôm nay' : `Ôn lại: ${entry.nextReviewDate}`} (1–3–7)
                          </span>
                        )}
                        {entry.synced && (
                          <span className="text-[#2F6F4E] dark:text-[#6EE7A8] font-bold">
                            · Đã đồng bộ Sheet
                          </span>
                        )}
                      </div>
                      <p className="font-bold leading-relaxed">
                        {entry.rootCause}
                      </p>
                      <p className="text-[#596473] dark:text-[#CBD5E1] leading-relaxed">
                        <strong className="text-[#2F6F4E] dark:text-[#6EE7A8]">
                          Khắc phục:{' '}
                        </strong>
                        {entry.action}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={variantBusyId !== null}
                        onClick={() => void handleGenerateVariantFromLog(entry)}
                        className="nb-btn bg-[#E11D48] text-white px-2.5 py-1.5 text-[11px] disabled:opacity-60"
                      >
                        {variantBusyId === entry.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Dna className="w-3 h-3" />
                        )}
                        <span>🧬 Biến thể cùng bẫy</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleResolveError(entry.id)}
                        className={`nb-btn px-2.5 py-1.5 text-[11px] ${
                          entry.resolved
                            ? 'bg-[#DCFCE7] dark:bg-emerald-950/40 text-[#166534] dark:text-emerald-300 border-[#16A34A]'
                            : 'nb-btn-soft'
                        }`}
                      >
                        {entry.resolved ? '✓ Đã khắc phục' : 'Đánh dấu xong'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteError(entry.id)}
                        aria-label="Xóa dòng lỗi"
                        className="p-1.5 rounded-lg text-[#596473] hover:text-[#E11D48] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
