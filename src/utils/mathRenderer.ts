export interface KatexApi {
  render: (
    expression: string,
    baseNode: HTMLElement,
    options?: {
      displayMode?: boolean;
      throwOnError?: boolean;
      strict?: boolean | 'ignore' | 'warn' | 'error';
      trust?: boolean;
    }
  ) => void;
  renderToString: (
    expression: string,
    options?: {
      displayMode?: boolean;
      throwOnError?: boolean;
      strict?: boolean | 'ignore' | 'warn' | 'error';
      trust?: boolean;
    }
  ) => string;
}

declare global {
  interface Window {
    katex?: KatexApi;
    renderMathContent?: typeof renderMathContent;
  }
}

export interface MathSegment {
  type: 'text' | 'inline' | 'display';
  content: string;
}

const UNICODE_SUB_MAP: Record<string, string> = {
  '₀': '0',
  '₁': '1',
  '₂': '2',
  '₃': '3',
  '₄': '4',
  '₅': '5',
  '₆': '6',
  '₇': '7',
  '₈': '8',
  '₉': '9',
  'ₐ': 'a',
  'ₑ': 'e',
  'ᵢ': 'i',
  'ₙ': 'n',
  'ₒ': 'o',
  'ₓ': 'x',
  '₊': '+',
  '₋': '-',
};

const UNICODE_SUP_MAP: Record<string, string> = {
  '⁰': '0',
  '¹': '1',
  '²': '2',
  '³': '3',
  '⁴': '4',
  '⁵': '5',
  '⁶': '6',
  '⁷': '7',
  '⁸': '8',
  '⁹': '9',
  'ᵃ': 'a',
  'ᵇ': 'b',
  'ᵏ': 'k',
  'ⁿ': 'n',
  'ᵘ': 'u',
  'ᵖ': 'p',
  'ᴴ': 'H',
  '⁺': '+',
  '⁻': '-',
  'ᶜ': 'c',
};

const PROTECTED_SNAKE_WORDS =
  /\b(?:Error_Log|B00_AppSync|b00_[a-z0-9_]+|B00SYNC_[A-Za-z0-9+/=]+|B00_CFG::[^\s]+|A_B_|A_bb|aaB_)\b/g;

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeUnicodeSub(seq: string): string {
  return seq
    .split('')
    .map((ch) => UNICODE_SUB_MAP[ch] ?? ch)
    .join('');
}

function decodeUnicodeSup(seq: string): string {
  return seq
    .split('')
    .map((ch) => UNICODE_SUP_MAP[ch] ?? ch)
    .join('');
}

/**
 * Convert legacy shorthand / unicode notations in a plain-text chunk into clean LaTeX `$...$`
 * without touching already-delimited math or technical snake_case identifiers.
 */
function upgradePlainChunkToLatex(chunk: string): string {
  if (!chunk) return chunk;

  // Protect known technical keys / biology dominant phenotype shorthand (e.g. A_B_, Error_Log)
  const placeholders: string[] = [];
  let out = chunk.replace(PROTECTED_SNAKE_WORDS, (match) => {
    const idx = placeholders.length;
    placeholders.push(match);
    return `@@B00KEEP${idx}@@`;
  });

  // 1. Legacy integrals with unicode/bracket limits: ∫ₐᵇ -> $\int_a^b$, ∫[0→2] -> $\int_0^2$
  out = out.replace(/∫ₐᵇ/g, '$\\int_a^b$');
  out = out.replace(/∫\[([^\]]+?)→([^\]]+?)\]/g, (_m, a: string, b: string) => {
    return `$\\int_{${a.trim()}}^{${b.trim()}}$`;
  });
  out = out.replace(/\[([^\]]+?)\]₀²/g, (_m, expr: string) => {
    return `$\\left[${expr}\\right]_0^2$`;
  });

  // 2. Named legacy subscripts like V_Ox, V_vật thể, E°pin, C_axit, V_tđ, M_peptit, y_CT, V_max, C_min
  out = out.replace(/\bV_Ox\b/g, '$V_{Ox}$');
  out = out.replace(/V_vật thể/g, '$V_{\\text{vật thể}}$');
  out = out.replace(/E°pin\b/g, '$E^\\circ_{\\text{pin}}$');
  out = out.replace(/E°cathode\(\+\)/g, '$E^\\circ_{\\text{cathode}(+)}$');
  out = out.replace(/E°anode\([−-]\)/g, '$E^\\circ_{\\text{anode}(-)}$');
  out = out.replace(/ΔrG°/g, '$\\Delta_r G^\\circ$');
  out = out.replace(
    /\b([A-Za-z])_([A-Za-zÀ-ỹ0-9]{1,10})\b/g,
    (full, base: string, sub: string) => {
      // Skip if placeholder or all-caps constant > 3 chars
      if (base.length !== 1) return full;
      const isSimple = /^[0-9a-zA-Z]{1,2}$/.test(sub);
      if (isSimple) {
        return `$${base}_{${sub}}$`;
      }
      return `$${base}_{\\text{${sub}}}$`;
    }
  );

  // 3. Explicit raw chemical formulas with underscore (e.g. H_2O, H_2SO_4, CO_2, Fe_2O_3)
  out = out.replace(
    /\b((?:[A-Z][a-z]?(?:_\d+)?|\([A-Z][a-zA-Z0-9_]*\)_\d+){2,})\b/g,
    (match) => {
      if (!match.includes('_')) return match;
      const tex = match.replace(/([A-Za-z]+)_(\d+)/g, '\\text{$1}_{$2}').replace(/\)_(\d+)/g, ')_{$1}');
      return `$${tex}$`;
    }
  );

  // 4. Caret powers in plain text: x^2, 10^-14, 10^{-14}, 2^k, [f(x)]^2, (x-a)^2, C^2_1
  out = out.replace(
    /(\[[^\]]+\]|\([^)]+\)|[A-Za-z0-9]+)\^(\{[^}]+\}|[−+-]?[A-Za-z0-9]+)/g,
    (_m, base: string, exp: string) => {
      const cleanExp = exp.startsWith('{') ? exp.slice(1, -1) : exp.replace(/−/g, '-');
      return `$${base}^{${cleanExp}}$`;
    }
  );

  // 5. Common legacy chem/math tokens with unicode subscripts/superscripts inside prose
  // e.g., 10⁻¹⁴, 10⁻⁸, 10⁻ᵖᴴ, 2ᵏ, 2ⁿ, x₀, y₀, z₀, n⃗₁, Cu²⁺, Zn²⁺, Fe³⁺, SO₄²⁻, NO₃⁻, H⁺, OH⁻, Cl⁻
  out = out.replace(
    /\b10([⁰¹²³⁴⁵⁶⁷⁸⁹ᵃᵇᵏⁿᵘᵖᴴ⁺⁻]+)/g,
    (_m, sup: string) => `$10^{${decodeUnicodeSup(sup)}}$`
  );
  out = out.replace(
    /\b([xyzabcnpqArfMNKVCEm])([₀₁₂₃₄₅₆₇₈₉ₐₑᵢₙₒₓ]+)\b/g,
    (_m, base: string, sub: string) => `$${base}_{${decodeUnicodeSub(sub)}}$`
  );
  out = out.replace(
    /\b([xyzpq2e])([²³⁴ᵏⁿᵘ]+)\b/g,
    (_m, base: string, sup: string) => `$${base}^{${decodeUnicodeSup(sup)}}$`
  );

  // 6. Clean unicode chemical formulas like H₂SO₄, CuSO₄, CH₃COOH, C₈H₈O₂, C₆H₅ONa, H₂O, CO₂, O₂, Ba(OH)₂
  out = out.replace(
    /(?:[A-Z][a-z]?[₀₁₂₃₄₅₆₇₈₉]*|\([A-Z][a-zA-Z₀₁₂₃₄₅₆₇₈₉]*\)[₀₁₂₃₄₅₆₇₈₉]+)+[²³⁴⁺⁻]*/g,
    (match) => {
      const hasSubOrCharge = /[₀₁₂₃₄₅₆₇₈₉²³⁴⁺⁻]/.test(match);
      if (!hasSubOrCharge) return match;
      // Avoid touching standalone numbers or single non-element lowercase/mixed words
      if (!/[A-Z]/.test(match)) return match;
      const converted = match
        .replace(/([A-Za-z]+)/g, '\\text{$1}')
        .replace(/([₀₁₂₃₄₅₆₇₈₉]+)/g, (s) => `_{${decodeUnicodeSub(s)}}`)
        .replace(/([²³⁴⁺⁻]+)/g, (s) => `^{${decodeUnicodeSup(s)}}`);
      return `$${converted}$`;
    }
  );

  // Restore protected identifiers
  out = out.replace(/@@B00KEEP(\d+)@@/g, (_m, i: string) => placeholders[Number(i)] ?? '');

  return out;
}

/**
 * Split input string into explicit LaTeX segments (`$$...$$`, `$...$`, `\[...\]`, `\(...\)`)
 * and plain text segments, upgrading legacy notations in plain text automatically.
 */
export function tokenizeMathText(raw: string): MathSegment[] {
  if (!raw) return [];

  // Step 1: split already-delimited LaTeX so we never double-wrap existing math
  const explicitRegex = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$(?:\\.|[^$\n])+?\$)/g;
  const roughParts = raw.split(explicitRegex);

  const normalizedCombined = roughParts
    .map((part) => {
      if (!part) return '';
      const isAlreadyMath =
        (part.startsWith('$$') && part.endsWith('$$')) ||
        (part.startsWith('\\[') && part.endsWith('\\]')) ||
        (part.startsWith('\\(') && part.endsWith('\\)')) ||
        (part.startsWith('$') && part.endsWith('$') && part.length >= 2);
      if (isAlreadyMath) return part;
      return upgradePlainChunkToLatex(part);
    })
    .join('');

  // Step 2: tokenize the normalized string into typed segments
  const finalParts = normalizedCombined.split(explicitRegex);
  const segments: MathSegment[] = [];

  for (const part of finalParts) {
    if (!part) continue;
    if (part.startsWith('$$') && part.endsWith('$$') && part.length > 4) {
      segments.push({ type: 'display', content: part.slice(2, -2).trim() });
    } else if (part.startsWith('\\[') && part.endsWith('\\]') && part.length > 4) {
      segments.push({ type: 'display', content: part.slice(2, -2).trim() });
    } else if (part.startsWith('\\(') && part.endsWith('\\)') && part.length > 4) {
      segments.push({ type: 'inline', content: part.slice(2, -2).trim() });
    } else if (part.startsWith('$') && part.endsWith('$') && part.length > 2) {
      segments.push({ type: 'inline', content: part.slice(1, -1).trim() });
    } else {
      segments.push({ type: 'text', content: part });
    }
  }

  return segments;
}

/**
 * Normalize LaTeX string to clean readable symbols + sub/sup tokens when KaTeX is offline.
 */
function simplifyLatexForOffline(tex: string): string {
  let s = tex;
  s = s.replace(/\\text\{([^}]*)\}/g, '$1');
  s = s.replace(/\\mathrm\{([^}]*)\}/g, '$1');
  s = s.replace(/\\textbf\{([^}]*)\}/g, '$1');
  s = s.replace(/\\overline\{([^}]*)\}/g, '$1̄');
  s = s.replace(/\\vec\{([^}]*)\}/g, '$1⃗');
  s = s.replace(/\\left|\\right|\\big|\\Big/g, '');
  s = s.replace(/\\,|\\;|\\quad|\\qquad/g, ' ');
  s = s.replace(/\\int/g, '∫');
  s = s.replace(/\\sum/g, 'Σ');
  s = s.replace(/\\pi\b/g, 'π');
  s = s.replace(/\\alpha\b/g, 'α');
  s = s.replace(/\\beta\b/g, 'β');
  s = s.replace(/\\Delta\b/g, 'Δ');
  s = s.replace(/\\varphi\b|\\phi\b/g, 'φ');
  s = s.replace(/\\cdot\b/g, '·');
  s = s.replace(/\\times\b/g, '×');
  s = s.replace(/\\pm\b/g, '±');
  s = s.replace(/\\neq\b|\\ne\b/g, '≠');
  s = s.replace(/\\le\b|\\leq\b/g, '≤');
  s = s.replace(/\\ge\b|\\geq\b/g, '≥');
  s = s.replace(/\\approx\b/g, '≈');
  s = s.replace(/\\perp\b/g, '⊥');
  s = s.replace(/\\cap\b/g, '∩');
  s = s.replace(/\\cup\b/g, '∪');
  s = s.replace(/\\in\b/g, '∈');
  s = s.replace(/\\circ\b/g, '°');
  s = s.replace(/\\infty\b/g, '∞');
  s = s.replace(/\\Rightarrow\b/g, '⇒');
  s = s.replace(/\\Leftrightarrow\b/g, '⇔');
  s = s.replace(/\\longrightarrow\b|\\rightarrow\b|\\to\b/g, '→');
  s = s.replace(/\\rightleftharpoons\b/g, '⇌');
  s = s.replace(/\\ln\b/g, 'ln');
  s = s.replace(/\\lg\b/g, 'lg');
  s = s.replace(/\\log\b/g, 'log');
  s = s.replace(/\\sin\b/g, 'sin');
  s = s.replace(/\\cos\b/g, 'cos');
  s = s.replace(/\\AA\b/g, 'Å');
  s = s.replace(/\\%/g, '%');
  s = s.replace(/\\sqrt\{([^}]*)\}/g, '√($1)');
  s = s.replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '($1)/($2)');
  s = s.replace(/\{,\}/g, ',');
  return s;
}

/**
 * Safely build DOM nodes with real <sub> / <sup> tags when offline (no raw `_` or `^` shown).
 */
export function buildOfflineMathFragment(tex: string, doc: Document): DocumentFragment {
  const frag = doc.createDocumentFragment();
  const simplified = simplifyLatexForOffline(tex);

  // Parse _ {..} / _x and ^ {..} / ^x safely into <sub> and <sup> nodes
  const tokenRegex = /([_^])(\{[^}]+\}|[A-Za-zÀ-ỹ0-9°+\-]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(simplified)) !== null) {
    if (match.index > lastIndex) {
      const plain = simplified.slice(lastIndex, match.index).replace(/[{}]/g, '');
      frag.appendChild(doc.createTextNode(plain));
    }
    const kind = match[1];
    const rawVal = match[2];
    const val = rawVal.startsWith('{') && rawVal.endsWith('}') ? rawVal.slice(1, -1) : rawVal;
    const tag = doc.createElement(kind === '_' ? 'sub' : 'sup');
    tag.textContent = val;
    frag.appendChild(tag);
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < simplified.length) {
    frag.appendChild(doc.createTextNode(simplified.slice(lastIndex).replace(/[{}]/g, '')));
  }

  return frag;
}

function renderOfflineMathToHtml(tex: string): string {
  const simplified = simplifyLatexForOffline(tex);
  const tokenRegex = /([_^])(\{[^}]+\}|[A-Za-zÀ-ỹ0-9°+\-]+)/g;
  let out = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(simplified)) !== null) {
    if (match.index > lastIndex) {
      out += escapeHtml(simplified.slice(lastIndex, match.index).replace(/[{}]/g, ''));
    }
    const kind = match[1];
    const rawVal = match[2];
    const val = rawVal.startsWith('{') && rawVal.endsWith('}') ? rawVal.slice(1, -1) : rawVal;
    const tag = kind === '_' ? 'sub' : 'sup';
    out += `<${tag}>${escapeHtml(val)}</${tag}>`;
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < simplified.length) {
    out += escapeHtml(simplified.slice(lastIndex).replace(/[{}]/g, ''));
  }
  return out;
}

/**
 * Render a single LaTeX expression directly into a DOM node via KaTeX (with offline sub/sup fallback).
 */
export function renderLatexIntoNode(
  tex: string,
  node: HTMLElement,
  displayMode = false
): void {
  const katex = typeof window !== 'undefined' ? window.katex : undefined;
  if (katex && typeof katex.render === 'function') {
    try {
      katex.render(tex, node, {
        displayMode,
        throwOnError: false,
        strict: 'ignore',
      });
      return;
    } catch {
      // Fall through to offline renderer
    }
  }
  node.textContent = '';
  node.appendChild(buildOfflineMathFragment(tex, node.ownerDocument));
}

/**
 * Public helper `renderMathContent(elementOrHtml)`:
 * - Accepts an `HTMLElement`: renders all inline/display math inside its text content safely into DOM nodes.
 * - Accepts a `string`: returns KaTeX-rendered HTML (or safe `<sub>`/`<sup>` HTML when offline).
 */
export function renderMathContent(elementOrHtml: HTMLElement): HTMLElement;
export function renderMathContent(elementOrHtml: string): string;
export function renderMathContent(
  elementOrHtml: HTMLElement | string
): HTMLElement | string {
  if (typeof elementOrHtml === 'string') {
    const segments = tokenizeMathText(elementOrHtml);
    const katex = typeof window !== 'undefined' ? window.katex : undefined;
    return segments
      .map((seg) => {
        if (seg.type === 'text') return escapeHtml(seg.content);
        const displayMode = seg.type === 'display';
        if (katex && typeof katex.renderToString === 'function') {
          try {
            return katex.renderToString(seg.content, {
              displayMode,
              throwOnError: false,
              strict: 'ignore',
            });
          } catch {
            return renderOfflineMathToHtml(seg.content);
          }
        }
        return renderOfflineMathToHtml(seg.content);
      })
      .join('');
  }

  const rawText = elementOrHtml.dataset.rawMath ?? elementOrHtml.textContent ?? '';
  elementOrHtml.dataset.rawMath = rawText;
  const segments = tokenizeMathText(rawText);
  const doc = elementOrHtml.ownerDocument;
  const frag = doc.createDocumentFragment();

  for (const seg of segments) {
    if (seg.type === 'text') {
      frag.appendChild(doc.createTextNode(seg.content));
    } else {
      const holder = doc.createElement(seg.type === 'display' ? 'div' : 'span');
      if (seg.type === 'display') {
        holder.className = 'formula-math-scroll my-1';
      }
      renderLatexIntoNode(seg.content, holder, seg.type === 'display');
      frag.appendChild(holder);
    }
  }

  elementOrHtml.textContent = '';
  elementOrHtml.appendChild(frag);
  return elementOrHtml;
}

if (typeof window !== 'undefined') {
  window.renderMathContent = renderMathContent;
}
