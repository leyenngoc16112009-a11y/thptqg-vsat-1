import React, { useEffect, useMemo, useRef } from 'react';
import { renderLatexIntoNode, tokenizeMathText } from '../utils/mathRenderer';

interface KatexNodeProps {
  tex: string;
  displayMode?: boolean;
  className?: string;
}

export const KatexNode: React.FC<KatexNodeProps> = ({
  tex,
  displayMode = false,
  className = '',
}) => {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    renderLatexIntoNode(tex, el, displayMode);
  }, [tex, displayMode]);

  return (
    <span
      ref={ref}
      className={
        displayMode
          ? `block formula-math-scroll ${className}`
          : `inline-block align-baseline ${className}`
      }
    />
  );
};

interface MathTextProps {
  text: string;
  className?: string;
  displayOnly?: boolean;
}

/**
 * Safe React component rendering mixed Vietnamese prose and LaTeX/legacy math via KaTeX
 * (with automatic offline <sub>/<sup> fallback and zero dangerouslySetInnerHTML).
 */
export const MathText: React.FC<MathTextProps> = React.memo(
  ({ text, className = '', displayOnly = false }) => {
    const segments = useMemo(() => {
      if (!text) return [];
      if (displayOnly) {
        const stripped = text.trim().replace(/^\$\$/, '').replace(/\$\$$/, '').trim();
        return [{ type: 'display' as const, content: stripped }];
      }
      return tokenizeMathText(text);
    }, [text, displayOnly]);

    if (!text) return null;

    return (
      <span className={`math-inline-root ${className}`}>
        {segments.map((seg, idx) => {
          if (seg.type === 'text') {
            return <React.Fragment key={idx}>{seg.content}</React.Fragment>;
          }
          return (
            <KatexNode
              key={`${idx}_${seg.type}_${seg.content}`}
              tex={seg.content}
              displayMode={seg.type === 'display'}
            />
          );
        })}
      </span>
    );
  }
);

MathText.displayName = 'MathText';
