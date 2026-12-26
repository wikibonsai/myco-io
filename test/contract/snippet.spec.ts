import assert from 'node:assert/strict';

import * as myco from '../../src';

interface SliceCase {
  span: myco.RefSpan;
  above: number;
  below: number;
  content: string;
  expected: myco.RefSnippet | null;
}

interface PositionsCase {
  name: string;
  content: string;
  expected: number[];
}

const DOC: string = 'one\n'
                  + 'two\n'
                  + 'three\n'
                  + 'see [[target]] here\n'
                  + 'five\n'
                  + 'six\n';

describe('contract: a span gives a window of lines around its ref', () => {

  const testSlice = (cse: SliceCase) => (): void => {
    const actual: myco.RefSnippet | null = myco.sliceRefSnippet(
      cse.span,
      cse.above,
      cse.below,
      cse.content,
    );
    assert.deepStrictEqual(actual, cse.expected);
  };

  describe('happy path', () => {

    it('the ref line splits around the span, with lines revealed each way', testSlice({
      span: { start: 18, length: 10 },
      above: 1,
      below: 1,
      content: DOC,
      expected: {
        above: ['three'], before: 'see ', ref: '[[target]]', after: ' here',
        below: ['five'], refLineNum: 4, hasMoreAbove: true, hasMoreBelow: true,
      },
    }));

    it('a window wider than the content reveals every line and nothing more', testSlice({
      span: { start: 18, length: 10 },
      above: 9,
      below: 9,
      content: DOC,
      expected: {
        above: ['one', 'two', 'three'], before: 'see ', ref: '[[target]]', after: ' here',
        below: ['five', 'six', ''], refLineNum: 4, hasMoreAbove: false, hasMoreBelow: false,
      },
    }));

  });

  describe('edge', () => {

    it('an absent length runs to the end of the ref line', testSlice({
      span: { start: 18 },
      above: 0,
      below: 0,
      content: DOC,
      expected: {
        above: [], before: 'see ', ref: '[[target]] here', after: '',
        below: [], refLineNum: 4, hasMoreAbove: true, hasMoreBelow: true,
      },
    }));

    it('a span past its line clamps to the ref line', testSlice({
      span: { start: 0, length: 28 },
      above: 0,
      below: 1,
      content: ': attr ::\n'
             + '- [[one]]\n'
             + '- [[two]]\n'
             + 'tail\n',
      expected: {
        above: [], before: '', ref: ': attr ::', after: '',
        below: ['- [[one]]'], refLineNum: 1, hasMoreAbove: false, hasMoreBelow: true,
      },
    }));

    it('crlf lines come back without the carriage return', testSlice({
      span: { start: 11, length: 5 },
      above: 1,
      below: 1,
      content: 'above\r\n'
             + 'see [[t]] here\r\n'
             + 'below\r\n',
      expected: {
        above: ['above'], before: 'see ', ref: '[[t]]', after: ' here',
        below: ['below'], refLineNum: 2, hasMoreAbove: false, hasMoreBelow: true,
      },
    }));

    it('a zero length span is an empty ref at its start', testSlice({
      span: { start: 4, length: 0 },
      above: 0,
      below: 0,
      content: 'see [[t]]',
      expected: {
        above: [], before: 'see ', ref: '', after: '[[t]]',
        below: [], refLineNum: 1, hasMoreAbove: false, hasMoreBelow: false,
      },
    }));

    it('a start on a line break is an empty ref at the end of its line', testSlice({
      span: { start: 3, length: 2 },
      above: 1,
      below: 1,
      content: 'abc\n'
             + 'def',
      expected: {
        above: [], before: 'abc', ref: '', after: '',
        below: ['def'], refLineNum: 1, hasMoreAbove: false, hasMoreBelow: false,
      },
    }));

    it('a blank line above the ref line comes back as an empty line', testSlice({
      span: { start: 3, length: 1 },
      above: 5,
      below: 0,
      content: 'a\n'
             + '\n'
             + 'b',
      expected: {
        above: ['a', ''], before: '', ref: 'b', after: '',
        below: [], refLineNum: 3, hasMoreAbove: false, hasMoreBelow: false,
      },
    }));

    it('a blank first line above the ref line is one empty line, with no more above', testSlice({
      span: { start: 1, length: 1 },
      above: 3,
      below: 0,
      content: '\n'
             + 'b',
      expected: {
        above: [''], before: '', ref: 'b', after: '',
        below: [], refLineNum: 2, hasMoreAbove: false, hasMoreBelow: false,
      },
    }));

    it('a start on a blank first line is line 1, with nothing above', testSlice({
      span: { start: 0, length: 1 },
      above: 3,
      below: 0,
      content: '\n'
             + 'abc',
      expected: {
        above: [], before: '', ref: '', after: '',
        below: [], refLineNum: 1, hasMoreAbove: false, hasMoreBelow: true,
      },
    }));

  });

  describe('error', () => {

    it('a start past the content is null', testSlice({
      span: { start: 99, length: 1 },
      above: 0,
      below: 0,
      content: DOC,
      expected: null,
    }));

    it('a start at the content\'s length is null', testSlice({
      span: { start: 3, length: 1 },
      above: 0,
      below: 0,
      content: 'abc',
      expected: null,
    }));

    it('a negative start is null', testSlice({
      span: { start: -1, length: 1 },
      above: 0,
      below: 0,
      content: DOC,
      expected: null,
    }));

    it('a start that is not a finite number is null', testSlice({
      span: { start: NaN, length: 1 },
      above: 0,
      below: 0,
      content: DOC,
      expected: null,
    }));

    it('empty content is null', testSlice({
      span: { start: 0, length: 1 },
      above: 0,
      below: 0,
      content: '',
      expected: null,
    }));

  });

});

describe('contract: a name gives the offsets of its wikirefs', () => {

  const testPositions = (cse: PositionsCase) => (): void => {
    assert.deepStrictEqual(myco.findRefPositions(cse.name, cse.content), cse.expected);
  };

  describe('happy path', () => {

    it('plain, labeled, header, and embed refs to the name', testPositions({
      name: 'a',
      content: '[[a]] [[a|x]] [[a#h]] ![[a]]',
      expected: [0, 6, 14, 23],
    }));

    it('a typed link\'s offset is its opening brackets', testPositions({
      name: 'a',
      content: ':t::[[a]]',
      expected: [4],
    }));

  });

  describe('edge', () => {

    it('a longer name sharing the prefix and a different case do not match', testPositions({
      name: 'a',
      content: '[[a-b]] [[A]] [[ab]]',
      expected: [],
    }));

    it('a name with regex characters matches only itself', testPositions({
      name: 'a.b',
      content: '[[axb]] [[a.b]]',
      expected: [8],
    }));

    it('a ref inside a code span counts: the offsets carry no syntax', testPositions({
      name: 'a',
      content: '`[[a]]`',
      expected: [1],
    }));

    it('an unclosed ref is no offset', testPositions({
      name: 'a',
      content: '[[a',
      expected: [],
    }));

    it('an empty name is no offsets', testPositions({
      name: '',
      content: '[[a]]',
      expected: [],
    }));

    it('empty content is no offsets', testPositions({
      name: 'a',
      content: '',
      expected: [],
    }));

  });

});
