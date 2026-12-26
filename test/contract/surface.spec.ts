import assert from 'node:assert/strict';

import * as myco from '../../src';

const actual: Record<string, string> = {};
for (const [name, value] of Object.entries(myco)) { actual[name] = typeof value; }

const actualMkdn: Record<string, string> = {};
for (const [name, value] of Object.entries(myco.mkdn)) { actualMkdn[name] = typeof value; }

// each group as listed in the readme

const MKDN: Record<string, string> = {
  mkdn: 'object',
};
const MEDIA: Record<string, string> = {
  toMediaFile: 'function',
};
const SNIPPET: Record<string, string> = {
  sliceRefSnippet: 'function',
  findRefPositions: 'function',
};

// the mkdn namespace

const PARSE: Record<string, string> = {
  parse: 'function',
  parseAll: 'function',
  PARSE_RULE: 'object',
};
const WRITE: Record<string, string> = {
  write: 'function',
};

describe('contract: the package exports exactly its documented surface', () => {

  describe('happy path', () => {

    it('every export, by kind', () => {
      assert.deepStrictEqual(actual, { ...MKDN, ...MEDIA, ...SNIPPET });
    });

    it('every mkdn export, by kind', () => {
      assert.deepStrictEqual(actualMkdn, { ...PARSE, ...WRITE });
    });

    it('PARSE_RULE holds the parse error rules', () => {
      assert.deepStrictEqual({ ...myco.mkdn.PARSE_RULE }, {
        ATTR_CAML: 'attr-caml',
        ATTR_YAML: 'attr-yaml',
      });
    });

  });

});
