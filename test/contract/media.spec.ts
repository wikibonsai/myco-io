import assert from 'node:assert/strict';

import * as myco from '../../src';

interface MediaFileCase {
  uri: string;
  expected: myco.MediaFile | null;
}

describe('contract: a media file maps to its record, and any other file to null', () => {

  const testMediaFile = (cse: MediaFileCase) => (): void => {
    assert.deepStrictEqual(myco.toMediaFile(cse.uri), cse.expected);
  };

  describe('happy path', () => {

    it('an image keeps its extension in its filename, the name an embed targets', testMediaFile({
      uri: '/vault/_media/logo.png',
      expected: { uri: '/vault/_media/logo.png', filename: 'logo.png', media: 'image' },
    }));

    it('a video is media of its kind', testMediaFile({
      uri: '/vault/_media/clip.mp4',
      expected: { uri: '/vault/_media/clip.mp4', filename: 'clip.mp4', media: 'video' },
    }));

    it('an audio file is media of its kind', testMediaFile({
      uri: '/vault/song.mp3',
      expected: { uri: '/vault/song.mp3', filename: 'song.mp3', media: 'audio' },
    }));

    it('a pdf is media of its kind', testMediaFile({
      uri: '/vault/paper.pdf',
      expected: { uri: '/vault/paper.pdf', filename: 'paper.pdf', media: 'pdf' },
    }));

  });

  describe('edge', () => {

    it('an extension in capitals is the same kind', testMediaFile({
      uri: '/vault/cover.JPG',
      expected: { uri: '/vault/cover.JPG', filename: 'cover.JPG', media: 'image' },
    }));

    it('a markdown file is a doc, not media', testMediaFile({
      uri: '/vault/note.md',
      expected: null,
    }));

    it('a file with no extension is not media', testMediaFile({
      uri: '/vault/README',
      expected: null,
    }));

    it('a file wikirefs cannot embed is not media', testMediaFile({
      uri: '/vault/config.toml',
      expected: null,
    }));

    it('a filename with more dots keeps them all; its last extension sets the kind', testMediaFile({
      uri: '/vault/_media/logo.v2.png',
      expected: { uri: '/vault/_media/logo.v2.png', filename: 'logo.v2.png', media: 'image' },
    }));

    it('a uri ending in a slash names a folder, not media', testMediaFile({
      uri: '/vault/logo.png/',
      expected: null,
    }));

    it('an empty uri is not media', testMediaFile({
      uri: '',
      expected: null,
    }));

  });

});
