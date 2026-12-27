import type { AnkiCard, B00Subject, YouTubeSearchVideo } from '../types/b00';

export const YT_CACHE_KEY = 'b00_yt_cache_v1';
const YT_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days quota-saving cache

export type VisualStyleFilter = 'all' | '3d' | 'experiment' | 'geometry';

export const VISUAL_STYLE_OPTIONS: { id: VisualStyleFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả trực quan' },
  { id: '3d', label: '🎬 Mô phỏng 3D / Animation' },
  { id: 'experiment', label: '🧪 Thí nghiệm thực tế' },
  { id: 'geometry', label: '📐 Đồ thị & Tư duy hình học' },
];

export function extractYoutubeVideoId(rawUrl: string): string {
  const input = rawUrl.trim();
  if (!input) return '';
  const patterns = [
    /(?:youtube\.com\/watch\?v=)([A-Za-z0-9_-]{11})/,
    /(?:youtu\.be\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/shorts\/)([A-Za-z0-9_-]{11})/,
    /(?:youtube\.com\/embed\/)([A-Za-z0-9_-]{11})/,
    /^([A-Za-z0-9_-]{11})$/,
  ];
  for (const re of patterns) {
    const m = input.match(re);
    if (m && /^[A-Za-z0-9_-]{11}$/.test(m[1])) {
      return m[1];
    }
  }
  return '';
}

export function extractSafeYoutubeEmbedUrl(rawUrl: string): string {
  const id = extractYoutubeVideoId(rawUrl);
  return id ? `https://www.youtube.com/embed/${id}?rel=0` : '';
}

export function buildVisualSearchQuery(
  subject: B00Subject,
  keyword: string,
  style: VisualStyleFilter
): string {
  const base = keyword.trim();
  const subjectSuffix =
    subject === 'Toán học'
      ? 'mô phỏng trực quan đồ thị hình học'
      : subject === 'Hóa học'
        ? 'thí nghiệm mô phỏng trực quan'
        : 'mô phỏng cơ chế 3D animation';

  const styleSuffix =
    style === '3d'
      ? '3D animation mô phỏng'
      : style === 'experiment'
        ? 'thí nghiệm thực tế phòng lab'
        : style === 'geometry'
          ? 'đồ thị hình học trực quan'
          : '';

  return [base, subjectSuffix, styleSuffix].filter(Boolean).join(' ').trim();
}

export function buildYoutubeFallbackSearchUrl(query: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query.trim())}`;
}

interface YoutubeCacheEntry {
  items: YouTubeSearchVideo[];
  cachedAt: number;
}

type YoutubeCacheStore = Record<string, YoutubeCacheEntry>;

function readYoutubeCacheStore(): YoutubeCacheStore {
  try {
    const raw = window.localStorage.getItem(YT_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as YoutubeCacheStore) : {};
  } catch {
    return {};
  }
}

function makeYtCacheKey(subject: B00Subject, query: string, style: VisualStyleFilter): string {
  return `${subject}::${style}::${query.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

export function readYoutubeSearchCache(
  subject: B00Subject,
  query: string,
  style: VisualStyleFilter
): YouTubeSearchVideo[] | null {
  const store = readYoutubeCacheStore();
  const key = makeYtCacheKey(subject, query, style);
  const hit = store[key];
  if (!hit || !Array.isArray(hit.items)) return null;
  if (Date.now() - Number(hit.cachedAt || 0) > YT_CACHE_TTL_MS) {
    return null;
  }
  return hit.items;
}

export function writeYoutubeSearchCache(
  subject: B00Subject,
  query: string,
  style: VisualStyleFilter,
  items: YouTubeSearchVideo[]
): void {
  try {
    const store = readYoutubeCacheStore();
    const now = Date.now();
    // Prune expired or excessive entries
    const entries = Object.entries(store)
      .filter(([, v]) => now - Number(v?.cachedAt || 0) <= YT_CACHE_TTL_MS)
      .slice(-39);
    const next: YoutubeCacheStore = Object.fromEntries(entries);
    next[makeYtCacheKey(subject, query, style)] = {
      items,
      cachedAt: now,
    };
    window.localStorage.setItem(YT_CACHE_KEY, JSON.stringify(next));
  } catch {
    // Ignore localStorage quota errors
  }
}

export function slugifyAnkiTag(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function buildLessonTag(subject: B00Subject, topic: string): string {
  const subj = slugifyAnkiTag(subject);
  const top = slugifyAnkiTag(topic).slice(0, 40);
  return `B00_${subj}_${top || 'BaiHoc'}`;
}

export function parseBulkAnkiTsvText(
  rawText: string,
  subject: B00Subject,
  topic: string,
  lessonId: string
): Omit<AnkiCard, 'id' | 'createdAt'>[] {
  const defaultTag = buildLessonTag(subject, topic);
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const cards: Omit<AnkiCard, 'id' | 'createdAt'>[] = [];
  for (const line of lines) {
    // Skip header line if user pasted TSV headers
    if (/^(mặt trước|front)\s*[\t|]/i.test(line)) continue;

    let cols: string[];
    if (line.includes('\t')) {
      cols = line.split('\t').map((c) => c.trim());
    } else if (line.includes(' | ')) {
      cols = line.split(' | ').map((c) => c.trim());
    } else if (line.includes('|')) {
      cols = line.split('|').map((c) => c.trim());
    } else if (line.includes('::')) {
      cols = line.split('::').map((c) => c.trim());
    } else {
      continue;
    }

    const front = (cols[0] || '').trim();
    const back = (cols[1] || '').trim();
    const customTag = (cols[2] || '').trim();
    if (!front || !back) continue;

    cards.push({
      subject,
      topic,
      lessonId,
      front,
      back,
      tags: customTag || defaultTag,
    });
  }
  return cards;
}

export function exportLessonAnkiTsv(
  cards: AnkiCard[],
  subject: B00Subject,
  topic: string
): void {
  const fallbackTag = buildLessonTag(subject, topic);
  const cleanCell = (val: string) =>
    val.replace(/\t/g, ' ').replace(/\r?\n/g, '<br>').trim();

  const rows = cards.map((card) => {
    const tag = (card.tags || fallbackTag).replace(/\t/g, ' ').trim();
    return `${cleanCell(card.front)}\t${cleanCell(card.back)}\t${tag}`;
  });

  const blob = new Blob([rows.join('\n')], {
    type: 'text/tab-separated-values;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Anki_SynapsePro_${slugifyAnkiTag(topic).slice(0, 32) || 'B00'}.tsv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
