import assert from 'node:assert/strict';

import * as almanac from '@wikibonsai/almanac-types';
import type * as kernel from '@wikibonsai/kernel-contract';

import {
  extractTitle,
  extractId,
  extractFragments,
  extractRefs,
} from '../../../src/lib/mkdn/extract';

interface ScalarCase {
  data: Record<string, unknown>;
  expected: string | undefined;
}

interface AttrCase {
  data: Record<string, unknown>;
  expected: {
    title: string | undefined;
    id: string | undefined;
  };
}

interface FragmentsCase {
  content: string;
  expected: string[];
}

interface RefsCase {
  content: string;
  expected: kernel.Ref[];
}

function loaded(data: Record<string, unknown>): almanac.AttrLoadPayload {
  return { data, content: '', caml: {}, yaml: {}, errors: [] };
}

describe('unit: extractTitle', () => {

  const testTitle = (cse: ScalarCase) => (): void => {
    assert.strictEqual(extractTitle(loaded(cse.data)), cse.expected);
  };

  it('a null title is undefined (the caller falls back)', testTitle({
    data: { title: null },
    expected: undefined,
  }));

  it('a list title joins through String()', testTitle({
    data: { title: ['a', 'b'] },
    expected: 'a,b',
  }));

});

describe('unit: extractId', () => {

  const testId = (cse: ScalarCase) => (): void => {
    assert.strictEqual(extractId(loaded(cse.data)), cse.expected);
  };

  it('a non-string id is undefined', testId({
    data: { [almanac.ID_ATTR]: 42 },
    expected: undefined,
  }));

});

describe('unit: extractRefs', () => {

  it('failure: a scan failure throws, naming the file and keeping the scan error', () => {
    assert.throws(
      () => extractRefs('note', undefined as unknown as string),
      (e: unknown): boolean => {
        assert.ok(e instanceof Error);
        assert.strictEqual(
          e.message,
          'wikirefs scan failed for note: Cannot read properties of undefined (reading \'split\')',
        );
        assert.ok(e.cause instanceof TypeError);
        return true;
      },
    );
  });

});

describe('unit: the loaded attrs give the title and the id', () => {

  const testAttrs = (cse: AttrCase) => (): void => {
    const attrs: almanac.AttrLoadPayload = loaded(cse.data);
    const actual: AttrCase['expected'] = { title: extractTitle(attrs), id: extractId(attrs) };
    assert.deepStrictEqual(actual, cse.expected);
  };

  describe('success', () => {

    it('string attrs are read as they are', testAttrs({
      data: { title: 'My Note', id: 'abc123' },
      expected: { title: 'My Note', id: 'abc123' },
    }));

  });

  describe('edge', () => {

    it('absent attrs are undefined', testAttrs({
      data: {},
      expected: { title: undefined, id: undefined },
    }));

    it('empty strings are undefined', testAttrs({
      data: { title: '', id: '' },
      expected: { title: undefined, id: undefined },
    }));

  });

});

describe('unit: content gives its fragments, one per header', () => {

  const testFragments = (cse: FragmentsCase) => (): void => {
    assert.deepStrictEqual(extractFragments(cse.content), cse.expected);
  };

  describe('success', () => {

    it('atx and setext headers in document order', testFragments({
      content: 'Top\n'
             + '===\n'
             + '\n'
             + '## Mid ##\n'
             + '\n'
             + 'Low\n'
             + '---\n',
      expected: ['Top', 'Mid', 'Low'],
    }));

  });

  describe('edge', () => {

    it('a header inside a code fence is not a header', testFragments({
      content: '```\n'
             + '# not\n'
             + '```\n',
      expected: [],
    }));

    it('yaml frontmatter is not a header', testFragments({
      content: '---\n'
             + 'title: T\n'
             + '---\n'
             + '\n'
             + '# Body\n',
      expected: ['Body'],
    }));

  });

});

describe('unit: content gives its body wikirefs', () => {

  const testRefs = (cse: RefsCase) => (): void => {
    assert.deepStrictEqual(extractRefs('note', cse.content), cse.expected);
  };

  describe('success', () => {

    it('wikilinks, wikiembeds, and wikiattrs in document order', testRefs({
      content: ': tag :: [[t]]\n'
             + 'see [[a]] and ![[p.png]]\n',
      expected: [
        { kind: 'attr', target: 't', type: 'tag', position: 0, length: 15 },
        { kind: 'link', target: 'a', position: 19, length: 5 },
        { kind: 'embed', target: 'p.png', media: 'image', position: 29, length: 10 },
      ],
    }));

  });

  describe('edge', () => {

    it('refs in yaml frontmatter are left out', testRefs({
      content: '---\n'
             + 'author: "[[jane]]"\n'
             + '---\n'
             + 'body [[a]]',
      expected: [{ kind: 'link', target: 'a', position: 32, length: 5 }],
    }));

    it('no wikirefs is no refs', testRefs({
      content: 'plain text',
      expected: [],
    }));

  });

});
