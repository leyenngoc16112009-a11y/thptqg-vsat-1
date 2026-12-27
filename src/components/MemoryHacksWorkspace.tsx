import React, { useMemo, useState } from 'react';
import { BookmarkPlus, Check, Plus, Search, Trash2, X } from 'lucide-react';
import type { B00Subject, MemoryHack } from '../types/b00';

interface MemoryHacksWorkspaceProps {
  hacks: MemoryHack[];
  savedFronts: Set<string>;
  onAddCustomHack: (hack: Omit<MemoryHack, 'id' | 'custom'>) => void;
  onDeleteCustomHack: (id: string) => void;
  onSaveHackToAnki: (hack: MemoryHack) => void;
}

type HackFilter = 'Tất cả' | B00Subject;
const FILTERS: HackFilter[] = ['Tất cả', 'Toán học', 'Hóa học', 'Sinh học'];

export const MemoryHacksWorkspace: React.FC<MemoryHacksWorkspaceProps> = ({
  hacks,
  savedFronts,
  onAddCustomHack,
  onDeleteCustomHack,
  onSaveHackToAnki,
}) => {
  const [filter, setFilter] = useState<HackFilter>('Tất cả');
  const [query, setQuery] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<B00Subject>('Hóa học');
  const [rule, setRule] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return hacks.filter((h) => {
      if (filter !== 'Tất cả' && h.subject !== filter) return false;
      if (!q) return true;
      return `${h.title} ${h.rule} ${h.subject}`.toLowerCase().includes(q);
    });
  }, [hacks, filter, query]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !rule.trim()) return;
    onAddCustomHack({
      title: title.trim(),
      subject,
      rule: rule.trim(),
    });
    setTitle('');
    setRule('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-4">
      <section className="nb-card-sm nb-card-bio p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="nb-eyebrow mb-0.5">MẸO GHI NHỚ NHANH</div>
            <h1 className="font-display font-extrabold text-base sm:text-lg tracking-tight">
              🧠 <mark className="mark-yellow">Hack Nhớ</mark> Thần Tốc B00
            </h1>
            <p className="text-xs text-[#596473] dark:text-[#A8B2C1] mt-0.5 tabular-nums">
              {filtered.length} quy tắc nhớ nhanh chống bẫy mất điểm oan Toán – Hóa – Sinh 12
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAdd((prev) => !prev)}
            className="nb-btn nb-btn-primary px-4 py-2 text-xs"
          >
            {showAdd ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
            <span>{showAdd ? 'Đóng biểu mẫu' : 'Thêm mẹo Hack Nhớ riêng'}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#596473] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm mẹo nhớ: An-Ox, Oxyz, Operon, Biuret, Phả hệ 2/3..."
              className="w-full pl-9 pr-3 py-2 rounded-xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {FILTERS.map((flt) => (
              <button
                key={flt}
                type="button"
                onClick={() => setFilter(flt)}
                className={`nb-btn px-3 py-1.5 text-xs ${
                  filter === flt ? 'nb-btn-primary' : 'nb-btn-soft'
                }`}
              >
                {flt}
              </button>
            ))}
          </div>
        </div>

        {showAdd && (
          <form onSubmit={handleSubmit} className="p-4 rounded-2xl surface-soft border-2 border-[#1B2430] dark:border-[#3E4A5E] space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Tiêu đề mẹo nhớ (vd: Thứ tự điện phân Cathode)"
                className="sm:col-span-2 px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
              />
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value as B00Subject)}
                className="px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs font-bold"
              >
                <option value="Toán học">Toán học</option>
                <option value="Hóa học">Hóa học</option>
                <option value="Sinh học">Sinh học</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={rule}
              onChange={(e) => setRule(e.target.value)}
              placeholder="Câu thần chú / quy tắc ngắn gọn dễ thuộc..."
              className="w-full px-3 py-2 rounded-xl surface-card border-2 border-[#1B2430] dark:border-[#3E4A5E] text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="nb-btn nb-btn-soft px-3 py-1.5 text-xs"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="nb-btn nb-btn-primary px-4 py-1.5 text-xs"
              >
                Lưu mẹo
              </button>
            </div>
          </form>
        )}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((hack) => {
          const isSaved = savedFronts.has(hack.title.trim().toLowerCase());
          const tint =
            hack.subject === 'Toán học'
              ? 'nb-card-math'
              : hack.subject === 'Hóa học'
                ? 'nb-card-chem'
                : 'nb-card-bio';
          return (
            <article
              key={hack.id}
              className={`nb-card-sm ${tint} p-4 sm:p-5 flex flex-col justify-between gap-4`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <span className="nb-badge bg-[#F3EEE2] dark:bg-[#171B22] text-[#2F6F4E] dark:text-[#6EE7A8]">
                    {hack.subject}
                    {hack.custom ? ' · Tự thêm' : ''}
                  </span>
                  {hack.custom && (
                    <button
                      type="button"
                      onClick={() => onDeleteCustomHack(hack.id)}
                      aria-label={`Xóa mẹo ${hack.title}`}
                      className="p-1 rounded-lg text-[#596473] hover:text-[#E11D48] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <h2 className="font-display font-extrabold text-sm sm:text-base leading-snug">
                  <mark className="mark-yellow">{hack.title}</mark>
                </h2>
                <p className="p-3 rounded-xl bg-[#FAF7F0] dark:bg-[#171B22] border border-[#1B2430]/15 dark:border-[#3E4A5E] text-xs sm:text-[13px] leading-relaxed">
                  {hack.rule}
                </p>
              </div>

              <div className="pt-2 border-t-2 border-dashed border-[#1B2430]/15 dark:border-[#3E4A5E] flex justify-end">
                <button
                  type="button"
                  onClick={() => onSaveHackToAnki(hack)}
                  className={`nb-btn px-3 py-1.5 text-xs ${
                    isSaved
                      ? 'bg-[#DCFCE7] dark:bg-emerald-950/40 text-[#166534] dark:text-emerald-300 border-[#16A34A]'
                      : 'nb-btn-soft'
                  }`}
                >
                  {isSaved ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <BookmarkPlus className="w-3.5 h-3.5" />
                  )}
                  <span>{isSaved ? 'Đã lưu Anki' : '➕ Lưu Anki'}</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
