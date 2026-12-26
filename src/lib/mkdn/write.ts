/**
 * writing: doc changes plus the texts they apply to → each doc's new path or text.
 * String-in, data-out; the caller writes them
 */

import * as almanac from '@wikibonsai/almanac-types';
import * as kernel from '@wikibonsai/kernel-contract';
import * as knowtree from '@wikibonsai/knowtree';
import type * as trug from '@wikibonsai/trug-config';
import * as twine from '@wikibonsai/twine-utils';
import * as wikirefs from '@wikibonsai/wikirefs';

/** trug's config.toml defaults ([attr.caml] space = "pretty", prefix = true) */
const DEFAULT_CAML_FORMAT: almanac.CamlFormat = { format: 'pretty', prefix: true };

/** how new docs' attr blocks and outline edits are written */
export interface WriteOpts {
  /**
   * vault's attr ENGINE; 'yaml' writes new docs as `---` frontmatter; default caml.
   * A create_doc's attrEngine overrides it for that doc
   */
  engine?: trug.AttrEngine;
  /** vault's caml attr-line format; optional → trug defaults */
  camlFormat?: almanac.CamlFormat;
  /**
   * vault's outline format: one indent level and a fresh bullet's marker; an add_child or
   * remove_child throws without it
   */
  outline?: knowtree.GraftOutline;
}

/**
 * write's result: what the changes make of each doc, each field in the order its docs
 * first appear
 */
export interface WriteResult {
  /** a renamed doc's uri → its new path */
  moved: Record<string, string>;
  /** a new doc's uri → its text */
  created: Record<string, string>;
  /** an edited doc's uri → its new text; a renamed doc's text belongs at its new path */
  edited: Record<string, string>;
  /** each deleted doc's uri */
  deleted: string[];
}

/**
 * a new doc's text: its attr block in its attrEngine (else the vault's engine) and the vault's
 * format, a blank line, its body
 */
function createText(change: kernel.CreateDoc, opts: WriteOpts): string {
  const attrs: Record<string, almanac.AttrValue> = {};
  for (const [key, value] of Object.entries(change.attrs)) {
    if (typeof value === 'string') {
      attrs[key] = value;
    } else if (Array.isArray(value)
               && value.every((item: unknown): item is string => typeof item === 'string')) {
      attrs[key] = value;
    } else {
      throw new Error(
        `mkdn.write: create_doc "${change.uri}" attr "${key}" holds no text value`,
      );
    }
  }
  const block: string = almanac.dumpAttrs(attrs, {
    // absent = the vault's own engine
    engine: change.attrEngine ?? opts.engine,
    // absent = the vault never set one: trug's default format
    camlFormat: opts.camlFormat ?? DEFAULT_CAML_FORMAT,
  });
  // absent = the new doc has no body
  const body: string = change.body ?? '';
  return (block === '') ? body : block + '\n\n' + body;
}

/**
 * throw unless the text declares the set's key as a top-level attr holding a single value, blank
 * or filled, in caml or yaml; an undeclared attr's error carries the message of each attr block
 * that does not read
 */
function assertSettable(change: kernel.SetAttr, text: string): void {
  const loaded: almanac.AttrLoadPayload = almanac.loadAttrs(text);
  const named: string = `mkdn.write: set_attr "${change.key}" on "${change.uri}"`;
  if (Object.hasOwn(loaded.data, change.key)) {
    const existing: unknown = loaded.data[change.key];
    // a list's or map's lines would outlive the one line a set writes, and break its attrs
    if (Array.isArray(existing)
        || ((typeof existing === 'object') && (existing !== null) && !(existing instanceof Date))) {
      throw new Error(`${named} names an attr that holds a list or map`);
    }
    return;
  }
  const unread: string[] = loaded.errors.map((e: almanac.AttrLoadError): string =>
                                               `; ${e.engine} attrs do not read: ${e.message}`
                                             );
  throw new Error(`${named} names an undeclared attr${unread.join('')}`);
}

/**
 * the text with the rename's old key renamed onto its new key, through almanac's mergeKey in both
 * engines: a new key the text already holds keeps both values (caml keeps both attr lines, which
 * read as one list; yaml folds them into one list in document order), and a new key it does not
 * hold is a plain rename. A yaml value mergeKey refuses to fold (a mapping, a block scalar, a
 * multi-line scalar, a nested list) throws, naming the change and its doc ahead of mergeKey's
 * message and keeping mergeKey's error as the cause
 */
function renameAttr(change: kernel.RenameAttr, text: string): string {
  // a rename onto its own key claims no new key and changes nothing
  if (change.oldKey === change.newKey) return text;
  try {
    return almanac.mergeKey(change.oldKey, change.newKey, text);
  } catch (e) {
    throw new Error(
      `mkdn.write: rename_attr "${change.oldKey}" to "${change.newKey}" on "${change.uri}":`
    + ` ${twine.errMsg(e)}`,
      { cause: e },
    );
  }
}

/**
 * attrs that end on a line break and a blank line, so a bullet below them opens the outline
 * and never reads as an item of the last attr
 */
function padAttrs(prefix: string): string {
  const closed: string = prefix.endsWith('\n') ? prefix : `${prefix}\n`;
  // a whitespace-only last line is already blank
  return /\n[^\S\n]*\n$/.test(closed) ? closed : `${closed}\n`;
}

/**
 * an outline's text with one change applied by knowtree's editor, or null when the change's
 * target or child has no bullet; an editor that throws is named with the change's doc
 */
function applyEditor(
  change: kernel.AddChild | kernel.RemoveChild,
  outline: knowtree.GraftOutline,
  body: string,
): string | null {
  try {
    return (change.op === kernel.CHANGE.ADD_CHILD)
         ? knowtree.addChildText(change, outline, body)
         : knowtree.removeChildText(change, outline.indent, body);
  } catch (e) {
    throw new Error(
      `mkdn.write: ${change.op} "${change.child}" on "${change.uri}": ${twine.errMsg(e)}`,
      { cause: e },
    );
  }
}

/** a doc's text with one outline change applied below its attrs, through knowtree's editors */
function editOutline(
  change: kernel.AddChild | kernel.RemoveChild,
  opts: WriteOpts,
  text: string,
): string {
  if (opts.outline === undefined) {
    throw new Error(
      `mkdn.write: ${change.op} "${change.child}" on "${change.uri}" needs an outline format`
    + ' in opts.outline',
    );
  }
  const split: { prefix: string; body: string } = almanac.splitAttrs(text);
  // an attrs-only doc's outline starts below its attrs; splitAttrs keeps blank lines in the
  // prefix, so that doc's body is empty
  const prefix: string = (split.prefix.trim() !== '' && split.body === '')
                       ? padAttrs(split.prefix)
                       : split.prefix;
  const edited: string | null = applyEditor(change, opts.outline, split.body);
  if (edited === null) {
    const missing: string = (change.op === kernel.CHANGE.ADD_CHILD)
                          ? `names a target "${change.target}" with no bullet`
                          : 'names a child with no bullet';
    throw new Error(`mkdn.write: ${change.op} "${change.child}" on "${change.uri}" ${missing}`);
  }
  return prefix + edited;
}

/** a doc's text with one change applied */
function editText(
  change: kernel.RenameFragment
        | kernel.RenameAttr
        | kernel.SetAttr
        | kernel.AddChild
        | kernel.RemoveChild
        | kernel.RetargetRefs
        | kernel.RetargetFragments
        | kernel.RetypeRefs,
  opts: WriteOpts,
  text: string,
): string {
  switch (change.op) {
    case kernel.CHANGE.RETARGET_REFS:
      return wikirefs.renameWikiRefs(change.oldTarget, change.newTarget, text);
    case kernel.CHANGE.RETARGET_FRAGMENTS:
      return wikirefs.renameHeader(change.oldFragment, change.newFragment, text, {
        filename: change.target,
      });
    case kernel.CHANGE.RENAME_FRAGMENT:
      return twine.renameHeading(change.oldFragment, change.newFragment, text);
    case kernel.CHANGE.RETYPE_REFS:
      return (change.kind === kernel.TERM.MODEL.REF.ATTR)
           ? wikirefs.retypeAttrType(change.oldType, change.newType, text)
           : wikirefs.retypeLinkType(change.oldType, change.newType, text);
    case kernel.CHANGE.RENAME_ATTR:
      return renameAttr(change, text);
    case kernel.CHANGE.SET_ATTR:
      if (typeof change.value !== 'string') {
        throw new Error(
          `mkdn.write: set_attr "${change.key}" on "${change.uri}" holds no text value`,
        );
      }
      assertSettable(change, text);
      // null = the text already holds the value
      return almanac.setVal(change.key, change.value, text) ?? text;
    case kernel.CHANGE.ADD_CHILD:
    case kernel.CHANGE.REMOVE_CHILD:
      return editOutline(change, opts, text);
  }
}

/**
 * write doc changes as the paths and texts they make: each renamed doc's new path (the uri's
 * folder, the new name and the uri's extension), each new doc's text, each edited doc's new
 * text keyed by its uri, and each deleted doc's uri. A doc's text changes apply in change
 * order, starting from the text `texts` holds; text that does not change is left out. A text
 * change on a uri `texts` does not hold throws, and so does a SetAttr on an attr its text does
 * not declare or one that holds a list or map; a declared blank attr is filled. A RenameAttr
 * onto a key the doc already holds keeps both values under it, or throws on a yaml value that
 * mergeKey cannot fold (see renameAttr). An AddChild or RemoveChild edits the outline below the
 * doc's attrs in `opts.outline`, and throws without one, when its target or child has no bullet
 * there, or with knowtree's error as the cause when knowtree's editor throws
 */
export function write(
  changes: kernel.DocChange[],
  texts: Record<string, string>,
  opts: WriteOpts = {},
): WriteResult {
  const moved: Map<string, string> = new Map<string, string>();
  const created: Map<string, string> = new Map<string, string>();
  const deleted: string[] = [];
  // each edited doc's text, in the order the doc first appears
  const edits: Map<string, string> = new Map<string, string>();
  for (const change of changes) {
    if (change.op === kernel.CHANGE.RENAME_DOC) {
      const file: string = twine.basename(change.uri);
      const to: string = change.uri.slice(0, change.uri.length - file.length)
                       + change.newName
                       + twine.extname(file);
      moved.set(change.uri, to);
    } else if (change.op === kernel.CHANGE.CREATE_DOC) {
      created.set(change.uri, createText(change, opts));
    } else if (change.op === kernel.CHANGE.DELETE_DOC) {
      deleted.push(change.uri);
    } else {
      if (!Object.hasOwn(texts, change.uri)) {
        throw new Error(`mkdn.write: no text for "${change.uri}" to apply ${change.op}`);
      }
      // a doc not yet edited starts from the text `texts` holds
      edits.set(change.uri, editText(change, opts, edits.get(change.uri) ?? texts[change.uri]));
    }
  }
  const edited: Map<string, string> = new Map<string, string>();
  for (const [uri, text] of edits) {
    if (text !== texts[uri]) edited.set(uri, text);
  }
  return {
    moved: Object.fromEntries(moved),
    created: Object.fromEntries(created),
    edited: Object.fromEntries(edited),
    deleted,
  };
}
