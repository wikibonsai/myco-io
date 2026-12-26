/**
 * myco-io: parse markdown text into Docs, write doc changes back as markdown text, and
 * parse media uris into their records.
 *
 * No framework, no platform I/O: string-in, data-out.
 * Attr parsing is almanac-types' job (loadAttrs).
 *
 *  - lib/  mkdn/ (text → Doc, per-field extractors, doc changes → text)
 *          + media (uri → record) + ref-snippet windowing
 */

export * as mkdn from './lib/mkdn';

export { toMediaFile } from './lib/media';
export type { MediaFile } from './lib/media';

export {
  sliceRefSnippet,
  findRefPositions,
} from './lib/snippet';
export type {
  RefSpan,
  RefSnippet,
} from './lib/snippet';
