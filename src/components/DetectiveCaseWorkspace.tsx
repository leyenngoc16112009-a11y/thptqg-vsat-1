import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  Loader2,
  Search,
  BookmarkPlus,
  Check,
  RotateCcw,
} from 'lucide-react';
import { MathText } from './MathText';
import type {
  B00Subject,
  ConceptLookupResult,
  DetectiveCase,
  ErrorLogEntry,
  FormulaFilter,
} from '../types/b00';
import {
  getCachedConceptLookup,
  saveConceptLookupToCache,
} from '../utils/aiCache';

interface DetectiveCaseWorkspaceProps {
  cases: DetectiveCase[];
  onAddCase: (newCase: DetectiveCase) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onRecordErrorLog: (entry: Omit<ErrorLogEntry, 'id' | 'date' | 'synced'>) => void;
  onSaveConceptToAnki: (concept: ConceptLookupResult) => void;
  savedFronts: Set<string>;
  onNotify: (msg: string) => void;
}

const SUBJECTS: B00Subject[] = ['Sinh học', 'Hóa học', 'Toán học'];

const SUBJECT_HINTS: Record<B00Subject, string> = {
  'Sinh học': 'Ca bệnh, phả hệ, Operon Lac, thí nghiệm phân tử',
  'Hóa học': 'Chuỗi phản ứng ester/peptit, pin điện, điện phân, chuẩn độ',
  'Toán học': 'Bài toán thực tế tối ưu, tích phân, xác suất Bayes',
};

export const DetectiveCaseWorkspace: React.FC<DetectiveCaseWorkspaceProps> = ({
  cases,
  onAddCase,
  onOpenFormulaForSubject,
  onRecordErrorLog,
  onSaveConceptToAnki,
  savedFronts,
  onNotify,
}) => {
  const [selectedSubject, setSelectedSubject] = useState<B00Subject>('Sinh học');
  const [topicPrompt, setTopicPrompt] = useState('');
  const [generating, setGenerating] = useState(false);

  const [activeCaseId, setActiveCaseId] = useState<string>(cases[0]?.id ?? '');
  const [answersByCase, setAnswersByCase] = useState<
    Record<string, Record<number, number>>
  >({});

  // Concept Lookup & 1-Tap Anki state
  const [conceptQuery, setConceptQuery] = useState('');
  const [conceptLoading, setConceptLoading] = useState(false);
  const [conceptResult, setConceptResult] = useState<ConceptLookupResult | null>(
    null
  );
  const [conceptError, setConceptError] = useState('');

  const subjectCases = useMemo(
    () => cases.filter((c) => c.subject === selectedSubject),
    [cases, selectedSubject]
  );

  const activeCase = useMemo(() => {
    const found = subjectCases.find((c) => c.id === activeCaseId);
    return found ?? subjectCases[0] ?? cases[0] ?? null;
  }, [subjectCases, activeCaseId, cases]);

  const caseAnswers = activeCase ? answersByCase[activeCase.id] ?? {} : {};
  const answeredCount = Object.keys(caseAnswers).length;
  const visibleStepsCount = activeCase
    ? Math.min(answeredCount + 1, activeCase.steps.length)
    : 0;

  const handleSelectSubject = (subj: B00Subject) => {
    setSelectedSubject(subj);
    const first = cases.find((c) => c.subject === subj);
    if (first) setActiveCaseId(first.id);
    setConceptResult(null);
    setConceptError('');
  };

  const handleGenerateNewCase = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setGenerating(true);
    try {
      const res = await fetch('/api/generate-case', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: selectedSubject,
          topic: topicPrompt.trim(),
        }),
      });
      const data = (await res.json()) as {
        caseStudy?: DetectiveCase;
        error?: string;
      };
      if (!res.ok || !data.caseStudy) {
        throw new Error(data.error || 'Không thể tạo hồ sơ phá án mới.');
      }
      onAddCase(data.caseStudy);
      setActiveCaseId(data.caseStudy.id);
      setTopicPrompt('');
      onNotify(`Đã tạo hồ sơ phá án mới môn ${selectedSubject} (gemini-3.5-flash-lite).`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối Gemini AI.';
      onNotify(msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleAnswerStep = (stepIndex: number, optionIndex: number) => {
    if (!activeCase) return;
    if (caseAnswers[stepIndex] !== undefined) return;

    setAnswersByCase((prev) => ({
      ...prev,
      [activeCase.id]: {
        ...(prev[activeCase.id] ?? {}),
        [stepIndex]: optionIndex,
      },
    }));

    const step = activeCase.steps[stepIndex];
    if (optionIndex !== step.answer) {
      onRecordErrorLog({
        source: 'Phá Án B00',
        subject: activeCase.subject,
        topic: activeCase.topicTag,
        errorType: 'Sai suy luận tình huống',
        rootCause: `${activeCase.title} — ${step.q} (Chọn nhầm: "${step.options[optionIndex]}")`,
        confidence: 'Med',
        action: step.trap || step.explain,
      });
      onNotify('Sai bước suy luận — Đã tự động ghi vào Error_Log để ôn lại.');
    }
  };

  const handleResetCase = () => {
    if (!activeCase) return;
    setAnswersByCase((prev) => {
      const copy = { ...prev };
      delete copy[activeCase.id];
      return copy;
    });
  };

  const handleLookupConcept = async (termOverride?: string) => {
    const term = (termOverride ?? conceptQuery).trim();
    if (!term || !activeCase) {
      setConceptError('Nhập một khái niệm hoặc bấm từ khóa gợi ý bên trên.');
      return;
    }
    if (termOverride) setConceptQuery(termOverride);

    const cached = getCachedConceptLookup(activeCase.subject, term);
    if (cached) {
      setConceptError('');
      setConceptResult(cached);
      onNotify(`⚡ Đã trả kết quả "${cached.term}" từ bộ nhớ đệm 0ms (b00_ai_cache_v1).`);
      return;
    }

    setConceptLoading(true);
    setConceptError('');
    try {
      const res = await fetch('/api/lookup-concept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          term,
          subject: activeCase.subject,
          contextTitle: activeCase.title,
        }),
      });
      const data = (await res.json()) as {
        concept?: ConceptLookupResult;
        error?: string;
      };
      if (!res.ok || !data.concept) {
        throw new Error(data.error || 'Không tra cứu được khái niệm.');
      }
      saveConceptLookupToCache(activeCase.subject, term, data.concept);
      setConceptResult(data.concept);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Lỗi kết nối tra cứu AI.';
      setConceptError(msg);
    } finally {
      setConceptLoading(false);
    }
  };

  const isConceptSaved = conceptResult
    ? savedFronts.has(conceptResult.ankiFront.trim().toLowerCase())
    : false;

  return (
    <div className="space-y-4">
      {/* Control Header */}
      <section className="nb-card-sm nb-card-chem p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="nb-eyebrow text-[#8A4B2A] dark:text-[#FFD5B8]">
              HỒ SƠ TÌNH HUỐNG THỰC TIỄN • SPLIT-PANE 2 CỘT
            </div>
            <h1 className="font-display font-extrabold text-base sm:text-lg tracking-tight text-[#1B2430] dark:text-[#F1EFE9]">
              🕵️ <mark className="mark-yellow">Phá Án B00</mark>
            </h1>
            <p className="text-xs text-[#4A5568] dark:text-[#AEB7C4] mt-0.5">
              Rèn suy luận liên kết dữ kiện · Câu sai tự động ghi vào{' '}
              <span className="font-mono font-bold">Error_Log</span>
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Chọn môn phá án B00"
            className="flex flex-wrap items-center gap-1.5"
          >
            {SUBJECTS.map((subj) => {
              const active = selectedSubject === subj;
              return (
                <button
                  key={subj}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSelectSubject(subj)}
                  className={`nb-btn px-3.5 py-1.5 text-xs font-display font-bold whitespace-nowrap shrink-0 ${
                    active ? 'nb-btn-yellow' : 'nb-btn-soft'
                  }`}
                >
                  {subj}
                </button>
              );
            })}
          </div>
        </div>

        {/* AI Generator Bar */}
        <form
          onSubmit={handleGenerateNewCase}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={topicPrompt}
            onChange={(e) => setTopicPrompt(e.target.value)}
            placeholder={`Chủ đề muốn phá án (${SUBJECT_HINTS[selectedSubject]})...`}
            className="flex-1 min-h-[44px] px-3.5 py-2.5 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs sm:text-sm"
          />
          <button
            type="submit"
            disabled={generating}
            className="nb-btn nb-btn-primary min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 disabled:opacity-60 text-xs sm:text-sm font-display font-bold whitespace-nowrap shrink-0"
          >
            {generating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            <span>
              {generating ? 'Đang lập hồ sơ AI...' : '🕵️ Tạo hồ sơ phá án mới'}
            </span>
          </button>
        </form>

        {/* Case Switcher Strip */}
        <div className="flex flex-wrap items-center gap-2">
          {subjectCases.map((cs) => {
            const active = activeCase?.id === cs.id;
            return (
              <button
                key={cs.id}
                type="button"
                onClick={() => {
                  setActiveCaseId(cs.id);
                  setConceptResult(null);
                }}
                className={`nb-btn min-h-[40px] px-3.5 py-1.5 text-xs font-display font-bold text-left ${
                  active ? 'nb-btn-yellow' : 'nb-btn-soft'
                }`}
              >
                {cs.title}
              </button>
            );
          })}
        </div>
      </section>

      {/* Split-Pane 2-Column Case Workspace */}
      {activeCase && (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Left Column (Clean Paper Sticky Dossier) */}
          <aside className="md:col-span-5 md:sticky md:top-[70px] md:max-h-[calc(100vh-86px)] md:overflow-y-auto nb-card-sm nb-card-bio p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E]">
              <div className="nb-eyebrow text-[#2F6F4E] dark:text-[#B8F0A8]">
                {activeCase.subject} • {activeCase.topicTag}
              </div>

              <button
                type="button"
                onClick={() => onOpenFormulaForSubject(activeCase.subject, '')}
                className="nb-btn nb-btn-yellow min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-display font-bold whitespace-nowrap shrink-0"
              >
                <span>📐 Tra công thức ({activeCase.subject})</span>
              </button>
            </div>

            <div className="space-y-2.5 nb-reading-zone">
              <h2 className="font-display font-extrabold text-base sm:text-lg leading-snug text-[#1B2430] dark:text-[#F1EFE9]">
                <MathText text={activeCase.title} />
              </h2>
              <p className="text-[15px] leading-[1.68] text-[#1B2430] dark:text-[#F1EFE9]">
                <MathText text={activeCase.story} />
              </p>
            </div>

            <div className="p-4 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border border-[#1B2430]/25 dark:border-[#3E4A5E] space-y-2 nb-reading-zone">
              <div className="nb-eyebrow text-[#2F6F4E] dark:text-[#B8F0A8]">
                HỒ SƠ DỮ KIỆN &amp; KẾT QUẢ ĐO ĐẠC
              </div>
              <ul className="space-y-1.5 text-[14px] leading-[1.65] text-[#1B2430] dark:text-[#F1EFE9] list-disc pl-4">
                {activeCase.clues.map((clue, idx) => (
                  <li key={idx}>
                    <MathText text={clue} />
                  </li>
                ))}
              </ul>
            </div>

            {activeCase.keywords.length > 0 && (
              <div className="space-y-2 pt-1">
                <div className="text-xs font-display font-bold text-[#4A5568] dark:text-[#AEB7C4]">
                  Bấm khái niệm để tra nhanh &amp; nạp Anki:
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeCase.keywords.map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      onClick={() => handleLookupConcept(kw)}
                      className="nb-btn nb-btn-soft min-h-[36px] px-3 py-1 text-xs font-display font-bold"
                    >
                      🔍 {kw}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </aside>

          {/* Right Column: Deduction Steps + Concept Lookup & 1-Tap Anki */}
          <div className="md:col-span-7 space-y-4">
            {/* Deduction Questions Card */}
            <section className="nb-card-sm nb-card-math p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-display font-extrabold text-sm sm:text-base text-[#1B2430] dark:text-[#F1EFE9]">
                    Chuỗi câu hỏi suy luận phá án
                  </h3>
                  <p className="text-xs text-[#4A5568] dark:text-[#AEB7C4] tabular-nums">
                    Tiến độ: {answeredCount}/{activeCase.steps.length} bước
                  </p>
                </div>
                {answeredCount > 0 && (
                  <button
                    type="button"
                    onClick={handleResetCase}
                    className="nb-btn nb-btn-soft inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-display font-bold"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Làm lại hồ sơ</span>
                  </button>
                )}
              </div>

              <div className="space-y-4 nb-reading-zone">
                {activeCase.steps.slice(0, visibleStepsCount).map((step, si) => {
                  const chosen = caseAnswers[si];
                  const isAnswered = chosen !== undefined;
                  const isCorrect = chosen === step.answer;

                  return (
                    <div
                      key={si}
                      className="p-4 rounded-[16px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] space-y-3"
                    >
                      <div className="font-display font-bold text-[15px] leading-snug text-[#1B2430] dark:text-[#F1EFE9]">
                        <MathText text={step.q} />
                      </div>

                      <div className="space-y-2.5">
                        {step.options.map((opt, oi) => {
                          let stateCls =
                            'bg-white dark:bg-[#212731] border-2 border-[#1B2430] dark:border-[#3E4A5E] hover:bg-[#F3EEE2] dark:hover:bg-[#28303D] text-[#1B2430] dark:text-[#F1EFE9]';
                          if (isAnswered) {
                            if (oi === step.answer) {
                              stateCls =
                                'bg-[#DCFCE7] dark:bg-emerald-950/50 border-2 border-[#16A34A] text-[#14532D] dark:text-emerald-200 font-bold';
                            } else if (oi === chosen) {
                              stateCls =
                                'bg-[#FFE4E6] dark:bg-rose-950/50 border-2 border-[#E11D48] text-[#9F1239] dark:text-rose-200 font-bold';
                            } else {
                              stateCls =
                                'bg-white/60 dark:bg-[#212731]/60 border-2 border-[#1B2430]/20 dark:border-[#3E4A5E]/50 opacity-65';
                            }
                          }
                          const letter = String.fromCharCode(65 + oi);
                          return (
                            <button
                              key={oi}
                              type="button"
                              disabled={isAnswered}
                              onClick={() => handleAnswerStep(si, oi)}
                              className={`w-full min-h-[48px] text-left p-3.5 rounded-[14px] text-[14.5px] flex items-start gap-2.5 transition-colors ${
                                isAnswered ? 'cursor-default' : 'cursor-pointer'
                              } ${stateCls}`}
                            >
                              <span className="font-mono font-extrabold text-xs shrink-0 mt-0.5">
                                {letter}.
                              </span>
                              <span>
                                <MathText text={opt} />
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {isAnswered && (
                        <div className="space-y-2 pt-1">
                          <div className="p-3 rounded-[12px] bg-[#DCFCE7]/65 dark:bg-emerald-950/30 border-2 border-[#16A34A]/60 text-[13.5px] leading-relaxed text-[#1B2430] dark:text-[#F1EFE9]">
                            <span className="font-display font-extrabold text-[#14532D] dark:text-emerald-300">
                              {isCorrect ? '✓ Suy luận chính xác: ' : '✕ Đáp án chuẩn: '}
                            </span>
                            <MathText text={step.explain} />
                          </div>

                          <div className="nb-trap-box p-3 text-[13px] leading-relaxed text-[#9F1239] dark:text-rose-100">
                            <span className="font-display font-extrabold text-[#E11D48] dark:text-rose-400">
                              ⚠️ Bẫy đề thi:{' '}
                            </span>
                            <MathText text={step.trap} />
                            {!isCorrect && (
                              <span className="block mt-1 font-mono text-[11px] font-bold text-[#E11D48] dark:text-rose-300">
                                Đã tự động đẩy câu sai này vào Error_Log.
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Concept Lookup & 1-Tap Anki Panel */}
            <section className="nb-card-sm nb-card-bio p-5 space-y-3.5">
              <div>
                <h3 className="font-display font-extrabold text-sm sm:text-base text-[#1B2430] dark:text-[#F1EFE9]">
                  🔍 Tra khái niệm &amp; Nạp 1 chạm vào Anki
                </h3>
                <p className="text-xs text-[#4A5568] dark:text-[#AEB7C4] mt-0.5">
                  Gặp thuật ngữ lạ trong ca phá án? Tra nghĩa bản chất ngay tại đây và lưu 1 chạm sang Bộ thẻ Anki.
                </p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleLookupConcept();
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#4A5568] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={conceptQuery}
                    onChange={(e) => setConceptQuery(e.target.value)}
                    placeholder={`Nhập khái niệm ${activeCase.subject} cần tra (vd: Allolactose, Ester phenol, Độ đặc hiệu)...`}
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs sm:text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={conceptLoading}
                  className="nb-btn nb-btn-primary min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 disabled:opacity-60 text-xs font-display font-bold whitespace-nowrap shrink-0"
                >
                  {conceptLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  <span>{conceptLoading ? 'Đang tra...' : 'Tra khái niệm'}</span>
                </button>
              </form>

              {conceptError && (
                <p className="text-xs font-bold text-[#E11D48] dark:text-rose-400">
                  {conceptError}
                </p>
              )}

              {conceptResult && (
                <div className="p-4 rounded-[14px] bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-[#1B2430]/30 dark:border-[#3E4A5E] space-y-3 nb-reading-zone">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="nb-eyebrow text-[#2F6F4E] dark:text-[#B8F0A8]">
                        {conceptResult.subject} • TRA CỨU NHANH AI
                      </div>
                      <h4 className="font-display font-extrabold text-sm sm:text-base text-[#1B2430] dark:text-[#F1EFE9]">
                        <mark className="mark-yellow">{conceptResult.term}</mark>
                      </h4>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSaveConceptToAnki(conceptResult)}
                      className={`nb-btn inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-display font-bold whitespace-nowrap shrink-0 ${
                        isConceptSaved ? '!bg-[#DCFCE7] !text-[#14532D]' : 'nb-btn-primary'
                      }`}
                    >
                      {isConceptSaved ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <BookmarkPlus className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isConceptSaved ? 'Đã nạp vào Anki' : '➕ Nạp 1 chạm vào Anki'}
                      </span>
                    </button>
                  </div>

                  <p className="text-[14.5px] leading-[1.65] text-[#1B2430] dark:text-[#F1EFE9]">
                    <MathText text={conceptResult.definition} />
                  </p>

                  <div className="formula-math-box border-2 rounded-[12px] p-3.5 text-[15px] sm:text-base leading-[1.7] formula-math-scroll">
                    <MathText text={conceptResult.mechanism} />
                  </div>

                  <div className="nb-trap-box p-3 text-xs text-[#9F1239] dark:text-rose-100">
                    <span className="font-display font-extrabold text-[#E11D48] dark:text-rose-400">
                      ⚠️ Bẫy đề thi:{' '}
                    </span>
                    <MathText text={conceptResult.examTrap} />
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
