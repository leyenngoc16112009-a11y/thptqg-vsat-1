import React, { useEffect, useMemo, useState } from 'react';
import {
  PlayCircle,
  Eye,
  EyeOff,
  Search,
  Loader2,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Sparkles,
  RefreshCw,
  ExternalLink,
  Trash2,
  Upload,
  Download,
  Target,
  Play,
  Settings,
} from 'lucide-react';
import { MathText } from './MathText';
import type {
  AnkiCard,
  ArenaQuestion,
  ArenaQuestionFormat,
  B00Subject,
  ConceptLookupResult,
  FormulaFilter,
  MicroLesson,
  MicroLessonNote5,
  PersistentConfig,
  YouTubeSearchVideo,
} from '../types/b00';
import {
  getCachedConceptLookup,
  normalizeShortAnswerValue,
  saveConceptLookupToCache,
} from '../utils/aiCache';
import {
  VISUAL_STYLE_OPTIONS,
  type VisualStyleFilter,
  buildLessonTag,
  buildVisualSearchQuery,
  buildYoutubeFallbackSearchUrl,
  exportLessonAnkiTsv,
  extractSafeYoutubeEmbedUrl,
  extractYoutubeVideoId,
  parseBulkAnkiTsvText,
  readYoutubeSearchCache,
  writeYoutubeSearchCache,
} from '../utils/youtubeHelper';

interface MicroVideoWorkspaceProps {
  lessons: MicroLesson[];
  config: PersistentConfig;
  savedVideos: Record<string, string>;
  savedNotes: Record<string, MicroLessonNote5>;
  lessonQuestions: Record<string, ArenaQuestion[]>;
  completedLessonIds: string[];
  ankiCards: AnkiCard[];
  savedFronts: Set<string>;
  onSaveVideoUrl: (lessonId: string, url: string) => void;
  onSaveLessonNote: (lessonId: string, note: MicroLessonNote5) => void;
  onAppendLessonQuestions: (lessonId: string, items: ArenaQuestion[]) => void;
  onPushQuestionsToArena: (items: ArenaQuestion[]) => void;
  onToggleLessonCompleted: (lessonId: string) => void;
  onAddAnkiCardsBatch: (cards: Omit<AnkiCard, 'id' | 'createdAt'>[]) => number;
  onDeleteAnkiCard: (id: string) => void;
  onOpenFormulaForSubject: (subject: FormulaFilter, query?: string) => void;
  onJumpToFeynman: (subject: B00Subject, topic: string) => void;
  onJumpToArena: () => void;
  onOpenSettings: () => void;
  onTriggerBackgroundSync: () => void;
  onNotify: (msg: string) => void;
}

const SUBJECTS: B00Subject[] = ['Toán học', 'Hóa học', 'Sinh học'];

const QUESTION_FORMAT_OPTIONS: {
  id: 'all' | ArenaQuestionFormat;
  label: string;
}[] = [
  { id: 'all', label: 'Tất cả 4 dạng' },
  { id: 'mcq4', label: 'Trắc nghiệm A–D' },
  { id: 'tf4', label: 'Đúng/Sai 4 ý' },
  { id: 'match', label: 'Ghép nối VSAT' },
  { id: 'short', label: 'Trả lời ngắn' },
];

function buildDefaultNote5FromLesson(lesson: MicroLesson): MicroLessonNote5 {
  return {
    overview: lesson.essence,
    mechanism: lesson.formulaCore,
    problemTypes: lesson.quickExample,
    examTraps: lesson.examTrap,
    threeLineTakeaway: `• Hiểu gốc: ${lesson.topic} (${lesson.subject}).\n• Ghi nhớ trục chính: ${lesson.clozeKeywords.slice(0, 3).join(' · ')}.\n• Tránh mất điểm oan bằng cách rà soát lại hộp bẫy trước khi khoanh đáp án.`,
  };
}

function mergeTwoNotes5(
  current: MicroLessonNote5,
  incoming: MicroLessonNote5
): MicroLessonNote5 {
  const joinBlock = (a: string, b: string) => {
    const tA = a.trim();
    const tB = b.trim();
    if (!tA) return tB;
    if (!tB) return tA;
    return `${tA}\n\n— Bổ sung từ Video —\n${tB}`;
  };
  return {
    overview: joinBlock(current.overview, incoming.overview),
    mechanism: joinBlock(current.mechanism, incoming.mechanism),
    problemTypes: joinBlock(current.problemTypes, incoming.problemTypes),
    examTraps: joinBlock(current.examTraps, incoming.examTraps),
    threeLineTakeaway: joinBlock(current.threeLineTakeaway, incoming.threeLineTakeaway),
    videoTitle: incoming.videoTitle || current.videoTitle,
    updatedAt: incoming.updatedAt || new Date().toLocaleString('vi-VN'),
  };
}

function stripTagsPlain(text: string): string {
  return text.replace(/<\/?strong>/gi, '').replace(/<[^>]+>/g, '');
}

export const MicroVideoWorkspace: React.FC<MicroVideoWorkspaceProps> = ({
  lessons,
  config,
  savedVideos,
  savedNotes,
  lessonQuestions,
  completedLessonIds,
  ankiCards,
  savedFronts,
  onSaveVideoUrl,
  onSaveLessonNote,
  onAppendLessonQuestions,
  onPushQuestionsToArena,
  onToggleLessonCompleted,
  onAddAnkiCardsBatch,
  onDeleteAnkiCard,
  onOpenFormulaForSubject,
  onJumpToFeynman,
  onJumpToArena,
  onOpenSettings,
  onTriggerBackgroundSync,
  onNotify,
}) => {
  const [selectedSubject, setSelectedSubject] = useState<B00Subject>('Hóa học');
  const [selectedLessonId, setSelectedLessonId] = useState<string>(
    lessons.find((l) => l.subject === 'Hóa học')?.id ?? lessons[0]?.id ?? ''
  );
  const [aspectMode, setAspectMode] = useState<'16:9' | '9:16'>('16:9');
  const [videoInput, setVideoInput] = useState('');
  const [selectedVideoMeta, setSelectedVideoMeta] = useState<{
    videoId: string;
    title: string;
    channelTitle: string;
    description: string;
  } | null>(null);

  // Part 2: Auto Visual Learning Video Search
  const [ytSearchInput, setYtSearchInput] = useState('');
  const [visualStyle, setVisualStyle] = useState<VisualStyleFilter>('all');
  const [ytLoading, setYtLoading] = useState(false);
  const [ytResults, setYtResults] = useState<YouTubeSearchVideo[]>([]);
  const [ytFromCache, setYtFromCache] = useState(false);
  const [ytNoKeyError, setYtNoKeyError] = useState(false);
  const [ytErrorMsg, setYtErrorMsg] = useState<string | null>(null);

  // Part 3: AI Summarize Video -> Note 5 layers + 5-8 Anki Cards
  const [showTranscriptBox, setShowTranscriptBox] = useState(false);
  const [extraTranscript, setExtraTranscript] = useState('');
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [pendingSummary, setPendingSummary] = useState<{
    note5: MicroLessonNote5;
    ankiCards: { front: string; back: string }[];
    model: string;
  } | null>(null);

  // Part 5a: Cloze Blur & Text Selection Lookup
  const [blurMode, setBlurMode] = useState(false);
  const [revealedKeys, setRevealedKeys] = useState<Record<string, boolean>>({});
  const [selectedPhrase, setSelectedPhrase] = useState('');

  // Part 4 - Block 1: Concept Lookup
  const [conceptQuery, setConceptQuery] = useState('');
  const [conceptLoading, setConceptLoading] = useState(false);
  const [conceptResult, setConceptResult] = useState<ConceptLookupResult | null>(null);

  // Part 4 - Block 2: Lesson Anki Deck Bulk Importer
  const [showBulkImport, setShowBulkImport] = useState(false);
  const [bulkTsvText, setBulkTsvText] = useState('');

  // Part 5b: Generate 5 Practice Questions
  const [genFormat, setGenFormat] = useState<'all' | ArenaQuestionFormat>('all');
  const [genQLoading, setGenQLoading] = useState(false);
  const [inlineAnswers, setInlineAnswers] = useState<
    Record<
      string,
      {
        mcq?: number;
        tf?: Record<number, boolean>;
        match?: Record<number, string>;
        short?: string;
        checked?: boolean;
      }
    >
  >({});

  const completedSet = useMemo(() => new Set(completedLessonIds), [completedLessonIds]);

  const subjectLessons = useMemo(
    () => lessons.filter((l) => l.subject === selectedSubject),
    [lessons, selectedSubject]
  );

  const activeLesson = useMemo(() => {
    const found = subjectLessons.find((l) => l.id === selectedLessonId);
    return found ?? subjectLessons[0] ?? lessons[0];
  }, [subjectLessons, selectedLessonId, lessons]);

  // Sync lesson-bound inputs whenever activeLesson changes
  useEffect(() => {
    if (!activeLesson) return;
    setVideoInput(savedVideos[activeLesson.id] ?? '');
    setYtSearchInput(`${activeLesson.topic} ${activeLesson.subject} 12`);
    setYtResults([]);
    setYtErrorMsg(null);
    setYtNoKeyError(false);
    setYtFromCache(false);
    setSelectedVideoMeta(null);
    setPendingSummary(null);
    setExtraTranscript('');
    setRevealedKeys({});
    setSelectedPhrase('');
    setConceptResult(null);
  }, [activeLesson?.id]);

  const activeVideoUrl = activeLesson ? savedVideos[activeLesson.id] ?? '' : '';
  const activeVideoId = extractYoutubeVideoId(activeVideoUrl);
  const safeEmbedUrl = extractSafeYoutubeEmbedUrl(activeVideoUrl);

  const activeNote5: MicroLessonNote5 = useMemo(() => {
    if (!activeLesson) {
      return {
        overview: '',
        mechanism: '',
        problemTypes: '',
        examTraps: '',
        threeLineTakeaway: '',
      };
    }
    return savedNotes[activeLesson.id] ?? buildDefaultNote5FromLesson(activeLesson);
  }, [activeLesson, savedNotes]);

  const lessonAnkiCards = useMemo(() => {
    if (!activeLesson) return [];
    const topicLower = activeLesson.topic.trim().toLowerCase();
    return ankiCards.filter(
      (c) =>
        c.lessonId === activeLesson.id ||
        (c.subject === activeLesson.subject &&
          c.topic.trim().toLowerCase() === topicLower)
    );
  }, [ankiCards, activeLesson]);

  const activeGeneratedQuestions = useMemo(() => {
    if (!activeLesson) return [];
    return lessonQuestions[activeLesson.id] ?? [];
  }, [lessonQuestions, activeLesson]);

  const optimizedVisualQuery = useMemo(() => {
    if (!activeLesson) return '';
    return buildVisualSearchQuery(
      activeLesson.subject,
      ytSearchInput || activeLesson.topic,
      visualStyle
    );
  }, [activeLesson, ytSearchInput, visualStyle]);

  const fallbackYoutubeSearchUrl = useMemo(
    () => buildYoutubeFallbackSearchUrl(optimizedVisualQuery),
    [optimizedVisualQuery]
  );

  const handleSelectSubject = (subj: B00Subject) => {
    setSelectedSubject(subj);
    const first = lessons.find((l) => l.subject === subj);
    if (first) {
      setSelectedLessonId(first.id);
    }
  };

  const handleSelectLesson = (lesson: MicroLesson) => {
    setSelectedLessonId(lesson.id);
  };

  const handleSaveVideo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLesson) return;
    const raw = videoInput.trim();
    if (!raw) {
      onSaveVideoUrl(activeLesson.id, '');
      setSelectedVideoMeta(null);
      onNotify('Đã gỡ liên kết video của bài học này.');
      return;
    }
    const embed = extractSafeYoutubeEmbedUrl(raw);
    if (!embed) {
      onNotify(
        'Link YouTube/Shorts không hợp lệ. Dán link dạng youtube.com/watch?v=... hoặc youtu.be/...'
      );
      return;
    }
    onSaveVideoUrl(activeLesson.id, raw);
    onNotify(`Đã lưu video bài giảng cho "${activeLesson.title}".`);
    onTriggerBackgroundSync();
  };

  // Part 2: Search YouTube Visual Learning Videos
  const handleSearchVisualVideos = async (forceRefresh = false) => {
    if (!activeLesson) return;
    const baseKw = (ytSearchInput || activeLesson.topic).trim();
    const finalQuery = buildVisualSearchQuery(activeLesson.subject, baseKw, visualStyle);
    setYtErrorMsg(null);
    setYtNoKeyError(false);

    if (!forceRefresh) {
      const cached = readYoutubeSearchCache(activeLesson.subject, baseKw, visualStyle);
      if (cached && cached.length > 0) {
        setYtResults(cached);
        setYtFromCache(true);
        onNotify(`⚡ Đã tải ${cached.length} video trực quan từ bộ nhớ đệm 7 ngày (b00_yt_cache_v1).`);
        return;
      }
    }

    setYtLoading(true);
    setYtFromCache(false);
    try {
      const res = await fetch('/api/youtube/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: finalQuery,
          youtubeApiKey: (config.youtubeApiKey || '').trim(),
        }),
      });
      const data = (await res.json()) as {
        items?: YouTubeSearchVideo[];
        noKey?: boolean;
        error?: string;
      };
      if (!res.ok) {
        if (data.noKey) {
          setYtNoKeyError(true);
          setYtErrorMsg(null);
          return;
        }
        throw new Error(data.error || 'Không tìm được video YouTube.');
      }
      const items = Array.isArray(data.items) ? data.items : [];
      setYtResults(items);
      if (items.length > 0) {
        writeYoutubeSearchCache(activeLesson.subject, baseKw, visualStyle, items);
        onNotify(`Tìm thấy ${items.length} video trực quan (đã xếp hạng Visual Learning).`);
      } else {
        setYtErrorMsg('Không có video phù hợp với từ khóa này. Thử rút gọn từ khóa tìm kiếm.');
      }
    } catch (err: unknown) {
      setYtErrorMsg(err instanceof Error ? err.message : 'Lỗi kết nối YouTube Data API v3.');
    } finally {
      setYtLoading(false);
    }
  };

  const handleChooseVisualVideo = (vid: YouTubeSearchVideo) => {
    if (!activeLesson) return;
    const watchUrl = `https://www.youtube.com/watch?v=${vid.videoId}`;
    setVideoInput(watchUrl);
    setAspectMode('16:9');
    onSaveVideoUrl(activeLesson.id, watchUrl);
    setSelectedVideoMeta({
      videoId: vid.videoId,
      title: vid.title,
      channelTitle: vid.channelTitle,
      description: vid.description,
    });
    onNotify(`▶️ Đã nạp video "${vid.title}" vào trình phát 16:9!`);
    onTriggerBackgroundSync();
  };

  // Part 3: AI Summarize Video into 5-Layer Note & 5-8 Anki Cards
  const handleSummarizeVideoWithAi = async () => {
    if (!activeLesson) return;
    setSummaryLoading(true);
    setPendingSummary(null);
    try {
      let videoTitle = selectedVideoMeta?.videoId === activeVideoId ? selectedVideoMeta.title : '';
      let channelTitle =
        selectedVideoMeta?.videoId === activeVideoId ? selectedVideoMeta.channelTitle : '';
      let videoDescription =
        selectedVideoMeta?.videoId === activeVideoId ? selectedVideoMeta.description : '';

      // Pull full YouTube snippet if video is attached & metadata not yet loaded
      if (activeVideoId && !videoDescription) {
        try {
          const infoRes = await fetch('/api/youtube/video-info', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              videoId: activeVideoId,
              youtubeApiKey: (config.youtubeApiKey || '').trim(),
            }),
          });
          if (infoRes.ok) {
            const info = (await infoRes.json()) as {
              title?: string;
              channelTitle?: string;
              description?: string;
            };
            videoTitle = info.title || videoTitle;
            channelTitle = info.channelTitle || channelTitle;
            videoDescription = info.description || videoDescription;
            setSelectedVideoMeta({
              videoId: activeVideoId,
              title: videoTitle,
              channelTitle,
              description: videoDescription,
            });
          }
        } catch {
          // Proceed gracefully with lesson metadata + transcript
        }
      }

      const res = await fetch('/api/summarize-micro-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: activeLesson.subject,
          topic: activeLesson.topic,
          lessonTitle: activeLesson.title,
          videoTitle,
          channelTitle,
          videoDescription,
          extraTranscript: extraTranscript.trim(),
        }),
      });
      const data = (await res.json()) as {
        note5?: MicroLessonNote5;
        ankiCards?: { front: string; back: string }[];
        model?: string;
        error?: string;
      };
      if (!res.ok || !data.note5) {
        throw new Error(data.error || 'Không thể tóm tắt Video bằng AI.');
      }
      setPendingSummary({
        note5: data.note5,
        ankiCards: Array.isArray(data.ankiCards) ? data.ankiCards : [],
        model: data.model || 'gemini-3.5-flash-lite',
      });
      onNotify(
        `✨ AI đã tạo xong Note 5 tầng & ${data.ankiCards?.length ?? 0} thẻ Anki! Hãy chọn Ghi đè hoặc Nối tiếp.`
      );
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khi gọi AI tóm tắt Video.');
    } finally {
      setSummaryLoading(false);
    }
  };

  const handleApplyPendingSummary = (mode: 'overwrite' | 'append') => {
    if (!activeLesson || !pendingSummary) return;
    const nextNote =
      mode === 'overwrite'
        ? pendingSummary.note5
        : mergeTwoNotes5(activeNote5, pendingSummary.note5);

    onSaveLessonNote(activeLesson.id, nextNote);

    const tag = buildLessonTag(activeLesson.subject, activeLesson.topic);
    const addedCount = onAddAnkiCardsBatch(
      pendingSummary.ankiCards.map((c) => ({
        subject: activeLesson.subject,
        topic: activeLesson.topic,
        lessonId: activeLesson.id,
        front: c.front,
        back: c.back,
        tags: tag,
      }))
    );

    setPendingSummary(null);
    setRevealedKeys({});
    onNotify(
      mode === 'overwrite'
        ? `✅ Đã ghi đè Note 5 tầng & nạp ${addedCount} thẻ Anki mới vào bài học!`
        : `✅ Đã nối tiếp vào Note 5 tầng & nạp ${addedCount} thẻ Anki mới!`
    );
    onTriggerBackgroundSync();
  };

  // Part 4 - Block 1: Concept Lookup
  const handleLookupConcept = async (termOverride?: string) => {
    const term = (termOverride ?? conceptQuery).trim();
    if (!term || !activeLesson) return;
    if (termOverride) setConceptQuery(termOverride);

    const cached = getCachedConceptLookup(activeLesson.subject, term);
    if (cached) {
      setConceptResult(cached);
      onNotify(`⚡ Đã trả kết quả "${cached.term}" từ bộ nhớ đệm 0ms (b00_ai_cache_v1).`);
      return;
    }

    setConceptLoading(true);
    try {
      const res = await fetch('/api/lookup-concept', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          term,
          subject: activeLesson.subject,
          contextTitle: `${activeLesson.title} (${activeLesson.topic})`,
        }),
      });
      const data = (await res.json()) as {
        concept?: ConceptLookupResult;
        error?: string;
      };
      if (!res.ok || !data.concept) {
        throw new Error(data.error || 'Không tra cứu được khái niệm.');
      }
      saveConceptLookupToCache(activeLesson.subject, term, data.concept);
      setConceptResult(data.concept);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi kết nối tra cứu AI.');
    } finally {
      setConceptLoading(false);
    }
  };

  const handleSaveLookupResultToLessonAnki = () => {
    if (!activeLesson || !conceptResult) return;
    const tag = buildLessonTag(activeLesson.subject, activeLesson.topic);
    const added = onAddAnkiCardsBatch([
      {
        subject: activeLesson.subject,
        topic: activeLesson.topic,
        lessonId: activeLesson.id,
        front: conceptResult.ankiFront || conceptResult.term,
        back: `${conceptResult.definition}\nBản chất: ${conceptResult.mechanism}\n⚠️ Bẫy đề thi: ${conceptResult.examTrap}`,
        tags: tag,
      },
    ]);
    if (added > 0) {
      onNotify(`✅ Đã nạp "${conceptResult.term}" vào bộ thẻ Anki của bài học.`);
      onTriggerBackgroundSync();
    } else {
      onNotify('Khái niệm này đã có trong bộ thẻ Anki.');
    }
  };

  // Part 4 - Block 2: Bulk Import TSV / Paste
  const handleBulkImportSubmit = () => {
    if (!activeLesson) return;
    const parsed = parseBulkAnkiTsvText(
      bulkTsvText,
      activeLesson.subject,
      activeLesson.topic,
      activeLesson.id
    );
    if (parsed.length === 0) {
      onNotify(
        'Không đọc được thẻ hợp lệ. Dùng định dạng mỗi dòng: Mặt trước [Tab] Mặt sau hoặc Mặt trước | Mặt sau.'
      );
      return;
    }
    const added = onAddAnkiCardsBatch(parsed);
    setBulkTsvText('');
    setShowBulkImport(false);
    onNotify(`📥 Đã nạp ${added} thẻ Anki mới vào bài học (bỏ qua thẻ trùng).`);
    onTriggerBackgroundSync();
  };

  const handleBulkTsvFileUpload = (file: File) => {
    if (!activeLesson) return;
    if (file.size > 2 * 1024 * 1024) {
      onNotify('File .tsv vượt quá giới hạn 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const parsed = parseBulkAnkiTsvText(
        content,
        activeLesson.subject,
        activeLesson.topic,
        activeLesson.id
      );
      if (parsed.length === 0) {
        onNotify('File không có dòng hợp lệ (cần tối thiểu 2 cột cách nhau bởi dấu Tab).');
        return;
      }
      const added = onAddAnkiCardsBatch(parsed);
      setShowBulkImport(false);
      onNotify(`📥 Đã nhập ${added} thẻ từ file "${file.name}" vào bộ Anki bài học.`);
      onTriggerBackgroundSync();
    };
    reader.readAsText(file);
  };

  // Part 5a: Safe React Renderer for <strong> tags + Cloze Blur (4.5px) + KaTeX — ZERO dangerouslySetInnerHTML!
  const renderNoteLayerText = (layerKey: string, text: string) => {
    if (!activeLesson || !text) return null;
    const hasStrongTag = /<strong>[\s\S]*?<\/strong>/i.test(text);

    if (hasStrongTag) {
      const segments = text.split(/(<strong>[\s\S]*?<\/strong>)/gi);
      return segments.map((seg, idx) => {
        const match = seg.match(/^<strong>([\s\S]*?)<\/strong>$/i);
        if (match) {
          const inner = stripTagsPlain(match[1]);
          const keyId = `${activeLesson.id}_${layerKey}_st_${idx}`;
          if (!blurMode) {
            return (
              <strong
                key={keyId}
                className="font-bold text-[#1B2430] dark:text-[#F1EFE9] bg-[#FDE46B]/55 dark:bg-[#E5C54A]/25 px-1 rounded"
              >
                <MathText text={inner} />
              </strong>
            );
          }
          const revealed = Boolean(revealedKeys[keyId]);
          return (
            <button
              key={keyId}
              type="button"
              onClick={() =>
                setRevealedKeys((prev) => ({ ...prev, [keyId]: !prev[keyId] }))
              }
              title="Chạm để hiện/ẩn từ khóa"
              className={`inline mx-0.5 px-1.5 py-0.5 rounded font-bold transition-all cursor-pointer ${
                revealed
                  ? 'bg-[#2F6F4E]/15 text-[#2F6F4E] dark:text-[#6EE7A8]'
                  : 'bg-[#FDE46B]/65 dark:bg-[#E5C54A]/30 text-[#1B2430] dark:text-[#F1EFE9] select-none blur-[4.5px] hover:blur-[2px]'
              }`}
            >
              <MathText text={inner} />
            </button>
          );
        }
        return (
          <MathText
            key={`${layerKey}_t_${idx}`}
            text={stripTagsPlain(seg)}
          />
        );
      });
    }

    // Fallback: use activeLesson.clozeKeywords for built-in notes without <strong>
    const clean = stripTagsPlain(text);
    const keywords = activeLesson.clozeKeywords;
    if (!blurMode || keywords.length === 0) {
      return <MathText text={clean} />;
    }

    let parts: React.ReactNode[] = [clean];
    keywords.forEach((kw) => {
      const nextParts: React.ReactNode[] = [];
      parts.forEach((part, pIdx) => {
        if (typeof part !== 'string') {
          nextParts.push(part);
          return;
        }
        const segs = part.split(kw);
        segs.forEach((seg, sIdx) => {
          if (seg) nextParts.push(seg);
          if (sIdx < segs.length - 1) {
            const keyId = `${activeLesson.id}_${layerKey}_${kw}_${pIdx}_${sIdx}`;
            const revealed = Boolean(revealedKeys[keyId]);
            nextParts.push(
              <button
                key={keyId}
                type="button"
                onClick={() =>
                  setRevealedKeys((prev) => ({ ...prev, [keyId]: !prev[keyId] }))
                }
                title="Chạm để hiện/ẩn từ khóa"
                className={`inline mx-0.5 px-1.5 py-0.5 rounded font-bold transition-all cursor-pointer ${
                  revealed
                    ? 'bg-[#2F6F4E]/15 text-[#2F6F4E] dark:text-[#6EE7A8]'
                    : 'bg-[#FDE46B]/65 dark:bg-[#E5C54A]/30 text-[#1B2430] dark:text-[#F1EFE9] select-none blur-[4.5px] hover:blur-[2px]'
                }`}
              >
                <MathText text={kw} />
              </button>
            );
          }
        });
      });
      parts = nextParts;
    });
    return parts.map((part, idx) =>
      typeof part === 'string' ? (
        <MathText key={`${layerKey}_p_${idx}`} text={part} />
      ) : (
        <React.Fragment key={`${layerKey}_n_${idx}`}>{part}</React.Fragment>
      )
    );
  };

  const handleNoteTextMouseUp = () => {
    try {
      const sel = window.getSelection()?.toString().trim() || '';
      if (sel.length >= 2 && sel.length <= 80) {
        setSelectedPhrase(sel);
      } else {
        setSelectedPhrase('');
      }
    } catch {
      // Ignore selection errors
    }
  };

  // Part 5b: Generate 5 Practice Questions for the Active Lesson
  const handleGenerate5Questions = async () => {
    if (!activeLesson) return;
    setGenQLoading(true);
    try {
      const noteSummary = [
        stripTagsPlain(activeNote5.overview),
        stripTagsPlain(activeNote5.mechanism),
        stripTagsPlain(activeNote5.examTraps),
      ]
        .join(' | ')
        .slice(0, 850);

      const res = await fetch('/api/generate-micro-questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: activeLesson.subject,
          topic: activeLesson.topic,
          lessonTitle: activeLesson.title,
          format: genFormat,
          noteSummary,
        }),
      });
      const data = (await res.json()) as {
        items?: ArenaQuestion[];
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.items) || data.items.length === 0) {
        throw new Error(data.error || 'Chưa tạo được bộ 5 câu hỏi.');
      }
      onAppendLessonQuestions(activeLesson.id, data.items);
      onNotify(`🎯 Đã tạo thêm ${data.items.length} câu hỏi chuẩn B00 cho "${activeLesson.topic}"!`);
    } catch (err: unknown) {
      onNotify(err instanceof Error ? err.message : 'Lỗi khi tạo 5 câu hỏi AI.');
    } finally {
      setGenQLoading(false);
    }
  };

  if (!activeLesson) return null;

  const isDone = completedSet.has(activeLesson.id);
  const isConceptSaved = conceptResult
    ? savedFronts.has((conceptResult.ankiFront || conceptResult.term).trim().toLowerCase())
    : false;

  const subjectShadowClass =
    activeLesson.subject === 'Toán học'
      ? 'nb-card-math'
      : activeLesson.subject === 'Hóa học'
        ? 'nb-card-chem'
        : 'nb-card-bio';

  return (
    <div className="space-y-4">
      {/* Compact Horizontal Lesson Selector Bar (saves full width for iPad Split-Pane below) */}
      <section className={`nb-card-sm ${subjectShadowClass} p-3.5 sm:p-4 space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display font-extrabold text-base">
              🎬 Học Vi Mô qua <mark className="mark-yellow">Video</mark>
            </h1>
            <span className="nb-badge bg-[#DCFCE7] dark:bg-emerald-950/50 text-[#15803D] dark:text-emerald-300 font-mono tabular-nums">
              {completedLessonIds.length}/{lessons.length} bài ·{' '}
              {lessons.length > 0
                ? Math.round((completedLessonIds.length / lessons.length) * 100)
                : 0}
              %
            </span>
          </div>

          <div className="flex items-center gap-2">
            {SUBJECTS.map((subj) => {
              const active = selectedSubject === subj;
              return (
                <button
                  key={subj}
                  type="button"
                  onClick={() => handleSelectSubject(subj)}
                  className={`nb-btn min-h-[38px] px-3.5 py-1.5 text-xs ${
                    active ? 'nb-btn-primary' : 'nb-btn-soft'
                  }`}
                >
                  {subj}
                </button>
              );
            })}
          </div>
        </div>

        {/* Thin Progress Bar for Micro-Video Completion */}
        <div className="w-full h-1.5 rounded-full bg-[#1B2430]/10 dark:bg-[#3E4A5E]/60 overflow-hidden">
          <div
            className="h-full bg-[#16A34A] transition-all duration-200"
            style={{
              width: `${
                lessons.length > 0
                  ? Math.round((completedLessonIds.length / lessons.length) * 100)
                  : 0
              }%`,
            }}
          />
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-1.5">
          {subjectLessons.map((lesson) => {
            const active = activeLesson.id === lesson.id;
            const done = completedSet.has(lesson.id);
            const hasVid = Boolean(savedVideos[lesson.id]);
            const hasAiNote = Boolean(savedNotes[lesson.id]);
            return (
              <div
                key={lesson.id}
                className={`min-h-[54px] shrink-0 w-[250px] sm:w-[276px] rounded-xl border-2 transition-all flex items-stretch overflow-hidden ${
                  active
                    ? 'bg-[#FDE46B]/45 dark:bg-[#2F6F4E]/35 border-[#1B2430] dark:border-[#E5C54A] shadow-[3px_3px_0_#1B2430]'
                    : done
                      ? 'bg-[#F0FDF4]/85 dark:bg-emerald-950/20 border-[#16A34A]/55 dark:border-emerald-700/60'
                      : 'surface-soft border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430] dark:hover:border-[#E5C54A]'
                }`}
              >
                {/* Direct 42x42px Touch Checkbox for iPad/Apple Pencil */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleLessonCompleted(lesson.id);
                  }}
                  aria-label={
                    done
                      ? `Bỏ đánh dấu hoàn thành ${lesson.title}`
                      : `Đánh dấu hoàn thành ${lesson.title}`
                  }
                  aria-pressed={done}
                  title={done ? 'Đã xong (chạm để bỏ tick)' : 'Chạm để tick hoàn thành'}
                  className="min-w-[42px] min-h-[42px] w-[42px] shrink-0 flex items-center justify-center cursor-pointer hover:bg-[#16A34A]/10 transition-colors"
                >
                  <span
                    className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition-colors ${
                      done
                        ? 'bg-[#16A34A] border-[#16A34A] text-white'
                        : 'bg-white dark:bg-[#212731] border-[#1B2430]/45 dark:border-[#64748B]'
                    }`}
                  >
                    {done && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectLesson(lesson)}
                  className="flex-1 min-w-0 text-left py-2.5 pr-3 pl-0.5 cursor-pointer space-y-1"
                >
                  <div
                    className={`text-xs leading-snug line-clamp-2 ${
                      done
                        ? 'font-semibold text-[#15803D] dark:text-[#86EFAC]'
                        : 'font-extrabold text-[#1B2430] dark:text-[#F1EFE9]'
                    }`}
                  >
                    {lesson.title}
                  </div>
                  <div className="text-[11px] font-mono text-[#596473] dark:text-[#A8B2C1] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{lesson.duration}</span>
                    {hasVid && (
                      <span className="text-[#2F6F4E] dark:text-[#6EE7A8] font-bold">
                        · Đã gắn video
                      </span>
                    )}
                    {hasAiNote && (
                      <span className="text-[#B45309] dark:text-[#FDE46B] font-bold">
                        · Note 5 tầng AI
                      </span>
                    )}
                  </div>
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* iPadOS Split-Pane 2-Column Workspace: Left Pinned Video + Concept Lookup | Right Scrollable Note 5 tầng + Anki + Practice */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (Pinned on iPad Portrait & Landscape): Video Player + Visual Search + Concept Lookup */}
        <div className="md:col-span-5 md:sticky md:top-[76px] md:max-h-[calc(100vh-88px)] md:overflow-y-auto md:pr-1 space-y-4">
          {/* SECTION 1: Video Player + Visual Learning Auto Search + AI Summarize */}
          <section className={`nb-card-sm ${subjectShadowClass} p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[#596473] dark:text-[#A8B2C1]">
                <span className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                  {activeLesson.subject}
                </span>
                <span aria-hidden="true"> · </span>
                <span>{activeLesson.topic}</span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenFormulaForSubject(activeLesson.subject, '')}
                  className="nb-btn nb-btn-yellow min-h-[36px] px-2.5 py-1 text-xs"
                >
                  📐 Công thức
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onJumpToFeynman(activeLesson.subject, activeLesson.topic)
                  }
                  className="nb-btn nb-btn-soft min-h-[36px] px-2.5 py-1 text-xs"
                >
                  🐣 Feynman
                </button>
                <button
                  type="button"
                  onClick={onJumpToArena}
                  className="nb-btn nb-btn-primary min-h-[36px] px-3 py-1 text-xs"
                >
                  ⚔️ Luyện đề →
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-extrabold text-base leading-snug">
                {activeLesson.title}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAspectMode('16:9')}
                  className={`nb-btn min-h-[34px] px-2.5 py-1 text-xs ${
                    aspectMode === '16:9' ? 'nb-btn-primary' : 'nb-btn-soft'
                  }`}
                >
                  📺 16:9
                </button>
                <button
                  type="button"
                  onClick={() => setAspectMode('9:16')}
                  className={`nb-btn min-h-[34px] px-2.5 py-1 text-xs ${
                    aspectMode === '9:16' ? 'nb-btn-primary' : 'nb-btn-soft'
                  }`}
                >
                  📱 9:16
                </button>
              </div>
            </div>

            {/* Preserved 16:9 / Reels 9:16 Video Player right near top of Left Pane */}
            {safeEmbedUrl ? (
              <div
                className={`${
                  aspectMode === '9:16'
                    ? 'max-w-[260px] mx-auto aspect-[9/16]'
                    : 'w-full aspect-video'
                } rounded-2xl overflow-hidden border-2 border-[#1B2430] dark:border-[#3E4A5E] bg-black`}
              >
                <iframe
                  src={safeEmbedUrl}
                  title={activeLesson.title}
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            ) : (
              <div className="p-5 rounded-2xl surface-soft border-2 border-dashed border-[#1B2430]/35 dark:border-[#3E4A5E] text-center space-y-1.5">
                <PlayCircle className="w-7 h-7 mx-auto text-[#2F6F4E] dark:text-[#6EE7A8]" />
                <p className="text-xs font-extrabold">
                  Chưa gắn video bài giảng ({aspectMode}) cho chuyên đề này
                </p>
                <p className="text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                  Bấm <strong>✨ Tự tìm video</strong> trực quan bên dưới hoặc dán link YouTube / Shorts rồi bấm <strong>Lưu video</strong>.
                </p>
              </div>
            )}

            {/* PART 3: ✨ AI tóm tắt Video thành Note 5 tầng & Anki (directly under Video) */}
            <div className="p-3.5 rounded-2xl bg-[#B8F0A8]/30 dark:bg-[#2F6F4E]/20 border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-2.5">
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={summaryLoading}
                  onClick={() => void handleSummarizeVideoWithAi()}
                  className="nb-btn nb-btn-primary w-full min-h-[44px] px-4 py-2.5 text-xs disabled:opacity-60"
                >
                  {summaryLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  <span>
                    {summaryLoading
                      ? 'AI đang phân tích Video & soạn Note 5 tầng + Anki...'
                      : '✨ AI tóm tắt Video thành Note 5 tầng & Anki'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowTranscriptBox((prev) => !prev)}
                  className="text-xs font-bold text-[#2F6F4E] dark:text-[#6EE7A8] hover:underline cursor-pointer text-left"
                >
                  {showTranscriptBox
                    ? 'Ẩn ô dán phụ đề/ghi chú'
                    : '+ Dán thêm phụ đề / ghi chú video (tùy chọn)'}
                </button>
              </div>

              {showTranscriptBox && (
                <textarea
                  rows={3}
                  value={extraTranscript}
                  onChange={(e) => setExtraTranscript(e.target.value)}
                  placeholder="Dán đoạn phụ đề (transcript) hoặc ghi chú nhanh từ video nếu muốn AI bám sát từng chi tiết bài giảng..."
                  className="w-full px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs leading-relaxed resize-y"
                />
              )}

              {/* Compact Confirmation Banner before applying AI 5-Layer Note & Anki */}
              {pendingSummary && (
                <div className="p-3.5 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#E5C54A] space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                      ✨ AI đã soạn xong Note 5 tầng + {pendingSummary.ankiCards.length} thẻ Anki ({pendingSummary.model})
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingSummary(null)}
                      className="text-[11px] font-bold text-[#596473] hover:underline cursor-pointer"
                    >
                      Hủy
                    </button>
                  </div>
                  <p className="text-[11px] text-[#596473] dark:text-[#A8B2C1] line-clamp-2">
                    Xem trước tầng 1: {stripTagsPlain(pendingSummary.note5.overview)}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleApplyPendingSummary('overwrite')}
                      className="nb-btn nb-btn-primary min-h-[38px] px-3.5 py-1.5 text-xs"
                    >
                      Ghi đè Note hiện tại &amp; Nạp {pendingSummary.ankiCards.length} thẻ Anki
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApplyPendingSummary('append')}
                      className="nb-btn nb-btn-soft min-h-[38px] px-3.5 py-1.5 text-xs"
                    >
                      Nối tiếp vào Note &amp; Nạp {pendingSummary.ankiCards.length} thẻ Anki
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Preserved Manual YouTube / Shorts URL Input */}
            <form onSubmit={handleSaveVideo} className="flex gap-2">
              <input
                type="text"
                value={videoInput}
                onChange={(e) => setVideoInput(e.target.value)}
                placeholder="Dán link YouTube (16:9) / Shorts (9:16)..."
                className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
              />
              <button
                type="submit"
                className="nb-btn nb-btn-primary min-h-[44px] px-3.5 py-2 text-xs shrink-0"
              >
                Lưu video
              </button>
            </form>

            {/* PART 2: Visual Learning Video Search Toolbar */}
            <div className="p-3.5 rounded-2xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                  🔍 Tìm video trực quan (Visual Learning)
                </div>
                {ytFromCache && (
                  <span className="text-[11px] font-mono text-[#596473] dark:text-[#A8B2C1]">
                    Cache 7 ngày
                  </span>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSearchVisualVideos(false);
                }}
                className="flex flex-col gap-2"
              >
                <input
                  type="text"
                  value={ytSearchInput}
                  onChange={(e) => setYtSearchInput(e.target.value)}
                  placeholder="Từ khóa bài học..."
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={ytLoading}
                    className="nb-btn nb-btn-primary flex-1 min-h-[44px] px-3.5 py-2 text-xs disabled:opacity-60"
                  >
                    {ytLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5" />
                    )}
                    <span>✨ Tự tìm video</span>
                  </button>
                  <button
                    type="button"
                    disabled={ytLoading}
                    onClick={() => void handleSearchVisualVideos(true)}
                    title="Bỏ qua cache 7 ngày và gọi lại YouTube API"
                    className="nb-btn nb-btn-soft min-h-[44px] px-3 py-2 text-xs disabled:opacity-60 shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Tìm mới</span>
                  </button>
                </div>
              </form>

              {/* Visual style filters */}
              <div className="flex flex-wrap items-center gap-1.5">
                {VISUAL_STYLE_OPTIONS.map((opt) => {
                  const active = visualStyle === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVisualStyle(opt.id)}
                      className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all cursor-pointer border-2 ${
                        active
                          ? 'bg-[#FDE46B] text-[#1B2430] border-[#1B2430] shadow-[2px_2px_0_#1B2430]'
                          : 'surface-card border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430] text-[#1B2430] dark:text-[#F1EFE9]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                <span className="truncate max-w-full">
                  Truy vấn: <code className="font-mono">{optimizedVisualQuery}</code>
                </span>
                <a
                  href={fallbackYoutubeSearchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#2F6F4E] dark:text-[#6EE7A8] font-bold hover:underline shrink-0"
                >
                  <span>↗️ Mở YouTube</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              {/* Fallback banner when YouTube API Key is not configured */}
              {ytNoKeyError && (
                <div className="p-3 rounded-xl bg-[#FEF3C7]/80 dark:bg-amber-950/30 border-2 border-dashed border-[#D97706] text-xs space-y-2">
                  <div className="font-bold text-[#92400E] dark:text-[#FDE46B]">
                    Chưa gắn YouTube Data API v3 Key trong ⚙️ Cài đặt &amp; Key. Bạn có thể gắn Key để tự tìm &amp; chấm điểm video ngay tại đây, hoặc mở trực tiếp trên YouTube:
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={fallbackYoutubeSearchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="nb-btn nb-btn-primary min-h-[38px] px-3 py-1.5 text-xs"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>↗️ Mở tìm kiếm YouTube</span>
                    </a>
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="nb-btn nb-btn-soft min-h-[38px] px-3 py-1.5 text-xs"
                    >
                      <Settings className="w-3.5 h-3.5" />
                      <span>⚙️ Gắn YouTube Key</span>
                    </button>
                  </div>
                </div>
              )}

              {ytErrorMsg && (
                <div className="nb-trap-box p-2.5 text-xs text-[#9F1239] dark:text-rose-200 font-semibold">
                  ⚠️ {ytErrorMsg}
                </div>
              )}

              {/* Ranked Visual Learning Video Results */}
              {ytResults.length > 0 && (
                <div className="space-y-2 pt-1 max-h-72 overflow-y-auto pr-0.5">
                  {ytResults.map((vid) => {
                    const isCurrent = activeVideoId === vid.videoId;
                    return (
                      <div
                        key={vid.videoId}
                        className={`p-2.5 rounded-xl surface-card border-2 flex flex-col justify-between gap-2 ${
                          isCurrent
                            ? 'border-[#1B2430] dark:border-[#E5C54A] bg-[#FDE46B]/25'
                            : 'border-[#1B2430]/25 dark:border-[#3E4A5E]'
                        }`}
                      >
                        <div className="flex gap-2.5">
                          <div className="relative w-24 h-14 rounded-lg overflow-hidden bg-slate-900 shrink-0 border border-[#1B2430]">
                            <img
                              src={vid.thumbnail}
                              alt={vid.title}
                              loading="lazy"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-white font-mono text-[10px] font-bold">
                              {vid.durationLabel}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs font-extrabold leading-snug line-clamp-2">
                              {vid.title}
                            </div>
                            <div className="text-[11px] text-[#596473] dark:text-[#A8B2C1] truncate">
                              {vid.channelTitle}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-dashed border-[#1B2430]/20 dark:border-[#3E4A5E]">
                          <div className="flex flex-wrap gap-1">
                            {vid.visualBadges.map((b) => (
                              <span
                                key={b}
                                className="px-1.5 py-0.5 rounded-md bg-[#B8F0A8]/55 dark:bg-[#2F6F4E]/40 text-[#1B2430] dark:text-[#F1EFE9] border border-[#1B2430]/25 text-[10px] font-bold"
                              >
                                {b}
                              </span>
                            ))}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleChooseVisualVideo(vid)}
                            className="nb-btn nb-btn-primary min-h-[34px] px-2.5 py-1 text-[11px] shrink-0"
                          >
                            <Play className="w-3 h-3" />
                            <span>{isCurrent ? 'Đang phát' : '▶️ Chọn học'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* PART 4 — BLOCK 1 (PINNED WITH VIDEO IN LEFT PANE): 🔍 Tra khái niệm / Công thức từ Video */}
          <section className="nb-card-sm p-4 sm:p-5 space-y-3.5">
            <div className="space-y-2">
              <div>
                <h3 className="font-display font-extrabold text-sm sm:text-base">
                  🔍 Tra khái niệm / Công thức từ Video
                </h3>
                <p className="text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                  Gõ từ khóa (hoặc bôi đen trong Note 5 tầng bên phải) · Cache 0ms (<code className="font-mono">b00_ai_cache_v1</code>)
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeLesson.clozeKeywords.map((kw) => (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => void handleLookupConcept(kw)}
                    className="nb-btn nb-btn-soft min-h-[34px] px-2.5 py-1 text-[11px]"
                  >
                    {kw}
                  </button>
                ))}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleLookupConcept();
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={conceptQuery}
                onChange={(e) => setConceptQuery(e.target.value)}
                placeholder="Gõ thuật ngữ, công thức rồi nhấn Enter..."
                className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs sm:text-sm"
              />
              <button
                type="submit"
                disabled={conceptLoading}
                className="nb-btn nb-btn-primary min-h-[44px] px-4 py-2 text-xs shrink-0 disabled:opacity-60"
              >
                {conceptLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Search className="w-4 h-4" />
                )}
                <span>Tra ngay</span>
              </button>
            </form>

            {conceptResult && (
              <div className="p-4 rounded-2xl bg-[#FCF9F2] dark:bg-[#171B22] border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-2.5 text-xs sm:text-sm">
                <div className="font-display font-extrabold text-sm sm:text-base">
                  <mark className="mark-yellow">{conceptResult.term}</mark>
                </div>

                <div className="space-y-2 leading-relaxed">
                  <div>
                    <span className="font-extrabold">
                      (1) Định nghĩa cốt lõi &amp; Công thức:{' '}
                    </span>
                    <MathText text={conceptResult.definition} />
                  </div>
                  <div>
                    <span className="font-extrabold">
                      (2) Bản chất cơ chế dễ hiểu:{' '}
                    </span>
                    <span className="text-xs sm:text-sm text-[#2F6F4E] dark:text-[#6EE7A8] font-bold">
                      <MathText text={conceptResult.mechanism} />
                    </span>
                  </div>
                  <div className="nb-trap-box p-3 text-rose-950 dark:text-rose-100">
                    <span className="font-extrabold text-[#E11D48] dark:text-rose-400">
                      (3) ⚠️ Bẫy lý thuyết hay gặp (THPTQG / VSAT):{' '}
                    </span>
                    <MathText text={conceptResult.examTrap} />
                  </div>
                </div>

                {/* Strictly 1 clean action button at the bottom of the Lookup Result Card */}
                <div className="pt-2 border-t-2 border-dashed border-[#1B2430]/15 dark:border-[#3E4A5E]">
                  <button
                    type="button"
                    disabled={isConceptSaved}
                    onClick={handleSaveLookupResultToLessonAnki}
                    className={`nb-btn min-h-[42px] px-4 py-2 text-xs ${
                      isConceptSaved
                        ? 'bg-[#DCFCE7] dark:bg-emerald-950/40 text-[#166534] dark:text-emerald-300 border-[#16A34A] cursor-default'
                        : 'nb-btn-primary'
                    }`}
                  >
                    {isConceptSaved ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <BookmarkPlus className="w-4 h-4" />
                    )}
                    <span>
                      {isConceptSaved
                        ? '✅ Đã nạp'
                        : '➕ Nạp vào bộ thẻ Anki bài học'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN (Independently Scrollable on iPad): Note 5 tầng + Bộ thẻ Anki + 5 câu thực chiến */}
        <div className="md:col-span-7 space-y-4">
          {/* SECTION 2: 5-Layer Micro Note with Cloze Blur (4.5px) — Clean Reading Zone */}
          <section
            onMouseUp={handleNoteTextMouseUp}
            className="nb-card-sm p-4 sm:p-6 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h3 className="font-display font-extrabold text-sm sm:text-base">
                  📝 Note 5 Tầng Chuẩn THPTQG / VSAT &amp; Cloze Blur
                </h3>
                <p className="text-xs text-[#596473] dark:text-[#A8B2C1]">
                  {activeNote5.updatedAt
                    ? `Cập nhật từ AI lúc ${activeNote5.updatedAt}${activeNote5.videoTitle ? ` · ${activeNote5.videoTitle}` : ''}`
                    : 'Bật chế độ che từ khóa (4.5px) hoặc bôi đen bất kỳ cụm từ nào để tra khái niệm ngay'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBlurMode((prev) => !prev);
                    setRevealedKeys({});
                  }}
                  className={`nb-btn min-h-[42px] px-3.5 py-2 text-xs ${
                    blurMode ? 'nb-btn-yellow' : 'nb-btn-soft'
                  }`}
                >
                  {blurMode ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  <span>{blurMode ? '👁️ Đang che từ khóa (Chạm mở)' : '👁️ Che từ khóa ôn bài'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleLessonCompleted(activeLesson.id)}
                  className={`nb-btn min-h-[42px] px-3.5 py-2 text-xs ${
                    isDone
                      ? 'bg-[#DCFCE7] dark:bg-emerald-950/40 text-[#166534] dark:text-emerald-300 border-[#16A34A]'
                      : 'nb-btn-soft'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isDone ? 'Đã học xong' : 'Đánh dấu hoàn thành'}</span>
                </button>
              </div>
            </div>

            {/* 1-click bar when user highlights text inside the Note */}
            {selectedPhrase && (
              <div className="p-3 rounded-xl bg-[#FDE46B]/45 dark:bg-[#2F6F4E]/30 border-2 border-[#1B2430] dark:border-[#E5C54A] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="truncate">
                  Từ vừa bôi đen: <strong className="text-[#1B2430] dark:text-[#FDE46B]">&ldquo;{selectedPhrase}&rdquo;</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const q = selectedPhrase;
                    setSelectedPhrase('');
                    void handleLookupConcept(q);
                  }}
                  className="nb-btn nb-btn-primary min-h-[38px] px-3.5 py-1.5 text-xs shrink-0"
                >
                  🔍 Tra khái niệm này ngay
                </button>
              </div>
            )}

            {/* Clean-paper reading column (max-width 740px) */}
            <div className="nb-reading-zone space-y-3 text-[13.5px] sm:text-[15px] leading-[1.7]">
              <div className="p-4 rounded-xl bg-[#FAF7F0] dark:bg-[#171B22] border border-[#1B2430]/15 dark:border-[#3E4A5E]">
                <div className="text-[11px] font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8] mb-1 tracking-wide">
                  1. BỨC TRANH TỔNG QUAN &amp; BẢN CHẤT CỐT LÕI
                </div>
                <p className="whitespace-pre-line">
                  {renderNoteLayerText('l1', activeNote5.overview)}
                </p>
              </div>

              <div className="formula-math-box rounded-xl p-4">
                <div className="font-sans text-[11px] font-extrabold text-[#596473] dark:text-[#A8B2C1] mb-1.5 tracking-wide">
                  2. CƠ CHẾ / QUY LUẬT &amp; CÔNG THỨC TRỌNG TÂM
                </div>
                <div className="whitespace-pre-line text-[15px] sm:text-base leading-[1.85] formula-math-scroll">
                  {renderNoteLayerText('l2', activeNote5.mechanism)}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FAF7F0] dark:bg-[#171B22] border border-[#1B2430]/15 dark:border-[#3E4A5E]">
                <div className="text-[11px] font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8] mb-1 tracking-wide">
                  3. PHÂN DẠNG BÀI TẬP &amp; PHƯƠNG PHÁP GIẢI NHANH
                </div>
                <p className="whitespace-pre-line">
                  {renderNoteLayerText('l3', activeNote5.problemTypes)}
                </p>
              </div>

              <div className="nb-trap-box p-4 text-rose-950 dark:text-rose-100">
                <div className="whitespace-pre-line">
                  <span className="font-extrabold text-[#E11D48] dark:text-rose-400">
                    4. ⚠️ CÁC BẪY LÝ THUYẾT / TÍNH TOÁN HAY GẶP (THPTQG &amp; VSAT):{' '}
                  </span>
                  <span>{renderNoteLayerText('l4', activeNote5.examTraps)}</span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FDE46B]/30 dark:bg-[#E5C54A]/12 border border-[#1B2430]/25 dark:border-[#E5C54A]/40">
                <div className="text-[11px] font-extrabold text-[#92400E] dark:text-[#FDE46B] mb-1 tracking-wide">
                  5. TÓM TẮT 3 DÒNG CHỐT HẠ
                </div>
                <p className="whitespace-pre-line">
                  {renderNoteLayerText('l5', activeNote5.threeLineTakeaway)}
                </p>
              </div>
            </div>
          </section>

          {/* PART 4 — BLOCK 2 (COMPLETELY SEPARATE): 🗂️ Bộ thẻ Anki của bài học này */}
          <section className="nb-card-sm p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-extrabold text-sm sm:text-base">
                  🗂️ Bộ thẻ Anki của bài học này
                </h3>
                <p className="text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                  Tag chuyên đề:{' '}
                  <code className="font-mono font-bold text-[#2F6F4E] dark:text-[#6EE7A8]">
                    {buildLessonTag(activeLesson.subject, activeLesson.topic)}
                  </code>
                </p>
              </div>
              <span className="nb-badge bg-[#FDE46B] text-[#1B2430] font-mono tabular-nums">
                {lessonAnkiCards.length} thẻ
              </span>
            </div>

            {lessonAnkiCards.length === 0 ? (
              <div className="p-5 rounded-xl surface-soft border-2 border-dashed border-[#1B2430]/30 dark:border-[#3E4A5E] text-center text-xs text-[#596473] dark:text-[#A8B2C1]">
                Chưa có thẻ Anki nào cho bài học này. Bấm{' '}
                <strong>✨ AI tóm tắt Video thành Note 5 tầng &amp; Anki</strong>, tra khái niệm ở cột trái, hoặc dùng{' '}
                <strong>📥 Nạp hàng loạt</strong> bên dưới.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border-2 border-[#1B2430] dark:border-[#3E4A5E]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F3EEE2] dark:bg-[#1C222B] border-b-2 border-[#1B2430] dark:border-[#3E4A5E]">
                      <th className="py-2.5 px-3 font-extrabold w-[36%]">
                        Mặt trước: Khái niệm / Câu hỏi
                      </th>
                      <th className="py-2.5 px-3 font-extrabold">
                        Mặt sau: Bản chất &amp; Bẫy
                      </th>
                      <th className="py-2.5 px-2 w-10 text-center" aria-label="Xóa thẻ" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1B2430]/15 dark:divide-[#3E4A5E]">
                    {lessonAnkiCards.map((card) => (
                      <tr
                        key={card.id}
                        className="hover:bg-[#FCF9F2] dark:hover:bg-[#171B22]/60 align-top"
                      >
                        <td className="py-2.5 px-3 font-bold">
                          {card.front}
                        </td>
                        <td className="py-2.5 px-3 text-[#596473] dark:text-[#CBD5E1] whitespace-pre-line leading-relaxed">
                          {card.back}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => onDeleteAnkiCard(card.id)}
                            title="Xóa thẻ Anki này"
                            className="p-2 rounded-lg text-[#596473] hover:text-[#E11D48] hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Bulk Importer Collapsible Panel */}
            {showBulkImport && (
              <div className="p-3.5 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                    📥 Nạp hàng loạt thẻ Anki (.tsv hoặc dán mỗi dòng Mặt trước | Mặt sau)
                  </span>
                  <label className="nb-btn nb-btn-soft min-h-[38px] px-3 py-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Chọn file .tsv / .txt</span>
                    <input
                      type="file"
                      accept=".tsv,.txt,text/tab-separated-values,text/plain"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleBulkTsvFileUpload(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
                <textarea
                  rows={4}
                  value={bulkTsvText}
                  onChange={(e) => setBulkTsvText(e.target.value)}
                  placeholder={'Định luật Faraday | m = A·I·t / (n·F) — Bẫy: đổi phút sang giây\nAnode trong Pin điện hóa | Cực âm, xảy ra quá trình Oxi hóa'}
                  className="w-full px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-[11px] leading-relaxed resize-y"
                />
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowBulkImport(false)}
                    className="nb-btn nb-btn-soft min-h-[38px] px-3.5 py-1.5 text-xs"
                  >
                    Đóng
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkImportSubmit}
                    className="nb-btn nb-btn-primary min-h-[38px] px-4 py-1.5 text-xs"
                  >
                    Nạp danh sách vào bài học
                  </button>
                </div>
              </div>
            )}

            {/* Separate Import/Export Toolbar at bottom of Lesson Anki Deck */}
            <div className="pt-2 border-t-2 border-dashed border-[#1B2430]/15 dark:border-[#3E4A5E] flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowBulkImport((prev) => !prev)}
                className="nb-btn nb-btn-soft min-h-[42px] px-3.5 py-2 text-xs"
              >
                <Upload className="w-4 h-4 text-[#2F6F4E] dark:text-[#6EE7A8]" />
                <span>📥 Nạp hàng loạt (.tsv / Dán danh sách)</span>
              </button>

              <button
                type="button"
                disabled={lessonAnkiCards.length === 0}
                onClick={() => {
                  exportLessonAnkiTsv(
                    lessonAnkiCards,
                    activeLesson.subject,
                    activeLesson.topic
                  );
                  onNotify(
                    `📤 Đã xuất ${lessonAnkiCards.length} thẻ ra file .tsv chuẩn 3 cột Anki SynapsePro!`
                  );
                }}
                className="nb-btn nb-btn-primary min-h-[42px] px-3.5 py-2 text-xs disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                <span>📤 Xuất file .tsv chuẩn 3 cột Anki SynapsePro</span>
              </button>
            </div>
          </section>

          {/* PART 5b: 🎯 Tạo thêm 5 câu hỏi cùng chủ đề (Bottom of Right Pane) */}
          <section className={`nb-card-sm ${subjectShadowClass} p-4 sm:p-5 space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-extrabold text-sm sm:text-base">
                  🎯 Luyện ngay 5 câu hỏi cùng chủ đề
                </h3>
                <p className="text-[11px] text-[#596473] dark:text-[#A8B2C1]">
                  Chọn dạng câu hỏi THPTQG / VSAT để AI sinh ngay 5 câu thực chiến bám sát bài học này
                </p>
              </div>
              {activeGeneratedQuestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onPushQuestionsToArena(activeGeneratedQuestions);
                    onNotify(
                      `⚔️ Đã đẩy ${activeGeneratedQuestions.length} câu hỏi vào Đấu Trường B00!`
                    );
                  }}
                  className="nb-btn nb-btn-yellow min-h-[38px] px-3.5 py-1.5 text-xs"
                >
                  ⚔️ Nạp {activeGeneratedQuestions.length} câu vào Đấu Trường
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={genFormat}
                onChange={(e) =>
                  setGenFormat(e.target.value as 'all' | ArenaQuestionFormat)
                }
                aria-label="Chọn dạng câu hỏi cần tạo"
                className="min-h-[44px] px-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-bold"
              >
                {QUESTION_FORMAT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={genQLoading}
                onClick={() => void handleGenerate5Questions()}
                className="nb-btn nb-btn-primary min-h-[44px] px-4 py-2 text-xs disabled:opacity-60"
              >
                {genQLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Target className="w-4 h-4" />
                )}
                <span>
                  {genQLoading
                    ? 'Đang tạo 5 câu hỏi chuẩn B00...'
                    : '🎯 Tạo thêm 5 câu hỏi cùng chủ đề'}
                </span>
              </button>
            </div>

            {activeGeneratedQuestions.length > 0 && (
              <div className="space-y-3 pt-1">
                {activeGeneratedQuestions.map((q, qIdx) => {
                  const st = inlineAnswers[q.id] ?? {};
                  const checked = Boolean(st.checked);
                  const rightOptions =
                    q.format === 'match' && q.pairs ? q.pairs.map((p) => p.right) : [];

                  return (
                    <div
                      key={q.id}
                      className="p-4 rounded-2xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                          Câu {qIdx + 1} · {q.exam} · {q.format.toUpperCase()}
                        </span>
                      </div>
                      <p className="font-bold text-sm leading-relaxed">
                        <MathText text={q.question} />
                      </p>

                      {q.format === 'mcq4' && q.options && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, idx) => {
                            const picked = st.mcq === idx;
                            const isCorrect = idx === q.correctIndex;
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={checked}
                                onClick={() =>
                                  setInlineAnswers((prev) => ({
                                    ...prev,
                                    [q.id]: { ...prev[q.id], mcq: idx },
                                  }))
                                }
                                className={`min-h-[44px] text-left px-3.5 py-2.5 rounded-[14px] border-2 transition-all cursor-pointer ${
                                  checked
                                    ? isCorrect
                                      ? 'bg-[#DCFCE7] dark:bg-emerald-950/50 border-[#16A34A] font-extrabold'
                                      : picked
                                        ? 'bg-[#FFE4E6] dark:bg-rose-950/50 border-[#E11D48]'
                                        : 'surface-card border-[#1B2430]/20 opacity-75'
                                    : picked
                                      ? 'bg-[#FDE46B]/55 dark:bg-[#2F6F4E]/40 border-[#1B2430] dark:border-[#E5C54A] shadow-[2px_2px_0_#1B2430] font-extrabold'
                                      : 'surface-card border-[#1B2430]/35 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                                }`}
                              >
                                <span className="font-mono font-extrabold mr-1.5">
                                  {String.fromCharCode(65 + idx)}.
                                </span>
                                <MathText text={opt} />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {q.format === 'tf4' && q.statements && (
                        <div className="space-y-2">
                          {q.statements.map((stmt, idx) => {
                            const val = st.tf?.[idx];
                            return (
                              <div
                                key={idx}
                                className="p-2.5 rounded-xl surface-card border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] flex flex-wrap items-center justify-between gap-2"
                              >
                                <span className="flex-1 min-w-[200px]">
                                  <strong className="font-mono mr-1">
                                    {String.fromCharCode(97 + idx)})
                                  </strong>
                                  <MathText text={stmt.text} />
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {[true, false].map((choice) => (
                                    <button
                                      key={String(choice)}
                                      type="button"
                                      disabled={checked}
                                      onClick={() =>
                                        setInlineAnswers((prev) => ({
                                          ...prev,
                                          [q.id]: {
                                            ...prev[q.id],
                                            tf: { ...(prev[q.id]?.tf ?? {}), [idx]: choice },
                                          },
                                        }))
                                      }
                                      className={`min-h-[38px] px-3 py-1 rounded-full text-[11px] font-extrabold border-2 cursor-pointer ${
                                        checked && stmt.answer === choice
                                          ? 'bg-[#2F6F4E] text-white border-[#1B2430]'
                                          : val === choice
                                            ? 'bg-[#FDE46B] text-[#1B2430] border-[#1B2430]'
                                            : 'surface-soft border-[#1B2430]/30 dark:border-[#3E4A5E]'
                                      }`}
                                    >
                                      {choice ? 'Đúng' : 'Sai'}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {q.format === 'match' && q.pairs && (
                        <div className="space-y-2">
                          {q.pairs.map((p, idx) => (
                            <div
                              key={idx}
                              className="p-2.5 rounded-xl surface-card border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <span className="font-bold">
                                {idx + 1}. <MathText text={p.left} />
                              </span>
                              <select
                                disabled={checked}
                                value={st.match?.[idx] ?? ''}
                                onChange={(e) =>
                                  setInlineAnswers((prev) => ({
                                    ...prev,
                                    [q.id]: {
                                      ...prev[q.id],
                                      match: {
                                        ...(prev[q.id]?.match ?? {}),
                                        [idx]: e.target.value,
                                      },
                                    },
                                  }))
                                }
                                className="min-h-[42px] px-2.5 py-1.5 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs sm:max-w-[260px]"
                              >
                                <option value="">-- Chọn vế Cột II --</option>
                                {rightOptions.map((r, rIdx) => (
                                  <option key={rIdx} value={r}>
                                    {r}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                      )}

                      {q.format === 'short' && (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            disabled={checked}
                            value={st.short ?? ''}
                            onChange={(e) =>
                              setInlineAnswers((prev) => ({
                                ...prev,
                                [q.id]: { ...prev[q.id], short: e.target.value },
                              }))
                            }
                            placeholder="Nhập đáp số (chấp nhận cả dấu . và ,)..."
                            className="flex-1 max-w-xs min-h-[44px] px-3 py-1.5 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] font-mono text-xs"
                          />
                          {checked && (
                            <span className="font-mono font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                              Đáp án: {q.answer}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {!checked ? (
                          <button
                            type="button"
                            onClick={() =>
                              setInlineAnswers((prev) => ({
                                ...prev,
                                [q.id]: { ...prev[q.id], checked: true },
                              }))
                            }
                            className="nb-btn nb-btn-primary min-h-[40px] px-4 py-1.5 text-xs"
                          >
                            Chấm đáp án câu {qIdx + 1}
                          </button>
                        ) : (
                          <div className="w-full p-3.5 rounded-xl bg-white dark:bg-[#171B22] border-2 border-[#1B2430]/25 dark:border-[#3E4A5E] space-y-1">
                            <div className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                              {q.format === 'short'
                                ? (q.acceptedAnswers ?? [q.answer ?? '']).some(
                                    (a) =>
                                      normalizeShortAnswerValue(a) ===
                                      normalizeShortAnswerValue(st.short ?? '')
                                  )
                                  ? '✅ Chính xác!'
                                  : `❌ Chưa khớp (Đáp án chuẩn: ${q.answer})`
                                : q.format === 'mcq4'
                                  ? st.mcq === q.correctIndex
                                    ? '✅ Chính xác!'
                                    : `❌ Đáp án đúng: ${String.fromCharCode(65 + (q.correctIndex ?? 0))}`
                                  : '📋 Đã mở lời giải chi tiết:'}
                            </div>
                            <p className="text-[#596473] dark:text-[#CBD5E1] leading-relaxed">
                              <MathText text={q.explanation} />
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
