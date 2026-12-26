import assert from 'node:assert/strict';

import * as almanac from '@wikibonsai/almanac-types';
import * as wikirefs from '@wikibonsai/wikirefs';

import * as myco from '../../../src';

interface ParseCase {
  uri: string;
  text: string;
  expected: myco.mkdn.ParseResult;
}

interface ParseAllCase {
  texts: Record<string, string>;
  expected: myco.mkdn.ParseAllResult;
}

/** a parse run while the wikirefs scan throws, and the message the run throws */
interface ScanThrowCase {
  run: () => unknown;
  message: string;
}

/**
 * run `fn` with one export of a package swapped for `stub`, then put the export back. The swap
 * lands on the module object behind the `import * as` namespace (its `default`), which src's own
 * namespace reads each export from at call time
 */
function withExport(namespace: object, name: string, stub: unknown, fn: () => void): void {
  const mod: object = (namespace as { default: object }).default;
  const original: PropertyDescriptor | undefined = Object.getOwnPropertyDescriptor(mod, name);
  assert.ok(original !== undefined, `the module exports no ${name}`);
  Object.defineProperty(mod, name, { ...original, value: stub });
  try {
    fn();
  } finally {
    Object.defineProperty(mod, name, original);
  }
}

// the error a stubbed scan throws, kept as the cause of the error parse throws
const testScanThrows = (cse: ScanThrowCase) => (): void => {
  const failure: Error = new Error('the scan broke');
  const scan = (): never => { throw failure; };
  withExport(wikirefs, 'scan', scan, () => {
    assert.throws(cse.run, (e: unknown): boolean => {
      assert.ok(e instanceof Error);
      assert.deepStrictEqual(
        { message: e.message, cause: e.cause },
        { message: cse.message, cause: failure },
      );
      return true;
    });
  });
};

describe('contract: a text parses to one Doc, with an error per malformed attr plane', () => {

  const testParse = (cse: ParseCase) => (): void => {
    assert.deepStrictEqual(myco.mkdn.parse(cse.uri, cse.text), cse.expected);
  };

  describe('happy path', () => {

    it('caml attrs give the title and id; the body gives headers and refs', testParse({
      uri: '/vault/note.md',
      text: ': title :: My Note\n'
          + ': id :: abc123\n'
          + '\n'
          + '# Heading\n'
          + '\n'
          + 'see [[other]] and ![[pic.png]]\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'My Note',
          fragments: ['Heading'],
          refs: [
            { kind: 'link', target: 'other', position: 50, length: 9 },
            { kind: 'embed', target: 'pic.png', media: 'image', position: 64, length: 12 },
          ],
          attrs: { title: 'My Note', id: 'abc123' },
          id: 'abc123',
        },
        errors: [],
      },
    }));

    it('yaml frontmatter gives the title and id; the body gives headers and refs', testParse({
      uri: '/vault/note.md',
      text: '---\n'
          + 'id: yaml-id\n'
          + 'title: Yaml Title\n'
          + '---\n'
          + '\n'
          + '# Heading\n'
          + '\n'
          + 'see [[other]]\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'Yaml Title',
          fragments: ['Heading'],
          refs: [{ kind: 'link', target: 'other', position: 54, length: 9 }],
          attrs: { id: 'yaml-id', title: 'Yaml Title' },
          id: 'yaml-id',
        },
        errors: [],
      },
    }));

    it('a caml attr wins over the same yaml attr', testParse({
      uri: '/vault/note.md',
      text: '---\n'
          + 'title: From Yaml\n'
          + '---\n'
          + ': title :: From Caml\n'
          + '\n'
          + 'body\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'From Caml',
          fragments: [],
          refs: [],
          attrs: { title: 'From Caml' },
          id: undefined,
        },
        errors: [],
      },
    }));

    it('wikiattrs give one ref per target, beside body wikilinks', testParse({
      uri: '/vault/note.md',
      text: ': related ::\n'
          + '- [[a]]\n'
          + '- [[b]]\n'
          + '\n'
          + ': tag :: [[t]]\n'
          + 'body [[c#sec|Sec]]\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'note',
          fragments: [],
          refs: [
            { kind: 'attr', target: 'a', type: 'related', position: 0, length: 29 },
            { kind: 'attr', target: 'b', type: 'related', position: 0, length: 29 },
            { kind: 'attr', target: 't', type: 'tag', position: 30, length: 15 },
            { kind: 'link', target: 'c', fragment: 'sec', label: 'Sec', position: 50, length: 13 },
          ],
          attrs: { related: ['[[a]]', '[[b]]'], tag: '[[t]]' },
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a typed wikilink is a link ref with its type', testParse({
      uri: '/vault/note.md',
      text: 'a :type::[[x]] b\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'note',
          fragments: [],
          refs: [{ kind: 'link', target: 'x', type: 'type', position: 2, length: 12 }],
          attrs: {},
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a wikiembed with a header is an embed ref with its fragment', testParse({
      uri: '/vault/note.md',
      text: '![[other#sec]]\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'note',
          fragments: [],
          refs: [{ kind: 'embed', target: 'other', fragment: 'sec', position: 0, length: 14 }],
          attrs: {},
          id: undefined,
        },
        errors: [],
      },
    }));

  });

  describe('edge', () => {

    it('empty text is a Doc named after its uri', testParse({
      uri: '/vault/empty.md',
      text: '',
      expected: {
        data: {
          uri: '/vault/empty.md',
          name: 'empty',
          title: 'empty',
          fragments: [],
          refs: [],
          attrs: {},
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a uri with no extension keeps its whole basename', testParse({
      uri: '/vault/readme',
      text: 'content',
      expected: {
        data: {
          uri: '/vault/readme',
          name: 'readme',
          title: 'readme',
          fragments: [],
          refs: [],
          attrs: {},
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a date-shaped title is its date-only text; the attr stays a Date', testParse({
      uri: '/vault/2026-08-10.md',
      text: ': title :: 2026-08-10\n'
          + '\n'
          + 'body\n',
      expected: {
        data: {
          uri: '/vault/2026-08-10.md',
          name: '2026-08-10',
          title: '2026-08-10',
          fragments: [],
          refs: [],
          attrs: { title: new Date('2026-08-10T00:00:00.000Z') },
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a datetime title is its date-only text; the attr stays a Date', testParse({
      uri: '/vault/note.md',
      text: ': title :: 2026-08-10T10:30:00Z\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: '2026-08-10',
          fragments: [],
          refs: [],
          attrs: { title: new Date('2026-08-10T10:30:00.000Z') },
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a number title is its text', testParse({
      uri: '/vault/note.md',
      text: ': title :: 42\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: '42',
          fragments: [],
          refs: [],
          attrs: { title: 42 },
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a blank title falls back to the name', testParse({
      uri: '/vault/note.md',
      text: ': title ::\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'note',
          fragments: [],
          refs: [],
          attrs: { title: null },
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a blank id is no id', testParse({
      uri: '/vault/note.md',
      text: ': id ::\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'note',
          fragments: [],
          refs: [],
          attrs: { id: null },
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a frontmatter wikilink is attr data, not a ref', testParse({
      uri: '/vault/note.md',
      text: '---\n'
          + 'author: "[[someone]]"\n'
          + '---\n'
          + '\n'
          + 'body [[plain]]\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'note',
          fragments: [],
          refs: [{ kind: 'link', target: 'plain', position: 36, length: 9 }],
          attrs: { author: '[[someone]]' },
          id: undefined,
        },
        errors: [],
      },
    }));

    it('a yaml comment in the frontmatter is not a header', testParse({
      uri: '/vault/note.md',
      text: '---\n'
          + '# a comment\n'
          + 'title: Yaml Title\n'
          + '---\n'
          + '\n'
          + 'body\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'Yaml Title',
          fragments: [],
          refs: [],
          attrs: { title: 'Yaml Title' },
          id: undefined,
        },
        errors: [],
      },
    }));

    it('crlf yaml frontmatter is not a header; the body gives headers and refs', testParse({
      uri: '/vault/note.md',
      text: '---\r\n'
          + 'title: Yaml Title\r\n'
          + '---\r\n'
          + '\r\n'
          + '# Heading\r\n'
          + '[[other]]\r\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'Yaml Title',
          fragments: ['Heading'],
          refs: [{ kind: 'link', target: 'other', position: 42, length: 9 }],
          attrs: { title: 'Yaml Title' },
          id: undefined,
        },
        errors: [],
      },
    }));

  });

  describe('error', () => {

    it('a malformed yaml plane is one error, and the Doc parses with that plane empty', testParse({
      uri: '/vault/broken.md',
      text: '---\n'
          + 'key: [unclosed\n'
          + '\n'
          + '---\n'
          + 'body [[x]]',
      expected: {
        data: {
          uri: '/vault/broken.md',
          name: 'broken',
          title: 'broken',
          fragments: [],
          refs: [{ kind: 'link', target: 'x', position: 29, length: 5 }],
          attrs: {},
          id: undefined,
        },
        errors: [{
          uri: '/vault/broken.md',
          rule: myco.mkdn.PARSE_RULE.ATTR_YAML,
          message: 'unexpected end of the stream within a flow collection (2:1)\n'
                 + '\n'
                 + ' 1 | key: [unclosed\n'
                 + ' 2 | \n'
                 + '-----^',
        }],
      },
    }));

    it('a malformed yaml plane leaves the caml plane its attrs', testParse({
      uri: '/vault/broken.md',
      text: '---\n'
             + 'key: [unclosed\n'
             + '\n'
             + '---\n'
             + ': title :: Kept\n'
             + '\n'
             + 'body [[x]]\n',
      expected: {
        data: {
          uri: '/vault/broken.md',
          name: 'broken',
          title: 'Kept',
          fragments: [],
          refs: [{ kind: 'link', target: 'x', position: 46, length: 5 }],
          attrs: { title: 'Kept' },
          id: undefined,
        },
        errors: [{
          uri: '/vault/broken.md',
          rule: myco.mkdn.PARSE_RULE.ATTR_YAML,
          message: 'unexpected end of the stream within a flow collection (2:1)\n'
                 + '\n'
                 + ' 1 | key: [unclosed\n'
                 + ' 2 | \n'
                 + '-----^',
        }],
      },
    }));

    // an opening `---` on line 1 that no line closes is note text, not a frontmatter block
    const UNCLOSED_FENCE: string = 'line 1 opens a yaml block with "---" that never closes,'
                                 + ' so the note reads it as text';

    it('an unclosed opening fence is body: its refs count', testParse({
      uri: '/vault/note.md',
      text: '---\n'
          + 'title: Yaml Title\n'
          + '\n'
          + '[[other]]\n',
      expected: {
        data: {
          uri: '/vault/note.md',
          name: 'note',
          title: 'note',
          fragments: [],
          refs: [{ kind: 'link', target: 'other', position: 23, length: 9 }],
          attrs: {},
          id: undefined,
        },
        errors: [{
          uri: '/vault/note.md',
          rule: myco.mkdn.PARSE_RULE.ATTR_YAML,
          message: UNCLOSED_FENCE,
        }],
      },
    }));

    it(
      'an unclosed opening fence is body: a header below it is a fragment, and its yaml-shaped line is no attr',
      testParse({
        uri: '/vault/note.md',
        text: '---\n'
            + 'title: Yaml Title\n'
            + '\n'
            + '# Heading\n'
            + '[[other]]\n',
        expected: {
          data: {
            uri: '/vault/note.md',
            name: 'note',
            title: 'note',
            fragments: ['Heading'],
            refs: [{ kind: 'link', target: 'other', position: 33, length: 9 }],
            attrs: {},
            id: undefined,
          },
          errors: [{
            uri: '/vault/note.md',
            rule: myco.mkdn.PARSE_RULE.ATTR_YAML,
            message: UNCLOSED_FENCE,
          }],
        },
      }),
    );

    it(
      'an unclosed opening fence is one yaml error naming line 1, and the Doc still parses its caml attrs',
      testParse({
        uri: '/vault/note.md',
        text: '---\n'
            + 'title: Yaml Title\n'
            + ': id :: abc\n'
            + '\n'
            + '[[other]]\n',
        expected: {
          data: {
            uri: '/vault/note.md',
            name: 'note',
            title: 'note',
            fragments: [],
            refs: [{ kind: 'link', target: 'other', position: 35, length: 9 }],
            attrs: { id: 'abc' },
            id: 'abc',
          },
          errors: [{
            uri: '/vault/note.md',
            rule: myco.mkdn.PARSE_RULE.ATTR_YAML,
            message: UNCLOSED_FENCE,
          }],
        },
      }),
    );

    // caml reads any text without an error, so a stubbed load stands in for a caml plane that fails
    it('a malformed caml plane is one error with the caml rule', () => {
      const loadAttrs = (): almanac.AttrLoadPayload => ({
        data: {},
        content: 'body [[x]]\n',
        caml: {},
        yaml: {},
        errors: [{ engine: 'caml', message: 'the caml broke' }],
      });
      withExport(almanac, 'loadAttrs', loadAttrs, testParse({
        uri: '/vault/broken.md',
        text: 'body [[x]]\n',
        expected: {
          data: {
            uri: '/vault/broken.md',
            name: 'broken',
            title: 'broken',
            fragments: [],
            refs: [{ kind: 'link', target: 'x', position: 5, length: 5 }],
            attrs: {},
            id: undefined,
          },
          errors: [{
            uri: '/vault/broken.md',
            rule: myco.mkdn.PARSE_RULE.ATTR_CAML,
            message: 'the caml broke',
          }],
        },
      }));
    });

    it(
      'a failed ref scan throws, naming the doc, with the scan error as its cause',
      testScanThrows({
        run: () => myco.mkdn.parse('/vault/note.md', 'body [[x]]\n'),
        message: 'wikirefs scan failed for note: the scan broke',
      }),
    );

  });

});

describe('contract: a text map parses to a Doc map keyed by uri', () => {

  const testParseAll = (cse: ParseAllCase) => (): void => {
    assert.deepStrictEqual(myco.mkdn.parseAll(cse.texts), cse.expected);
  };

  describe('happy path', () => {

    it('each text is its own Doc', testParseAll({
      texts: {
        '/v/a.md': ': id :: a1\n'
                 + '[[b]]',
        '/v/b.md': '# B',
      },
      expected: {
        data: {
          '/v/a.md': {
            uri: '/v/a.md',
            name: 'a',
            title: 'a',
            fragments: [],
            refs: [{ kind: 'link', target: 'b', position: 11, length: 5 }],
            attrs: { id: 'a1' },
            id: 'a1',
          },
          '/v/b.md': {
            uri: '/v/b.md',
            name: 'b',
            title: 'b',
            fragments: ['B'],
            refs: [],
            attrs: {},
            id: undefined,
          },
        },
        errors: [],
      },
    }));

  });

  describe('edge', () => {

    it('an empty map is an empty map with no errors', testParseAll({
      texts: {},
      expected: { data: {}, errors: [] },
    }));

  });

  describe('error', () => {

    it('a text with a malformed attr plane keeps its Doc, and its error names it', testParseAll({
      texts: {
        '/v/a.md': '[[b]]',
        '/v/broken.md': '---\n'
                      + 'key: [unclosed\n'
                      + '\n'
                      + '---\n',
      },
      expected: {
        data: {
          '/v/a.md': {
            uri: '/v/a.md',
            name: 'a',
            title: 'a',
            fragments: [],
            refs: [{ kind: 'link', target: 'b', position: 0, length: 5 }],
            attrs: {},
            id: undefined,
          },
          '/v/broken.md': {
            uri: '/v/broken.md',
            name: 'broken',
            title: 'broken',
            fragments: [],
            refs: [],
            attrs: {},
            id: undefined,
          },
        },
        errors: [{
          uri: '/v/broken.md',
          rule: myco.mkdn.PARSE_RULE.ATTR_YAML,
          message: 'unexpected end of the stream within a flow collection (2:1)\n'
                 + '\n'
                 + ' 1 | key: [unclosed\n'
                 + ' 2 | \n'
                 + '-----^',
        }],
      },
    }));

    it('each malformed text gives its own error, in the order of the texts', testParseAll({
      texts: {
        '/v/z.md': '---\n'
                 + 'z: [\n'
                 + '---\n',
        '/v/a.md': '---\n'
                 + 'a: [\n'
                 + '---\n',
      },
      expected: {
        data: {
          '/v/z.md': {
            uri: '/v/z.md',
            name: 'z',
            title: 'z',
            fragments: [],
            refs: [],
            attrs: {},
            id: undefined,
          },
          '/v/a.md': {
            uri: '/v/a.md',
            name: 'a',
            title: 'a',
            fragments: [],
            refs: [],
            attrs: {},
            id: undefined,
          },
        },
        errors: [
          {
            uri: '/v/z.md',
            rule: myco.mkdn.PARSE_RULE.ATTR_YAML,
            message: 'unexpected end of the stream within a flow collection (2:1)\n'
                   + '\n'
                   + ' 1 | z: [\n'
                   + ' 2 | \n'
                   + '-----^',
          },
          {
            uri: '/v/a.md',
            rule: myco.mkdn.PARSE_RULE.ATTR_YAML,
            message: 'unexpected end of the stream within a flow collection (2:1)\n'
                   + '\n'
                   + ' 1 | a: [\n'
                   + ' 2 | \n'
                   + '-----^',
          },
        ],
      },
    }));

    it('a failed ref scan in any text throws, naming its doc', testScanThrows({
      run: () => myco.mkdn.parseAll({ '/v/a.md': '[[b]]' }),
      message: 'wikirefs scan failed for a: the scan broke',
    }));

  });

});
