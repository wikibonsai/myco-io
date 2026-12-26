/**
 * mkdn: markdown text and Docs. Parse each doc's text into its Doc, and write doc changes back
 * as each doc's new path or text
 */

export {
  PARSE_RULE,
  parse,
  parseAll,
} from './parse';
export type {
  ParseRule,
  ParseError,
  ParseResult,
  ParseAllResult,
} from './parse';

export { write } from './write';
export type {
  WriteOpts,
  WriteResult,
} from './write';
