import type {
  ArenaQuestion,
  B00Subject,
  ConceptLookupResult,
  FormulaAiExplanation,
} from '../types/b00';

export const AI_CACHE_STORAGE_KEY = 'b00_ai_cache_v1';
export const GEMINI_PRO_APP_URL = 'https://gemini.google.com/app';
export const MAX_EXAM_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

function normalizeKeyPart(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim();
}

function readRawCacheStore(): Record<string, unknown> {
  try {
    const raw = window.localStorage.getItem(AI_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function writeRawCacheStore(store: Record<string, unknown>): void {
  try {
    const keys = Object.keys(store);
    // Keep cache lean (max 250 entries) to stay well within localStorage quota
    if (keys.length > 250) {
      const trimmed: Record<string, unknown> = {};
      keys.slice(-250).forEach((k) => {
        trimmed[k] = store[k];
      });
      window.localStorage.setItem(AI_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }
    window.localStorage.setItem(AI_CACHE_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadFormulaExplanationsFromCache(): Record<string, FormulaAiExplanation> {
  const store = readRawCacheStore();
  const out: Record<string, FormulaAiExplanation> = {};
  Object.entries(store).forEach(([k, v]) => {
    if (k.startsWith('concept::')) return;
    if (v && typeof v === 'object' && 'text' in v && typeof (v as { text?: unknown }).text === 'string') {
      out[k] = v as FormulaAiExplanation;
    }
  });
  return out;
}

export function saveFormulaExplanationsToCache(
  explanations: Record<string, FormulaAiExplanation>
): void {
  const store = readRawCacheStore();
  Object.entries(explanations).forEach(([k, v]) => {
    store[k] = v;
  });
  writeRawCacheStore(store);
}

export function getCachedConceptLookup(
  subject: B00Subject,
  term: string
): ConceptLookupResult | null {
  const key = `concept::${normalizeKeyPart(subject)}::${normalizeKeyPart(term)}`;
  const store = readRawCacheStore();
  const hit = store[key];
  if (
    hit &&
    typeof hit === 'object' &&
    typeof (hit as Partial<ConceptLookupResult>).term === 'string' &&
    typeof (hit as Partial<ConceptLookupResult>).definition === 'string'
  ) {
    return hit as ConceptLookupResult;
  }
  return null;
}

export function saveConceptLookupToCache(
  subject: B00Subject,
  term: string,
  result: ConceptLookupResult
): void {
  const key = `concept::${normalizeKeyPart(subject)}::${normalizeKeyPart(term)}`;
  const store = readRawCacheStore();
  store[key] = result;
  writeRawCacheStore(store);
}

export function buildExamJsonExtractPrompt(
  fileName?: string,
  subjectHint?: string
): string {
  const subj =
    subjectHint && subjectHint !== 'Tất cả' && subjectHint !== 'Khác'
      ? subjectHint
      : 'Toán học / Hóa học / Sinh học';
  const fileLine = fileName
    ? `Hãy đọc kỹ tài liệu "${fileName}" và bóc tách toàn bộ câu hỏi thành JSON chuẩn để nạp trực tiếp vào web THPTQG × VSAT B00 Arena:`
    : `Hãy đọc file đề thi PDF / ảnh chụp đính kèm và bóc tách toàn bộ câu hỏi thành JSON chuẩn để nạp trực tiếp vào web THPTQG × VSAT B00 Arena:`;

  return [
    `Bạn là chuyên gia bóc tách đề thi THPTQG 2025+ & VSAT khối B00 (${subj}).`,
    fileLine,
    ``,
    `CHỈ trả về 1 khối JSON duy nhất đúng cấu trúc:`,
    `{`,
    `  "items": [`,
    `    {`,
    `      "exam": "THPTQG",`,
    `      "subject": "Toán học | Hóa học | Sinh học",`,
    `      "topic": "Tên chuyên đề ngắn gọn",`,
    `      "format": "mcq4 | tf4 | match | short",`,
    `      "passage": "Đoạn ngữ liệu chung (nếu có, không thì bỏ qua)",`,
    `      "question": "Nội dung câu hỏi đầy đủ",`,
    `      "options": ["Phương án A", "Phương án B", "Phương án C", "Phương án D"],`,
    `      "correctIndex": 0,`,
    `      "statements": [{ "text": "a) ...", "answer": true }],`,
    `      "pairs": [{ "left": "Cột I", "right": "Cột II" }],`,
    `      "answer": "Đáp số rút gọn (cho dạng short)",`,
    `      "hint": "Gợi ý hướng giải nhanh trong 1 câu",`,
    `      "explanation": "Lời giải bản chất ngắn gọn + ⚠️ Bẫy đề thi"`,
    `    }`,
    `  ]`,
    `}`,
    ``,
    `Quy tắc bắt buộc:`,
    `- Với mcq4: giữ options (4 chuỗi) và correctIndex (0..3).`,
    `- Với tf4: giữ statements (4 ý a, b, c, d với answer true/false).`,
    `- Với match: giữ pairs (mảng { left, right }).`,
    `- Với short: giữ answer (chuỗi số ngắn).`,
    `- Dùng ký hiệu Unicode chuẩn (x², H₂SO₄, →, ⇌, °), tuyệt đối không dùng LaTeX $...$.`,
  ].join('\n');
}

export interface FormatBreakdown {
  total: number;
  mcq4: number;
  tf4: number;
  match: number;
  short: number;
}

export function summarizeQuestionFormats(items: ArenaQuestion[]): FormatBreakdown {
  const counts: FormatBreakdown = {
    total: items.length,
    mcq4: 0,
    tf4: 0,
    match: 0,
    short: 0,
  };
  items.forEach((q) => {
    counts[q.format] += 1;
  });
  return counts;
}

export const SPACED_REVIEW_DAYS = [1, 3, 7] as const;

export function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDaysIsoDate(baseIso: string, days: number): string {
  const d = new Date(`${baseIso}T00:00:00`);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    now.setDate(now.getDate() + days);
    return now.toISOString().slice(0, 10);
  }
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isDueForReview(nextReviewDate?: string, todayIso = getTodayIsoDate()): boolean {
  if (!nextReviewDate) return true;
  return nextReviewDate <= todayIso;
}

function normalizeFormatAlias(raw: unknown, item: Record<string, unknown>): ArenaQuestion['format'] {
  const s = String(raw || '').toLowerCase().trim();
  if (s === 'tf4' || s === 'tf' || s === 'true_false' || s === 'dungsai') return 'tf4';
  if (s === 'match' || s === 'matching' || s === 'ghepnoi') return 'match';
  if (s === 'short' || s === 'short_answer' || s === 'numeric' || s === 'dien_so') return 'short';
  if (s === 'mcq4' || s === 'mcq' || s === 'choice') return 'mcq4';

  // Infer format if omitted
  if (Array.isArray(item.statements) || Array.isArray(item.items_tf)) return 'tf4';
  if (Array.isArray(item.pairs) || Array.isArray(item.matches)) return 'match';
  if (Array.isArray(item.options) || Array.isArray(item.choices)) return 'mcq4';
  if (item.answer !== undefined || item.ans !== undefined || item.acceptedAnswers !== undefined) {
    return 'short';
  }
  return 'mcq4';
}

function resolveCorrectIndex(raw: unknown, optionCount: number): number {
  if (typeof raw === 'number' && Number.isInteger(raw)) {
    return raw >= 0 && raw < optionCount ? raw : 0;
  }
  const str = String(raw ?? '').trim().toUpperCase();
  if (/^[0-3]$/.test(str)) {
    const idx = Number(str);
    return idx < optionCount ? idx : 0;
  }
  const letterIdx = ['A', 'B', 'C', 'D'].indexOf(str.charAt(0));
  if (letterIdx >= 0 && letterIdx < optionCount) {
    return letterIdx;
  }
  return 0;
}

export function normalizeShortAnswerValue(raw: string): string {
  const cleaned = raw.trim().replace(/,/g, '.').replace(/\s+/g, '').toLowerCase();
  if (/^[+-]?\d+(\.\d+)?$/.test(cleaned)) {
    return String(Number(cleaned));
  }
  return cleaned;
}

export function buildAcceptedShortAnswers(answer: string, extra?: unknown): string[] {
  const list: string[] = [];
  if (answer.trim()) list.push(answer.trim());
  if (Array.isArray(extra)) {
    extra.forEach((v) => {
      const s = String(v ?? '').trim();
      if (s) list.push(s);
    });
  }
  const expanded = new Set<string>();
  list.forEach((item) => {
    expanded.add(item);
    if (item.includes('.')) expanded.add(item.replace(/\./g, ','));
    if (item.includes(',')) expanded.add(item.replace(/,/g, '.'));
  });
  return Array.from(expanded);
}

export function parseImportedExamItemsJson(
  rawText: string,
  fallbackSubject: B00Subject = 'Hóa học'
): ArenaQuestion[] {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();

  const parsed: unknown = JSON.parse(cleaned);
  const rawArr = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown[] }).items)
      ? (parsed as { items: unknown[] }).items
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { questions?: unknown[] }).questions)
        ? (parsed as { questions: unknown[] }).questions
        : [];

  const validSubjects = new Set<B00Subject>(['Toán học', 'Hóa học', 'Sinh học']);
  const ts = Date.now();

  return rawArr
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((it, idx): ArenaQuestion | null => {
      // Fallback field mapping: question / q / prompt / stem
      const question = String(it.question ?? it.q ?? it.prompt ?? it.stem ?? '').trim();
      if (!question) return null;

      const rawSubj = String(it.subject ?? it.mon ?? '').trim();
      let subj: B00Subject = fallbackSubject;
      if (validSubjects.has(rawSubj as B00Subject)) {
        subj = rawSubj as B00Subject;
      } else if (/to[aá]n/i.test(rawSubj)) {
        subj = 'Toán học';
      } else if (/h[oó]a/i.test(rawSubj)) {
        subj = 'Hóa học';
      } else if (/sinh/i.test(rawSubj)) {
        subj = 'Sinh học';
      }

      const format = normalizeFormatAlias(it.format ?? it.type, it);
      const exam: ArenaQuestion['exam'] =
        String(it.exam || '').toUpperCase() === 'VSAT' ? 'VSAT' : 'THPTQG';

      // Fallback field mapping: explanation / exp / explain / solution
      const explanation = String(
        it.explanation ?? it.exp ?? it.explain ?? it.solution ?? 'Xem lại lý thuyết trọng tâm.'
      ).trim();

      const base: ArenaQuestion = {
        id: String(it.id || `imp_${ts}_${idx}`),
        exam,
        subject: subj,
        topic: String(it.topic || it.chapter || 'Đề nhập AI / JSON').slice(0, 120),
        format,
        question,
        hint: String(it.hint || it.goiY || 'Đọc kỹ dữ kiện đề bài và đối chiếu công thức.'),
        explanation,
      };

      const passage = String(it.passage ?? it.context ?? '').trim();
      if (passage) {
        base.passage = passage;
      }

      if (format === 'mcq4') {
        const rawOpts = Array.isArray(it.options)
          ? it.options
          : Array.isArray(it.choices)
            ? it.choices
            : [];
        const opts = rawOpts.slice(0, 4).map((o) => String(o ?? ''));
        base.options = opts.length >= 2 ? opts : ['Phương án A', 'Phương án B'];
        // Fallback field mapping: correctIndex / correct / ans / answerIndex / answer
        base.correctIndex = resolveCorrectIndex(
          it.correctIndex ?? it.correct ?? it.ans ?? it.answerIndex ?? it.answer,
          base.options.length
        );
      } else if (format === 'tf4') {
        const rawSt = Array.isArray(it.statements)
          ? it.statements
          : Array.isArray(it.items_tf)
            ? it.items_tf
            : [];
        base.statements = rawSt.slice(0, 4).map((s) => {
          const obj = s as Record<string, unknown>;
          const ansVal = obj?.answer ?? obj?.ans ?? obj?.correct ?? obj?.isTrue;
          const boolAns =
            typeof ansVal === 'boolean'
              ? ansVal
              : /^(true|đ|d|đúng|dung|1)$/i.test(String(ansVal ?? '').trim());
          return {
            text: String(obj?.text ?? obj?.statement ?? obj?.t ?? ''),
            answer: boolAns,
          };
        });
      } else if (format === 'match') {
        const rawPairs = Array.isArray(it.pairs)
          ? it.pairs
          : Array.isArray(it.matches)
            ? it.matches
            : [];
        base.pairs = rawPairs.slice(0, 6).map((p) => {
          const obj = p as Record<string, unknown>;
          return {
            left: String(obj?.left ?? obj?.col1 ?? obj?.l ?? ''),
            right: String(obj?.right ?? obj?.col2 ?? obj?.r ?? ''),
          };
        });
      } else {
        // Fallback field mapping: answer / ans / correct
        const ans = String(it.answer ?? it.ans ?? it.correct ?? '').trim();
        base.answer = ans;
        base.acceptedAnswers = buildAcceptedShortAnswers(ans, it.acceptedAnswers);
      }

      return base;
    })
    .filter((q): q is ArenaQuestion => q !== null);
}
