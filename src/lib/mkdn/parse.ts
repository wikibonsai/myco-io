/**
 * parsing: a markdown doc's text → Doc (attrs, refs, fragments, title, id).
 * String-in, data-out; no caudex.
 */

import * as kernel from '@wikibonsai/kernel-contract';
import * as almanac from '@wikibonsai/almanac-types';
import * as twine from '@wikibonsai/twine-utils';
import type * as trug from '@wikibonsai/trug-config';

import { extractTitle, extractId, extractFragments, extractRefs } from './extract';

// `Doc.attrs` is the loaded attr data; the caml/yaml parse + resolution is almanac-types'
// (loadAttrs, caml-first).

// as-const rule table: the literals type it precisely; an annotation would widen it
/* eslint-disable @typescript-eslint/typedef */
/** parse error rules: the attr plane of a text that failed to read */
export const PARSE_RULE = {
  ATTR_CAML : 'attr-caml',
  ATTR_YAML : 'attr-yaml',
} as const;
/* eslint-enable @typescript-eslint/typedef */

/** a parse error rule: one of the PARSE_RULE codes */
export type ParseRule = typeof PARSE_RULE[keyof typeof PARSE_RULE];

/** each attr engine's rule, for its plane's read errors */
const ATTR_RULE: Record<trug.AttrEngine, ParseRule> = {
  caml: PARSE_RULE.ATTR_CAML,
  yaml: PARSE_RULE.ATTR_YAML,
};

/**
 * one part of a text that failed to read, kept as data beside its Doc: its uri, the attr
 * plane that failed, and the parser's original message
 */
export interface ParseError {
  uri: string;
  rule: ParseRule;
  message: string;
}

/** parse's result: the Doc, plus each attr plane that failed to read */
export interface ParseResult {
  data: kernel.Doc;
  errors: ParseError[];
}

/** parseAll's result: each Doc keyed by uri, plus every text's errors */
export interface ParseAllResult {
  data: Record<string, kernel.Doc>;
  errors: ParseError[];
}

/**
 * Parse a single markdown file into structured data.
 *
 * Loads the attrs once (almanac.loadAttrs, caml-first) and composes the per-field extractors.
 * A malformed attr plane comes back on `errors` (uri, plane, original message) and the Doc still
 * parses with that plane empty. An opening `---` on line 1 that no line closes is body, not
 * frontmatter, and comes back as one yaml error saying so. A failed ref scan throws (see
 * extractRefs)
 */
export function parse(uri: string, text: string): ParseResult {
  const name: string = twine.filename(uri);
  // attrs loaded once, shared by the attr-derived extractors (title / id).
  const attrs: almanac.AttrLoadPayload = almanac.loadAttrs(text);
  const errors: ParseError[] = [];
  for (const err of attrs.errors) {
    errors.push({ uri, rule: ATTR_RULE[err.engine], message: err.message });
  }
  const extractedTitle: string | undefined = extractTitle(attrs);
  const title: string = extractedTitle ?? name;
  const id: string | undefined = extractId(attrs);
  const fragments: string[] = extractFragments(text);
  const refs: kernel.Ref[] = extractRefs(name, text);
  return { data: { uri, name, title, fragments, refs, attrs: attrs.data, id }, errors };
}

/**
 * parse all texts into structured data: each Doc keyed by uri, and every text's errors in uri
 * order
 */
export function parseAll(texts: Record<string, string>): ParseAllResult {
  const data: Record<string, kernel.Doc> = {};
  const errors: ParseError[] = [];
  for (const [uri, text] of Object.entries(texts)) {
    const parsed: ParseResult = parse(uri, text);
    data[uri] = parsed.data;
    errors.push(...parsed.errors);
  }
  return { data, errors };
}
