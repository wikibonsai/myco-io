# myco-io

[![A WikiBonsai Project](https://img.shields.io/badge/%F0%9F%8E%8B-A%20WikiBonsai%20Project-brightgreen)](https://github.com/wikibonsai/wikibonsai)
[![underhood: no magic](https://underhood-badge.netlify.app/badges/code-only.svg)](https://underhood-badge.netlify.app)
[![NPM package](https://img.shields.io/npm/v/@wikibonsai/myco-io)](https://npmjs.org/package/@wikibonsai/myco-io)

A lib to parse markdown text into structured `Doc` records: the useful semantic bits like [`[[wikirefs]]`](https://github.com/wikibonsai/wikirefs), headers, title, and a durable id. It's **string-in, data-out**: you bring each doc's text (read it however your host stores it), then myco-io turns each one into a plain `Doc`. No Svelte, no platform I/O. Attr parsing is [`almanac-types`](https://github.com/wikibonsai/almanac-types)' job, and consumers build a queryable index from the `Doc`s myco-io hands back. It writes the other way too: hand it kernel-contract `DocChange`s and the docs' text, and it answers each renamed doc's new path and each new or edited doc's text.

🍄 Trade nutrients between your markdown and your [🎋 WikiBonsai](https://github.com/wikibonsai/wikibonsai) knowledge layer.

## Install

```bash
$ npm install @wikibonsai/myco-io
```

## Use

Feed it each doc's text, get back `Doc` records. `mkdn.parse` does one doc; `mkdn.parseAll` does a whole uri → text map. Each returns `{ data, errors }`: the parsed `Doc`s, plus each attr plane that failed to read.

```js
import { mkdn, toMediaFile } from '@wikibonsai/myco-io';

const texts = { '/vault/note.md': '# Note\n\n[[link]]\n\n: tag :: value\n' };

// one text → one Doc
const { data: doc, errors } = mkdn.parse('/vault/note.md', texts['/vault/note.md']);
doc.name;      // 'note'
doc.refs;      // the scanned wikirefs (links, embeds, attrs)
doc.fragments; // the header texts, in document order
errors;        // [] here; a malformed caml or yaml plane adds { uri, rule, message }

// a whole map → uri → Doc, plus every text's errors
const { data: parsed } = mkdn.parseAll(texts);

// a media file has no text: its uri gives its record, or null when it is not media
toMediaFile('/vault/_media/logo.png'); // { uri, filename: 'logo.png', media: 'image' }
```

Feed it doc changes and the text of the docs they touch, get back what each doc becomes. The caller writes the results.

```js
import { mkdn } from '@wikibonsai/myco-io';

const changes = [
  { op: 'rename_doc', uri: '/vault/note.md', oldName: 'note', newName: 'memo' },
  { op: 'retarget_refs', uri: '/vault/other.md', oldTarget: 'note', newTarget: 'memo' },
];
const written = mkdn.write(changes, { '/vault/other.md': 'see [[note]]\n' });
written.moved;   // { '/vault/note.md': '/vault/memo.md' }
written.edited;  // { '/vault/other.md': 'see [[memo]]\n' }
written.created; // {}
written.deleted; // []
```

## Behavior

- **Attrs loaded once.** `mkdn.parse` loads the attrs a single time (via `almanac.loadAttrs`, caml-first resolution), then threads them into the title and id extractors so nothing re-parses. The configured engine does NOT influence reads: resolution is caml-first either way.
- **Malformed attr planes come back as data.** A CAML or YAML plane that fails to parse arrives from `almanac.loadAttrs` as errors-as-data; `mkdn.parse` returns each one on `errors` (uri, `PARSE_RULE.ATTR_CAML` or `PARSE_RULE.ATTR_YAML` rule, original message) beside the `Doc`, which parses with that plane empty.
- **A failed ref scan throws.** `mkdn.parse` rethrows a wikirefs scan failure with the doc's name added, so a scan failure never reads as a doc with no refs.
- **Body-only refs and headers.** Wikirefs and headers are read from the document body. Refs the scan picks up inside the yaml frontmatter region are dropped, and frontmatter lines never read as headers, so frontmatter contributes attrs, not refs or fragments (yaml has no wikilink notion).
- **Writes answer text, not file ops.** `mkdn.write` answers what each doc becomes: a renamed doc's new path, a new doc's text, an edited doc's new text keyed by its uri. Ordering those into file operations and applying them is the caller's job.
- **Outline edits leave the attrs alone.** For an `add_child` or `remove_child`, `mkdn.write` splits the doc's attrs (yaml frontmatter, caml attrs with each list attr's items, and the blank lines among them, via `almanac.splitAttrs`) off its text, edits the outline below them with [knowtree](https://github.com/wikibonsai/knowtree)'s `addChildText` or `removeChildText`, and rejoins the two. The attrs come back byte for byte. An edit that starts the outline of an attrs-only doc opens it one blank line below the attrs, so caml never reads the first bullet as an item of the last attr; attrs that already end on a blank line gain no second one, and a doc with no attrs gains none.
- **Pure and worker-safe.** No I/O, no shared state: a host can parse off the main thread. The caller reads and writes the text; myco-io only transforms it.
- **Snippets are pure line math.** `sliceRefSnippet` and `findRefPositions` window the text around a ref occurrence using offsets alone, with no syntax knowledge, so plain-text mentions and wikirefs are the same case.
- **Data-last signatures.** Functions that take a `content` string alongside other inputs take `content` last (`findRefPositions(name, content)`, `sliceRefSnippet(span, linesAbove, linesBelow, content)`), so they curry and pipe cleanly.

## System

```mermaid
%% wb:diagram system
%% wb:unbound consumers
%% wb:role blue = stateless compute
flowchart TB
    subgraph work[" "]
        parse["<b>parse</b><br/>a doc's text into a Doc, a media uri into its record<br/>owns: nothing<hr/><i>src/lib/mkdn/parse.ts, src/lib/media.ts</i>"]
        extract["<b>extract</b><br/>one Doc field each: title, id, fragments, refs<br/>owns: nothing<hr/><i>src/lib/mkdn/extract.ts</i>"]
        write["<b>write</b><br/>doc changes into each doc's new path or text<br/>owns: nothing<hr/><i>src/lib/mkdn/write.ts</i>"]
        snippet["<b>snippet</b><br/>the text window around a ref<br/>owns: nothing<hr/><i>src/lib/snippet.ts</i>"]
        extract -.-> parse
    end

    consumers["<b>consumers</b><br/>own the text"]

    parse -.->|"uri and markdown in, Docs, errors and media records out"| consumers
    write -.->|"doc changes and markdown in, new paths and markdown out"| consumers
    snippet -.->|"ref name or span and markdown in, ref offsets or a snippet out"| consumers

    style work stroke:#5a8fd6,stroke-width:2px,fill:none
    style consumers stroke-dasharray:6 4,fill:none
```

## API

### mkdn: parse

#### `mkdn.parse()`

```ts
mkdn.parse(uri: string, text: string): ParseResult
```

Parse a doc's markdown text into a structured `Doc`: name, title, fragments (its headers), refs (its wikirefs), resolved attrs, and durable id. Each wikiref becomes a kernel-contract `Ref`, one per target: a wikiattr is an `attr` ref, a wikilink a `link` ref, and a wikiembed an `embed` ref. A header in the wikiref becomes the ref's `fragment`. Loads the attrs once (`almanac.loadAttrs`, caml-first) and threads them into the attr-derived extractors. A malformed CAML or YAML plane does not throw: each read error comes back on `errors` with the uri, the plane's rule, and the original message, and the `Doc` still parses with that plane empty. An opening `---` on line 1 that no line closes is note text, not frontmatter: the `Doc` parses with the whole text as body, and one yaml error says so. Pure and worker-safe.

- `uri`: the doc's path-shaped address; the doc's name is its last segment without the extension.
- `text`: the raw markdown.
- returns: `{ data, errors }`. `data` is the parsed `Doc`; `errors` holds one `ParseError` per attr plane that failed to read, empty when both read clean.
- throws: an `Error` naming the doc and carrying the scan's original message (`wikirefs scan failed for note: ...`) when the wikirefs scan fails.

#### `mkdn.parseAll()`

```ts
mkdn.parseAll(texts: Record<string, string>): ParseAllResult
```

Parse every text in a uri → text map with `mkdn.parse`.

- `texts`: uri → raw markdown.
- returns: `{ data, errors }`. `data` is uri → `Doc`; `errors` gathers every text's `ParseError`s, each naming its uri.

#### `mkdn.PARSE_RULE`

```ts
const PARSE_RULE = {
  ATTR_CAML : 'attr-caml',
  ATTR_YAML : 'attr-yaml',
} as const;
```

The rules a `ParseError` names: which attr plane failed to read. Compare a `rule` against these keys, never the raw code.

### mkdn: write

#### `mkdn.write()`

```ts
mkdn.write(changes: DocChange[], texts: Record<string, string>, opts?: WriteOpts): WriteResult
```

Write kernel-contract `DocChange`s as the paths and texts they make. A `rename_doc` moves its doc to the uri's folder, the new name and the uri's extension. A `create_doc` becomes its attr block, a blank line, and its body. Its attrs are written in the change's `attrEngine` when it names one, else in the vault's engine, and caml attrs take the vault's caml format. A `delete_doc` names its uri. Every other change rewrites its doc's text: changes apply in change order, starting from the text `texts` holds, and a doc whose text ends as it started is left out. A `set_attr` fills a declared single value attr, blank or filled, and never adds one. A `rename_attr` renames a declared key; a doc that already holds the new key keeps both values under it: caml keeps both attr lines, read back as one list, and a yaml block folds them into one list in document order, since yaml reads no key twice. An `add_child` lands a child's bullet against its target in the doc's outline, and a `remove_child` takes one out; a target naming the doc itself lands the child at the outline's top level. Pure and worker-safe.

- `changes`: the doc changes, in the order they apply.
- `texts`: uri → raw markdown, for every doc a text change names.
- `opts`: how a new doc's attr block and an outline edit are written. Absent attr fields take trug-config's defaults (caml, the pretty format, prefixed). An `add_child` or `remove_child` needs `opts.outline`; a write with no outline change needs none.
- returns: a `WriteResult`. Each field keeps the order its docs first appear.
- throws: an `Error` when a text change names a uri `texts` does not hold, when a `set_attr` names an attr its text does not declare (with each attr block's read error) or one that holds a list or map, when a `rename_attr` lands on a yaml value almanac's `mergeKey` cannot fold (a mapping, a block scalar, a multi-line scalar or a nested list), naming the change and its doc ahead of `mergeKey`'s message and keeping its error as the `cause`, when a `create_doc` or `set_attr` value is not text, when an `add_child` or `remove_child` meets opts with no `outline`, when an `add_child` names a target with no bullet, or when a `remove_child` names a child with no bullet. When knowtree's editor throws (an `add_child` whose `subtree` does not open on the child's bullet), the `Error` names the change and its doc ahead of knowtree's message (`mkdn.write: add_child "e" on "/vault/i.root.md": ...`) and keeps knowtree's error as its `cause`.

### Media

#### `toMediaFile()`

```ts
toMediaFile(uri: string): MediaFile | null
```

Parse a media file's uri into its record, the media twin of `mkdn.parse`. Media holds no text, so the uri alone decides.

- `uri`: the file's path.
- returns: a `MediaFile`, or `null` when wikirefs cannot embed the file as media (markdown, no extension, an unknown type).

### Snippets

Ref snippets window over a span: the retrieval half of the ref-context contract (the span half lives in wikirefs; caudex ferries position/length opaquely on the edge). Pure line math, no syntax knowledge.

#### `sliceRefSnippet()`

```ts
sliceRefSnippet(span: RefSpan, linesAbove: number, linesBelow: number, content: string): RefSnippet | null
```

Slice a snippet (context window) around a ref span: the ref line split into before/ref/after, plus `linesAbove`/`linesBelow` revealed lines walking outward, and flags for whether more content exists in either direction. The caller owns window-growth state.

- `span`: the `RefSpan` (`start`, optional `length`) the ref occupies.
- `linesAbove`: how many lines to reveal above the ref line.
- `linesBelow`: how many lines to reveal below the ref line.
- `content`: the source markdown.
- returns: the `RefSnippet`, or `null` when the span's start doesn't land inside `content`.

#### `findRefPositions()`

```ts
findRefPositions(name: string, content: string): number[]
```

Character offsets of `[[name` wikiref occurrences in content: the derive-on-demand anchor scanner for positionless refs (caudex attrs store no anchor). A lookahead for `]`/`|`/`#` so `[[note]]` doesn't match `[[note-2]]`.

- `name`: the ref target's name, as written.
- `content`: the source markdown.
- returns: the character offsets, in document order.

### Types

#### `mkdn.ParseResult`

`mkdn.parse`'s result: `{ data, errors }`, the parsed `Doc` and its `ParseError`s.

#### `mkdn.ParseAllResult`

`mkdn.parseAll`'s result: `{ data, errors }`, uri → `Doc` and every text's `ParseError`s.

#### `mkdn.WriteOpts`

How `mkdn.write` writes a new doc's attr block and an outline edit: `{ engine?, camlFormat?, outline? }`. `engine` is trug-config's `AttrEngine` (`'yaml'` writes `---` frontmatter, default caml); a `create_doc`'s `attrEngine` overrides it for that doc. `camlFormat` is almanac-types' `CamlFormat`. `outline` is knowtree's `GraftOutline`, `{ indent, bullet }`: one level of indent, which places a landed child and lifts a `single` removal's children, and the marker a fresh bullet takes. An `add_child` or `remove_child` throws without it.

#### `mkdn.WriteResult`

`mkdn.write`'s result: `{ moved, created, edited, deleted }`. `moved` maps a renamed doc's uri to its new path; `created` maps a new doc's uri to its text; `edited` maps an edited doc's uri to its new text, which belongs at the doc's new path when `moved` holds it; `deleted` lists each deleted doc's uri.

#### `MediaFile`

`toMediaFile`'s record: `{ uri, filename, media }`. `filename` keeps its extension, since an embed targets it whole (`![[logo.png]]`); `media` is kernel-contract's `MediaKind` (`image`, `audio`, `video` or `pdf`).

#### `mkdn.ParseError`

One part of a text that failed to read, kept as data beside the `Doc`: `{ uri, rule, message }`. `rule` names the plane (`PARSE_RULE.ATTR_CAML` or `PARSE_RULE.ATTR_YAML`); `message` is the parser's original message.

#### `mkdn.ParseRule`

One of the `PARSE_RULE` codes: `typeof PARSE_RULE[keyof typeof PARSE_RULE]`.

#### `RefSpan`

The region a ref occupies: `{ start, length? }`, shape-compatible with wikirefs' `RefContext`. An absent `length` extends to the ref line's end (the degenerate pre-span fallback); pass the edge's length for true extents.

#### `RefSnippet`

The windowed result of `sliceRefSnippet`: the `above`/`below` revealed lines, the ref line split into `before`/`ref`/`after`, the 1-based `refLineNum`, and the `hasMoreAbove`/`hasMoreBelow` flags.
