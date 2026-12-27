import React, { useMemo, useState } from 'react';
import { Download, Trash2, RotateCw, BookOpen } from 'lucide-react';
import type { AnkiCard, B00Subject } from '../types/b00';

interface AnkiDeckViewProps {
  cards: AnkiCard[];
  onDeleteCard: (id: string) => void;
  onClearAll: () => void;
  onOpenFormulas: () => void;
}

type DeckFilter = 'Tất cả' | B00Subject;
const FILTERS: DeckFilter[] = ['Tất cả', 'Toán học', 'Hóa học', 'Sinh học'];

function escapeTsvCell(str: string): string {
  return str.replace(/\t/g, ' ').replace(/\r?\n/g, '<br>');
}

export const AnkiDeckView: React.FC<AnkiDeckViewProps> = ({
  cards,
  onDeleteCard,
  onClearAll,
  onOpenFormulas,
}) => {
  const [filter, setFilter] = useState<DeckFilter>('Tất cả');
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [confirmClear, setConfirmClear] = useState(false);

  const visibleCards = useMemo(() => {
    if (filter === 'Tất cả') return cards;
    return cards.filter((c) => c.subject === filter);
  }, [cards, filter]);

  const toggleFlip = (id: string) => {
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExportTsv = () => {
    if (visibleCards.length === 0) return;
    const rows = visibleCards.map((c) =>
      [escapeTsvCell(c.front), escapeTsvCell(c.back), escapeTsvCell(c.tags)].join('\t')
    );
    const content = rows.join('\n');
    const blob = new Blob([content], { type: 'text/tab-separated-values;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `b00-arena-anki-${new Date().toISOString().slice(0, 10)}.tsv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="nb-card-sm nb-card-chem p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="nb-eyebrow mb-0.5">FLASHCARD ÔN TẬP</div>
            <h1 className="font-display font-extrabold text-base sm:text-lg tracking-tight">
              🗂️ Bộ Thẻ Ghi Nhớ <mark className="mark-yellow">Anki</mark> B00
            </h1>
            <p className="text-xs text-[#596473] dark:text-[#A8B2C1] mt-0.5 tabular-nums">
              {cards.length} thẻ đã lưu từ Bảng Công Thức &amp; Video · Xuất file .tsv 3 cột (Front · Back · Tag) nhập thẳng vào Anki
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportTsv}
              disabled={visibleCards.length === 0}
              className="nb-btn nb-btn-primary px-4 py-2 text-xs whitespace-nowrap shrink-0 disabled:opacity-45"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Xuất file Anki (.tsv)</span>
            </button>

            {cards.length > 0 && !confirmClear && (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="nb-btn nb-btn-soft px-3.5 py-2 text-xs hover:text-[#E11D48] whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa tất cả</span>
              </button>
            )}

            {confirmClear && (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="nb-btn bg-[#E11D48] text-white px-3 py-2 text-xs whitespace-nowrap"
                >
                  Xác nhận xóa hết
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="nb-btn nb-btn-soft px-3 py-2 text-xs whitespace-nowrap"
                >
                  Hủy
                </button>
              </div>
            )}
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Lọc thẻ Anki theo môn"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTERS.map((flt) => {
            const active = filter === flt;
            return (
              <button
                key={flt}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(flt)}
                className={`nb-btn px-3 py-1.5 text-xs whitespace-nowrap shrink-0 ${
                  active ? 'nb-btn-primary' : 'nb-btn-soft'
                }`}
              >
                {flt}
              </button>
            );
          })}
        </div>
      </div>

      {visibleCards.length === 0 ? (
        <div className="nb-card-sm p-10 text-center space-y-3">
          <p className="text-sm font-extrabold">
            {cards.length === 0
              ? 'Chưa có thẻ Anki nào được lưu'
              : 'Không có thẻ nào trong môn học đang chọn'}
          </p>
          <p className="text-xs text-[#596473] dark:text-[#A8B2C1] max-w-md mx-auto">
            Bấm nút ➕ Lưu Anki trên bất kỳ thẻ công thức nào để gom nhanh công thức kèm bẫy đề thi vào đây.
          </p>
          <button
            type="button"
            onClick={onOpenFormulas}
            className="nb-btn nb-btn-primary px-4 py-2 text-xs"
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Mở Bảng Công Thức</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleCards.map((card) => {
            const flipped = Boolean(flippedIds[card.id]);
            const tint =
              card.subject === 'Toán học'
                ? 'nb-card-math'
                : card.subject === 'Hóa học'
                  ? 'nb-card-chem'
                  : 'nb-card-bio';
            return (
              <article
                key={card.id}
                className={`nb-card-sm ${tint} p-4 sm:p-5 flex flex-col justify-between gap-4`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs text-[#596473] dark:text-[#A8B2C1]">
                      <span className="font-extrabold text-[#2F6F4E] dark:text-[#6EE7A8]">
                        {card.subject}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{card.topic}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteCard(card.id)}
                      aria-label={`Xóa thẻ ${card.front}`}
                      className="p-1.5 rounded-lg text-[#596473] hover:text-[#E11D48] hover:bg-rose-500/10 transition-colors shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleFlip(card.id)}
                    className={`w-full text-left p-4 rounded-xl border-2 transition-all space-y-2.5 cursor-pointer ${
                      flipped
                        ? 'bg-[#FDE46B]/30 dark:bg-[#2F6F4E]/25 border-[#1B2430] dark:border-[#E5C54A]'
                        : 'bg-[#FAF7F0] dark:bg-[#171B22] border-[#1B2430]/25 dark:border-[#3E4A5E] hover:border-[#1B2430]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-[#596473] dark:text-[#A8B2C1]">
                      <span>{flipped ? 'MẶT SAU (ĐÁP ÁN & BẪY)' : 'MẶT TRƯỚC (CÂU HỎI)'}</span>
                      <span className="inline-flex items-center gap-1 text-[#2F6F4E] dark:text-[#6EE7A8] font-bold">
                        <RotateCw className="w-3 h-3" />
                        Lật thẻ
                      </span>
                    </div>

                    {!flipped ? (
                      <p className="font-display font-extrabold text-sm sm:text-base leading-snug">
                        {card.front}
                      </p>
                    ) : (
                      <div className="font-mono text-xs leading-relaxed whitespace-pre-line">
                        {card.back}
                      </div>
                    )}
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-[#596473] dark:text-[#A8B2C1] pt-2 border-t-2 border-dashed border-[#1B2430]/15 dark:border-[#3E4A5E]">
                  <span className="truncate">{card.tags}</span>
                  <span className="tabular-nums shrink-0">{card.createdAt}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
