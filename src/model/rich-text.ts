export type RichRun = {
  text: string;
  sub?: boolean;
  italic?: boolean;
};

const UNICODE_SUB_TO_ASCII: Record<string, string> = {
  '₋': '-', '₊': '+',
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  'ₐ': 'a', 'ₑ': 'e', 'ₕ': 'h', 'ᵢ': 'i', 'ⱼ': 'j',
  'ₖ': 'k', 'ₗ': 'l', 'ₘ': 'm', 'ₙ': 'n', 'ₒ': 'o',
  'ₚ': 'p', 'ᵣ': 'r', 'ₛ': 's', 'ₜ': 't', 'ᵤ': 'u',
  'ᵥ': 'v', 'ₓ': 'x',
};

const UNICODE_SUB_REGEX = /[₋₊₀-₉ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ]+/g;

function pushRun(runs: RichRun[], text: string, sub = false, italic = false) {
  if (!text) return;
  const last = runs[runs.length - 1];
  if (last && Boolean(last.sub) === sub && Boolean(last.italic) === italic) {
    last.text += text;
  } else {
    runs.push({ text, ...(sub ? { sub: true } : {}), ...(italic ? { italic: true } : {}) });
  }
}

function appendWithUnicodeSubs(runs: RichRun[], segment: string, italicizeLeadingT: boolean) {
  let cursor = 0;
  UNICODE_SUB_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = UNICODE_SUB_REGEX.exec(segment)) !== null) {
    const before = segment.slice(cursor, match.index);
    if (italicizeLeadingT && /(^|[\s(=+\-])([tT])$/.test(before)) {
      pushRun(runs, before.slice(0, -1), false, false);
      pushRun(runs, before.slice(-1), false, true);
    } else {
      pushRun(runs, before, false, false);
    }
    const ascii = [...match[0]].map((ch) => UNICODE_SUB_TO_ASCII[ch] ?? ch).join('');
    pushRun(runs, ascii, true, false);
    cursor = match.index + match[0].length;
  }
  pushRun(runs, segment.slice(cursor), false, false);
}

/**
 * Parses text into crisp typographic runs so SVG never falls back to mismatched
 * Unicode math fonts for subscripts (e.g. D0₀, tₛᵤ, t_co, t_su).
 */
export function parseRichText(text: string, parseTimingNotation = false): RichRun[] {
  if (!text) return [];
  const runs: RichRun[] = [];

  if (!parseTimingNotation) {
    appendWithUnicodeSubs(runs, text, false);
    return runs;
  }

  // Convert engineering timing identifiers like `t_su`, `t_co`, `T_clk` into italic t + vector subscript.
  const timingRegex = /(^|[\s(=+\-])([tT])_([A-Za-z0-9]+)/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = timingRegex.exec(text)) !== null) {
    const prefix = match[1];
    const sym = match[2];
    const sub = match[3];
    const before = text.slice(cursor, match.index) + prefix;
    appendWithUnicodeSubs(runs, before, true);
    pushRun(runs, sym, false, true);
    pushRun(runs, sub, true, false);
    cursor = match.index + match[0].length;
  }
  appendWithUnicodeSubs(runs, text.slice(cursor), true);
  return runs;
}

export function estimateRichTextWidth(text: string, charWidth: number, parseTimingNotation = false): number {
  const runs = parseRichText(text, parseTimingNotation);
  let total = 0;
  for (const run of runs) {
    const scale = run.sub ? 0.74 : 1;
    for (const ch of run.text) {
      // CJK characters are roughly ~1.65x the width of Latin monospace glyphs.
      const wide = ch.charCodeAt(0) > 0x2e7f ? 1.65 : 1;
      total += charWidth * scale * wide;
    }
  }
  return total;
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Serializes rich runs into universally compatible SVG <tspan> markup
 * (uses explicit dy shift + reset so Chrome, Inkscape, Illustrator & PPT all match).
 */
export function renderRichSvgSpans(text: string, parseTimingNotation = false, subDy = 2.6): string {
  const runs = parseRichText(text, parseTimingNotation);
  let inSub = false;
  let out = '';

  for (const run of runs) {
    const isSub = Boolean(run.sub);
    const attrs: string[] = [];
    if (isSub && !inSub) {
      attrs.push(`dy="${subDy}"`, 'font-size="74%"');
      inSub = true;
    } else if (!isSub && inSub) {
      attrs.push(`dy="${-subDy}"`);
      inSub = false;
    }
    if (run.italic) {
      attrs.push('font-style="italic"');
    }
    const content = escapeXml(run.text);
    out += attrs.length ? `<tspan ${attrs.join(' ')}>${content}</tspan>` : content;
  }
  return out;
}
