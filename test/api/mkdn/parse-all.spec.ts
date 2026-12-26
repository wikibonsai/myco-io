import assert from 'node:assert/strict';

import * as myco from '../../../src';

interface ParseAllCase {
  texts: Record<string, string>;
  expected: myco.mkdn.ParseAllResult;
}

/** a yaml plane that does not parse, and the parser's message for it */
const BROKEN_YAML: string = '---\n'
                          + 'key: [unclosed\n'
                          + '\n'
                          + '---\n';
const BROKEN_YAML_MESSAGE: string = 'unexpected end of the stream within a flow collection (2:1)\n'
                                  + '\n'
                                  + ' 1 | key: [unclosed\n'
                                  + ' 2 | \n'
                                  + '-----^';

describe('mkdn.parseAll', () => {

  const testParseAll = (cse: ParseAllCase) => (): void => {
    assert.deepStrictEqual(myco.mkdn.parseAll(cse.texts), cse.expected);
  };

  it('no texts is an empty record with no errors', testParseAll({
    texts: {},
    expected: { data: {}, errors: [] },
  }));

  it('each file parses to its Doc, keyed by uri', testParseAll({
    texts: { '/v/a.md': '[[b]]', '/v/c.md': '# C' },
    expected: {
      data: {
        '/v/a.md': {
          uri: '/v/a.md', name: 'a', title: 'a', fragments: [], attrs: {}, id: undefined,
          refs: [{ kind: 'link', target: 'b', position: 0, length: 5 }],
        },
        '/v/c.md': {
          uri: '/v/c.md', name: 'c', title: 'c', fragments: ['C'], attrs: {}, id: undefined,
          refs: [],
        },
      },
      errors: [],
    },
  }));

  it('each malformed file adds its own error, in file order', testParseAll({
    texts: { '/v/x.md': BROKEN_YAML, '/v/y.md': BROKEN_YAML },
    expected: {
      data: {
        '/v/x.md': {
          uri: '/v/x.md', name: 'x', title: 'x', fragments: [], attrs: {}, id: undefined,
          refs: [],
        },
        '/v/y.md': {
          uri: '/v/y.md', name: 'y', title: 'y', fragments: [], attrs: {}, id: undefined,
          refs: [],
        },
      },
      errors: [
        { uri: '/v/x.md', rule: myco.mkdn.PARSE_RULE.ATTR_YAML, message: BROKEN_YAML_MESSAGE },
        { uri: '/v/y.md', rule: myco.mkdn.PARSE_RULE.ATTR_YAML, message: BROKEN_YAML_MESSAGE },
      ],
    },
  }));

});
