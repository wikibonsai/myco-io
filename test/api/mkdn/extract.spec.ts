/** lib/extract.ts: per-field extractors (title / id / headers / refs) */
import assert from 'node:assert/strict';
import * as almanac from '@wikibonsai/almanac-types';
import type * as kernel from '@wikibonsai/kernel-contract';
import {
  extractTitle,
  extractId,
  extractFragments,
  extractRefs,
} from '../../../src/lib/mkdn/extract';

/** one loaded data in, one scalar (or undefined) out */
interface ScalarCase {
  data: Record<string, unknown>;
  expected: string | undefined;
}

/** build the data-only load a derived extractor reads (title / id live in data) */
function loaded(data: Record<string, unknown>): almanac.AttrLoadPayload {
  return { data, content: '', caml: {}, yaml: {}, errors: [] };
}

describe('extractTitle', () => {

  const testTitle = (params: ScalarCase) => () => {
    assert.strictEqual(extractTitle(loaded(params.data)), params.expected);
  };

  it('returns a string title verbatim', testTitle({
    data: { title: 'My Note' },
    expected: 'My Note',
  }));

  it('returns undefined on an empty-string title (the caller falls back)', testTitle({
    data: { title: '' },
    expected: undefined,
  }));

  it('returns undefined when title is absent (the caller falls back)', testTitle({
    data: {},
    expected: undefined,
  }));

  it('coerces a Date-shaped title to its UTC date-only source (daily-note case)', testTitle({
    data: { title: new Date('2026-01-01T00:00:00Z') },
    expected: '2026-01-01',
  }));

  it('coerces a non-string scalar via String()', testTitle({
    data: { title: 42 },
    expected: '42',
  }));

});

describe('extractId', () => {

  const testId = (params: ScalarCase) => () => {
    assert.strictEqual(extractId(loaded(params.data)), params.expected);
  };

  it('returns a non-empty id string', testId({
    data: { [almanac.ID_ATTR]: 'abc123' },
    expected: 'abc123',
  }));

  it('is undefined on an empty id', testId({
    data: { [almanac.ID_ATTR]: '' },
    expected: undefined,
  }));

  it('is undefined when id is absent', testId({
    data: {},
    expected: undefined,
  }));

});

describe('extractFragments', () => {

  it('reads atx + setext headers as text', () => {
    assert.deepStrictEqual(
      extractFragments(
        '# Alpha\n'
      + '\n'
      + 'Beta\n'
      + '----\n',
      ),
      ['Alpha', 'Beta'],
    );
  });

  it('is fence-aware (a # inside a code fence is not a header)', () => {
    assert.deepStrictEqual(
      extractFragments(
        '# Real\n'
      + '\n'
      + '```\n'
      + '# Not A Header\n'
      + '```\n',
      ),
      ['Real'],
    );
  });

});

describe('extractRefs', () => {

  it('scans body wikirefs', () => {
    const refs: any[] = extractRefs('note', 'see [[alpha]] and [[beta]]');
    const targets: string[] = refs.map((r: any): string => r.target);
    assert.ok(targets.includes('alpha'));
    assert.ok(targets.includes('beta'));
  });

  it('excludes refs in the yaml frontmatter region (body-only, no promotion)', () => {
    const content: string = '---\n'
                          + 'author: "[[jane]]"\n'
                          + '---\n'
                          + '\n'
                          + 'body [[alpha]]';
    const refs: any[] = extractRefs('note', content);
    assert.deepStrictEqual(refs.map((r: any): string => r.target), ['alpha']);
    assert.ok(!refs.some((r: any): boolean => r.target === 'jane'));
  });

  interface RefsCase {
    content: string;
    expected: kernel.Ref[];
  }
  const testRefs = (params: RefsCase) => () => {
    assert.deepStrictEqual(extractRefs('note', params.content), params.expected);
  };

  it('a wikilink is one ref, with its type, fragment and label', testRefs({
    content: 'x :tt::[[d#h|lab]]',
    // eslint-disable-next-line @stylistic/max-len
    expected: [{ kind: 'link', target: 'd', type: 'tt', fragment: 'h', label: 'lab', position: 2, length: 16 }],
  }));

  it('a wikiembed is one ref, with its media', testRefs({
    content: '![[p.png]]',
    expected: [{ kind: 'embed', target: 'p.png', media: 'image', position: 0, length: 10 }],
  }));

  it('a wikiattr is one ref per target, each with the span of the whole attr', testRefs({
    content: ': l ::\n'
           + '- [[b]]\n'
           + '- [[c]]\n',
    expected: [
      { kind: 'attr', target: 'b', type: 'l', position: 0, length: 23 },
      { kind: 'attr', target: 'c', type: 'l', position: 0, length: 23 },
    ],
  }));

  it('no wikirefs is no refs', testRefs({
    content: 'plain text',
    expected: [],
  }));

});
