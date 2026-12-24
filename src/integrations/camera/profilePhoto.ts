/**
 * Profile photo: picked from the library, cut square and shrunk to a few kB, so it travels inside
 * `profiles.avatar_url` with every place that already shows the person (friends, feed, quedadas).
 */
// shortcut: the photo is stored in the profile row, not in a file bucket: fine at this size;
// move to Supabase Storage if photos must be shown larger than about 64 pt.
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { logger } from '@/lib/logger';

import { stripDataUrlPrefix } from './photoMath';

const SIDE = 160;
/** Same limit as the `profiles.avatar_url` check. */
export const PROFILE_PHOTO_MAX_CHARS = 20_000;
const FAILED = 'No se ha podido preparar la foto. Prueba con otra.';

/** The centre of a photo as a square JPEG data URL of at most `maxChars`. Throws Error with a Spanish message. */
export async function squareJpeg(uri: string, sidePx: number, maxChars: number): Promise<string> {
  try {
    const { width, height } = await ImageManipulator.manipulate(uri).renderAsync();
    const side = Math.min(width, height);
    // The web picker does not cut the photo: keep the centre.
    const crop = { originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side };
    const image = await ImageManipulator.manipulate(uri).crop(crop).resize({ width: sidePx, height: sidePx }).renderAsync();
    const photo = await smallJpeg(image, maxChars);
    if (photo) return photo;
  } catch (error) {
    logger.warn('photo: could not process the image', error);
  }
  throw new Error(FAILED);
}

/** The image as a JPEG data URL of at most `maxChars`, lowering the quality once; null when it does not fit. */
export async function smallJpeg(image: ImageRef, maxChars: number): Promise<string | null> {
  for (const compress of [0.7, 0.4]) {
    const saved = await image.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
    const photo = `data:image/jpeg;base64,${stripDataUrlPrefix(saved.base64 ?? '')}`;
    if (saved.base64 && photo.length <= maxChars) return photo;
  }
  return null;
}

/** The chosen photo as a JPEG data URL; null = cancelled. Throws Error with a Spanish message. */
export async function pickProfilePhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8, exif: false });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? squareJpeg(asset.uri, SIDE, PROFILE_PHOTO_MAX_CHARS) : null;
}
