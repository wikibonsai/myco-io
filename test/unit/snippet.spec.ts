/**
 * lib/snippet.ts: span-based ref snippets (the retrieval half of the ref-context contract).
 * Pure line math, no bracket scanning: the extent arrives with the span, so wikirefs and
 * plain-text mentions are the same case
 */
import assert from 'node:assert/strict';
import type { RefSpan } from '../../src/lib/snippet';
import { sliceRefSnippet, findRefPositions } from '../../src/lib/snippet';

const DOC: string = 'line one\n'
                  + 'line two\n'
                  + 'see [[target]] here\n'
                  + 'line four\n'
                  + 'line five\n';
const REF_START = DOC.indexOf('[[');
const REF_LEN = '[[target]]'.length;

describe('sliceRefSnippet (span-based)', () => {

  it('splits the ref line into before/ref/after by the span', () => {
    const w = sliceRefSnippet({ start: REF_START, length: REF_LEN }, 0, 0, DOC)!;
    assert.strictEqual(w.before, 'see ');
    assert.strictEqual(w.ref, '[[target]]');
    assert.strictEqual(w.after, ' here');
    assert.strictEqual(w.refLineNum, 3);
  });

  it('a plain-text mention span works identically (no bracket special-case)', () => {
    const doc = 'a mention of target sits here\n';
    const w = sliceRefSnippet({ start: doc.indexOf('target'), length: 6 }, 0, 0, doc)!;
    assert.strictEqual(w.ref, 'target');
    assert.strictEqual(w.after, ' sits here');
  });

  it('walks above/below and reports hasMore correctly', () => {
    const w = sliceRefSnippet({ start: REF_START, length: REF_LEN }, 1, 1, DOC)!;
    assert.deepStrictEqual(w.above, ['line two']);
    assert.deepStrictEqual(w.below, ['line four']);
    assert.strictEqual(w.hasMoreAbove, true);
    assert.strictEqual(w.hasMoreBelow, true);
    const wide = sliceRefSnippet({ start: REF_START, length: REF_LEN }, 5, 5, DOC)!;
    assert.deepStrictEqual(wide.above, ['line one', 'line two']);
    assert.strictEqual(wide.hasMoreAbove, false);
    assert.strictEqual(wide.hasMoreBelow, false);
  });

  it('a multi-line span (mkdn-list wikiattr) clamps to its first line', () => {
    const doc: string = ':attr::\n'
                      + '- [[one]]\n'
                      + '- [[two]]\n'
                      + 'tail\n';
    const span: RefSpan = {
      start: 0,
      length: (':attr::\n'
             + '- [[one]]\n'
             + '- [[two]]\n').length,
    };
    const w = sliceRefSnippet(span, 0, 0, doc)!;
    assert.strictEqual(w.ref, ':attr::');
    assert.strictEqual(w.after, '');
  });

  it('absent length degenerates to line end (pre-span edges)', () => {
    const w = sliceRefSnippet({ start: REF_START }, 0, 0, DOC)!;
    assert.strictEqual(w.ref, '[[target]] here');
  });

  it('out-of-range start returns null', () => {
    assert.strictEqual(sliceRefSnippet({ start: DOC.length + 5, length: 2 }, 0, 0, DOC), null);
    assert.strictEqual(sliceRefSnippet({ start: -1, length: 2 }, 0, 0, DOC), null);
    assert.strictEqual(sliceRefSnippet({ start: 0, length: 2 }, 0, 0, ''), null);
  });

  it('CRLF vaults: windows lines come back CR-stripped', () => {
    const doc: string = 'above\r\n'
                      + 'see [[t]] here\r\n'
                      + 'below\r\n';
    const w = sliceRefSnippet({ start: doc.indexOf('[['), length: '[[t]]'.length }, 1, 1, doc)!;
    assert.deepStrictEqual(w.above, ['above']);
    assert.strictEqual(w.after, ' here');
    assert.deepStrictEqual(w.below, ['below']);
  });

});

describe('findRefPositions()', () => {

  interface PositionsCase {
    name: string;
    content: string;
    expected: number[];
  }
  const testPositions = (params: PositionsCase) => () => {
    assert.deepStrictEqual(findRefPositions(params.name, params.content), params.expected);
  };

  it('finds plain, piped, and header-scoped refs to the target', testPositions({
    name: 'beta',
    content: 'a [[beta]] then [[beta|label]] and [[beta#sec]] here.',
    expected: [2, 16, 35],
  }));

  it('does not match other names sharing a prefix', testPositions({
    name: 'beta',
    content: 'see [[beta-two]] and [[beta]].',
    expected: [21],
  }));

  it('matches inside CAML attr lines', testPositions({
    name: 'hofstadter',
    content: ': author :: [[hofstadter]]\n'
           + 'body text.',
    expected: [12],
  }));

  it('escapes regex-special characters in names', testPositions({
    name: 'note (v2)',
    content: 'see [[note (v2)]] here.',
    expected: [4],
  }));

  it('empty on no match or empty inputs', () => {
    assert.deepStrictEqual(findRefPositions('beta', 'no refs here.'), []);
    assert.deepStrictEqual(findRefPositions('beta', ''), []);
    assert.deepStrictEqual(findRefPositions('', 'text'), []);
  });

});

describe('sliceRefSnippet: explicit span lengths (ported from ref-context)', () => {

  it('marks exactly the span length (plain-text mentions have no brackets)', () => {
    const content = 'some prose about analytic reading here.\n';
    const pos = content.indexOf('analytic');
    const win = sliceRefSnippet({ start: pos, length: 'analytic reading'.length }, 0, 0, content);
    assert.strictEqual(win?.before, 'some prose about ');
    assert.strictEqual(win?.ref, 'analytic reading');
    assert.strictEqual(win?.after, ' here.');
  });

  it('clamps the span length to the line end', () => {
    const content: string = 'ends with mention\n'
                          + 'next line\n';
    const pos = content.indexOf('mention');
    const win = sliceRefSnippet({ start: pos, length: 999 }, 0, 0, content);
    assert.strictEqual(win?.ref, 'mention');
    assert.strictEqual(win?.after, '');
  });

  // spans arrive with extents (wikirefs RefSpan / edge.length); an absent length
  // degenerates to line end (covered above), never to syntax scanning.

});

describe('sliceRefSnippet: line numbers (ported from ref-context)', () => {

  it('reports the 1-based line number of the ref line', () => {
    const content: string = 'line one\n'
                          + 'line two\n'
                          + 'ref [[x]] here\n'
                          + 'line four\n';
    const pos = content.indexOf('[[x]]');
    const win = sliceRefSnippet({ start: pos, length: '[[x]]'.length }, 0, 0, content);
    assert.strictEqual(win?.refLineNum, 3);
  });

  it('first line is line 1', () => {
    const content: string = '[[x]] leads\n'
                          + 'more\n';
    const win = sliceRefSnippet({ start: 0, length: '[[x]]'.length }, 0, 0, content);
    assert.strictEqual(win?.refLineNum, 1);
  });

});
