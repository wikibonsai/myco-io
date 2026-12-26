import assert from 'node:assert/strict';

import * as almanac from '@wikibonsai/almanac-types';
import type * as kernel from '@wikibonsai/kernel-contract';

import * as myco from '../../../src';

/** a mkdn.write call and the whole result it answers */
interface WriteCase {
  changes: kernel.DocChange[];
  texts: Record<string, string>;
  opts?: myco.mkdn.WriteOpts;
  expected: myco.mkdn.WriteResult;
}

/**
 * an add_child that lands a doc's first bullet, the outline its text holds below attrs that
 * read as before, and the whole text
 */
interface FirstBulletCase {
  change: kernel.AddChild;
  text: string;
  outline: string;
  expected: string;
}

/** each result map's uris, in the order mkdn.write answers them */
interface WrittenOrder {
  moved: string[];
  created: string[];
  edited: string[];
  deleted: string[];
}

/** a mkdn.write call and the order its result holds each map's uris in */
interface OrderCase {
  changes: kernel.DocChange[];
  texts: Record<string, string>;
  expected: WrittenOrder;
}

/**
 * a mkdn.write call that must throw, the exact message it throws, and the message of the error
 * it keeps as its cause, if any
 */
interface ThrowCase {
  changes: kernel.DocChange[];
  texts: Record<string, string>;
  opts?: myco.mkdn.WriteOpts;
  message: string;
  cause?: string;
}

/** a mkdn.write call whose texts map must read the same after it */
interface KeepsTextsCase {
  changes: kernel.DocChange[];
  texts: Record<string, string>;
}

/**
 * an attr rename onto a key its doc already holds, the text it writes, and the attrs each
 * engine reads back from that text
 */
interface RenameReadsCase {
  change: kernel.RenameAttr;
  text: string;
  expected: string;
  caml: Record<string, unknown>;
  yaml: Record<string, unknown>;
}

const testWrite = (c: WriteCase) => (): void => {
  assert.deepStrictEqual(myco.mkdn.write(c.changes, c.texts, c.opts), c.expected);
};

const testOrder = (c: OrderCase) => (): void => {
  const written: myco.mkdn.WriteResult = myco.mkdn.write(c.changes, c.texts);
  assert.deepStrictEqual({
    moved: Object.keys(written.moved),
    created: Object.keys(written.created),
    edited: Object.keys(written.edited),
    deleted: written.deleted,
  }, c.expected);
};

const testThrows = (c: ThrowCase) => (): void => {
  assert.throws(() => myco.mkdn.write(c.changes, c.texts, c.opts), (e: unknown): boolean => {
    assert.ok(e instanceof Error);
    assert.strictEqual(e.message, c.message);
    const cause: string | undefined = (e.cause instanceof Error) ? e.cause.message : undefined;
    assert.strictEqual(cause, c.cause);
    return true;
  });
};

const testKeepsTexts = (c: KeepsTextsCase) => (): void => {
  const before: Record<string, string> = { ...c.texts };
  myco.mkdn.write(c.changes, c.texts);
  assert.deepStrictEqual(c.texts, before);
};

const testRenameReads = (c: RenameReadsCase) => (): void => {
  const written: myco.mkdn.WriteResult = myco.mkdn.write([c.change], { [c.change.uri]: c.text });
  const edited: string = written.edited[c.change.uri];
  assert.strictEqual(edited, c.expected);
  const loaded: almanac.AttrLoadPayload = almanac.loadAttrs(edited);
  assert.deepStrictEqual(loaded.errors, []);
  assert.deepStrictEqual(loaded.caml, c.caml);
  assert.deepStrictEqual(loaded.yaml, c.yaml);
};

/** trug's default outline format: two spaces a level, a dash bullet */
const TRUG_OUTLINE: myco.mkdn.WriteOpts = { outline: { indent: '  ', bullet: '- ' } };

const testFirstBullet = (c: FirstBulletCase) => (): void => {
  const written: myco.mkdn.WriteResult = myco.mkdn.write(
    [c.change],
    { [c.change.uri]: c.text },
    TRUG_OUTLINE,
  );
  const edited: string = written.edited[c.change.uri];
  assert.deepStrictEqual(almanac.loadAttrs(edited).data, almanac.loadAttrs(c.text).data);
  assert.strictEqual(almanac.splitAttrs(edited).body, c.outline);
  assert.strictEqual(edited, c.expected);
};

describe('contract: markdown writes each moved, created, edited and deleted doc', () => {

  const TEXTS: Record<string, string> = {
    '/vault/old.md': ': title :: old\n'
                   + 'see [[old]] and [[peer]]\n',
    '/vault/peer.md': ': title :: peer\n'
                    + 'see [[old]]\n',
    '/vault/other.md': 'see [[old]] and [[peer]]\n',
  };

  describe('happy path', () => {

    it('one rename: its new path, and its new text keyed by its uri beside the others', testWrite({
      changes: [
        { op: 'rename_doc', uri: '/vault/old.md', oldName: 'old', newName: 'new' },
        { op: 'retarget_refs', uri: '/vault/old.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'retarget_refs', uri: '/vault/peer.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'retarget_refs', uri: '/vault/other.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'set_attr', uri: '/vault/old.md', key: 'title', value: 'new' },
      ],
      texts: TEXTS,
      expected: {
        moved: { '/vault/old.md': '/vault/new.md' },
        created: {},
        edited: {
          '/vault/old.md': ': title :: new\n'
                         + 'see [[new]] and [[peer]]\n',
          '/vault/peer.md': ': title :: peer\n'
                          + 'see [[new]]\n',
          '/vault/other.md': 'see [[new]] and [[peer]]\n',
        },
        deleted: [],
      },
    }));

    it('a batch: each renamed doc\'s new path, and each edited doc\'s text', testWrite({
      changes: [
        { op: 'rename_doc', uri: '/vault/old.md', oldName: 'old', newName: 'new' },
        { op: 'rename_doc', uri: '/vault/peer.md', oldName: 'peer', newName: 'pal' },
        { op: 'retarget_refs', uri: '/vault/other.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'retarget_refs', uri: '/vault/other.md', oldTarget: 'peer', newTarget: 'pal' },
        { op: 'retarget_refs', uri: '/vault/peer.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'retarget_refs', uri: '/vault/old.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'retarget_refs', uri: '/vault/old.md', oldTarget: 'peer', newTarget: 'pal' },
      ],
      texts: TEXTS,
      expected: {
        moved: {
          '/vault/old.md': '/vault/new.md',
          '/vault/peer.md': '/vault/pal.md',
        },
        created: {},
        edited: {
          '/vault/other.md': 'see [[new]] and [[pal]]\n',
          '/vault/peer.md': ': title :: peer\n'
                          + 'see [[new]]\n',
          '/vault/old.md': ': title :: old\n'
                         + 'see [[new]] and [[pal]]\n',
        },
        deleted: [],
      },
    }));

    it('every change kind lands in its own field, whatever order the changes arrive in', testWrite({
      changes: [
        { op: 'delete_doc', uri: '/vault/gone.md' },
        { op: 'retarget_refs', uri: '/vault/other.md', oldTarget: 'old', newTarget: 'new' },
        {
          op: 'create_doc',
          uri: '/vault/fresh.md',
          name: 'fresh',
          doctype: 'doc',
          attrs: { title: 'fresh' },
        },
        { op: 'rename_doc', uri: '/vault/old.md', oldName: 'old', newName: 'new' },
      ],
      texts: { '/vault/other.md': 'see [[old]]\n' },
      expected: {
        moved: { '/vault/old.md': '/vault/new.md' },
        created: {
          '/vault/fresh.md': ': title :: fresh\n'
                           + '\n',
        },
        edited: { '/vault/other.md': 'see [[new]]\n' },
        deleted: ['/vault/gone.md'],
      },
    }));

  });

  describe('edge', () => {

    it('a renamed doc\'s new text keys by its uri, not its new path', testWrite({
      changes: [
        { op: 'rename_doc', uri: '/vault/old.md', oldName: 'old', newName: 'new' },
        { op: 'retarget_refs', uri: '/vault/old.md', oldTarget: 'old', newTarget: 'new' },
      ],
      texts: { '/vault/old.md': 'see [[old]]\n' },
      expected: {
        moved: { '/vault/old.md': '/vault/new.md' },
        created: {},
        edited: { '/vault/old.md': 'see [[new]]\n' },
        deleted: [],
      },
    }));

    it('a doc the texts do not hold still renames', testWrite({
      changes: [
        { op: 'rename_doc', uri: '/vault/old.md', oldName: 'old', newName: 'new' },
        { op: 'retarget_refs', uri: '/vault/other.md', oldTarget: 'old', newTarget: 'new' },
      ],
      texts: { '/vault/other.md': 'see [[old]]\n' },
      expected: {
        moved: { '/vault/old.md': '/vault/new.md' },
        created: {},
        edited: { '/vault/other.md': 'see [[new]]\n' },
        deleted: [],
      },
    }));

    it('a rename lands in the uri\'s folder with the uri\'s extension', testWrite({
      changes: [
        { op: 'rename_doc', uri: '/vault/sub/i.old.md', oldName: 'i.old', newName: 'i.New' },
      ],
      texts: {},
      expected: {
        moved: { '/vault/sub/i.old.md': '/vault/sub/i.New.md' },
        created: {},
        edited: {},
        deleted: [],
      },
    }));

    it('edits keep the order each doc first appears', testOrder({
      changes: [
        { op: 'retarget_refs', uri: '/vault/b.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'retarget_refs', uri: '/vault/a.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'retarget_refs', uri: '/vault/b.md', oldTarget: 'peer', newTarget: 'pal' },
      ],
      texts: {
        '/vault/a.md': 'see [[old]]\n',
        '/vault/b.md': 'see [[old]] and [[peer]]\n',
      },
      expected: {
        moved: [],
        created: [],
        edited: ['/vault/b.md', '/vault/a.md'],
        deleted: [],
      },
    }));

    it('moves, creates and deletes keep the order their changes arrive in', testOrder({
      changes: [
        { op: 'delete_doc', uri: '/vault/z-gone.md' },
        { op: 'rename_doc', uri: '/vault/z.md', oldName: 'z', newName: 'zz' },
        { op: 'create_doc', uri: '/vault/z-new.md', name: 'z-new', doctype: 'doc', attrs: {} },
        { op: 'delete_doc', uri: '/vault/a-gone.md' },
        { op: 'rename_doc', uri: '/vault/a.md', oldName: 'a', newName: 'aa' },
        { op: 'create_doc', uri: '/vault/a-new.md', name: 'a-new', doctype: 'doc', attrs: {} },
      ],
      texts: {},
      expected: {
        moved: ['/vault/z.md', '/vault/a.md'],
        created: ['/vault/z-new.md', '/vault/a-new.md'],
        edited: [],
        deleted: ['/vault/z-gone.md', '/vault/a-gone.md'],
      },
    }));

    it('a change that leaves the text as it was writes no edit', testWrite({
      changes: [
        { op: 'rename_doc', uri: '/vault/old.md', oldName: 'old', newName: 'new' },
        { op: 'retarget_refs', uri: '/vault/old.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'retarget_refs', uri: '/vault/other.md', oldTarget: 'old', newTarget: 'new' },
      ],
      texts: {
        '/vault/old.md': 'no link here\n',
        '/vault/other.md': '`[[old]]`\n',
      },
      expected: {
        moved: { '/vault/old.md': '/vault/new.md' },
        created: {},
        edited: {},
        deleted: [],
      },
    }));

    it('a delete names its doc whether or not the texts hold it', testWrite({
      changes: [
        { op: 'delete_doc', uri: '/vault/read.md' },
        { op: 'delete_doc', uri: '/vault/unread.md' },
      ],
      texts: { '/vault/read.md': 'bye\n' },
      expected: {
        moved: {},
        created: {},
        edited: {},
        deleted: ['/vault/read.md', '/vault/unread.md'],
      },
    }));

    it('no changes write nothing', testWrite({
      changes: [],
      texts: TEXTS,
      expected: { moved: {}, created: {}, edited: {}, deleted: [] },
    }));

    it('a rename of a uri with no extension adds none', testWrite({
      changes: [{ op: 'rename_doc', uri: '/vault/readme', oldName: 'readme', newName: 'about' }],
      texts: {},
      expected: {
        moved: { '/vault/readme': '/vault/about' },
        created: {},
        edited: {},
        deleted: [],
      },
    }));

    it('a rename keeps a dot in its folder out of the extension', testWrite({
      changes: [
        { op: 'rename_doc', uri: '/vault/v1.2/readme', oldName: 'readme', newName: 'about' },
      ],
      texts: {},
      expected: {
        moved: { '/vault/v1.2/readme': '/vault/v1.2/about' },
        created: {},
        edited: {},
        deleted: [],
      },
    }));

    it('the texts map it reads is left as it was', testKeepsTexts({
      changes: [
        { op: 'retarget_refs', uri: '/vault/other.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'set_attr', uri: '/vault/old.md', key: 'title', value: 'new' },
      ],
      texts: { ...TEXTS },
    }));

  });

  describe('error', () => {

    it('a text change on a uri the texts do not hold throws', testThrows({
      changes: [
        { op: 'retarget_refs', uri: '/vault/unread.md', oldTarget: 'old', newTarget: 'new' },
      ],
      texts: {},
      message: 'mkdn.write: no text for "/vault/unread.md" to apply retarget_refs',
    }));

    it('a text change on a uri named like an object member throws', testThrows({
      changes: [
        { op: 'retarget_refs', uri: 'toString', oldTarget: 'old', newTarget: 'new' },
      ],
      texts: {},
      message: 'mkdn.write: no text for "toString" to apply retarget_refs',
    }));

  });

});

describe('contract: markdown writes each change into its doc\'s text', () => {

  describe('happy path', () => {

    it('a retarget rewrites every link form to the old name', testWrite({
      changes: [
        { op: 'retarget_refs', uri: '/vault/a.md', oldTarget: 'old', newTarget: 'new' },
        { op: 'retarget_refs', uri: '/vault/b.md', oldTarget: 'old', newTarget: 'new' },
      ],
      texts: {
        '/vault/a.md': 'see [[old]], [[old|label]], [[old#sec]]\n',
        '/vault/b.md': ': ref :: [[old]]\n'
                     + 'an embed ![[old]] and a typed :ref::[[old]]\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/a.md': 'see [[new]], [[new|label]], [[new#sec]]\n',
          '/vault/b.md': ': ref :: [[new]]\n'
                       + 'an embed ![[new]] and a typed :ref::[[new]]\n',
        },
        deleted: [],
      },
    }));

    it('a fragment retarget rewrites refs to its target only', testWrite({
      changes: [
        {
          op: 'retarget_fragments',
          uri: '/vault/a.md',
          target: 'note',
          oldFragment: 'old sec',
          newFragment: 'new sec',
        },
      ],
      texts: { '/vault/a.md': 'see [[note#old sec]] and [[other#old sec]]\n' },
      expected: {
        moved: {},
        created: {},
        edited: { '/vault/a.md': 'see [[note#new sec]] and [[other#old sec]]\n' },
        deleted: [],
      },
    }));

    it('a fragment rename rewrites the doc\'s own heading line', testWrite({
      changes: [
        {
          op: 'retarget_fragments',
          uri: '/vault/note.md',
          target: 'note',
          oldFragment: 'old sec',
          newFragment: 'new sec',
        },
        {
          op: 'rename_fragment',
          uri: '/vault/note.md',
          oldFragment: 'old sec',
          newFragment: 'new sec',
        },
      ],
      texts: {
        '/vault/note.md': '# note\n'
                        + '\n'
                        + '## old sec\n'
                        + '\n'
                        + 'see [[note#old sec]]\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/note.md': '# note\n'
                          + '\n'
                          + '## new sec\n'
                          + '\n'
                          + 'see [[note#new sec]]\n',
        },
        deleted: [],
      },
    }));

    it('an attr retype rewrites wikiattr types, and a link retype typed links only', testWrite({
      changes: [
        { op: 'retype_refs', uri: '/vault/a.md', kind: 'attr', oldType: 'genre', newType: 'topic' },
        { op: 'retype_refs', uri: '/vault/b.md', kind: 'link', oldType: 'genre', newType: 'topic' },
      ],
      texts: {
        '/vault/a.md': ': genre :: [[a]]\n'
                     + 'a :genre::[[x]] link\n',
        '/vault/b.md': ': genre :: [[a]]\n'
                     + 'a :genre::[[x]] link\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/a.md': ': topic :: [[a]]\n'
                       + 'a :genre::[[x]] link\n',
          '/vault/b.md': ': genre :: [[a]]\n'
                       + 'a :topic::[[x]] link\n',
        },
        deleted: [],
      },
    }));

    it('an attr rename renames caml and yaml keys', testWrite({
      changes: [
        { op: 'rename_attr', uri: '/vault/attr.md', oldKey: 'genre', newKey: 'topic' },
        { op: 'rename_attr', uri: '/vault/yaml.md', oldKey: 'genre', newKey: 'topic' },
      ],
      texts: {
        '/vault/attr.md': ': genre :: [[a]]\n',
        '/vault/yaml.md': '---\n'
                        + 'genre: scifi\n'
                        + '---\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/attr.md': ': topic :: [[a]]\n',
          '/vault/yaml.md': '---\n'
                          + 'topic: scifi\n'
                          + '---\n',
        },
        deleted: [],
      },
    }));

    it('a set rewrites a caml title, and a yaml one, no engine named', testWrite({
      changes: [
        { op: 'set_attr', uri: '/vault/caml.md', key: 'title', value: 'New Name' },
        { op: 'set_attr', uri: '/vault/yaml.md', key: 'title', value: 'New Name' },
      ],
      texts: {
        '/vault/caml.md': ': title :: Old Name\n'
                        + ': id :: abc123\n'
                        + '\n'
                        + 'body',
        '/vault/yaml.md': '---\n'
                        + 'title: Old Name\n'
                        + 'id: abc\n'
                        + '---\n'
                        + '\n'
                        + 'body',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/caml.md': ': title :: New Name\n'
                          + ': id :: abc123\n'
                          + '\n'
                          + 'body',
          '/vault/yaml.md': '---\n'
                          + 'title: New Name\n'
                          + 'id: abc\n'
                          + '---\n'
                          + '\n'
                          + 'body',
        },
        deleted: [],
      },
    }));

  });

  describe('edge', () => {

    it('links inside code spans and fences stay as they are', testWrite({
      changes: [{ op: 'retarget_refs', uri: '/vault/a.md', oldTarget: 'old', newTarget: 'new' }],
      texts: {
        '/vault/a.md': '`[[old]]`\n'
                     + '```\n'
                     + '[[old]]\n'
                     + '```\n'
                     + '[[old]]\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/a.md': '`[[old]]`\n'
                       + '```\n'
                       + '[[old]]\n'
                       + '```\n'
                       + '[[new]]\n',
        },
        deleted: [],
      },
    }));

    it('a retype and an attr rename reach a wikiattr whose value is a list', testWrite({
      changes: [
        {
          op: 'retype_refs',
          uri: '/vault/ref.md',
          kind: 'attr',
          oldType: 'genre',
          newType: 'topic',
        },
        { op: 'rename_attr', uri: '/vault/key.md', oldKey: 'genre', newKey: 'topic' },
      ],
      texts: {
        '/vault/ref.md': ': genre ::\n'
                       + '  - [[a]]\n'
                       + '  - [[b]]\n',
        '/vault/key.md': ': genre ::\n'
                       + '  - [[a]]\n'
                       + '  - [[b]]\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/ref.md': ': topic ::\n'
                         + '  - [[a]]\n'
                         + '  - [[b]]\n',
          '/vault/key.md': ': topic ::\n'
                         + '  - [[a]]\n'
                         + '  - [[b]]\n',
        },
        deleted: [],
      },
    }));

    it('a set fills a declared blank attr, caml and yaml', testWrite({
      changes: [
        { op: 'set_attr', uri: '/vault/caml.md', key: 'title', value: 'New Name' },
        { op: 'set_attr', uri: '/vault/yaml.md', key: 'title', value: 'New Name' },
      ],
      texts: {
        '/vault/caml.md': ': title ::\n'
                        + '\n'
                        + 'body\n',
        '/vault/yaml.md': '---\n'
                        + 'title:\n'
                        + '---\n'
                        + 'body\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/caml.md': ': title :: New Name\n'
                          + '\n'
                          + 'body\n',
          '/vault/yaml.md': '---\n'
                          + 'title: New Name\n'
                          + '---\n'
                          + 'body\n',
        },
        deleted: [],
      },
    }));

    it('a set to the value the text already holds writes no edit', testWrite({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'title', value: 'New Name' }],
      texts: { '/vault/a.md': ': title :: New Name\n' },
      expected: { moved: {}, created: {}, edited: {}, deleted: [] },
    }));

    it('a set on an attr declared in caml and in yaml writes both', testWrite({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'title', value: 'New' }],
      texts: {
        '/vault/a.md': '---\n'
                     + 'title: Yaml\n'
                     + '---\n'
                     + ': title :: Caml\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/a.md': '---\n'
                       + 'title: New\n'
                       + '---\n'
                       + ': title :: New\n',
        },
        deleted: [],
      },
    }));

    it('a retarget leaves a ref to the name in another case', testWrite({
      changes: [{ op: 'retarget_refs', uri: '/vault/a.md', oldTarget: 'old', newTarget: 'new' }],
      texts: { '/vault/a.md': '[[Old]] [[old]]\n' },
      expected: {
        moved: {},
        created: {},
        edited: { '/vault/a.md': '[[Old]] [[new]]\n' },
        deleted: [],
      },
    }));

    it('a fragment rename of a heading the doc lacks writes no edit', testWrite({
      changes: [
        { op: 'rename_fragment', uri: '/vault/a.md', oldFragment: 'gone', newFragment: 'new' },
      ],
      texts: { '/vault/a.md': '# kept\n' },
      expected: { moved: {}, created: {}, edited: {}, deleted: [] },
    }));

    it('an attr rename of a key the doc lacks writes no edit', testWrite({
      changes: [{ op: 'rename_attr', uri: '/vault/a.md', oldKey: 'gone', newKey: 'new' }],
      texts: { '/vault/a.md': ': title :: kept\n' },
      expected: { moved: {}, created: {}, edited: {}, deleted: [] },
    }));

    it('an attr rename of a key the doc lacks onto one it holds writes no edit', testWrite({
      changes: [{ op: 'rename_attr', uri: '/vault/a.md', oldKey: 'gone', newKey: 'title' }],
      texts: { '/vault/a.md': ': title :: kept\n' },
      expected: { moved: {}, created: {}, edited: {}, deleted: [] },
    }));

    it('an attr rename onto its own key writes no edit', testWrite({
      changes: [{ op: 'rename_attr', uri: '/vault/a.md', oldKey: 'genre', newKey: 'genre' }],
      texts: { '/vault/a.md': ': genre :: scifi\n' },
      expected: { moved: {}, created: {}, edited: {}, deleted: [] },
    }));

    it(
      'an attr rename onto a key the doc lacks renames it beside the doc\'s other keys',
      testWrite({
        changes: [
          { op: 'rename_attr', uri: '/vault/caml.md', oldKey: 'genre', newKey: 'topic' },
          { op: 'rename_attr', uri: '/vault/yaml.md', oldKey: 'genre', newKey: 'topic' },
        ],
        texts: {
          '/vault/caml.md': ': genre :: scifi\n'
                          + ': title :: Dune\n',
          '/vault/yaml.md': '---\n'
                          + 'genre: scifi\n'
                          + 'title: Dune\n'
                          + '---\n',
        },
        expected: {
          moved: {},
          created: {},
          edited: {
            '/vault/caml.md': ': topic :: scifi\n'
                            + ': title :: Dune\n',
            '/vault/yaml.md': '---\n'
                            + 'topic: scifi\n'
                            + 'title: Dune\n'
                            + '---\n',
          },
          deleted: [],
        },
      }),
    );

    it(
      'an attr rename onto a caml key the doc already holds keeps both values under the new key',
      testRenameReads({
        change: { op: 'rename_attr', uri: '/vault/a.md', oldKey: 'genre', newKey: 'topic' },
        text: ': genre :: scifi\n'
            + ': topic :: space\n',
        expected: ': topic :: scifi\n'
                + ': topic :: space\n',
        caml: { topic: ['scifi', 'space'] },
        yaml: {},
      }),
    );

    it(
      'an attr rename of a caml list onto a key the doc already holds reads back as one list',
      testRenameReads({
        change: { op: 'rename_attr', uri: '/vault/a.md', oldKey: 'genre', newKey: 'topic' },
        text: ': genre ::\n'
            + '  - a\n'
            + '  - b\n'
            + ': topic :: space\n',
        expected: ': topic ::\n'
                + '  - a\n'
                + '  - b\n'
                + ': topic :: space\n',
        caml: { topic: ['a', 'b', 'space'] },
        yaml: {},
      }),
    );

    it(
      'an attr rename onto a key the doc holds in its other attr engine keeps each engine\'s value',
      testRenameReads({
        change: { op: 'rename_attr', uri: '/vault/a.md', oldKey: 'genre', newKey: 'topic' },
        text: '---\n'
            + 'topic: space\n'
            + '---\n'
            + ': genre :: scifi\n',
        expected: '---\n'
                + 'topic: space\n'
                + '---\n'
                + ': topic :: scifi\n',
        caml: { topic: 'scifi' },
        yaml: { topic: 'space' },
      }),
    );

    it(
      'an attr rename onto a yaml key the doc already holds lists both values under the new key',
      testRenameReads({
        change: { op: 'rename_attr', uri: '/vault/a.md', oldKey: 'genre', newKey: 'topic' },
        text: '---\n'
            + 'genre: scifi\n'
            + 'topic: space\n'
            + '---\n',
        expected: '---\n'
                + 'topic:\n'
                + '  - scifi\n'
                + '  - space\n'
                + '---\n',
        caml: {},
        yaml: { topic: ['scifi', 'space'] },
      }),
    );

    it(
      'an attr rename onto a yaml list the doc already holds joins the list in document order',
      testRenameReads({
        change: { op: 'rename_attr', uri: '/vault/a.md', oldKey: 'genre', newKey: 'topic' },
        text: '---\n'
            + 'genre: scifi\n'
            + 'topic:\n'
            + '  - space\n'
            + '---\n',
        expected: '---\n'
                + 'topic:\n'
                + '  - scifi\n'
                + '  - space\n'
                + '---\n',
        caml: {},
        yaml: { topic: ['scifi', 'space'] },
      }),
    );

    it('a set on a yaml block scalar replaces its whole value', testWrite({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'title', value: 'New' }],
      texts: {
        '/vault/a.md': '---\n'
                     + 'title: |\n'
                     + '  line one\n'
                     + '  line two\n'
                     + 'id: abc\n'
                     + '---\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/a.md': '---\n'
                       + 'title: New\n'
                       + 'id: abc\n'
                       + '---\n',
        },
        deleted: [],
      },
    }));

    it('a set on a yaml key leaves a nested key of the same name alone', testWrite({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'title', value: 'New' }],
      texts: {
        '/vault/a.md': '---\n'
                     + 'meta:\n'
                     + '  title: Nested\n'
                     + 'title: Top\n'
                     + '---\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/a.md': '---\n'
                       + 'meta:\n'
                       + '  title: Nested\n'
                       + 'title: New\n'
                       + '---\n',
        },
        deleted: [],
      },
    }));

    it('an attr rename leaves a nested yaml key of the same name alone', testWrite({
      changes: [{ op: 'rename_attr', uri: '/vault/a.md', oldKey: 'title', newKey: 'name' }],
      texts: {
        '/vault/a.md': '---\n'
                     + 'title: Top\n'
                     + 'meta:\n'
                     + '  title: Nested\n'
                     + '---\n',
      },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/a.md': '---\n'
                       + 'name: Top\n'
                       + 'meta:\n'
                       + '  title: Nested\n'
                       + '---\n',
        },
        deleted: [],
      },
    }));

  });

  describe('error', () => {

    it('a set whose value is not text throws', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'count', value: 3 }],
      texts: { '/vault/a.md': ': count :: 2\n' },
      message: 'mkdn.write: set_attr "count" on "/vault/a.md" holds no text value',
    }));

    it('a set whose value is a list throws', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'tags', value: ['x'] }],
      texts: { '/vault/a.md': ': tags :: y\n' },
      message: 'mkdn.write: set_attr "tags" on "/vault/a.md" holds no text value',
    }));

    it('a set on a key nested in a yaml map, not at the top, throws', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'title', value: 'New' }],
      texts: {
        '/vault/a.md': '---\n'
                     + 'meta:\n'
                     + '  title: Old\n'
                     + '---\n',
      },
      message: 'mkdn.write: set_attr "title" on "/vault/a.md" names an undeclared attr',
    }));

    it('a set on an attr the text does not declare throws', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'title', value: 'New Name' }],
      texts: {
        '/vault/a.md': ': id :: abc123\n'
                     + '\n'
                     + 'no title\n',
      },
      message: 'mkdn.write: set_attr "title" on "/vault/a.md" names an undeclared attr',
    }));

    it('a set on a text with no attrs throws', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'title', value: 'New Name' }],
      texts: { '/vault/a.md': 'no attrs\n' },
      message: 'mkdn.write: set_attr "title" on "/vault/a.md" names an undeclared attr',
    }));

    it('a set on an undeclared key named like an object member throws', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'constructor', value: 'New Name' }],
      texts: { '/vault/a.md': ': title :: Old Name\n' },
      message: 'mkdn.write: set_attr "constructor" on "/vault/a.md" names an undeclared attr',
    }));

    it('a set on a text whose yaml does not read throws with the read error', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'title', value: 'New Name' }],
      texts: {
        '/vault/a.md': '---\n'
                     + 'title: [a\n'
                     + '---\n',
      },
      message: 'mkdn.write: set_attr "title" on "/vault/a.md" names an undeclared attr'
             + '; yaml attrs do not read: '
             + 'unexpected end of the stream within a flow collection (2:1)\n'
             + '\n'
             + ' 1 | title: [a\n'
             + ' 2 | \n'
             + '-----^',
    }));

    it('a set on a caml list attr throws, naming its doc', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'tags', value: 'x' }],
      texts: {
        '/vault/a.md': ': tags ::\n'
                     + '  - a\n'
                     + '  - b\n',
      },
      message: 'mkdn.write: set_attr "tags" on "/vault/a.md"'
             + ' names an attr that holds a list or map',
    }));

    it('a set on a yaml list attr throws', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'tags', value: 'x' }],
      texts: {
        '/vault/a.md': '---\n'
                     + 'tags:\n'
                     + '  - a\n'
                     + '  - b\n'
                     + '---\n',
      },
      message: 'mkdn.write: set_attr "tags" on "/vault/a.md"'
             + ' names an attr that holds a list or map',
    }));

    it('a set on a yaml list attr whose items sit at its key\'s indent throws', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'tags', value: 'x' }],
      texts: {
        '/vault/a.md': '---\n'
                     + 'tags:\n'
                     + '- a\n'
                     + '- b\n'
                     + '---\n',
      },
      message: 'mkdn.write: set_attr "tags" on "/vault/a.md"'
             + ' names an attr that holds a list or map',
    }));

    it('a set on a yaml map attr throws', testThrows({
      changes: [{ op: 'set_attr', uri: '/vault/a.md', key: 'meta', value: 'x' }],
      texts: {
        '/vault/a.md': '---\n'
                     + 'meta:\n'
                     + '  a: one\n'
                     + '---\n',
      },
      message: 'mkdn.write: set_attr "meta" on "/vault/a.md"'
             + ' names an attr that holds a list or map',
    }));

    it(
      'an attr rename onto a yaml key the doc already holds as a mapping throws, naming the shape',
      testThrows({
        changes: [{ op: 'rename_attr', uri: '/vault/a.md', oldKey: 'genre', newKey: 'topic' }],
        texts: {
          '/vault/a.md': '---\n'
                       + 'genre: scifi\n'
                       + 'topic:\n'
                       + '  a: one\n'
                       + '---\n',
        },
        message: 'mkdn.write: rename_attr "genre" to "topic" on "/vault/a.md":'
               + ' mergeKey: yaml "topic" holds a mapping, not a scalar or a list of scalars',
        cause: 'mergeKey: yaml "topic" holds a mapping, not a scalar or a list of scalars',
      }),
    );

  });

});

describe('contract: markdown writes each outline change below its doc\'s attrs', () => {

  // an index doc: a caml title above a three level outline
  const ROOT: Record<string, string> = {
    '/vault/i.root.md': ': title :: Root\n'
                      + '\n'
                      + '- [[a]]\n'
                      + '  - [[b]]\n'
                      + '    - [[c]]\n'
                      + '- [[d]]\n',
  };

  describe('happy path', () => {

    it('an add_child lands a fresh bullet as its target\'s first child', testWrite({
      changes: [
        { op: 'add_child', uri: '/vault/i.root.md', child: 'e', target: 'a', at: 'first_child' },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '  - [[e]]\n'
                            + '  - [[b]]\n'
                            + '    - [[c]]\n'
                            + '- [[d]]\n',
        },
        deleted: [],
      },
    }));

    it('an add_child lands a fresh bullet as its target\'s last child', testWrite({
      changes: [
        { op: 'add_child', uri: '/vault/i.root.md', child: 'e', target: 'a', at: 'last_child' },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '  - [[b]]\n'
                            + '    - [[c]]\n'
                            + '  - [[e]]\n'
                            + '- [[d]]\n',
        },
        deleted: [],
      },
    }));

    it('an add_child lands a fresh bullet as its target\'s sibling before it', testWrite({
      changes: [
        { op: 'add_child', uri: '/vault/i.root.md', child: 'e', target: 'd', at: 'before_sibling' },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '  - [[b]]\n'
                            + '    - [[c]]\n'
                            + '- [[e]]\n'
                            + '- [[d]]\n',
        },
        deleted: [],
      },
    }));

    it('an add_child lands a fresh bullet as its target\'s sibling after it', testWrite({
      changes: [
        { op: 'add_child', uri: '/vault/i.root.md', child: 'e', target: 'c', at: 'after_sibling' },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '  - [[b]]\n'
                            + '    - [[c]]\n'
                            + '    - [[e]]\n'
                            + '- [[d]]\n',
        },
        deleted: [],
      },
    }));

    it('an add_child whose target names the doc itself lands at the top level', testWrite({
      changes: [
        {
          op: 'add_child',
          uri: '/vault/i.root.md',
          child: 'e',
          target: 'i.root',
          at: 'last_child',
        },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '  - [[b]]\n'
                            + '    - [[c]]\n'
                            + '- [[d]]\n'
                            + '- [[e]]\n',
        },
        deleted: [],
      },
    }));

    it('an add_child carrying a subtree lands it whole, reindented for its place', testWrite({
      changes: [
        {
          op: 'add_child',
          uri: '/vault/i.root.md',
          child: 'x',
          target: 'd',
          at: 'first_child',
          subtree: '    - [[x]]\n'
                 + '      - [[y]]',
        },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '  - [[b]]\n'
                            + '    - [[c]]\n'
                            + '- [[d]]\n'
                            + '  - [[x]]\n'
                            + '    - [[y]]\n',
        },
        deleted: [],
      },
    }));

    it('a remove_child takes a child\'s bullet out with its whole subtree', testWrite({
      changes: [{ op: 'remove_child', uri: '/vault/i.root.md', child: 'b', single: false }],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '- [[d]]\n',
        },
        deleted: [],
      },
    }));

    it('a single remove_child takes the bullet alone, its children up a level', testWrite({
      changes: [{ op: 'remove_child', uri: '/vault/i.root.md', child: 'b', single: true }],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '  - [[c]]\n'
                            + '- [[d]]\n',
        },
        deleted: [],
      },
    }));

    it('caml attrs and yaml frontmatter above the outline stay byte for byte', testWrite({
      changes: [
        {
          op: 'add_child',
          uri: '/vault/i.caml.md',
          child: 'e',
          target: 'i.caml',
          at: 'first_child',
        },
        {
          op: 'add_child',
          uri: '/vault/i.yaml.md',
          child: 'e',
          target: 'i.yaml',
          at: 'first_child',
        },
      ],
      texts: {
        '/vault/i.caml.md': ': title :: Caml\n'
                          + ': id    :: abc123\n'
                          + '\n'
                          + '- [[a]]\n',
        '/vault/i.yaml.md': '---\n'
                          + 'title: Yaml\n'
                          + 'id: abc123\n'
                          + '---\n'
                          + '\n'
                          + '- [[a]]\n',
      },
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.caml.md': ': title :: Caml\n'
                            + ': id    :: abc123\n'
                            + '\n'
                            + '- [[e]]\n'
                            + '- [[a]]\n',
          '/vault/i.yaml.md': '---\n'
                            + 'title: Yaml\n'
                            + 'id: abc123\n'
                            + '---\n'
                            + '\n'
                            + '- [[e]]\n'
                            + '- [[a]]\n',
        },
        deleted: [],
      },
    }));

    it('a caml list attr\'s items stay put above the outline an add_child edits', testWrite({
      changes: [
        {
          op: 'add_child',
          uri: '/vault/i.list.md',
          child: 'e',
          target: 'i.list',
          at: 'first_child',
        },
      ],
      texts: {
        '/vault/i.list.md': ': title :: List\n'
                          + ': tags ::\n'
                          + '  - one\n'
                          + '  - two\n'
                          + '\n'
                          + '- [[a]]\n'
                          + '- [[b]]\n',
      },
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.list.md': ': title :: List\n'
                            + ': tags ::\n'
                            + '  - one\n'
                            + '  - two\n'
                            + '\n'
                            + '- [[e]]\n'
                            + '- [[a]]\n'
                            + '- [[b]]\n',
        },
        deleted: [],
      },
    }));

    it('an attrs-only doc gains its first bullet on its own line', testWrite({
      changes: [
        {
          op: 'add_child',
          uri: '/vault/i.root.md',
          child: 'e',
          target: 'i.root',
          at: 'first_child',
        },
      ],
      texts: { '/vault/i.root.md': ': title :: Root' },
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[e]]\n',
        },
        deleted: [],
      },
    }));

    it('a remove_child then an add_child in one doc compose in order, a move', testWrite({
      changes: [
        { op: 'remove_child', uri: '/vault/i.root.md', child: 'b', single: false },
        {
          op: 'add_child',
          uri: '/vault/i.root.md',
          child: 'b',
          target: 'd',
          at: 'first_child',
          subtree: '  - [[b]]\n'
                 + '    - [[c]]',
        },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '- [[d]]\n'
                            + '  - [[b]]\n'
                            + '    - [[c]]\n',
        },
        deleted: [],
      },
    }));

    it('an outline format sets a fresh bullet\'s indent and marker', testWrite({
      changes: [
        { op: 'add_child', uri: '/vault/i.root.md', child: 'e', target: 'a', at: 'first_child' },
      ],
      texts: {
        '/vault/i.root.md': '* [[a]]\n'
                          + '\t* [[b]]\n',
      },
      opts: { outline: { indent: '\t', bullet: '* ' } },
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': '* [[a]]\n'
                            + '\t* [[e]]\n'
                            + '\t* [[b]]\n',
        },
        deleted: [],
      },
    }));

  });

  describe('edge', () => {

    it('a write with no outline change needs no outline format', testWrite({
      changes: [
        { op: 'retarget_refs', uri: '/vault/i.root.md', oldTarget: 'b', newTarget: 'bee' },
      ],
      texts: ROOT,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': ': title :: Root\n'
                            + '\n'
                            + '- [[a]]\n'
                            + '  - [[bee]]\n'
                            + '    - [[c]]\n'
                            + '- [[d]]\n',
        },
        deleted: [],
      },
    }));

    it('a remove_child and an add_child that put a bullet back write no edit', testWrite({
      changes: [
        { op: 'remove_child', uri: '/vault/i.root.md', child: 'd', single: false },
        {
          op: 'add_child',
          uri: '/vault/i.root.md',
          child: 'd',
          target: 'a',
          at: 'after_sibling',
          subtree: '- [[d]]',
        },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      expected: { moved: {}, created: {}, edited: {}, deleted: [] },
    }));

    it('a first bullet below an empty last attr leaves that attr empty', testFirstBullet({
      change: {
        op: 'add_child',
        uri: '/vault/i.books.md',
        child: 'e',
        target: 'i.books',
        at: 'first_child',
      },
      text: ': title :: Books\n'
          + ': tags ::',
      outline: '- [[e]]\n',
      expected: ': title :: Books\n'
              + ': tags ::\n'
              + '\n'
              + '- [[e]]\n',
    }));

    it('an empty list attr ending its line stays empty above a first bullet', testFirstBullet({
      change: {
        op: 'add_child',
        uri: '/vault/i.books.md',
        child: 'e',
        target: 'i.books',
        at: 'first_child',
      },
      text: ': title :: Books\n'
          + ': tags ::\n',
      outline: '- [[e]]\n',
      expected: ': title :: Books\n'
              + ': tags ::\n'
              + '\n'
              + '- [[e]]\n',
    }));

    it('a first bullet below a list attr\'s items stays out of that list', testFirstBullet({
      change: {
        op: 'add_child',
        uri: '/vault/i.books.md',
        child: 'e',
        target: 'i.books',
        at: 'first_child',
      },
      text: ': title :: Books\n'
          + ': tags ::\n'
          + '  - one\n'
          + '  - two\n',
      outline: '- [[e]]\n',
      expected: ': title :: Books\n'
              + ': tags ::\n'
              + '  - one\n'
              + '  - two\n'
              + '\n'
              + '- [[e]]\n',
    }));

    it('attrs that end on a blank line gain no second one above a first bullet', testFirstBullet({
      change: {
        op: 'add_child',
        uri: '/vault/i.root.md',
        child: 'e',
        target: 'i.root',
        at: 'first_child',
      },
      text: ': title :: Root\n'
          + '\n',
      outline: '- [[e]]\n',
      expected: ': title :: Root\n'
              + '\n'
              + '- [[e]]\n',
    }));

    it('a whitespace-only line below the attrs counts as their blank line', testFirstBullet({
      change: {
        op: 'add_child',
        uri: '/vault/i.root.md',
        child: 'e',
        target: 'i.root',
        at: 'first_child',
      },
      text: ': title :: Root\n'
          + '  \n',
      outline: '- [[e]]\n',
      expected: ': title :: Root\n'
              + '  \n'
              + '- [[e]]\n',
    }));

    it('yaml attrs gain a blank line above a first bullet', testFirstBullet({
      change: {
        op: 'add_child',
        uri: '/vault/i.yaml.md',
        child: 'e',
        target: 'i.yaml',
        at: 'first_child',
      },
      text: '---\n'
          + 'title: Yaml\n'
          + '---\n',
      outline: '- [[e]]\n',
      expected: '---\n'
              + 'title: Yaml\n'
              + '---\n'
              + '\n'
              + '- [[e]]\n',
    }));

    it('a doc with no attrs gains its first bullet on its first line', testFirstBullet({
      change: {
        op: 'add_child',
        uri: '/vault/i.root.md',
        child: 'e',
        target: 'i.root',
        at: 'first_child',
      },
      text: '',
      outline: '- [[e]]\n',
      expected: '- [[e]]\n',
    }));

    it('an add_child keeps a crlf outline\'s line endings', testWrite({
      changes: [
        { op: 'add_child', uri: '/vault/i.root.md', child: 'e', target: 'a', at: 'first_child' },
      ],
      texts: {
        '/vault/i.root.md': '- [[a]]\r\n'
                          + '- [[d]]\r\n',
      },
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: {
          '/vault/i.root.md': '- [[a]]\r\n'
                            + '  - [[e]]\r\n'
                            + '- [[d]]\r\n',
        },
        deleted: [],
      },
    }));

    it('a remove_child keeps a crlf outline\'s line endings', testWrite({
      changes: [{ op: 'remove_child', uri: '/vault/i.root.md', child: 'a', single: false }],
      texts: {
        '/vault/i.root.md': '- [[a]]\r\n'
                          + '- [[d]]\r\n',
      },
      opts: TRUG_OUTLINE,
      expected: {
        moved: {},
        created: {},
        edited: { '/vault/i.root.md': '- [[d]]\r\n' },
        deleted: [],
      },
    }));

    it(
      'an add_child lands under the outline\'s bullet, not one inside a code fence',
      testWrite({
        changes: [
          { op: 'add_child', uri: '/vault/i.root.md', child: 'e', target: 'a', at: 'first_child' },
        ],
        texts: {
          '/vault/i.root.md': '```\n'
                            + '- [[a]]\n'
                            + '```\n'
                            + '- [[a]]\n',
        },
        opts: TRUG_OUTLINE,
        expected: {
          moved: {},
          created: {},
          edited: {
            '/vault/i.root.md': '```\n'
                              + '- [[a]]\n'
                              + '```\n'
                              + '- [[a]]\n'
                              + '  - [[e]]\n',
          },
          deleted: [],
        },
      }),
    );

    it(
      'a remove_child takes the outline\'s bullet out, not one inside a code fence',
      testWrite({
        changes: [{ op: 'remove_child', uri: '/vault/i.root.md', child: 'a', single: false }],
        texts: {
          '/vault/i.root.md': '```\n'
                            + '- [[a]]\n'
                            + '```\n'
                            + '- [[a]]\n'
                            + '- [[b]]\n',
        },
        opts: TRUG_OUTLINE,
        expected: {
          moved: {},
          created: {},
          edited: {
            '/vault/i.root.md': '```\n'
                              + '- [[a]]\n'
                              + '```\n'
                              + '- [[b]]\n',
          },
          deleted: [],
        },
      }),
    );

  });

  describe('error', () => {

    it('an add_child whose target has no bullet throws', testThrows({
      changes: [
        { op: 'add_child', uri: '/vault/i.root.md', child: 'e', target: 'zzz', at: 'first_child' },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      message: 'mkdn.write: add_child "e" on "/vault/i.root.md"'
             + ' names a target "zzz" with no bullet',
    }));

    it('a remove_child whose child has no bullet throws', testThrows({
      changes: [{ op: 'remove_child', uri: '/vault/i.root.md', child: 'zzz', single: false }],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      message: 'mkdn.write: remove_child "zzz" on "/vault/i.root.md" names a child with no bullet',
    }));

    it('a remove_child naming a caml list attr\'s item throws: attrs are not outline', testThrows({
      changes: [{ op: 'remove_child', uri: '/vault/i.list.md', child: 'x', single: false }],
      texts: {
        '/vault/i.list.md': ': related ::\n'
                          + '- [[x]]\n'
                          + '\n'
                          + '- [[a]]\n',
      },
      opts: TRUG_OUTLINE,
      message: 'mkdn.write: remove_child "x" on "/vault/i.list.md" names a child with no bullet',
    }));

    it('an add_child on a uri the texts do not hold throws', testThrows({
      changes: [
        { op: 'add_child', uri: '/vault/unread.md', child: 'e', target: 'a', at: 'first_child' },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      message: 'mkdn.write: no text for "/vault/unread.md" to apply add_child',
    }));

    it('a remove_child on a uri the texts do not hold throws', testThrows({
      changes: [{ op: 'remove_child', uri: '/vault/unread.md', child: 'b', single: false }],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      message: 'mkdn.write: no text for "/vault/unread.md" to apply remove_child',
    }));

    it('an add_child whose subtree does not open on its bullet throws, naming its doc', testThrows({
      changes: [
        {
          op: 'add_child',
          uri: '/vault/i.root.md',
          child: 'e',
          target: 'a',
          at: 'first_child',
          subtree: '- [[x]]',
        },
      ],
      texts: ROOT,
      opts: TRUG_OUTLINE,
      message: 'mkdn.write: add_child "e" on "/vault/i.root.md":'
             + ' knowtree.addChildText(): the subtree does not open on the [[e]] bullet',
      cause: 'knowtree.addChildText(): the subtree does not open on the [[e]] bullet',
    }));

    it('an add_child with no outline format throws', testThrows({
      changes: [
        { op: 'add_child', uri: '/vault/i.root.md', child: 'e', target: 'a', at: 'first_child' },
      ],
      texts: ROOT,
      message: 'mkdn.write: add_child "e" on "/vault/i.root.md" needs an outline format'
             + ' in opts.outline',
    }));

    it('a remove_child with no outline format throws', testThrows({
      changes: [{ op: 'remove_child', uri: '/vault/i.root.md', child: 'd', single: false }],
      texts: ROOT,
      message: 'mkdn.write: remove_child "d" on "/vault/i.root.md" needs an outline format'
             + ' in opts.outline',
    }));

  });

});

describe('contract: markdown writes a new doc as its attr block, a blank line, its body', () => {

  // a new doc with a title, a blank id and a body
  const DEEP_WORK: kernel.CreateDoc = {
    op: 'create_doc',
    uri: '/vault/deep-work.md',
    name: 'deep-work',
    doctype: 'doc',
    attrs: { title: 'Deep Work', id: '' },
    body: 'more\n',
  };

  describe('happy path', () => {

    it('caml attrs in the pretty format when none is given', testWrite({
      changes: [DEEP_WORK],
      texts: {},
      expected: {
        moved: {},
        created: {
          '/vault/deep-work.md': ': title :: Deep Work\n'
                               + ': id    ::\n'
                               + '\n'
                               + 'more\n',
        },
        edited: {},
        deleted: [],
      },
    }));

    it('a yaml engine writes the attrs as frontmatter', testWrite({
      changes: [DEEP_WORK],
      texts: {},
      opts: { engine: 'yaml' },
      expected: {
        moved: {},
        created: {
          '/vault/deep-work.md': '---\n'
                               + 'title: Deep Work\n'
                               + 'id:\n'
                               + '---\n'
                               + '\n'
                               + 'more\n',
        },
        edited: {},
        deleted: [],
      },
    }));

    it('a caml format shapes the attr lines', testWrite({
      changes: [DEEP_WORK],
      texts: {},
      opts: { camlFormat: { format: 'none', prefix: false } },
      expected: {
        moved: {},
        created: {
          '/vault/deep-work.md': 'title::Deep Work\n'
                               + 'id::\n'
                               + '\n'
                               + 'more\n',
        },
        edited: {},
        deleted: [],
      },
    }));

    it('a yaml attrEngine writes the doc\'s attrs as frontmatter over a caml engine', testWrite({
      changes: [{ ...DEEP_WORK, attrEngine: 'yaml' }],
      texts: {},
      opts: { engine: 'caml' },
      expected: {
        moved: {},
        created: {
          '/vault/deep-work.md': '---\n'
                               + 'title: Deep Work\n'
                               + 'id:\n'
                               + '---\n'
                               + '\n'
                               + 'more\n',
        },
        edited: {},
        deleted: [],
      },
    }));

    it('a caml attrEngine writes the doc\'s attrs in caml format over a yaml engine', testWrite({
      changes: [{ ...DEEP_WORK, attrEngine: 'caml' }],
      texts: {},
      opts: { engine: 'yaml', camlFormat: { format: 'none', prefix: false } },
      expected: {
        moved: {},
        created: {
          '/vault/deep-work.md': 'title::Deep Work\n'
                               + 'id::\n'
                               + '\n'
                               + 'more\n',
        },
        edited: {},
        deleted: [],
      },
    }));

  });

  describe('edge', () => {

    it('a doc with no attrs is its body alone', testWrite({
      changes: [{ ...DEEP_WORK, attrs: {} }],
      texts: {},
      expected: {
        moved: {},
        created: { '/vault/deep-work.md': 'more\n' },
        edited: {},
        deleted: [],
      },
    }));

    it('a doc with no body ends after the blank line', testWrite({
      changes: [
        {
          op: 'create_doc',
          uri: '/vault/deep-work.md',
          name: 'deep-work',
          doctype: 'doc',
          attrs: { tags: ['a', 'b'] },
        },
      ],
      texts: {},
      expected: {
        moved: {},
        created: {
          '/vault/deep-work.md': ': tags ::\n'
                               + '          - a\n'
                               + '          - b\n'
                               + '\n',
        },
        edited: {},
        deleted: [],
      },
    }));

    it('a doc with neither attrs nor body is empty text', testWrite({
      changes: [{ ...DEEP_WORK, attrs: {}, body: undefined }],
      texts: {},
      expected: {
        moved: {},
        created: { '/vault/deep-work.md': '' },
        edited: {},
        deleted: [],
      },
    }));

    it('an empty list attr is written blank', testWrite({
      changes: [{ ...DEEP_WORK, attrs: { tags: [] } }],
      texts: {},
      expected: {
        moved: {},
        created: {
          '/vault/deep-work.md': ': tags ::\n'
                               + '\n'
                               + 'more\n',
        },
        edited: {},
        deleted: [],
      },
    }));

  });

  describe('error', () => {

    it('an attr value that is not text throws', testThrows({
      changes: [{ ...DEEP_WORK, attrs: { title: 'Deep Work', count: 3 } }],
      texts: {},
      message: 'mkdn.write: create_doc "/vault/deep-work.md" attr "count" holds no text value',
    }));

    it('an attr list holding a value that is not text throws', testThrows({
      changes: [{ ...DEEP_WORK, attrs: { tags: ['x', 1] } }],
      texts: {},
      message: 'mkdn.write: create_doc "/vault/deep-work.md" attr "tags" holds no text value',
    }));

  });

});
