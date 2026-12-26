import assert from 'node:assert/strict';

import type { RefSpan, RefSnippet } from '../../src/lib/snippet';
import { sliceRefSnippet } from '../../src/lib/snippet';

interface SliceCase {
  span: RefSpan;
  above: number;
  below: number;
  content: string;
  expected: RefSnippet | null;
}

describe('unit: sliceRefSnippet bounds', () => {

  const testSlice = (cse: SliceCase) => (): void => {
    const actual: RefSnippet | null = sliceRefSnippet(cse.span, cse.above, cse.below, cse.content);
    assert.deepStrictEqual(actual, cse.expected);
  };

  it('a NaN start is null', testSlice({
    span: { start: NaN, length: 1 },
    above: 0,
    below: 0,
    content: 'abc',
    expected: null,
  }));

  it('an Infinity start is null', testSlice({
    span: { start: Infinity, length: 1 },
    above: 0,
    below: 0,
    content: 'abc',
    expected: null,
  }));

  it('a start at the last index is a window', testSlice({
    span: { start: 2, length: 1 },
    above: 0,
    below: 0,
    content: 'abc',
    expected: {
      above: [], before: 'ab', ref: 'c', after: '', below: [],
      refLineNum: 1, hasMoreAbove: false, hasMoreBelow: false,
    },
  }));

  it('a ref on the last line with no trailing newline ends at the content end', testSlice({
    span: { start: 7, length: 5 },
    above: 1,
    below: 1,
    content: 'top\n'
           + 'ab [[x]] cd',
    expected: {
      above: ['top'], before: 'ab ', ref: '[[x]]', after: ' cd', below: [],
      refLineNum: 2, hasMoreAbove: false, hasMoreBelow: false,
    },
  }));

  it('a zero-length span is an empty ref', testSlice({
    span: { start: 4, length: 0 },
    above: 0,
    below: 0,
    content: 'abc\n'
           + 'def',
    expected: {
      above: [], before: '', ref: '', after: 'def', below: [],
      refLineNum: 2, hasMoreAbove: true, hasMoreBelow: false,
    },
  }));

  it('a start on a newline is an empty ref at the end of that line', testSlice({
    span: { start: 3, length: 1 },
    above: 0,
    below: 0,
    content: 'abc\n'
           + 'def',
    expected: {
      above: [], before: 'abc', ref: '', after: '', below: [],
      refLineNum: 1, hasMoreAbove: false, hasMoreBelow: true,
    },
  }));

  it('blank context lines come back as empty strings', testSlice({
    span: { start: 7, length: 5 },
    above: 2,
    below: 2,
    content: 'one\n'
           + '\n'
           + 'x [[a]] y\n'
           + '\n'
           + 'last',
    expected: {
      above: ['one', ''], before: 'x ', ref: '[[a]]', after: ' y', below: ['', 'last'],
      refLineNum: 3, hasMoreAbove: false, hasMoreBelow: false,
    },
  }));

});
