/**
 * the markdown writer: doc changes and file text in → each file's new path or text out. No fs,
 * no side effects
 */
import assert from 'node:assert/strict';

import type * as kernel from '@wikibonsai/kernel-contract';

import * as myco from '../../../src';

/** a mkdn.write call and what it must write */
interface WriteCase {
  changes: kernel.DocChange[];
  texts: Record<string, string>;
  expected: myco.mkdn.WriteResult;
}

const testWrite = (c: WriteCase) => (): void => {
  assert.deepStrictEqual(myco.mkdn.write(c.changes, c.texts), c.expected);
};

describe('mkdn.write: retarget_refs', () => {

  it('rewrites typed links and fragment links to the old name', testWrite({
    changes: [
      { op: 'retarget_refs', uri: '/vault/b.md', oldTarget: 'old-note', newTarget: 'new-note' },
    ],
    texts: { '/vault/b.md': 'typed :ref::[[old-note]] and header [[old-note#sec]]' },
    expected: {
      moved: {},
      created: {},
      edited: { '/vault/b.md': 'typed :ref::[[new-note]] and header [[new-note#sec]]' },
      deleted: [],
    },
  }));

  it('omits a doc whose text holds no ref to the old name', testWrite({
    changes: [
      { op: 'retarget_refs', uri: '/vault/a.md', oldTarget: 'old-note', newTarget: 'new-note' },
    ],
    texts: { '/vault/a.md': 'links to [[other]] only' },
    expected: { moved: {}, created: {}, edited: {}, deleted: [] },
  }));

});

describe('mkdn.write: a renamed doc', () => {

  const TEXTS: Record<string, string> = {
    '/vault/old-note.md': ': title :: Old Note\n'
                        + 'see [[old-note]]',
    '/vault/other.md': 'see [[old-note]]',
  };

  it('the renamed doc\'s new text keys by its uri, beside its new path', testWrite({
    changes: [
      { op: 'rename_doc', uri: '/vault/old-note.md', oldName: 'old-note', newName: 'new-note' },
      { op: 'retarget_refs', uri: '/vault/other.md', oldTarget: 'old-note', newTarget: 'new-note' },
      {
        op: 'retarget_refs',
        uri: '/vault/old-note.md',
        oldTarget: 'old-note',
        newTarget: 'new-note',
      },
    ],
    texts: TEXTS,
    expected: {
      moved: { '/vault/old-note.md': '/vault/new-note.md' },
      created: {},
      edited: {
        '/vault/other.md': 'see [[new-note]]',
        '/vault/old-note.md': ': title :: Old Note\n'
                            + 'see [[new-note]]',
      },
      deleted: [],
    },
  }));

  it('a retarget and a title set compose into one text (one doc, both changes)', testWrite({
    changes: [
      { op: 'rename_doc', uri: '/vault/old-note.md', oldName: 'old-note', newName: 'new-note' },
      {
        op: 'retarget_refs',
        uri: '/vault/old-note.md',
        oldTarget: 'old-note',
        newTarget: 'new-note',
      },
      { op: 'set_attr', uri: '/vault/old-note.md', key: 'title', value: 'New Note' },
    ],
    texts: TEXTS,
    expected: {
      moved: { '/vault/old-note.md': '/vault/new-note.md' },
      created: {},
      edited: {
        '/vault/old-note.md': ': title :: New Note\n'
                            + 'see [[new-note]]',
      },
      deleted: [],
    },
  }));

  it('a renamed doc whose text does not change has no edit', testWrite({
    changes: [
      { op: 'rename_doc', uri: '/vault/old-note.md', oldName: 'old-note', newName: 'new-note' },
      {
        op: 'retarget_refs',
        uri: '/vault/old-note.md',
        oldTarget: 'old-note',
        newTarget: 'new-note',
      },
    ],
    texts: { '/vault/old-note.md': 'self-free' },
    expected: {
      moved: { '/vault/old-note.md': '/vault/new-note.md' },
      created: {},
      edited: {},
      deleted: [],
    },
  }));

});

describe('mkdn.write: retarget_fragments and rename_fragment', () => {

  // the note's own `old sec` heading renamed
  const RENAME_SEC: kernel.RenameFragment = {
    op: 'rename_fragment',
    uri: '/vault/note.md',
    oldFragment: 'old sec',
    newFragment: 'new sec',
  };

  it('retargets the fragment in refs to each target it names', testWrite({
    changes: [
      {
        op: 'retarget_fragments',
        uri: '/vault/a.md',
        target: 'note',
        oldFragment: 'old sec',
        newFragment: 'new sec',
      },
      {
        op: 'retarget_fragments',
        uri: '/vault/a.md',
        target: 'other',
        oldFragment: 'old sec',
        newFragment: 'new sec',
      },
    ],
    texts: { '/vault/a.md': 'see [[note#old sec]] and [[other#old sec]]' },
    expected: {
      moved: {},
      created: {},
      edited: { '/vault/a.md': 'see [[note#new sec]] and [[other#new sec]]' },
      deleted: [],
    },
  }));

  it('a rename rewrites the owning doc\'s heading LINE, not just the refs', testWrite({
    changes: [RENAME_SEC],
    texts: {
      '/vault/note.md': '# note\n'
                      + '\n'
                      + '## old sec\n'
                      + '\n'
                      + 'body',
    },
    expected: {
      moved: {},
      created: {},
      edited: {
        '/vault/note.md': '# note\n'
                        + '\n'
                        + '## new sec\n'
                        + '\n'
                        + 'body',
      },
      deleted: [],
    },
  }));

  it('a rename rewrites a setext heading line too', testWrite({
    changes: [RENAME_SEC],
    texts: {
      '/vault/note.md': 'old sec\n'
                      + '=======\n'
                      + '\n'
                      + 'body',
    },
    expected: {
      moved: {},
      created: {},
      edited: {
        '/vault/note.md': 'new sec\n'
                        + '=======\n'
                        + '\n'
                        + 'body',
      },
      deleted: [],
    },
  }));

  it('a rename preserves ATX markers / closing hashes when rewriting the line', testWrite({
    changes: [RENAME_SEC],
    texts: { '/vault/note.md': '### old sec ###\n' },
    expected: {
      moved: {},
      created: {},
      edited: { '/vault/note.md': '### new sec ###\n' },
      deleted: [],
    },
  }));

  it('a rename leaves a same-named heading inside a code fence alone', testWrite({
    changes: [RENAME_SEC],
    texts: {
      '/vault/note.md': '## old sec\n'
                      + '\n'
                      + '```\n'
                      + '## old sec\n'
                      + '```\n',
    },
    expected: {
      moved: {},
      created: {},
      edited: {
        '/vault/note.md': '## new sec\n'
                        + '\n'
                        + '```\n'
                        + '## old sec\n'
                        + '```\n',
      },
      deleted: [],
    },
  }));

  it('a retarget alone rewrites refs but never touches heading LINES', testWrite({
    changes: [
      {
        op: 'retarget_fragments',
        uri: '/vault/note.md',
        target: 'note',
        oldFragment: 'old sec',
        newFragment: 'new sec',
      },
    ],
    texts: {
      '/vault/note.md': '## old sec\n'
                      + '\n'
                      + 'see [[note#old sec]]',
    },
    expected: {
      moved: {},
      created: {},
      edited: {
        '/vault/note.md': '## old sec\n'
                        + '\n'
                        + 'see [[note#new sec]]',
      },
      deleted: [],
    },
  }));

});

describe('mkdn.write: rename_attr', () => {

  it('renames CAML keys and YAML frontmatter keys', testWrite({
    changes: [
      { op: 'rename_attr', uri: '/vault/a.md', oldKey: 'author', newKey: 'writer' },
      { op: 'rename_attr', uri: '/vault/b.md', oldKey: 'author', newKey: 'writer' },
    ],
    texts: {
      '/vault/a.md': ': author :: [[bob]]\n'
                   + '\n'
                   + 'Text.',
      '/vault/b.md': '---\n'
                   + 'author: Alice\n'
                   + '---\n'
                   + '\n'
                   + ': author :: [[alice]]',
    },
    expected: {
      moved: {},
      created: {},
      edited: {
        '/vault/a.md': ': writer :: [[bob]]\n'
                     + '\n'
                     + 'Text.',
        '/vault/b.md': '---\n'
                     + 'writer: Alice\n'
                     + '---\n'
                     + '\n'
                     + ': writer :: [[alice]]',
      },
      deleted: [],
    },
  }));

  it('leaves body text and partial key matches alone', testWrite({
    changes: [{ op: 'rename_attr', uri: '/vault/a.md', oldKey: 'author', newKey: 'writer' }],
    texts: {
      '/vault/a.md': ': author-bio :: text\n'
                   + '\n'
                   + 'The author wrote this.',
    },
    expected: { moved: {}, created: {}, edited: {}, deleted: [] },
  }));

});

describe('mkdn.write: retype_refs', () => {

  const TEXTS: Record<string, string> = {
    '/v/attr.md': ': genre :: [[b]]\n',
    '/v/link.md': 'a :genre::[[x]] link\n',
    '/v/plain.md': 'genre prose only\n',
  };

  it('an attr kind and a link kind rewrite their forms; prose survives', testWrite({
    changes: [
      { op: 'retype_refs', uri: '/v/attr.md', kind: 'attr', oldType: 'genre', newType: 'topic' },
      { op: 'retype_refs', uri: '/v/link.md', kind: 'link', oldType: 'genre', newType: 'topic' },
      { op: 'retype_refs', uri: '/v/plain.md', kind: 'link', oldType: 'genre', newType: 'topic' },
    ],
    texts: TEXTS,
    expected: {
      moved: {},
      created: {},
      edited: {
        '/v/attr.md': ': topic :: [[b]]\n',
        '/v/link.md': 'a :topic::[[x]] link\n',
      },
      deleted: [],
    },
  }));

  it('a link kind leaves the wikiattr form alone', testWrite({
    changes: [
      { op: 'retype_refs', uri: '/v/attr.md', kind: 'link', oldType: 'genre', newType: 'topic' },
    ],
    texts: TEXTS,
    expected: { moved: {}, created: {}, edited: {}, deleted: [] },
  }));

});
