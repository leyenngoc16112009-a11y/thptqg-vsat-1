import React, { useEffect, useRef } from 'react';
import { X, Maximize2 } from 'lucide-react';
import { FormulaWorkspace } from './FormulaWorkspace';
import type {
  FormulaAiExplanation,
  FormulaFilter,
  FormulaItem,
} from '../types/b00';

interface FormulaDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenFullTab: () => void;
  formulas: FormulaItem[];
  pinnedIds: string[];
  savedFronts: Set<string>;
  aiExplanations: Record<string, FormulaAiExplanation>;
  aiLoadingId: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeFilter: FormulaFilter;
  onFilterChange: (filter: FormulaFilter) => void;
  onTogglePin: (id: string) => void;
  onSaveToAnki: (formula: FormulaItem) => void;
  onExplainWithAi: (formula: FormulaItem) => void;
  onAddCustomFormula: (item: Omit<FormulaItem, 'id' | 'custom'>) => void;
  onDeleteCustomFormula: (id: string) => void;
}

export const FormulaDrawer: React.FC<FormulaDrawerProps> = ({
  open,
  onClose,
  onOpenFullTab,
  ...workspaceProps
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(t);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#1B2430]/50"
      role="dialog"
      aria-modal="true"
      aria-label="Tra nhanh công thức và chỉ số B00"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="bg-[#FCF9F2] dark:bg-[#171B22] border-l-[2.5px] border-[#1B2430] dark:border-[#3E4A5E] w-full max-w-2xl h-full flex flex-col">
        <div className="px-5 py-4 border-b-2 border-[#1B2430] dark:border-[#3E4A5E] bg-white dark:bg-[#212731] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display font-extrabold text-base text-[#1B2430] dark:text-[#F1EFE9] truncate">
              📐 <mark className="mark-yellow">Tra nhanh Công thức</mark> &amp; Chỉ số B00
            </h2>
            <p className="text-xs text-[#4A5568] dark:text-[#AEB7C4] mt-0.5">
              Phím tắt F mở/đóng · Esc quay lại bài làm mà không reset đồng hồ hay đáp án
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenFullTab}
              className="nb-btn nb-btn-soft inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-display font-bold whitespace-nowrap"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Mở tab riêng</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng bảng tra nhanh"
              className="nb-btn nb-btn-soft p-2"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          <FormulaWorkspace
            {...workspaceProps}
            compact={true}
            searchInputRef={inputRef}
          />
        </div>
      </aside>
    </div>
  );
};
