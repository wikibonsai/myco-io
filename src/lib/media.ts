import type * as kernel from '@wikibonsai/kernel-contract';
import * as twine from '@wikibonsai/twine-utils';
import * as wikirefs from '@wikibonsai/wikirefs';

/**
 * a media file as the index holds it: no text, a filename WITH its extension (an embed's
 * target, `![[pic.png]]`), and its media kind
 */
export interface MediaFile {
  uri: string;
  filename: string;
  media: kernel.MediaKind;
}

/**
 * a media file's uri as its record, the media twin of `mkdn.parse`: string in, data out, with no
 * caudex and no text read. A file wikirefs cannot embed as media (markdown, no extension, an
 * unknown type) is null
 */
export function toMediaFile(uri: string): MediaFile | null {
  const filename: string = twine.basename(uri);
  const media: kernel.MediaKind | 'unknown' = twine.getMediaType(filename);
  // embeddability is wikirefs' rule
  if ((media === 'unknown') || !wikirefs.isMedia(filename)) return null;
  return { uri, filename, media };
}
