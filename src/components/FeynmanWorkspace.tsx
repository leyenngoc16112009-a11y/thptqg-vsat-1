import React, { useState } from 'react';
import {
  Copy,
  Send,
  Loader2,
  Award,
  Sparkles,
  Check,
  BookmarkPlus,
  X,
} from 'lucide-react';
import { FEYNMAN_TOPICS_BY_SUBJECT } from '../data/b00Modules';
import { MathText } from './MathText';
import type { AnkiCard, B00Subject, FormulaFilter } from '../types/b00';
import { buildLessonTag } from '../utils/youtubeHelper';

interface FeynmanMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface FeynmanWorkspaceProps {
  initialSubject?: B00Subject;
  initialTopic?: string;
  onAwardXp: (amount: number, reason: string) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onSaveGapToAnki: (card: Omit<AnkiCard, 'id' | 'createdAt'>) => boolean;
  onNotify: (msg: string) => void;
}

const PERSONAS = [
  {
    id: 'trap_hunter',
    label: '🎯 Thợ săn bẫy',
    buddy: 'Thợ săn bẫy B00',
    desc: 'Hỏi ngắn xoáy bản chất & bẫy đề thi',
  },
  {
    id: 'clueless',
    label: '🐣 Bạn Ngáo Ngơ',
    buddy: 'Bạn Ngáo Ngơ (Feynman)',
    desc: 'Hỏi ngây thơ để bạn giảng thật dễ hiểu',
  },
  {
    id: 'exam_pro',
    label: '⚡ Giám khảo VSAT',
    buddy: 'Giám khảo VSAT',
    desc: 'Chấm chặt câu chữ & điều kiện áp dụng',
  },
  {
    id: 'clinical',
    label: '🩺 Ứng dụng B00',
    buddy: 'Cố vấn Y – Hóa – Sinh',
    desc: 'Liên hệ thực tiễn y sinh & thí nghiệm',
  },
] as const;

const SUBJECTS: B00Subject[] = ['Toán học', 'Hóa học', 'Sinh học'];

function buildOpeningPrompt(
  mode: 'core_qa' | 'feynman',
  subject: B00Subject,
  topic: string
): string {
  if (mode === 'feynman') {
    return `Chế độ 🐣 Feynman ("Bạn Ngáo Ngơ") — "${topic}" (${subject}): Tớ mới học bài này mà rối quá! Cậu giảng ngắn gọn trong 2–3 câu bằng ví dụ đời thường xem bản chất gốc của "${topic}" là gì với?`;
  }
  return `Chế độ 🎯 Hỏi Đáp Trọng Tâm — "${topic}" (${subject}): Không cần viết dài dòng — trả lời ngắn đúng 1–2 ý thôi: Trong "${topic}", bẫy lý thuyết hoặc điều kiện áp dụng nào khiến thí sinh B00 mất điểm oan nhiều nhất? (Hoặc bấm "Hỏi câu bẫy mới" để AI chủ động ra câu hỏi ngay!)`;
}

export const FeynmanWorkspace: React.FC<FeynmanWorkspaceProps> = ({
  initialSubject = 'Hóa học',
  initialTopic,
  onAwardXp,
  onOpenFormulaForSubject,
  onSaveGapToAnki,
  onNotify,
}) => {
  // Default: 🎯 Hỏi Đáp Trọng Tâm
  const [mode, setMode] = useState<'core_qa' | 'feynman'>('core_qa');
  const [subject, setSubject] = useState<B00Subject>(initialSubject);
  const [topic, setTopic] = useState<string>(
    initialTopic || FEYNMAN_TOPICS_BY_SUBJECT[initialSubject][0]
  );
  const [customTopic, setCustomTopic] = useState('');
  const [personaId, setPersonaId] = useState<string>('trap_hunter');

  const [messages, setMessages] = useState<FeynmanMessage[]>(() => [
    {
      id: 'init_0',
      role: 'assistant',
      text: buildOpeningPrompt(
        'core_qa',
        initialSubject,
        initialTopic || FEYNMAN_TOPICS_BY_SUBJECT[initialSubject][0]
      ),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);

  // Quick-save Knowledge Gap -> Anki Card modal/panel
  const [showGapAnkiForm, setShowGapAnkiForm] = useState(false);
  const [gapFront, setGapFront] = useState('');
  const [gapBack, setGapBack] = useState('');

  const curPersona = PERSONAS.find((p) => p.id === personaId) ?? PERSONAS[0];
  const topicsList = FEYNMAN_TOPICS_BY_SUBJECT[subject];

  const resetThread = (
    nextMode: 'core_qa' | 'feynman',
    nextSub: B00Subject,
    nextTopic: string
  ) => {
    setMessages([
      {
        id: `init_${Date.now()}`,
        role: 'assistant',
        text: buildOpeningPrompt(nextMode, nextSub, nextTopic),
      },
    ]);
    setShowGapAnkiForm(false);
  };

  const sendMessageToAi = async (
    textToSend: string,
    hideAsUserBubble = false,
    modeOverride?: 'core_qa' | 'feynman',
    personaOverride?: string
  ) => {
    const clean = textToSend.trim();
    if (!clean || loading) return;

    const activeMode = modeOverride ?? mode;
    const activePersona = personaOverride ?? personaId;

    const nextMessages: FeynmanMessage[] = hideAsUserBubble
      ? messages
      : [...messages, { id: `u_${Date.now()}`, role: 'user', text: clean }];
    if (!hideAsUserBubble) {
      setMessages(nextMessages);
      setInput('');
    }

    setLoading(true);
    try {
      const res = await fetch('/api/feynman-coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: activeMode,
          subject,
          topic,
          persona: activePersona,
          message: clean,
          history: nextMessages.slice(-6).map((m) => ({
            role: m.role,
            text: m.text,
          })),
        }),
      });
      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || 'Không nhận được phản hồi từ gia sư AI.');
      }
      setMessages((prev) => [
        ...prev,
        { id: `a_${Date.now()}`, role: 'assistant', text: data.reply as string },
      ]);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi kết nối gia sư Feynman AI.');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenGapAnkiSaver = (specificAssistantText?: string) => {
    const lastAssistant =
      specificAssistantText ||
      [...messages].reverse().find((m) => m.role === 'assistant')?.text ||
      '';
    const lastUser =
      [...messages].reverse().find((m) => m.role === 'user')?.text || '';

    setGapFront(
      lastUser
        ? `Điểm hổng (${topic}): ${lastUser.slice(0, 120)}`
        : `Bẫy trọng tâm — ${topic} (${subject})`
    );
    setGapBack(lastAssistant.slice(0, 600));
    setShowGapAnkiForm(true);
  };

  const handleConfirmSaveGapAnki = (e: React.FormEvent) => {
    e.preventDefault();
    const front = gapFront.trim();
    const back = gapBack.trim();
    if (!front || !back) {
      onNotify('Nhập đầy đủ Mặt trước và Mặt sau trước khi lưu thẻ Anki.');
      return;
    }
    const added = onSaveGapToAnki({
      subject,
      topic,
      front,
      back,
      tags: `${buildLessonTag(subject, topic)} DiemHong_Feynman`,
    });
    if (added) {
      setShowGapAnkiForm(false);
      setGapFront('');
      setGapBack('');
    }
  };

  const handleCopyObsidian = async () => {
    const md = [
      `# ${mode === 'feynman' ? 'Feynman (Bạn Ngáo Ngơ)' : 'Hỏi Đáp Trọng Tâm'} — ${topic}`,
      `- Môn: #${subject.replace(/\s+/g, '_')} #B00_Arena`,
      `- Chế độ: ${curPersona.label}`,
      '',
      ...messages.map(
        (m) => `**${m.role === 'user' ? 'Bạn' : curPersona.buddy}:** ${m.text}`
      ),
    ].join('\n\n');
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedMd(true);
    window.setTimeout(() => setCopiedMd(false), 2000);
    onNotify('📋 Đã copy ghi chú Markdown cho Obsidian.');
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left Sidebar: Mode + Subject + Persona + Topic */}
      <aside className="lg:col-span-4 lg:sticky lg:top-[76px] nb-card-sm nb-card-bio p-4 space-y-4">
        <div>
          <div className="nb-eyebrow mb-0.5">ÔN SÂU BẢN CHẤT</div>
          <h1 className="font-display font-extrabold text-base">
            🐣 <mark className="mark-yellow">Feynman</mark> &amp; 🎯 Hỏi Đáp Trọng Tâm
          </h1>
          <p className="text-xs text-[#596473] dark:text-[#A8B2C1] mt-0.5">
            Mặc định AI đặt từng câu hỏi ngắn xoáy bản chất &amp; bẫy đề; chuyển nhanh sang &ldquo;Bạn Ngáo Ngơ&rdquo; bất cứ lúc nào
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => {
              setMode('core_qa');
              setPersonaId('trap_hunter');
              resetThread('core_qa', subject, topic);
            }}
            className={`nb-btn px-2.5 py-2 text-xs ${
              mode === 'core_qa' ? 'nb-btn-primary' : 'nb-btn-soft'
            }`}
          >
            🎯 Hỏi Đáp Trọng Tâm
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('feynman');
              setPersonaId('clueless');
              resetThread('feynman', subject, topic);
            }}
            className={`nb-btn px-2.5 py-2 text-xs ${
              mode === 'feynman' ? 'nb-btn-primary' : 'nb-btn-soft'
            }`}
          >
            🐣 Feynman (&ldquo;Bạn Ngáo Ngơ&rdquo;)
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {SUBJECTS.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => {
                setSubject(subj);
                const firstTopic = FEYNMAN_TOPICS_BY_SUBJECT[subj][0];
                setTopic(firstTopic);
                resetThread(mode, subj, firstTopic);
              }}
              className={`nb-btn px-2 py-1.5 text-xs ${
                subject === subj ? 'nb-btn-yellow' : 'nb-btn-soft'
              }`}
            >
              {subj}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {PERSONAS.map((p) => {
            const active = personaId === p.id;
            const isTrap = p.id === 'trap_hunter';
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPersonaId(p.id)}
                className={`p-2.5 rounded-xl border-2 text-left transition-all cursor-pointer ${
                  active
                    ? isTrap
                      ? 'bg-[#FFE4E6] dark:bg-rose-950/55 text-[#9F1239] dark:text-rose-200 border-[#E11D48] shadow-[2px_2px_0_#E11D48]'
                      : 'bg-[#2F6F4E] text-white border-[#1B2430] shadow-[2px_2px_0_#1B2430]'
                    : 'surface-soft border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                }`}
              >
                <div className="text-xs font-extrabold">{p.label}</div>
                <div
                  className={`text-[10px] mt-0.5 line-clamp-1 ${
                    active ? 'opacity-85' : 'text-[#596473] dark:text-[#A8B2C1]'
                  }`}
                >
                  {p.desc}
                </div>
              </button>
            );
          })}
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold text-[#596473] dark:text-[#A8B2C1]">
            Chọn chuyên đề B00 ({topicsList.length})
          </div>
          <div className="space-y-1 max-h-48 overflow-y-auto pr-0.5">
            {topicsList.map((tp) => (
              <button
                key={tp}
                type="button"
                onClick={() => {
                  setTopic(tp);
                  resetThread(mode, subject, tp);
                }}
                className={`w-full text-left px-3 py-1.5 rounded-xl border-2 text-xs font-bold transition-all cursor-pointer ${
                  topic === tp
                    ? 'bg-[#FDE46B]/55 dark:bg-[#2F6F4E]/35 border-[#1B2430] dark:border-[#E5C54A] text-[#1B2430] dark:text-[#F1EFE9]'
                    : 'surface-soft border-[#1B2430]/20 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                }`}
              >
                {tp}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!customTopic.trim()) return;
              const next = customTopic.trim();
              setTopic(next);
              setCustomTopic('');
              resetThread(mode, subject, next);
            }}
            className="flex gap-1.5 pt-1"
          >
            <input
              type="text"
              value={customTopic}
              onChange={(e) => setCustomTopic(e.target.value)}
              placeholder="+ Gõ chuyên đề khác rồi Enter..."
              className="flex-1 px-3 py-1.5 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
            />
          </form>
        </div>
      </aside>

      {/* Right Chat Workspace */}
      <section className="lg:col-span-8 nb-card-sm p-4 sm:p-5 flex flex-col gap-4 min-h-[68vh]">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b-2 border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E]">
          <div>
            <div className="text-xs font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
              {mode === 'feynman'
                ? '🐣 Feynman ("Bạn Ngáo Ngơ")'
                : '🎯 Hỏi Đáp Trọng Tâm'}{' '}
              · {curPersona.label}
            </div>
            <div className="text-xs text-[#596473] dark:text-[#A8B2C1]">
              Chuyên đề:{' '}
              <strong className="text-[#1B2430] dark:text-[#F1EFE9]">{topic}</strong>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenFormulaForSubject(subject, '')}
              className="nb-btn nb-btn-yellow px-2.5 py-1.5 text-xs"
            >
              📐 Tra công thức
            </button>
            <button
              type="button"
              onClick={handleCopyObsidian}
              className="nb-btn nb-btn-soft px-2.5 py-1.5 text-xs"
            >
              {copiedMd ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>
                {copiedMd ? 'Đã copy Markdown!' : '📋 Copy Markdown'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenGapAnkiSaver()}
              className="nb-btn nb-btn-soft px-2.5 py-1.5 text-xs"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-[#2F6F4E] dark:text-[#6EE7A8]" />
              <span>➕ Lưu điểm hổng Anki</span>
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() =>
                void sendMessageToAi(
                  `Hãy chủ động đặt ngay ĐÚNG 1 câu hỏi ngắn (1-2 câu) xoáy thẳng vào bản chất hoặc bẫy đề thi kinh điển về "${topic}" (${subject}) để tôi trả lời nhanh.`,
                  true
                )
              }
              className="nb-btn bg-[#FFE4E6] dark:bg-rose-950/45 text-[#E11D48] dark:text-rose-300 border-[#E11D48] px-2.5 py-1.5 text-xs"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Hỏi câu bẫy mới</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onAwardXp(
                  30,
                  `Chốt phiên ${mode === 'feynman' ? 'Feynman' : 'Hỏi Đáp Trọng Tâm'} (${topic})`
                )
              }
              className="nb-btn nb-btn-primary px-3 py-1.5 text-xs"
            >
              <Award className="w-3.5 h-3.5" />
              <span>Chốt phiên (+30 XP)</span>
            </button>
          </div>
        </div>

        {/* Inline Knowledge Gap -> Anki Quick Saver */}
        {showGapAnkiForm && (
          <form
            onSubmit={handleConfirmSaveGapAnki}
            className="p-3.5 rounded-2xl bg-[#FDE46B]/30 dark:bg-amber-950/25 border-2 border-[#1B2430] dark:border-[#E5C54A] space-y-2.5 text-xs"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-extrabold">
                ➕ Lưu điểm hổng kiến thức thành thẻ Anki ({subject} · {topic})
              </span>
              <button
                type="button"
                onClick={() => setShowGapAnkiForm(false)}
                aria-label="Đóng khung lưu Anki"
                className="p-1 rounded hover:bg-black/5 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <input
              type="text"
              value={gapFront}
              onChange={(e) => setGapFront(e.target.value)}
              placeholder="Mặt trước: Câu hỏi / Điểm hổng dễ nhầm..."
              className="w-full px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-semibold"
            />
            <textarea
              rows={3}
              value={gapBack}
              onChange={(e) => setGapBack(e.target.value)}
              placeholder="Mặt sau: Bản chất đúng & Key Rule chống bẫy..."
              className="w-full px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs leading-relaxed resize-y"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGapAnkiForm(false)}
                className="nb-btn nb-btn-soft px-3 py-1.5 text-xs"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="nb-btn nb-btn-primary px-3.5 py-1.5 text-xs"
              >
                Lưu vào Bộ thẻ Anki
              </button>
            </div>
          </form>
        )}

        {/* Messages Thread — Clean Reading Comfort */}
        <div className="flex-1 space-y-3 overflow-y-auto max-h-[52vh] pr-1">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] p-3.5 rounded-2xl text-xs sm:text-sm whitespace-pre-line leading-relaxed space-y-2 border-2 ${
                  m.role === 'user'
                    ? 'bg-[#2F6F4E] text-white border-[#1B2430] shadow-[3px_3px_0_#1B2430]'
                    : 'bg-[#FAF7F0] dark:bg-[#171B22] border-[#1B2430]/25 dark:border-[#3E4A5E] text-[#1B2430] dark:text-[#F1EFE9]'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[10px] font-extrabold opacity-75">
                    {m.role === 'user' ? 'Bạn' : curPersona.buddy}
                  </span>
                  {m.role === 'assistant' && m.id !== 'init_0' && (
                    <button
                      type="button"
                      onClick={() => handleOpenGapAnkiSaver(m.text)}
                      className="text-[10px] font-bold text-[#2F6F4E] dark:text-[#6EE7A8] hover:underline cursor-pointer"
                    >
                      ➕ Lưu thành Anki
                    </button>
                  )}
                </div>
                <div>
                  <MathText text={m.text} />
                </div>
              </div>
            </div>
          ))}
          {loading && (
            <div className="inline-flex items-center gap-2 text-xs text-[#596473] italic">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{curPersona.buddy} đang phản hồi...</span>
            </div>
          )}
        </div>

        {/* Input Composer (Enter submits immediately) */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessageToAi(input);
          }}
          className="flex gap-2 pt-2 border-t-2 border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E]"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              mode === 'feynman'
                ? 'Giảng ngắn gọn cho "Bạn Ngáo Ngơ" dễ hiểu nhất rồi nhấn Enter...'
                : 'Trả lời ngắn đúng trọng tâm / bẫy đề rồi nhấn Enter...'
            }
            className="flex-1 min-w-0 px-4 py-2.5 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs sm:text-sm focus:border-[#2F6F4E]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="nb-btn nb-btn-primary px-4 py-2.5 text-xs shrink-0 disabled:opacity-55"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Gửi</span>
          </button>
        </form>
      </section>
    </div>
  );
};
