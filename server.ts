import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1mb' }));

const FAST_MODEL_CHAIN = ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'] as const;
const HEAVY_MODEL_CHAIN = [
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen',
] as const;

const MAX_MEDIA_BYTES = 15 * 1024 * 1024; // 15 MB raw binary cap
const ALLOWED_MEDIA_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

// Server-side multi-key pool with automatic round-robin + 429 cooldown rotation
const keyCooldownUntil = new Map<string, number>();
let roundRobinCursor = 0;

function getServerApiKeyPool(): string[] {
  const combined = [
    process.env.GEMINI_API_KEY ?? '',
    process.env.GEMINI_API_KEYS ?? '',
  ].join('\n');

  const keys = combined
    .split(/[\n,;]+/)
    .map((k) => k.trim())
    .filter((k) => k.length > 0 && k !== 'MY_GEMINI_API_KEY');

  return Array.from(new Set(keys));
}

function selectOrderedKeys(): string[] {
  const pool = getServerApiKeyPool();
  if (pool.length === 0) {
    throw new Error(
      'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Hãy kiểm tra mục Settings > Secrets.'
    );
  }
  const now = Date.now();
  const rotated: string[] = [];
  for (let i = 0; i < pool.length; i++) {
    rotated.push(pool[(roundRobinCursor + i) % pool.length]);
  }
  roundRobinCursor = (roundRobinCursor + 1) % pool.length;

  const healthy = rotated.filter((k) => (keyCooldownUntil.get(k) ?? 0) <= now);
  const cooling = rotated.filter((k) => (keyCooldownUntil.get(k) ?? 0) > now);
  return [...healthy, ...cooling];
}

function createClientForKey(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function classifyGeminiError(err: unknown): {
  message: string;
  isRateLimit: boolean;
  isModelUnavailable: boolean;
  isAuthError: boolean;
} {
  const message = err instanceof Error ? err.message : String(err || 'Lỗi khi gọi Gemini AI.');
  const statusMatch =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  const isRateLimit =
    statusMatch === 429 ||
    /\b429\b|RESOURCE_EXHAUSTED|quota|rate limit/i.test(message);
  const isModelUnavailable =
    statusMatch === 404 ||
    statusMatch === 503 ||
    /\b404\b|\b503\b|NOT_FOUND|UNAVAILABLE|overloaded|model.*not found|temporarily unavailable/i.test(
      message
    );
  const isAuthError =
    statusMatch === 401 ||
    statusMatch === 403 ||
    /\b401\b|\b403\b|API_KEY_INVALID|PERMISSION_DENIED/i.test(message);

  return { message, isRateLimit, isModelUnavailable, isAuthError };
}

type InteractionRequestBase = {
  input: unknown;
  system_instruction?: string;
  response_format?: {
    type: 'text';
    mime_type: 'application/json';
    schema?: Record<string, unknown>;
  };
  fastMaxOutputTokens?: number;
};

async function runGeminiInteraction(
  models: readonly string[],
  req: InteractionRequestBase
): Promise<{ outputText: string; modelUsed: string }> {
  const keys = selectOrderedKeys();
  let lastError: unknown = new Error('Không thể kết nối Gemini AI.');

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    let shouldFallbackModel = false;

    for (let kIdx = 0; kIdx < keys.length; kIdx++) {
      const apiKey = keys[kIdx];
      const ai = createClientForKey(apiKey);

      const generationConfig: Record<string, unknown> = {};
      if (model === 'gemini-3.5-flash-lite' && req.fastMaxOutputTokens) {
        generationConfig.max_output_tokens = Math.min(
          1500,
          Math.max(800, Math.round(req.fastMaxOutputTokens))
        );
      } else if (model === 'gemini-4-hydrogen') {
        generationConfig.thinking_level = 'low';
      }

      const payload: Record<string, unknown> = {
        model,
        input: req.input,
        store: false,
        stream: false,
      };
      if (req.system_instruction) {
        payload.system_instruction = req.system_instruction;
      }
      if (req.response_format) {
        payload.response_format = req.response_format;
      }
      if (Object.keys(generationConfig).length > 0) {
        payload.generation_config = generationConfig;
      }

      try {
        const interaction = (await ai.interactions.create(
          payload as Parameters<typeof ai.interactions.create>[0]
        )) as { output_text?: string };
        const outputText = (interaction.output_text ?? '').trim();
        if (!outputText) {
          throw new Error(`Model ${model} không trả về nội dung.`);
        }
        return { outputText, modelUsed: model };
      } catch (err: unknown) {
        lastError = err;
        const info = classifyGeminiError(err);

        if (info.isRateLimit) {
          // Put exhausted key on 60s cooldown and rotate immediately to the next key
          keyCooldownUntil.set(apiKey, Date.now() + 60_000);
          if (kIdx + 1 < keys.length) {
            continue;
          }
          // If only 1 key or all keys hit 429, try next fallback model if available
          shouldFallbackModel = true;
          break;
        }

        if (info.isAuthError) {
          // Bad key — rotate to next key if any
          if (kIdx + 1 < keys.length) {
            continue;
          }
          throw err;
        }

        if (info.isModelUnavailable) {
          // 404 or 503 — immediately fall back to next model in chain
          shouldFallbackModel = true;
          break;
        }

        // Transient or schema issue — try fallback model if available
        if (mIdx + 1 < models.length) {
          shouldFallbackModel = true;
          break;
        }
        throw err;
      }
    }

    if (!shouldFallbackModel) {
      break;
    }
  }

  throw lastError;
}

function sendGeminiErrorResponse(res: express.Response, err: unknown, fallbackMsg: string) {
  const info = classifyGeminiError(err);
  const status = info.isAuthError
    ? 403
    : info.isRateLimit
      ? 429
      : info.isModelUnavailable
        ? 503
        : 500;
  return res.status(status).json({ error: info.message || fallbackMsg });
}

const ALLOWED_SUBJECTS = new Set(['Toán học', 'Hóa học', 'Sinh học']);

// 1. Fast Task: Formula explanation (gemini-3.5-flash-lite, maxOutputTokens: 900 -> fallback gemini-4-hydrogen)
app.post('/api/explain-formula', async (req, res) => {
  try {
    const { name, subject, topic, formula, units, trap } = req.body ?? {};
    if (!name || !formula) {
      return res.status(400).json({ error: 'Thiếu tên công thức hoặc biểu thức.' });
    }

    const prompt = [
      `Giải thích bản chất khoa học thật dễ hiểu, súc tích chuẩn ôn thi THPTQG & VSAT khối B00 cho công thức sau:`,
      `- Tên: ${String(name).slice(0, 200)} (${String(subject || 'B00').slice(0, 60)}${topic ? ' · ' + String(topic).slice(0, 120) : ''})`,
      `- Công thức: ${String(formula).slice(0, 600)}`,
      units ? `- Chú thích đơn vị: ${String(units).slice(0, 300)}` : '',
      trap ? `- Bẫy đề thi: ${String(trap).slice(0, 300)}` : '',
      ``,
      `Trình bày ngắn gọn đúng 3 mục (dùng ký hiệu Unicode như x², H₂SO₄, →, ⇌, không dùng LaTeX $...$):`,
      `1. Bản chất gốc: Tại sao lại có công thức/chỉ số này?`,
      `2. Ví dụ số liệu áp dụng nhanh (1–2 dòng, có kết quả cụ thể).`,
      `3. Cách nhận diện & né bẫy đề thi trong 10 giây.`,
    ]
      .filter(Boolean)
      .join('\n');

    const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
      input: prompt,
      system_instruction:
        'Bạn là giáo viên luyện thi khối B00 (Toán, Hóa học, Sinh học lớp 12 GDPT 2018 & VSAT). Giải thích chính xác tuyệt đối, trực quan, ngắn gọn dưới 180 từ bằng tiếng Việt.',
      fastMaxOutputTokens: 900,
    });

    return res.json({ explanation: outputText, model: modelUsed });
  } catch (err: unknown) {
    return sendGeminiErrorResponse(res, err, 'Lỗi khi gọi Gemini AI giải thích công thức.');
  }
});

// 2. Fast Task: Detective case generator (gemini-3.5-flash-lite, maxOutputTokens: 1500)
app.post('/api/generate-case', async (req, res) => {
  try {
    const rawSubject = String(req.body?.subject ?? '').trim();
    const subject = ALLOWED_SUBJECTS.has(rawSubject) ? rawSubject : 'Sinh học';
    const focusTopic = String(req.body?.topic ?? '').trim().slice(0, 140);

    const subjectBrief =
      subject === 'Sinh học'
        ? 'ca bệnh di truyền / phả hệ / đột biến Operon Lac / thí nghiệm sinh học phân tử lớp 12'
        : subject === 'Hóa học'
          ? 'chuỗi phản ứng hữu cơ (ester/peptit) hoặc sơ đồ thí nghiệm pin điện hóa / điện phân / chuẩn độ lớp 12'
          : 'bài toán thực tế tối ưu đạo hàm / tích phân diện tích–thể tích / xác suất có điều kiện & công thức Bayes lớp 12';

    const prompt = [
      `Tạo 1 hồ sơ phá án khoa học thực tiễn chuẩn đề thi THPTQG 2025+ & VSAT khối B00 môn ${subject}.`,
      `Dạng bài ưu tiên: ${subjectBrief}.`,
      focusTopic ? `Chủ đề trọng tâm học sinh yêu cầu: ${focusTopic}.` : '',
      `Yêu cầu nghiêm ngặt:`,
      `- Dùng ký hiệu Unicode chuẩn (x², H₂SO₄, →, ⇌, °, ≠, ≤, ≥), tuyệt đối không dùng LaTeX $...$.`,
      `- Đưa ra 3–4 dữ kiện định lượng rõ ràng trong mục clues.`,
      `- Tạo đúng 3 câu hỏi suy luận nối tiếp nhau (steps), mỗi câu có đúng 4 đáp án (options), chỉ số đáp án đúng (answer từ 0 đến 3), lời giải thích ngắn gọn (explain) và chỉ ra bẫy đề thi (trap).`,
      `- Kèm 3–4 thuật ngữ / khái niệm cốt lõi (keywords) để học sinh tra nhanh và lưu Anki.`,
    ]
      .filter(Boolean)
      .join('\n');

    const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
      input: prompt,
      system_instruction:
        'Bạn là chuyên gia ra đề thi đánh giá năng lực VSAT & THPTQG khối B00 (Toán, Hóa học, Sinh học 12 GDPT 2018). Luôn đảm bảo số liệu tính toán chính xác 100% và trả về JSON hợp lệ theo schema.',
      fastMaxOutputTokens: 1500,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            topicTag: { type: 'string' },
            story: { type: 'string' },
            clues: { type: 'array', items: { type: 'string' } },
            keywords: { type: 'array', items: { type: 'string' } },
            steps: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  q: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  answer: { type: 'integer' },
                  explain: { type: 'string' },
                  trap: { type: 'string' },
                },
                required: ['q', 'options', 'answer', 'explain', 'trap'],
              },
            },
          },
          required: ['title', 'topicTag', 'story', 'clues', 'keywords', 'steps'],
        },
      },
    });

    const parsed = JSON.parse(outputText);
    if (!parsed?.title || !Array.isArray(parsed?.steps) || parsed.steps.length === 0) {
      return res.status(502).json({ error: 'Dữ liệu hồ sơ phá án chưa đầy đủ.' });
    }

    const sanitizedSteps = parsed.steps.slice(0, 4).map((st: Record<string, unknown>) => {
      const opts = Array.isArray(st.options)
        ? st.options.slice(0, 4).map((o) => String(o ?? ''))
        : [];
      const ans = Number.isInteger(st.answer) ? Number(st.answer) : 0;
      return {
        q: String(st.q ?? ''),
        options: opts.length >= 2 ? opts : ['Đáp án A', 'Đáp án B'],
        answer: ans >= 0 && ans < opts.length ? ans : 0,
        explain: String(st.explain ?? ''),
        trap: String(st.trap ?? 'Đọc kỹ dữ kiện và điều kiện bài toán.'),
      };
    });

    return res.json({
      caseStudy: {
        id: `ai_case_${Date.now()}`,
        subject,
        topicTag: String(parsed.topicTag || focusTopic || subject),
        title: String(parsed.title),
        story: String(parsed.story || ''),
        clues: Array.isArray(parsed.clues)
          ? parsed.clues.slice(0, 6).map((c: unknown) => String(c ?? ''))
          : [],
        keywords: Array.isArray(parsed.keywords)
          ? parsed.keywords.slice(0, 5).map((k: unknown) => String(k ?? ''))
          : [],
        steps: sanitizedSteps,
        aiGenerated: true,
      },
      model: modelUsed,
    });
  } catch (err: unknown) {
    return sendGeminiErrorResponse(res, err, 'Lỗi khi tạo hồ sơ phá án AI.');
  }
});

// 3. Fast Task: Concept Lookup (gemini-3.5-flash-lite, maxOutputTokens: 900)
app.post('/api/lookup-concept', async (req, res) => {
  try {
    const term = String(req.body?.term ?? '').trim().slice(0, 120);
    const rawSubject = String(req.body?.subject ?? '').trim();
    const subject = ALLOWED_SUBJECTS.has(rawSubject) ? rawSubject : 'Sinh học';
    const contextTitle = String(req.body?.contextTitle ?? '').trim().slice(0, 160);

    if (!term) {
      return res.status(400).json({ error: 'Vui lòng nhập khái niệm hoặc từ khóa cần tra.' });
    }

    const prompt = [
      `Giải nghĩa nhanh khái niệm/thuật ngữ "${term}" trong môn ${subject} lớp 12 (khối B00 THPTQG & VSAT).`,
      contextTitle ? `Bối cảnh đang học: ${contextTitle}.` : '',
      `Dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌), không dùng LaTeX $...$. Ngắn gọn, súc tích để nạp trực tiếp làm thẻ Anki.`,
    ]
      .filter(Boolean)
      .join('\n');

    const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
      input: prompt,
      system_instruction:
        'Bạn là trợ lý học thuật khối B00 (Toán, Hóa, Sinh 12). Trả về JSON chính xác gồm định nghĩa ngắn, công thức/cơ chế cốt lõi, bẫy đề thi và mặt trước/sau thẻ Anki.',
      fastMaxOutputTokens: 900,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            term: { type: 'string' },
            definition: { type: 'string' },
            mechanism: { type: 'string' },
            examTrap: { type: 'string' },
            ankiFront: { type: 'string' },
            ankiBack: { type: 'string' },
          },
          required: ['term', 'definition', 'mechanism', 'examTrap', 'ankiFront', 'ankiBack'],
        },
      },
    });

    const parsed = JSON.parse(outputText);
    return res.json({
      concept: {
        term: String(parsed.term || term),
        subject,
        definition: String(parsed.definition || ''),
        mechanism: String(parsed.mechanism || ''),
        examTrap: String(parsed.examTrap || ''),
        ankiFront: String(parsed.ankiFront || `${term} (${subject})`),
        ankiBack: String(
          parsed.ankiBack ||
            `${parsed.definition || ''}\nCơ chế/Công thức: ${parsed.mechanism || ''}\n⚠️ Bẫy: ${parsed.examTrap || ''}`
        ),
      },
      model: modelUsed,
    });
  } catch (err: unknown) {
    return sendGeminiErrorResponse(res, err, 'Lỗi khi tra cứu khái niệm AI.');
  }
});

// 4. Fast Task: Feynman & Core Q&A (gemini-3.5-flash-lite, maxOutputTokens: 1000)
app.post('/api/feynman-coach', async (req, res) => {
  try {
    const mode = req.body?.mode === 'feynman' ? 'feynman' : 'core_qa';
    const rawSubject = String(req.body?.subject ?? '').trim();
    const subject = ALLOWED_SUBJECTS.has(rawSubject) ? rawSubject : 'Hóa học';
    const topic = String(req.body?.topic ?? '').trim().slice(0, 140) || subject;
    const persona = String(req.body?.persona ?? 'trap_hunter').trim().slice(0, 40);
    const userMessage = String(req.body?.message ?? '').trim().slice(0, 900);
    const history = Array.isArray(req.body?.history)
      ? req.body.history
          .slice(-6)
          .map((m: Record<string, unknown>) => ({
            role: m?.role === 'user' ? 'Học sinh' : 'Gia sư',
            text: String(m?.text ?? '').slice(0, 400),
          }))
      : [];

    if (!userMessage) {
      return res
        .status(400)
        .json({ error: 'Vui lòng nhập nội dung trả lời hoặc yêu cầu hỏi đáp.' });
    }

    const personaInstruction =
      persona === 'clueless'
        ? 'Đóng vai "Bạn Ngáo Ngơ" mới học lớp 12, hỏi ngược lại thật ngây thơ và đời thường để học sinh tự giảng lại bản chất dễ hiểu nhất.'
        : persona === 'exam_pro'
          ? 'Đóng vai giám khảo VSAT/THPTQG chấm chặt câu chữ, chỉ rõ lỗi diễn đạt hoặc lỗ hổng tư duy.'
          : persona === 'clinical'
            ? 'Đóng vai bác sĩ/kỹ sư ứng dụng khối B00, liên hệ kiến thức với thực tiễn y sinh hoặc phòng thí nghiệm.'
            : 'Đóng vai thợ săn bẫy đề thi THPTQG & VSAT, chuyên đặt câu hỏi ngắn xoáy thẳng vào bản chất và bẫy đề kinh điển.';

    const modeInstruction =
      mode === 'feynman'
        ? 'Chế độ FEYNMAN ("Bạn Ngáo Ngơ"): Chấm độ dễ hiểu & chính xác lời giảng của học sinh (/10), chỉ ra 1 lỗ hổng nhỏ nhất nếu có, rồi hỏi ngược lại đúng 1 câu ngây thơ để đào sâu bản chất.'
        : 'Chế độ HỎI ĐÁP TRỌNG TÂM (không bắt học sinh viết dài dòng): Nếu học sinh vừa trả lời, chấm nhanh Đúng/Chưa đủ trong 1–2 dòng + chốt 1 Key Rule chống bẫy đề thi, rồi chủ động đặt ngay ĐÚNG 1 câu hỏi ngắn (1–2 câu) xoáy vào bản chất hoặc bẫy đề thi tiếp theo.';

    const historyBlock = history.length
      ? `Lịch sử gần nhất:\n${history.map((h: { role: string; text: string }) => `- ${h.role}: ${h.text}`).join('\n')}\n`
      : '';

    const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
      input: `${historyBlock}Môn: ${subject} | Chuyên đề: ${topic}\nHọc sinh vừa nhắn: ${userMessage}`,
      system_instruction: `${personaInstruction} ${modeInstruction} Trả lời bằng tiếng Việt súc tích dưới 140 từ, dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌), tuyệt đối không dùng LaTeX $...$.`,
      fastMaxOutputTokens: 950,
    });

    return res.json({ reply: outputText, model: modelUsed });
  } catch (err: unknown) {
    return sendGeminiErrorResponse(res, err, 'Lỗi khi gọi trợ lý Feynman AI.');
  }
});

// 5. Heavy Task: Parse PDF / Image Exam via Multimodal inlineData (gemini-3.8-flash -> fallback gemini-3.5-flash-lite)
app.post(
  '/api/parse-exam-media',
  express.json({ limit: '25mb' }),
  async (req, res) => {
    try {
      const fileName = String(req.body?.fileName ?? 'de-thi-b00').trim().slice(0, 160);
      const mimeType = String(req.body?.mimeType ?? '').trim().toLowerCase();
      const rawBase64 = String(req.body?.dataBase64 ?? '')
        .replace(/^data:[^;]+;base64,/, '')
        .replace(/\s+/g, '');
      const rawSubjectHint = String(req.body?.subjectHint ?? '').trim();
      const subjectHint = ALLOWED_SUBJECTS.has(rawSubjectHint)
        ? rawSubjectHint
        : 'Toán học / Hóa học / Sinh học';

      if (!ALLOWED_MEDIA_MIMES.has(mimeType)) {
        return res.status(400).json({
          error:
            'Định dạng tệp chưa hỗ trợ. Chỉ chấp nhận PDF, PNG, JPG hoặc WEBP.',
        });
      }

      if (!rawBase64) {
        return res.status(400).json({ error: 'Thiếu dữ liệu tệp PDF hoặc ảnh chụp đề thi.' });
      }

      const estimatedBytes = Math.floor((rawBase64.length * 3) / 4);
      if (estimatedBytes > MAX_MEDIA_BYTES) {
        return res.status(413).json({
          error:
            'Tệp vượt quá giới hạn 15MB. Hãy dùng nút "✨ Copy Prompt & Mở Gemini Pro" cho file PDF dài.',
        });
      }

      const mediaBlock =
        mimeType === 'application/pdf'
          ? { type: 'document', mime_type: 'application/pdf', data: rawBase64 }
          : { type: 'image', mime_type: mimeType, data: rawBase64 };

      const extractPrompt = [
        `Hãy đọc file đề thi "${fileName}" (Môn ưu tiên: ${subjectHint}) và bóc tách các câu hỏi trắc nghiệm / Đúng-Sai / Ghép nối / Trả lời ngắn chuẩn THPTQG 2025+ & VSAT khối B00.`,
        `Trả về JSON đúng định dạng { "items": [...] } (tối đa 12 câu rõ nhất nếu file quá dài):`,
        `- Dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌, °), không dùng LaTeX $...$.`,
        `- Mỗi phần tử gồm: exam ("THPTQG"|"VSAT"), subject ("Toán học"|"Hóa học"|"Sinh học"), topic, format ("mcq4"|"tf4"|"match"|"short"), question, hint, explanation.`,
        `- Với mcq4: options (mảng 4 chuỗi) và correctIndex (0..3).`,
        `- Với tf4: statements (mảng { text, answer: boolean }).`,
        `- Với match: pairs (mảng { left, right }).`,
        `- Với short: answer (chuỗi đáp số ngắn).`,
      ].join('\n');

      const { outputText, modelUsed } = await runGeminiInteraction(HEAVY_MODEL_CHAIN, {
        input: [mediaBlock, { type: 'text', text: extractPrompt }],
        system_instruction:
          'Bạn là hệ thống OCR & bóc tách đề thi khối B00 (Toán, Hóa học, Sinh học 12). Chỉ trả về JSON hợp lệ theo schema { "items": [...] } với lời giải súc tích và bẫy đề thi chính xác.',
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    exam: { type: 'string' },
                    subject: { type: 'string' },
                    topic: { type: 'string' },
                    format: { type: 'string' },
                    passage: { type: 'string' },
                    question: { type: 'string' },
                    options: { type: 'array', items: { type: 'string' } },
                    correctIndex: { type: 'integer' },
                    statements: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          text: { type: 'string' },
                          answer: { type: 'boolean' },
                        },
                        required: ['text', 'answer'],
                      },
                    },
                    pairs: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          left: { type: 'string' },
                          right: { type: 'string' },
                        },
                        required: ['left', 'right'],
                      },
                    },
                    answer: { type: 'string' },
                    hint: { type: 'string' },
                    explanation: { type: 'string' },
                  },
                  required: ['subject', 'format', 'question', 'explanation'],
                },
              },
            },
            required: ['items'],
          },
        },
      });

      const parsed = JSON.parse(outputText) as { items?: unknown[] };
      const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
      if (rawItems.length === 0) {
        return res.status(422).json({
          error:
            'Không bóc tách được câu hỏi nào từ tệp này. Thử chụp rõ hơn hoặc dùng nút "✨ Copy Prompt & Mở Gemini Pro".',
        });
      }

      const ts = Date.now();
      const sanitized = rawItems
        .slice(0, 20)
        .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
        .map((it, idx) => {
          const subj = ALLOWED_SUBJECTS.has(String(it.subject))
            ? String(it.subject)
            : ALLOWED_SUBJECTS.has(rawSubjectHint)
              ? rawSubjectHint
              : 'Hóa học';
          const fmtRaw = String(it.format || 'mcq4');
          const format = ['mcq4', 'tf4', 'match', 'short'].includes(fmtRaw)
            ? fmtRaw
            : 'mcq4';
          const exam = String(it.exam || '').toUpperCase() === 'VSAT' ? 'VSAT' : 'THPTQG';

          const base: Record<string, unknown> = {
            id: `pdf_${ts}_${idx}`,
            exam,
            subject: subj,
            topic: String(it.topic || fileName).slice(0, 120),
            format,
            question: String(it.question || '').trim(),
            hint: String(it.hint || 'Đọc kỹ dữ kiện đề bài và đối chiếu công thức.'),
            explanation: String(it.explanation || 'Xem lại lý thuyết trọng tâm.'),
          };
          if (typeof it.passage === 'string' && it.passage.trim()) {
            base.passage = it.passage.trim();
          }

          if (format === 'mcq4') {
            const opts = Array.isArray(it.options)
              ? it.options.slice(0, 4).map((o) => String(o ?? ''))
              : ['A', 'B', 'C', 'D'];
            const ci = Number.isInteger(it.correctIndex) ? Number(it.correctIndex) : 0;
            base.options = opts.length >= 2 ? opts : ['Đáp án A', 'Đáp án B'];
            base.correctIndex = ci >= 0 && ci < (base.options as string[]).length ? ci : 0;
          } else if (format === 'tf4') {
            const st = Array.isArray(it.statements)
              ? it.statements
                  .slice(0, 4)
                  .map((s) => {
                    const obj = s as Record<string, unknown>;
                    return { text: String(obj?.text ?? ''), answer: Boolean(obj?.answer) };
                  })
              : [];
            base.statements = st;
          } else if (format === 'match') {
            const prs = Array.isArray(it.pairs)
              ? it.pairs.slice(0, 6).map((p) => {
                  const obj = p as Record<string, unknown>;
                  return { left: String(obj?.left ?? ''), right: String(obj?.right ?? '') };
                })
              : [];
            base.pairs = prs;
          } else {
            const ans = String(it.answer ?? '').trim();
            base.answer = ans;
            base.acceptedAnswers = ans ? [ans] : [];
          }

          return base;
        })
        .filter((q) => Boolean(q.question));

      return res.json({ items: sanitized, model: modelUsed });
    } catch (err: unknown) {
      return sendGeminiErrorResponse(
        res,
        err,
        'Lỗi khi đọc đề thi từ PDF/Ảnh bằng Gemini AI.'
      );
    }
  }
);

// 6. Fast Task: Generate Variant Question keeping exact format & trap (gemini-3.5-flash-lite -> fallback gemini-4-hydrogen)
app.post('/api/generate-variant-question', async (req, res) => {
  try {
    const rawQ = (req.body?.question ?? {}) as Record<string, unknown>;
    const rawSubject = String(rawQ.subject ?? req.body?.subject ?? '').trim();
    const subject = ALLOWED_SUBJECTS.has(rawSubject) ? rawSubject : 'Hóa học';
    const rawFmt = String(rawQ.format ?? req.body?.format ?? 'mcq4').trim();
    const format = ['mcq4', 'tf4', 'match', 'short'].includes(rawFmt) ? rawFmt : 'mcq4';
    const exam = String(rawQ.exam ?? 'THPTQG').toUpperCase() === 'VSAT' ? 'VSAT' : 'THPTQG';
    const topic = String(rawQ.topic ?? req.body?.topic ?? subject).trim().slice(0, 140);
    const originalQuestion = String(rawQ.question ?? req.body?.rootCause ?? '').trim().slice(0, 600);
    const originalTrap = String(rawQ.explanation ?? req.body?.action ?? '').trim().slice(0, 500);

    if (!originalQuestion) {
      return res.status(400).json({ error: 'Thiếu nội dung câu gốc để tạo câu biến thể.' });
    }

    const formatRule =
      format === 'mcq4'
        ? 'Giữ nguyên dạng mcq4: gồm options (đúng 4 phương án) và correctIndex (0..3).'
        : format === 'tf4'
          ? 'Giữ nguyên dạng tf4: gồm statements (đúng 4 mệnh đề a), b), c), d) kèm answer boolean true/false).'
          : format === 'match'
            ? 'Giữ nguyên dạng match (VSAT): gồm pairs (đúng 4 cặp { left, right }).'
            : 'Giữ nguyên dạng short (Trả lời ngắn): gồm answer (1 giá trị số rút gọn) và acceptedAnswers (chấp nhận cả dấu chấm . và dấu phẩy ,).';

    const prompt = [
      `Tạo ĐÚNG 1 câu hỏi biến thể MỚI hoàn toàn cho khối B00 môn ${subject} (${exam}, chuyên đề: ${topic}).`,
      `Câu học sinh vừa làm sai: "${originalQuestion}"`,
      originalTrap ? `Bẫy kiến thức / lời giải gốc cần giữ nguyên bản chất: "${originalTrap}"` : '',
      `Yêu cầu nghiêm ngặt:`,
      `- ${formatRule}`,
      `- GIỮ NGUYÊN cái bẫy tư duy cốt lõi của câu gốc nhưng BẮT BUỘC đổi số liệu, hợp chất, hoặc bối cảnh thực tiễn để học sinh không thể học vẹt đáp án cũ.`,
      `- Kiểm tra tính toán 2 lần để đảm bảo đáp án chính xác 100%.`,
      `- Dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌, °), tuyệt đối không dùng LaTeX $...$.`,
    ]
      .filter(Boolean)
      .join('\n');

    const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
      input: prompt,
      system_instruction:
        'Bạn là chuyên gia biên soạn câu hỏi biến thể luyện bẫy thi THPTQG 2025+ & VSAT khối B00 (Toán, Hóa, Sinh 12). Trả về đúng 1 object JSON hợp lệ theo schema.',
      fastMaxOutputTokens: 1200,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            topic: { type: 'string' },
            passage: { type: 'string' },
            question: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctIndex: { type: 'integer' },
            statements: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  answer: { type: 'boolean' },
                },
                required: ['text', 'answer'],
              },
            },
            pairs: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  left: { type: 'string' },
                  right: { type: 'string' },
                },
                required: ['left', 'right'],
              },
            },
            answer: { type: 'string' },
            acceptedAnswers: { type: 'array', items: { type: 'string' } },
            hint: { type: 'string' },
            explanation: { type: 'string' },
          },
          required: ['question', 'hint', 'explanation'],
        },
      },
    });

    const parsed = JSON.parse(outputText) as Record<string, unknown>;
    const variant: Record<string, unknown> = {
      id: `var_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      exam,
      subject,
      topic: String(parsed.topic || topic).slice(0, 120),
      format,
      question: String(parsed.question || '').trim(),
      hint: String(parsed.hint || 'Chú ý tránh lặp lại bẫy tư duy của câu gốc.'),
      explanation: String(parsed.explanation || ''),
      formulaHintQuery: String(rawQ.formulaHintQuery || topic).slice(0, 40),
      isVariant: true,
    };

    if (typeof parsed.passage === 'string' && parsed.passage.trim()) {
      variant.passage = parsed.passage.trim();
    }

    if (format === 'mcq4') {
      const opts = Array.isArray(parsed.options)
        ? parsed.options.slice(0, 4).map((o) => String(o ?? ''))
        : [];
      if (opts.length < 2) {
        return res.status(502).json({ error: 'AI chưa tạo đủ phương án A–D cho câu biến thể.' });
      }
      const ci = Number.isInteger(parsed.correctIndex) ? Number(parsed.correctIndex) : 0;
      variant.options = opts;
      variant.correctIndex = ci >= 0 && ci < opts.length ? ci : 0;
    } else if (format === 'tf4') {
      const sts = Array.isArray(parsed.statements)
        ? parsed.statements.slice(0, 4).map((s) => {
            const o = s as Record<string, unknown>;
            return { text: String(o?.text ?? ''), answer: Boolean(o?.answer) };
          })
        : [];
      if (sts.length < 2) {
        return res.status(502).json({ error: 'AI chưa tạo đủ 4 mệnh đề Đúng/Sai cho câu biến thể.' });
      }
      variant.statements = sts;
    } else if (format === 'match') {
      const prs = Array.isArray(parsed.pairs)
        ? parsed.pairs.slice(0, 6).map((p) => {
            const o = p as Record<string, unknown>;
            return { left: String(o?.left ?? ''), right: String(o?.right ?? '') };
          })
        : [];
      if (prs.length < 2) {
        return res.status(502).json({ error: 'AI chưa tạo đủ cặp ghép nối cho câu biến thể.' });
      }
      variant.pairs = prs;
    } else {
      const ans = String(parsed.answer ?? '').trim();
      const rawAcc = Array.isArray(parsed.acceptedAnswers)
        ? parsed.acceptedAnswers.map((a) => String(a ?? '').trim()).filter(Boolean)
        : [];
      const set = new Set<string>([ans, ...rawAcc].filter(Boolean));
      if (ans.includes('.')) set.add(ans.replace('.', ','));
      if (ans.includes(',')) set.add(ans.replace(',', '.'));
      variant.answer = ans;
      variant.acceptedAnswers = Array.from(set);
    }

    return res.json({ variant, model: modelUsed });
  } catch (err: unknown) {
    return sendGeminiErrorResponse(res, err, 'Lỗi khi tạo câu biến thể cùng bẫy bằng AI.');
  }
});

// ---------------------------------------------------------------------------
// 7. YouTube Data API v3 Server-Side Proxy (Strict googleapis.com allowlist)
// ---------------------------------------------------------------------------
const YT_VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

function resolveYoutubeApiKey(req: express.Request): {
  key: string;
  source: 'custom' | 'server' | 'none';
} {
  const customRaw = typeof req.body?.youtubeApiKey === 'string' ? req.body.youtubeApiKey.trim() : '';
  if (customRaw && customRaw.length <= 120) {
    return { key: customRaw, source: 'custom' };
  }
  const envKey = (process.env.YOUTUBE_API_KEY ?? '').trim();
  if (envKey) {
    return { key: envKey, source: 'server' };
  }
  return { key: '', source: 'none' };
}

function parseIso8601DurationSeconds(iso: string): number {
  const m = String(iso || '').match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i);
  if (!m) return 0;
  const h = parseInt(m[1] || '0', 10);
  const min = parseInt(m[2] || '0', 10);
  const s = parseInt(m[3] || '0', 10);
  return h * 3600 + min * 60 + s;
}

function formatDurationLabel(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '--:--';
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function decodeHtmlEntitiesBasic(str: string): string {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function scoreVisualLearningVideo(
  title: string,
  description: string,
  channelTitle: string,
  durationSeconds: number
): { score: number; badges: string[] } {
  const hay = `${title} ${description} ${channelTitle}`.toLowerCase();
  const badges: string[] = [];
  let score = 10;

  const is3dAnim = /(mô phỏng|3d|animation|hoạt hình|simulation|animated|cơ chế phân tử|mô hình)/i.test(
    hay
  );
  const isExperiment = /(thí nghiệm|experiment|phản ứng trực tiếp|lab|thực tế|chuẩn độ|điện phân)/i.test(
    hay
  );
  const isVisualGraph = /(trực quan|visual|đồ thị|hình học|geogebra|tư duy hình|3blue1brown|khan academy|amoeba sisters|crashcourse|crash course|ted-ed|veritasium|fuseschool)/i.test(
    hay
  );

  if (is3dAnim) {
    score += 32;
    badges.push('🎬 3D / Animation');
  }
  if (isExperiment) {
    score += 28;
    badges.push('🧪 Thí nghiệm');
  }
  if (isVisualGraph) {
    score += 24;
    badges.push('📐 Trực quan');
  }

  // Prefer concise 4-20 min visual videos over 2-hour livestreams
  if (durationSeconds >= 240 && durationSeconds <= 1200) {
    score += 22;
    badges.push('⏱️ Cô đọng 4–20p');
  } else if (durationSeconds > 1200 && durationSeconds <= 2100) {
    score += 8;
  } else if (durationSeconds > 3600) {
    score -= 18;
  } else if (durationSeconds > 0 && durationSeconds < 90) {
    score += 4;
  }

  if (badges.length === 0) {
    badges.push('🎥 Bài giảng B00');
  }

  return { score, badges: badges.slice(0, 3) };
}

async function fetchYoutubeJson(endpointPath: string, params: URLSearchParams) {
  const url = `https://www.googleapis.com/youtube/v3/${endpointPath}?${params.toString()}`;
  const resp = await fetch(url, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  if (!resp.ok) {
    const errObj = data?.error as { message?: string; errors?: { reason?: string }[] } | undefined;
    const reason = errObj?.errors?.[0]?.reason || '';
    const msg =
      reason === 'quotaExceeded'
        ? 'YouTube API Key đã hết hạn mức (quota) hôm nay. Hãy thử lại sau hoặc dùng nút mở tìm kiếm YouTube trực tiếp.'
        : reason === 'keyInvalid' || resp.status === 400
          ? 'YouTube Data API v3 Key không hợp lệ. Kiểm tra lại Key trong Cài đặt.'
          : errObj?.message || `YouTube API phản hồi lỗi HTTP ${resp.status}.`;
    const err = new Error(msg) as Error & { status?: number };
    err.status = resp.status;
    throw err;
  }
  return data;
}

app.post('/api/youtube/test-key', async (req, res) => {
  try {
    const { key, source } = resolveYoutubeApiKey(req);
    if (!key) {
      return res.status(400).json({
        ok: false,
        error: 'Chưa nhập YouTube Data API v3 Key (và máy chủ chưa có YOUTUBE_API_KEY).',
      });
    }
    const params = new URLSearchParams({
      part: 'id',
      id: 'dQw4w9WgXcQ',
      key,
    });
    await fetchYoutubeJson('videos', params);
    return res.json({
      ok: true,
      source,
      message:
        source === 'custom'
          ? 'YouTube Data API v3 Key hợp lệ và sẵn sàng tìm video trực quan!'
          : 'Đang dùng YOUTUBE_API_KEY từ máy chủ hợp lệ!',
    });
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 400
        : 400;
    return res.status(status >= 400 && status < 600 ? status : 400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Không kiểm tra được YouTube API Key.',
    });
  }
});

app.post('/api/youtube/search', async (req, res) => {
  try {
    const query = String(req.body?.query ?? '').trim().slice(0, 200);
    if (!query) {
      return res.status(400).json({ error: 'Thiếu từ khóa tìm kiếm video.' });
    }
    const { key, source } = resolveYoutubeApiKey(req);
    if (!key) {
      return res.status(400).json({
        noKey: true,
        error: 'Chưa gắn YouTube Data API v3 Key trong ⚙️ Cài đặt & Key.',
      });
    }

    const searchParams = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoEmbeddable: 'true',
      maxResults: '8',
      relevanceLanguage: 'vi',
      q: query,
      key,
    });

    const searchData = await fetchYoutubeJson('search', searchParams);
    const rawItems = Array.isArray(searchData.items)
      ? (searchData.items as Record<string, unknown>[])
      : [];

    const validIds: string[] = [];
    const snippetById = new Map<string, Record<string, unknown>>();
    for (const item of rawItems) {
      const idObj = item.id as { videoId?: string } | undefined;
      const vid = String(idObj?.videoId || '').trim();
      if (YT_VIDEO_ID_RE.test(vid) && !snippetById.has(vid)) {
        validIds.push(vid);
        snippetById.set(vid, (item.snippet as Record<string, unknown>) || {});
      }
    }

    if (validIds.length === 0) {
      return res.json({ items: [], source });
    }

    // Fetch exact duration + full description in 1 single quota-cheap call
    const detailParams = new URLSearchParams({
      part: 'contentDetails,snippet',
      id: validIds.join(','),
      key,
    });
    const detailData = await fetchYoutubeJson('videos', detailParams);
    const detailItems = Array.isArray(detailData.items)
      ? (detailData.items as Record<string, unknown>[])
      : [];
    const detailById = new Map<string, Record<string, unknown>>();
    for (const d of detailItems) {
      const id = String(d.id || '').trim();
      if (id) detailById.set(id, d);
    }

    const results = validIds.map((videoId) => {
      const detail = detailById.get(videoId);
      const sn = ((detail?.snippet as Record<string, unknown>) ||
        snippetById.get(videoId) ||
        {}) as Record<string, unknown>;
      const cd = (detail?.contentDetails as Record<string, unknown>) || {};
      const thumbs = (sn.thumbnails as Record<string, { url?: string }>) || {};
      const title = decodeHtmlEntitiesBasic(String(sn.title || 'Video bài giảng'));
      const channelTitle = decodeHtmlEntitiesBasic(String(sn.channelTitle || 'YouTube'));
      const description = String(sn.description || '').slice(0, 600);
      const durationSeconds = parseIso8601DurationSeconds(String(cd.duration || ''));
      const durationLabel = formatDurationLabel(durationSeconds);
      const { score, badges } = scoreVisualLearningVideo(
        title,
        description,
        channelTitle,
        durationSeconds
      );

      return {
        videoId,
        title,
        channelTitle,
        description,
        thumbnail:
          thumbs.medium?.url ||
          thumbs.high?.url ||
          thumbs.default?.url ||
          `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
        durationSeconds,
        durationLabel,
        visualScore: score,
        visualBadges: badges,
      };
    });

    results.sort((a, b) => b.visualScore - a.visualScore);
    return res.json({ items: results, source });
  } catch (err: unknown) {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: number }).status) || 500
        : 500;
    return res.status(status >= 400 && status < 600 ? status : 500).json({
      error: err instanceof Error ? err.message : 'Lỗi khi tìm video YouTube.',
    });
  }
});

app.post('/api/youtube/video-info', async (req, res) => {
  try {
    const videoId = String(req.body?.videoId ?? '').trim();
    if (!YT_VIDEO_ID_RE.test(videoId)) {
      return res.status(400).json({ error: 'videoId YouTube không hợp lệ.' });
    }
    const { key } = resolveYoutubeApiKey(req);
    if (!key) {
      return res.status(400).json({
        noKey: true,
        error: 'Chưa cấu hình YouTube Data API v3 Key.',
      });
    }
    const params = new URLSearchParams({
      part: 'snippet,contentDetails',
      id: videoId,
      key,
    });
    const data = await fetchYoutubeJson('videos', params);
    const first = Array.isArray(data.items)
      ? (data.items[0] as Record<string, unknown> | undefined)
      : undefined;
    if (!first) {
      return res.status(404).json({ error: 'Không tìm thấy thông tin video trên YouTube.' });
    }
    const sn = (first.snippet as Record<string, unknown>) || {};
    const cd = (first.contentDetails as Record<string, unknown>) || {};
    const durationSeconds = parseIso8601DurationSeconds(String(cd.duration || ''));
    return res.json({
      videoId,
      title: decodeHtmlEntitiesBasic(String(sn.title || '')),
      channelTitle: decodeHtmlEntitiesBasic(String(sn.channelTitle || '')),
      description: String(sn.description || '').slice(0, 2400),
      durationLabel: formatDurationLabel(durationSeconds),
    });
  } catch (err: unknown) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Không lấy được mô tả video YouTube.',
    });
  }
});

// ---------------------------------------------------------------------------
// 8. Fast Task: AI Summarize Micro-Video into 5-Layer Note + 5-8 Anki Cards
// ---------------------------------------------------------------------------
app.post('/api/summarize-micro-video', async (req, res) => {
  try {
    const rawSubject = String(req.body?.subject ?? '').trim();
    const subject = ALLOWED_SUBJECTS.has(rawSubject) ? rawSubject : 'Hóa học';
    const topic = String(req.body?.topic ?? '').trim().slice(0, 160) || subject;
    const lessonTitle = String(req.body?.lessonTitle ?? '').trim().slice(0, 200) || topic;
    const videoTitle = String(req.body?.videoTitle ?? '').trim().slice(0, 200);
    const channelTitle = String(req.body?.channelTitle ?? '').trim().slice(0, 120);
    const videoDescription = String(req.body?.videoDescription ?? '').trim().slice(0, 1800);
    const extraTranscript = String(req.body?.extraTranscript ?? '').trim().slice(0, 2600);

    const prompt = [
      `Hãy đóng gói bài giảng môn ${subject} (Chuyên đề: ${topic} | Bài: ${lessonTitle}) chuẩn ôn thi THPTQG 2025+ & VSAT khối B00 thành 2 phần JSON:`,
      videoTitle ? `- Tiêu đề Video đang học: ${videoTitle}` : '',
      channelTitle ? `- Kênh giảng dạy: ${channelTitle}` : '',
      videoDescription ? `- Mô tả từ YouTube:\n${videoDescription}` : '',
      extraTranscript ? `- Nội dung phụ đề / ghi chú học sinh dán thêm:\n${extraTranscript}` : '',
      ``,
      `YÊU CẦU BẮT BUỘC:`,
      `1) Phần note5 gồm đúng 5 tầng:`,
      `   - overview: (1) Bức tranh tổng quan & Bản chất cốt lõi.`,
      `   - mechanism: (2) Cơ chế / Quy luật & Công thức trọng tâm.`,
      `   - problemTypes: (3) Phân dạng bài tập & Phương pháp giải nhanh.`,
      `   - examTraps: (4) Các bẫy lý thuyết / tính toán hay gặp trong đề THPTQG / VSAT.`,
      `   - threeLineTakeaway: (5) Tóm tắt đúng 3 dòng chốt hạ dễ thuộc.`,
      `   * QUAN TRỌNG: Trong CẢ 5 tầng, hãy bọc các từ khóa cốt lõi, con số quan trọng và công thức bằng cặp thẻ <strong>...</strong> (chỉ dùng thẻ <strong>, không dùng HTML khác, không dùng LaTeX $...$, dùng ký hiệu Unicode như x², H₂SO₄, →, ⇌, °) để tính năng "👁️ Che từ khóa ôn bài" hoạt động ngay lập tức.`,
      `2) Phần ankiCards: tạo 6 thẻ Anki chất lượng cao (tối thiểu 5, tối đa 8 thẻ) gồm front (câu hỏi / khái niệm ngắn gọn) và back (bản chất, công thức & bẫy đề thi ngắn gọn, không dùng HTML).`,
    ]
      .filter(Boolean)
      .join('\n');

    const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
      input: prompt,
      system_instruction:
        'Bạn là giáo viên luyện thi khối B00 (Toán, Hóa học, Sinh học 12 GDPT 2018 & VSAT). Soạn Note 5 tầng chuẩn xác, súc tích, bọc từ khóa trọng tâm trong thẻ <strong>...</strong> và sinh 5-8 thẻ Anki siêu chất lượng dưới dạng JSON hợp lệ.',
      fastMaxOutputTokens: 1500,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            note5: {
              type: 'object',
              properties: {
                overview: { type: 'string' },
                mechanism: { type: 'string' },
                problemTypes: { type: 'string' },
                examTraps: { type: 'string' },
                threeLineTakeaway: { type: 'string' },
              },
              required: [
                'overview',
                'mechanism',
                'problemTypes',
                'examTraps',
                'threeLineTakeaway',
              ],
            },
            ankiCards: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  front: { type: 'string' },
                  back: { type: 'string' },
                },
                required: ['front', 'back'],
              },
            },
          },
          required: ['note5', 'ankiCards'],
        },
      },
    });

    const parsed = JSON.parse(outputText) as {
      note5?: Record<string, unknown>;
      ankiCards?: Record<string, unknown>[];
    };
    if (!parsed?.note5) {
      return res.status(502).json({ error: 'AI chưa trả về đầy đủ Note 5 tầng.' });
    }

    const note5 = {
      overview: String(parsed.note5.overview || '').trim(),
      mechanism: String(parsed.note5.mechanism || '').trim(),
      problemTypes: String(parsed.note5.problemTypes || '').trim(),
      examTraps: String(parsed.note5.examTraps || '').trim(),
      threeLineTakeaway: String(parsed.note5.threeLineTakeaway || '').trim(),
      videoTitle: videoTitle || undefined,
      updatedAt: new Date().toLocaleString('vi-VN'),
    };

    const ankiCards = Array.isArray(parsed.ankiCards)
      ? parsed.ankiCards
          .slice(0, 8)
          .map((c) => ({
            front: String(c?.front ?? '').trim(),
            back: String(c?.back ?? '').trim(),
          }))
          .filter((c) => c.front.length > 0 && c.back.length > 0)
      : [];

    return res.json({ note5, ankiCards, model: modelUsed });
  } catch (err: unknown) {
    return sendGeminiErrorResponse(
      res,
      err,
      'Lỗi khi tóm tắt Video thành Note 5 tầng & Anki.'
    );
  }
});

// ---------------------------------------------------------------------------
// 9. Fast Task: Generate 5 Practice Questions for the Active Micro-Lesson
// ---------------------------------------------------------------------------
app.post('/api/generate-micro-questions', async (req, res) => {
  try {
    const rawSubject = String(req.body?.subject ?? '').trim();
    const subject = ALLOWED_SUBJECTS.has(rawSubject) ? rawSubject : 'Hóa học';
    const topic = String(req.body?.topic ?? '').trim().slice(0, 140) || subject;
    const lessonTitle = String(req.body?.lessonTitle ?? '').trim().slice(0, 180) || topic;
    const rawFormat = String(req.body?.format ?? 'all').trim();
    const targetFormat = ['all', 'mcq4', 'tf4', 'match', 'short'].includes(rawFormat)
      ? rawFormat
      : 'all';
    const noteSummary = String(req.body?.noteSummary ?? '').trim().slice(0, 900);

    const formatInstruction =
      targetFormat === 'all'
        ? 'Tạo đúng 5 câu hỏi kết hợp đủ 4 dạng chuẩn B00: 2 câu mcq4, 1 câu tf4 (4 ý a-b-c-d), 1 câu match (VSAT 4 cặp), 1 câu short (điền số).'
        : targetFormat === 'mcq4'
          ? 'Tạo đúng 5 câu hỏi dạng mcq4 (mỗi câu có 4 phương án options và correctIndex 0..3).'
          : targetFormat === 'tf4'
            ? 'Tạo đúng 5 câu hỏi dạng tf4 (mỗi câu có đúng 4 mệnh đề statements { text, answer: boolean }).'
            : targetFormat === 'match'
              ? 'Tạo đúng 5 câu hỏi dạng match chuẩn VSAT (mỗi câu có đúng 4 cặp pairs { left, right }).'
              : 'Tạo đúng 5 câu hỏi dạng short trả lời ngắn điền số (mỗi câu có answer và acceptedAnswers gồm cả dấu . và ,).';

    const prompt = [
      `Soạn đúng 5 câu hỏi luyện tập chất lượng cao chuẩn THPTQG 2025+ & VSAT khối B00 cho bài học:`,
      `- Môn: ${subject} | Chuyên đề: ${topic} | Bài: ${lessonTitle}`,
      noteSummary ? `- Trọng tâm vừa học: ${noteSummary}` : '',
      `- ${formatInstruction}`,
      `- Đảm bảo đáp án chính xác tuyệt đối 100%, lời giải ngắn gọn chỉ rõ bẫy đề thi.`,
      `- Dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌, °), không dùng LaTeX $...$.`,
    ]
      .filter(Boolean)
      .join('\n');

    const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
      input: prompt,
      system_instruction:
        'Bạn là chuyên gia ra đề thi THPTQG 2025+ & VSAT khối B00 (Toán, Hóa học, Sinh học 12). Chỉ trả về JSON hợp lệ { "items": [...] } gồm đúng 5 câu hỏi chuẩn xác.',
      fastMaxOutputTokens: 1500,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  exam: { type: 'string' },
                  format: { type: 'string' },
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctIndex: { type: 'integer' },
                  statements: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        text: { type: 'string' },
                        answer: { type: 'boolean' },
                      },
                      required: ['text', 'answer'],
                    },
                  },
                  pairs: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        left: { type: 'string' },
                        right: { type: 'string' },
                      },
                      required: ['left', 'right'],
                    },
                  },
                  answer: { type: 'string' },
                  acceptedAnswers: { type: 'array', items: { type: 'string' } },
                  hint: { type: 'string' },
                  explanation: { type: 'string' },
                },
                required: ['format', 'question', 'hint', 'explanation'],
              },
            },
          },
          required: ['items'],
        },
      },
    });

    const parsed = JSON.parse(outputText) as { items?: unknown[] };
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    const ts = Date.now();

    const items = rawItems
      .slice(0, 5)
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
      .map((it, idx) => {
        const fmtRaw = String(it.format || (targetFormat === 'all' ? 'mcq4' : targetFormat));
        const format = ['mcq4', 'tf4', 'match', 'short'].includes(fmtRaw)
          ? fmtRaw
          : targetFormat === 'all'
            ? 'mcq4'
            : targetFormat;
        const exam =
          format === 'match' || String(it.exam || '').toUpperCase() === 'VSAT'
            ? 'VSAT'
            : 'THPTQG';

        const qObj: Record<string, unknown> = {
          id: `micro_q_${ts}_${idx}`,
          exam,
          subject,
          topic,
          format,
          question: String(it.question || '').trim(),
          hint: String(it.hint || 'Đối chiếu lại Note 5 tầng vừa học.'),
          explanation: String(it.explanation || 'Xem lại bản chất & bẫy đề thi.'),
          formulaHintQuery: topic.slice(0, 40),
        };

        if (format === 'mcq4') {
          const opts = Array.isArray(it.options)
            ? it.options.slice(0, 4).map((o) => String(o ?? ''))
            : ['Đáp án A', 'Đáp án B', 'Đáp án C', 'Đáp án D'];
          const ci = Number.isInteger(it.correctIndex) ? Number(it.correctIndex) : 0;
          qObj.options = opts.length >= 2 ? opts : ['Đáp án A', 'Đáp án B'];
          qObj.correctIndex = ci >= 0 && ci < (qObj.options as string[]).length ? ci : 0;
        } else if (format === 'tf4') {
          qObj.statements = Array.isArray(it.statements)
            ? it.statements.slice(0, 4).map((s) => {
                const o = s as Record<string, unknown>;
                return { text: String(o?.text ?? ''), answer: Boolean(o?.answer) };
              })
            : [];
        } else if (format === 'match') {
          qObj.pairs = Array.isArray(it.pairs)
            ? it.pairs.slice(0, 6).map((p) => {
                const o = p as Record<string, unknown>;
                return { left: String(o?.left ?? ''), right: String(o?.right ?? '') };
              })
            : [];
        } else {
          const ans = String(it.answer ?? '').trim();
          const rawAcc = Array.isArray(it.acceptedAnswers)
            ? it.acceptedAnswers.map((a) => String(a ?? '').trim()).filter(Boolean)
            : [];
          const set = new Set<string>([ans, ...rawAcc].filter(Boolean));
          if (ans.includes('.')) set.add(ans.replace('.', ','));
          if (ans.includes(',')) set.add(ans.replace(',', '.'));
          qObj.answer = ans;
          qObj.acceptedAnswers = Array.from(set);
        }

        return qObj;
      })
      .filter((q) => Boolean(q.question));

    if (items.length === 0) {
      return res.status(502).json({ error: 'AI chưa tạo được câu hỏi hợp lệ cho bài học này.' });
    }

    return res.json({ items, model: modelUsed });
  } catch (err: unknown) {
    return sendGeminiErrorResponse(
      res,
      err,
      'Lỗi khi tạo 5 câu hỏi luyện tập cùng chủ đề.'
    );
  }
});

// ---------------------------------------------------------------------------
// 10. Fast Task: ⚡ Brain Warmup (3 rapid reflex questions for Toán/Hóa/Sinh)
// ---------------------------------------------------------------------------
app.post('/api/brain-warmup', async (req, res) => {
  try {
    const rawSubject = String(req.body?.subject ?? '').trim();
    const subject = ALLOWED_SUBJECTS.has(rawSubject) ? rawSubject : 'Hóa học';

    const prompt = [
      `Tạo ĐÚNG 3 câu hỏi phản xạ nhanh khởi động não (mỗi câu giải trong 20–30 giây) chuẩn chương trình lớp 12 GDPT 2018 thi THPTQG & VSAT khối B00 môn ${subject}.`,
      `Yêu cầu:`,
      `- Mỗi câu xoáy vào 1 kiến thức nền tảng hoặc bẫy lý thuyết cực hay gặp.`,
      `- Có đúng 4 phương án ngắn gọn (options), chỉ số đáp án đúng (correctIndex từ 0 đến 3), giải thích siêu gọn 1–2 dòng (explain) và chỉ ra bẫy đề (trap).`,
      `- Dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌, °), không dùng LaTeX $...$.`,
    ].join('\n');

    const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
      input: prompt,
      system_instruction:
        'Bạn là huấn luyện viên phản xạ nhanh khối B00 (Toán, Hóa học, Sinh học 12). Trả về đúng JSON { "items": [...] } gồm 3 câu phản xạ siêu sắc, chính xác 100%.',
      fastMaxOutputTokens: 1100,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctIndex: { type: 'integer' },
                  explain: { type: 'string' },
                  trap: { type: 'string' },
                },
                required: ['question', 'options', 'correctIndex', 'explain', 'trap'],
              },
            },
          },
          required: ['items'],
        },
      },
    });

    const parsed = JSON.parse(outputText) as { items?: Record<string, unknown>[] };
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    const ts = Date.now();
    const items = rawItems
      .slice(0, 3)
      .map((it, idx) => {
        const opts = Array.isArray(it?.options)
          ? it.options.slice(0, 4).map((o) => String(o ?? ''))
          : [];
        const ci = Number.isInteger(it?.correctIndex) ? Number(it.correctIndex) : 0;
        return {
          id: `warmup_${ts}_${idx}`,
          subject,
          question: String(it?.question ?? '').trim(),
          options: opts.length >= 2 ? opts : ['Đáp án A', 'Đáp án B'],
          correctIndex: ci >= 0 && ci < opts.length ? ci : 0,
          explain: String(it?.explain ?? '').trim(),
          trap: String(it?.trap ?? 'Đọc kỹ từ khóa điều kiện bài toán.').trim(),
        };
      })
      .filter((q) => Boolean(q.question));

    if (items.length === 0) {
      return res.status(502).json({ error: 'AI chưa tạo được 3 câu phản xạ.' });
    }

    return res.json({ items, model: modelUsed });
  } catch (err: unknown) {
    return sendGeminiErrorResponse(res, err, 'Lỗi khi tạo 3 câu Khởi Động Não AI.');
  }
});

// ---------------------------------------------------------------------------
// 11. Fast Task: PDF Page Deep Study — Summary or 3 Review Questions (gemini-3.5-flash-lite)
// ---------------------------------------------------------------------------
app.post('/api/pdf-page-study', async (req, res) => {
  try {
    const rawMode = String(req.body?.mode ?? 'summary').trim();
    const mode: 'summary' | 'quiz' = rawMode === 'quiz' ? 'quiz' : 'summary';
    const rawSubject = String(req.body?.subject ?? '').trim();
    const subject = ALLOWED_SUBJECTS.has(rawSubject) ? rawSubject : 'Hóa học';
    const title = String(req.body?.title ?? 'Tài liệu PDF B00').trim().slice(0, 160);
    const pageNum = Math.max(1, Math.min(9999, Math.round(Number(req.body?.page) || 1)));
    const pageText = String(req.body?.text ?? '').trim().slice(0, 7000);

    if (pageText.length < 20) {
      return res.status(400).json({
        error:
          'Nội dung chữ trích từ trang này quá ngắn (có thể là trang PDF dạng ảnh scan). Hãy dán thêm nội dung hoặc chuyển sang trang có văn bản.',
      });
    }

    if (mode === 'summary') {
      const prompt = [
        `Hãy tóm tắt cô đọng chuẩn ôn thi THPTQG & VSAT khối B00 (môn ${subject}) cho trang ${pageNum} của tài liệu "${title}".`,
        `Nội dung trích từ trang ${pageNum}:`,
        `"""`,
        pageText,
        `"""`,
        `Yêu cầu:`,
        `- Dùng ký hiệu Unicode chuẩn (x², H₂SO₄, →, ⇌, °), tuyệt đối không dùng LaTeX $...$.`,
        `- Tóm tắt đúng bản chất trong 3–5 gạch đầu dòng (keyPoints), chỉ ra 1–2 bẫy đề thi dễ sai nhất từ nội dung trang này (examTraps), rút ra 2–4 từ khóa cốt lõi (keywords), và tạo sẵn 2–3 thẻ Anki (ankiCards: front, back) để học sinh nạp 1 chạm.`,
      ].join('\n');

      const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
        input: prompt,
        system_instruction:
          'Bạn là giáo viên luyện thi khối B00 (Toán, Hóa học, Sinh học 12 GDPT 2018 & VSAT). Tóm tắt siêu súc tích, chuẩn xác 100%, trả về JSON hợp lệ theo schema.',
        fastMaxOutputTokens: 1200,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              headline: { type: 'string' },
              keyPoints: { type: 'array', items: { type: 'string' } },
              examTraps: { type: 'string' },
              keywords: { type: 'array', items: { type: 'string' } },
              ankiCards: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    front: { type: 'string' },
                    back: { type: 'string' },
                  },
                  required: ['front', 'back'],
                },
              },
            },
            required: ['headline', 'keyPoints', 'examTraps', 'keywords', 'ankiCards'],
          },
        },
      });

      const parsed = JSON.parse(outputText) as Record<string, unknown>;
      return res.json({
        mode: 'summary',
        summary: {
          headline: String(parsed.headline || `Tóm tắt trang ${pageNum}`),
          keyPoints: Array.isArray(parsed.keyPoints)
            ? parsed.keyPoints.slice(0, 6).map((x) => String(x ?? '').trim()).filter(Boolean)
            : [],
          examTraps: String(parsed.examTraps || '').trim(),
          keywords: Array.isArray(parsed.keywords)
            ? parsed.keywords.slice(0, 6).map((x) => String(x ?? '').trim()).filter(Boolean)
            : [],
          ankiCards: Array.isArray(parsed.ankiCards)
            ? parsed.ankiCards
                .slice(0, 5)
                .map((c) => {
                  const o = c as Record<string, unknown>;
                  return {
                    front: String(o?.front ?? '').trim(),
                    back: String(o?.back ?? '').trim(),
                  };
                })
                .filter((c) => c.front && c.back)
            : [],
        },
        model: modelUsed,
      });
    }

    // mode === 'quiz': Generate 3 interactive review MCQs directly from this PDF page
    const quizPrompt = [
      `Dựa trực tiếp vào nội dung trang ${pageNum} của tài liệu "${title}" (môn ${subject}), tạo ĐÚNG 3 câu hỏi trắc nghiệm ôn tập chuẩn THPTQG & VSAT khối B00.`,
      `Nội dung trích từ trang ${pageNum}:`,
      `"""`,
      pageText,
      `"""`,
      `Yêu cầu:`,
      `- Mỗi câu kiểm tra đúng kiến thức / công thức / dữ kiện xuất hiện ở trang này, tránh hỏi lan man ngoài trang.`,
      `- Mỗi câu có: question, options (đúng 4 phương án), correctIndex (0..3), hint (gợi ý ngắn), explanation (giải thích chính xác + chỉ ra bẫy đề).`,
      `- Dùng ký hiệu Unicode (x², H₂SO₄, →, ⇌, °), tuyệt đối không dùng LaTeX $...$.`,
    ].join('\n');

    const { outputText, modelUsed } = await runGeminiInteraction(FAST_MODEL_CHAIN, {
      input: quizPrompt,
      system_instruction:
        'Bạn là chuyên gia biên soạn câu hỏi ôn tập khối B00 (Toán, Hóa học, Sinh học 12). Trả về JSON { "items": [...] } gồm đúng 3 câu trắc nghiệm chính xác 100%.',
      fastMaxOutputTokens: 1350,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  correctIndex: { type: 'integer' },
                  hint: { type: 'string' },
                  explanation: { type: 'string' },
                },
                required: ['question', 'options', 'correctIndex', 'hint', 'explanation'],
              },
            },
          },
          required: ['items'],
        },
      },
    });

    const parsed = JSON.parse(outputText) as { items?: Record<string, unknown>[] };
    const rawItems = Array.isArray(parsed?.items) ? parsed.items : [];
    const ts = Date.now();
    const items = rawItems
      .slice(0, 3)
      .map((it, idx) => {
        const opts = Array.isArray(it?.options)
          ? it.options.slice(0, 4).map((o) => String(o ?? '').trim()).filter(Boolean)
          : [];
        const safeOpts = opts.length >= 2 ? opts : ['Đáp án A', 'Đáp án B', 'Đáp án C', 'Đáp án D'];
        const ci = Number.isInteger(it?.correctIndex) ? Number(it.correctIndex) : 0;
        return {
          id: `pdfq_${ts}_${idx}`,
          exam: 'THPTQG' as const,
          subject,
          topic: `${title.slice(0, 60)} (Tr.${pageNum})`,
          format: 'mcq4' as const,
          question: String(it?.question ?? '').trim(),
          options: safeOpts,
          correctIndex: ci >= 0 && ci < safeOpts.length ? ci : 0,
          hint: String(it?.hint ?? 'Xem lại dữ kiện chính trên trang PDF đang mở.').trim(),
          explanation: String(it?.explanation ?? '').trim(),
        };
      })
      .filter((q) => Boolean(q.question));

    if (items.length === 0) {
      return res.status(502).json({ error: 'AI chưa tạo được 3 câu hỏi ôn tập từ trang này.' });
    }

    return res.json({ mode: 'quiz', items, model: modelUsed });
  } catch (err: unknown) {
    return sendGeminiErrorResponse(
      res,
      err,
      'Lỗi khi gọi AI phân tích nội dung trang PDF.'
    );
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`B00 Arena server running on http://0.0.0.0:${port}`);
  });
}

startServer();
