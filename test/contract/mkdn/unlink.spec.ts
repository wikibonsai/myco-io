/**
 * writing the zombie cleanup's unlink change: kernel-contract has no unlink change kind and
 * wikirefs no unlink primitive, so each case is pending
 */

describe('contract: markdown writes an unlink as each ref\'s text, with its brackets gone', () => {

  describe('happy path', () => {

    it.skip('a wikilink [[name]] becomes name');

    it.skip('a labeled wikilink [[name|label]] becomes label');

    it.skip('a wikilink with a fragment [[name#sec]] becomes name#sec');

    it.skip('a typed wikilink :type::[[name]] becomes name');

    it.skip('a wikiattr value [[name]] becomes name, in a single value and in a list');

  });

  describe('edge', () => {

    it.skip('a wikiembed ![[name]] is removed: it has no text of its own');

    it.skip('refs to other names stay as they are');

    it.skip('refs inside code spans and fences stay as they are');

  });

  describe('error', () => {

    it.skip('an unlink on a uri the texts do not hold throws');

  });

});
