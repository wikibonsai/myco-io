/** lib/mkdn/parse.ts: parse / parseAll / extractFragments + the yaml attr engine */
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import * as almanac from '@wikibonsai/almanac-types';
import type * as kernel from '@wikibonsai/kernel-contract';
import * as myco from '../../../src';
import { extractFragments } from '../../../src/lib/mkdn/extract';

interface TitleCase {
  uri: string;
  content: string;
  expected: string;
}

describe('mkdn.parse', () => {

  it('extracts the name from the uri path', () => {
    const doc: kernel.Doc = myco.mkdn.parse('/vault/notes/my-note.md', '# Hello').data;
    assert.strictEqual(doc.name, 'my-note');
    assert.strictEqual(doc.uri, '/vault/notes/my-note.md');
  });

  it('strips every markdown extension from the name', () => {
    assert.strictEqual(myco.mkdn.parse('/v/note.markdown', '').data.name, 'note');
  });

  const testTitle = (params: TitleCase) => (): void => {
    const doc: kernel.Doc = myco.mkdn.parse(params.uri, params.content).data;
    assert.strictEqual(doc.title, params.expected);
    assert.strictEqual(typeof doc.title, 'string');
  };

  it('uses the name as title when no CAML title', testTitle({
    uri: '/vault/untitled.md',
    content: 'Some content',
    expected: 'untitled',
  }));

  it('extracts title from CAML attributes', testTitle({
    uri: '/vault/note.md',
    content: ': title :: My Custom Title\n'
           + '\n'
           + '# Heading',
    expected: 'My Custom Title',
  }));

  it('keeps a date-shaped title as its source STRING (daily notes)', testTitle({
    // caml.load type-infers scalars, so `: title :: 2026-08-10` arrives as a Date
    // OBJECT: unguarded, the banner rendered its toString ("Sun Aug 09 2026
    // 20:00:00 GMT-0400 …", off-by-a-day via the UTC-midnight parse).
    uri: '/vault/2026-08-10.md',
    content: ': title :: 2026-08-10\n'
           + '\n'
           + 'body',
    expected: '2026-08-10',
  }));

  it('stringifies other non-string CAML title scalars', testTitle({
    uri: '/vault/note.md',
    content: ': title :: 42\n',
    expected: '42',
  }));

  it('extracts headers as fragments', () => {
    const content: string = '# First\n'
                          + '## Second\n'
                          + 'text\n'
                          + '### Third';
    const doc: kernel.Doc = myco.mkdn.parse('/vault/note.md', content).data;
    assert.deepStrictEqual(doc.fragments, ['First', 'Second', 'Third']);
  });

  it('extracts wikilink refs', () => {
    const content = 'See [[other-note]] for details.';
    const doc: kernel.Doc = myco.mkdn.parse('/vault/note.md', content).data;
    assert.ok(doc.refs.length > 0);
    assert.strictEqual(doc.refs[0].kind, 'link');
  });

  it('extracts wikiattr refs', () => {
    const content = ': author :: [[someone]]';
    const doc: kernel.Doc = myco.mkdn.parse('/vault/note.md', content).data;
    const attrs = doc.refs.filter((r: any) => r.kind === 'attr');
    assert.ok(attrs.length > 0);
  });

  it('extracts wikiembed refs', () => {
    const content = '![[embedded-note]]';
    const doc: kernel.Doc = myco.mkdn.parse('/vault/note.md', content).data;
    const embeds = doc.refs.filter((r: any) => r.kind === 'embed');
    assert.ok(embeds.length > 0);
  });

  it('handles empty content gracefully', () => {
    const doc: kernel.Doc = myco.mkdn.parse('/vault/empty.md', '').data;
    assert.strictEqual(doc.name, 'empty');
    assert.deepStrictEqual(doc.fragments, []);
    assert.deepStrictEqual(doc.refs, []);
  });

  it('handles files without .md extension', () => {
    const doc: kernel.Doc = myco.mkdn.parse('/vault/readme', 'content').data;
    assert.strictEqual(doc.name, 'readme');
  });

  it('handles broken CAML without crashing', () => {
    const content: string = ': malformed\n'
                          + 'no value here\n'
                          + '# Heading';
    const doc: kernel.Doc = myco.mkdn.parse('/vault/broken.md', content).data;
    assert.strictEqual(doc.name, 'broken');
    assert.ok(doc.fragments.includes('Heading'));
  });

  it('a clean file has no errors', () => {
    assert.deepStrictEqual(myco.mkdn.parse('/vault/note.md', ': title :: T\n').errors, []);
  });

  it('failure: one error per attr-plane read error, naming uri, plane, and message', () => {
    const content: string = '---\n'
                          + 'key: [unclosed\n'
                          + '---\n'
                          + 'body';
    const expected: almanac.AttrLoadError[] = almanac.loadAttrs(content).errors;
    assert.strictEqual(expected.length, 1, 'fixture must fail the yaml plane');
    const result: myco.mkdn.ParseResult = myco.mkdn.parse('/vault/broken.md', content);
    assert.deepStrictEqual(result.data.attrs, {});
    assert.deepStrictEqual(result.errors, [{
      uri: '/vault/broken.md',
      rule: myco.mkdn.PARSE_RULE.ATTR_YAML,
      message: expected[0].message,
    }]);
  });

});

describe('extractFragments', () => {

  const testFragments = (params: { content: string; expected: string[] }) => () => {
    assert.deepStrictEqual(extractFragments(params.content), params.expected);
  };

  it('extracts ATX headings at all levels', testFragments({
    content: '# H1\n'
           + '## H2\n'
           + '### H3\n'
           + '#### H4\n'
           + '##### H5\n'
           + '###### H6',
    expected: ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'],
  }));

  it('strips trailing hashes', testFragments({
    content: '## Heading ##\n'
           + '### Another ###',
    expected: ['Heading', 'Another'],
  }));

  it('skips headings inside fenced code blocks', testFragments({
    content: '# Real\n'
           + '```\n'
           + '# Fake\n'
           + '```\n'
           + '## Also Real',
    expected: ['Real', 'Also Real'],
  }));

  it('handles nested code blocks correctly', testFragments({
    content: '# Before\n'
           + '```\n'
           + 'code\n'
           + '```\n'
           + '# Between\n'
           + '```\n'
           + 'more code\n'
           + '```\n'
           + '# After',
    expected: ['Before', 'Between', 'After'],
  }));

  it('returns empty array for content with no headings', testFragments({
    content: 'Just some text\n'
           + 'with no headings.',
    expected: [],
  }));

  it('returns empty array for empty string', testFragments({
    content: '',
    expected: [],
  }));

  it('ignores lines without space after #', testFragments({
    content: '#NoSpace\n'
           + '## Valid',
    expected: ['Valid'],
  }));

  it('ignores 7+ hash marks', testFragments({
    content: '####### Not a heading\n'
           + '###### Valid H6',
    expected: ['Valid H6'],
  }));

  it('includes setext headers (consolidated onto twine-utils getHeaders)', testFragments({
    content: 'Setext H1\n'
           + '=========\n'
           + '\n'
           + 'body.\n'
           + '\n'
           + 'Setext H2\n'
           + '---------\n'
           + '\n'
           + '# Atx Too',
    expected: ['Setext H1', 'Setext H2', 'Atx Too'],
  }));

  it('skips headings inside tilde code fences', testFragments({
    content: '# Real\n'
           + '~~~\n'
           + '# Fake\n'
           + '~~~\n'
           + '## Also Real',
    expected: ['Real', 'Also Real'],
  }));

  it('handles indented headings', testFragments({
    content: '  ## Indented heading',
    expected: ['Indented heading'],
  }));

});

/**
 * YAML attr engine: real-parser fidelity; refs are body-only.
 *
 * caml and yaml are equally important ATTR engines. YAML frontmatter parses with a real parser
 * (the `yaml` package): lists and nested maps arrive as real values, never bracket-strings,
 * dropped items, or phantom hoisted keys. Wikirefs are a markdown/CAML concept, scanned from
 * the BODY only: yaml has no wikilink notion, so frontmatter contributes attrs, not refs. A
 * quoted "[[link]]" in frontmatter is an external-tool convention, handled by a consumer's
 * interop layer rather than myco-io core. Nested yaml values are valid data but sit outside the
 * attr domain (caml∩yaml: scalars + flat scalar lists); typed layers ignore them
 */

const fm = (yaml: string, body: string = ''): string => `---\n${yaml}\n---\n\n${body}`;

// promoted attr refs, keyed for easy assertion
function attrRefs(refs: any[]): Array<{ type: string; targets: string[] }> {
  const byType: Map<string, string[]> = new Map();
  for (const r of refs.filter((r: any): boolean => r.kind === 'attr')) {
    byType.set(r.type, [...(byType.get(r.type) ?? []), r.target]);
  }
  return [...byType].map(([type, targets]) => ({ type, targets }));
}
const linkTargets = (refs: any[]): string[] =>
  refs.filter((r) => r.kind === 'link').map((r) => r.target);

describe('yaml frontmatter: mkdn.parse reads title and id (real parser)', () => {

  // attr-plane fidelity (lists / nested maps / block scalars / scalar types / malformed)
  // is almanac.loadAttrs's job; those cases live in almanac test/api/attr/load.spec.ts.

  it('yaml title and id read through the real parser', () => {
    const p: kernel.Doc = myco.mkdn.parse(
      '/v/n.md',
      fm(
        'id: yaml-id-9\n'
      + 'title: My Note',
      ),
    ).data;
    assert.strictEqual(p.id, 'yaml-id-9');
    assert.strictEqual(p.title, 'My Note');
  });

});

describe('yaml frontmatter: contributes attrs, not refs', () => {

  it('a quoted "[[wikilink]]" frontmatter value is attr DATA, not a ref', () => {
    const p: kernel.Doc = myco.mkdn.parse('/v/n.md', fm('author: "[[someone]]"')).data;
    assert.deepStrictEqual(p.refs, []);
    // the value still reads as an attr, just not as a typed edge
    assert.strictEqual(almanac.loadAttrs(fm('author: "[[someone]]"')).yaml.author, '[[someone]]');
  });

  it('a list of quoted frontmatter wikilinks yields no refs', () => {
    const p: kernel.Doc = myco.mkdn.parse(
      '/v/n.md',
      fm(
        'related:\n'
      + '  - "[[a]]"\n'
      + '  - "[[b]]"',
      ),
    ).data;
    assert.deepStrictEqual(p.refs, []);
  });

  it('prose-embedded [[links]] in yaml values are data, not references', () => {
    const p: kernel.Doc = myco.mkdn.parse('/v/n.md', fm('note: see [[x]] maybe')).data;
    assert.deepStrictEqual(p.refs, []);
  });

  it('unquoted [[link]] is yaml nested-list syntax — parses as data, no crash', () => {
    const content = fm('rel: [[a]]');
    const p: kernel.Doc = myco.mkdn.parse('/v/n.md', content).data;
    assert.deepStrictEqual(almanac.loadAttrs(content).yaml.rel, [['a']]);
    assert.deepStrictEqual(p.refs, []);
  });

  it('body refs are scanned; frontmatter wikilinks are not (they coexist)', () => {
    const body: string = ': typed :: [[t1]]\n'
                       + 'body [[plain]]';
    const p: kernel.Doc = myco.mkdn.parse('/v/n.md', fm('author: "[[someone]]"', body)).data;
    const attrs = attrRefs(p.refs);
    // the caml BODY wikiattr IS a ref; the yaml frontmatter one is not
    assert.ok(attrs.some((a) => isDeepStrictEqual(a, { type: 'typed', targets: ['t1'] })));
    assert.ok(!attrs.some((a) => a.type === 'author'));
    assert.ok(linkTargets(p.refs).includes('plain'));
  });

  it('no frontmatter → refs pass through the scan unfiltered', () => {
    const p: kernel.Doc = myco.mkdn.parse('/v/n.md', 'body [[plain]] only').data;
    assert.deepStrictEqual(linkTargets(p.refs), ['plain']);
  });

});
