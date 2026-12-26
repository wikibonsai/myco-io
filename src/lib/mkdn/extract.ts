/**
 * per-field extractors, one per Doc field. The attr-derived ones take the already-loaded attrs,
 * not content, so nothing re-parses
 */

import * as wikirefs from '@wikibonsai/wikirefs';
import * as kernel from '@wikibonsai/kernel-contract';
import * as twine from '@wikibonsai/twine-utils';
import * as almanac from '@wikibonsai/almanac-types';

/**
 * the document title from the loaded attr data as a string, or undefined when absent (the
 * caller supplies the fallback). A date-shaped title (`: title :: 2026-01-01`, the daily-note
 * case) arrives as a Date and round-trips to its UTC date-only source text; a datetime loses
 * its time
 */
export function extractTitle(attrs: almanac.AttrLoadPayload): string | undefined {
  const val: unknown = attrs.data.title;
  if (typeof val === 'string') return val || undefined; // '' -> undefined; the caller falls back
  if (val instanceof Date && !isNaN(val.getTime())) return val.toISOString().slice(0, 10);
  if (val === undefined || val === null) return undefined;
  return String(val) || undefined;
}

/** the durable id from the loaded attr data (almanac.ID_ATTR), or undefined when absent */
export function extractId(attrs: almanac.AttrLoadPayload): string | undefined {
  const rawId: unknown = attrs.data[almanac.ID_ATTR];
  return (typeof rawId === 'string' && rawId.length > 0) ? rawId : undefined;
}

/**
 * the doc's fragments: its body's markdown headers (atx + setext) as title text, over
 * twine-utils getHeaders (fence-aware). A closed yaml frontmatter block is attrs, not body, and
 * getHeaders reads none from it: its comment lines are no atx headers, and its closing fence
 * underlines no setext one. An opening fence no line closes is body, headers and all
 */
export function extractFragments(content: string): string[] {
  return twine.getHeaders(content).map((h: twine.HeaderMatch): string => h.text);
}

/**
 * wikirefs for the document (wikilinks, wikiembeds, caml wikiattrs), scanned from the body only.
 * Refs inside the yaml frontmatter region are excluded: frontmatter contributes attrs, not refs.
 * A quoted "[[link]]" in frontmatter is a consumer's interop concern. A failed scan throws,
 * naming the doc and keeping the scan's error as the cause
 */
export function extractRefs(name: string, content: string): kernel.Ref[] {
  let scanned: wikirefs.ScanRef[];
  try {
    scanned = wikirefs.scan(content).wikirefs;
  } catch (e) {
    throw new Error(`wikirefs scan failed for ${name}: ${twine.errMsg(e)}`, { cause: e });
  }
  // drop any ref the scan picked up inside the yaml frontmatter region (body-only).
  const frontmatter: twine.FrontmatterMatch = twine.getFrontmatter(content);
  if (frontmatter.fence === 'closed') {
    scanned = scanned.filter((ref: wikirefs.ScanRef): boolean => ref.start >= frontmatter.end);
  }
  return scanned.flatMap(toRefs);
}

/**
 * a scanned construct as the refs it holds, one per target. Each wikiref construct (source
 * tier) becomes its ref kind (model tier), and a header becomes the target's fragment
 */
function toRefs(ref: wikirefs.ScanRef): kernel.Ref[] {
  const position: number = ref.start;
  const length: number = ref.match.length;
  if (ref.kind === kernel.TERM.SOURCE.WIKI.ATTR) {
    return ref.filenames.map((target: wikirefs.ScanTxt): kernel.Ref => ({
      kind: kernel.TERM.MODEL.REF.ATTR,
      target: target.text,
      type: ref.type.text,
      position,
      length,
    }));
  }
  if (ref.kind === kernel.TERM.SOURCE.WIKI.EMBED) {
    return [{
      kind: kernel.TERM.MODEL.REF.EMBED,
      target: ref.filename.text,
      ...(ref.header && { fragment: ref.header.text }),
      ...(ref.media && { media: ref.media }),
      position,
      length,
    }];
  }
  return [{
    kind: kernel.TERM.MODEL.REF.LINK,
    target: ref.filename.text,
    ...(ref.type && { type: ref.type.text }),
    ...(ref.header && { fragment: ref.header.text }),
    ...(ref.label && { label: ref.label.text }),
    position,
    length,
  }];
}
