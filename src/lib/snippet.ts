/**
 * ref snippets: pure line math over a span. The extent arrives with the span (wikirefs RefSpan;
 * caudex ferries position/length on the edge), so plain-text mentions and wikirefs are the same
 * case
 */

import * as twine from '@wikibonsai/twine-utils';
import * as wikirefs from '@wikibonsai/wikirefs';

/**
 * shape-compatible with wikirefs' RefContext. An absent `length` extends to the ref line's end;
 * pass the edge's length for true extents
 */
export interface RefSpan {
  start: number;
  length?: number;
}

/** a snippet window around a ref: the ref line split around the ref, and the context lines */
export interface RefSnippet {
  /** revealed context lines above the ref line (top-down order) */
  above: string[];
  /** ref line: text before the ref */
  before: string;
  /** the ref text itself (the span's extent) */
  ref: string;
  /** ref line: text after the ref */
  after: string;
  /** revealed context lines below the ref line */
  below: string[];
  /** 1-based line number of the ref line (above/below number outward from it) */
  refLineNum: number;
  hasMoreAbove: boolean;
  hasMoreBelow: boolean;
}

/**
 * slice a snippet (context window) around a ref span. The caller owns window-growth state
 * @returns the window, or null when the span's start doesn't land inside `content`
 */
export function sliceRefSnippet(
  span: RefSpan,
  linesAbove: number,
  linesBelow: number,
  content: string,
): RefSnippet | null {
  const position: number = span.start;
  if (!content || !Number.isFinite(position) || position < 0 || position >= content.length) {
    return null;
  }

  // the ref line's bounds. lastIndexOf reads a negative fromIndex as 0 and would find a line
  // break at offset 0, so offset 0 starts its line outright (here and in the walk up)
  const lineStart: number = (position === 0) ? 0 : content.lastIndexOf('\n', position - 1) + 1;
  const lineEndRaw: number = content.indexOf('\n', position);
  const lineEnd: number = lineEndRaw === -1 ? content.length : lineEndRaw;

  // ref extent: the span's length clamped to the ref line (a multi-line span windows from its first
  // line); an absent length degenerates to line end
  const refEnd: number = (typeof span.length === 'number')
                       ? Math.min(position + span.length, lineEnd)
                       : lineEnd;

  const before: string = content.slice(lineStart, position);
  const ref: string = twine.stripCr(content.slice(position, refEnd));
  const after: string = twine.stripCr(content.slice(refEnd, lineEnd));

  // walk up: collect `linesAbove` lines above the ref line
  const above: string[] = [];
  let cursor: number = lineStart;
  while (above.length < linesAbove && cursor > 0) {
    const prevStart: number = (cursor === 1) ? 0 : content.lastIndexOf('\n', cursor - 2) + 1;
    above.unshift(twine.stripCr(content.slice(prevStart, cursor - 1)));
    cursor = prevStart;
  }
  const hasMoreAbove: boolean = cursor > 0;

  // walk down: collect `linesBelow` lines below the ref line
  const below: string[] = [];
  let tail: number = lineEnd;
  while (below.length < linesBelow && tail < content.length) {
    const nextEndRaw: number = content.indexOf('\n', tail + 1);
    const nextEnd: number = nextEndRaw === -1 ? content.length : nextEndRaw;
    below.push(twine.stripCr(content.slice(tail + 1, nextEnd)));
    tail = nextEnd;
  }
  const hasMoreBelow: boolean = tail < content.length;

  // 1-based line number of the ref line: one newline count, only on demand
  let refLineNum: number = 1;
  for (let i: number = 0; i < lineStart; i++) {
    if (content.charCodeAt(i) === 10) refLineNum++;
  }

  return { above, before, ref, after, below, refLineNum, hasMoreAbove, hasMoreBelow };
}

/**
 * character offsets of `[[name` wikiref occurrences in content: the anchor scanner for
 * positionless refs (caudex attrs store no anchor). A lookahead for `]`/`|`/`#` so `[[note]]`
 * doesn't match `[[note-2]]`
 */
export function findRefPositions(name: string, content: string): number[] {
  if (!content || !name) return [];
  const escaped: string = twine.escapeRegex(name);
  // wikirefs' open marker + the name; the lookahead is the token boundary (close/label/header)
  const re: RegExp = new RegExp(wikirefs.RGX.MARKER.OPEN.source + escaped + '(?=[\\]|#])', 'g');
  const positions: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    positions.push(m.index);
  }
  return positions;
}
