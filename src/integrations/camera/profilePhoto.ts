/**
 * Profile photo: picked from the library, cut square and shrunk to a few kB, so it travels inside
 * `profiles.avatar_url` with every place that already shows the person (friends, feed, quedadas).
 */
// shortcut: the photo is stored in the profile row, not in a file bucket: fine at this size;
// move to Supabase Storage if photos must be shown larger than about 64 pt.
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { logger } from '@/lib/logger';

import { fitWithin, stripDataUrlPrefix } from './photoMath';

const SIDE = 160;
/** Same limit as the `profiles.avatar_url` check. */
export const PROFILE_PHOTO_MAX_CHARS = 20_000;
const FAILED = 'No se ha podido preparar la foto. Prueba con otra.';

/** The centre of a photo as a square JPEG data URL of at most `maxChars`. Throws Error with a Spanish message. */
export async function squareJpeg(uri: string, sidePx: number, maxChars: number): Promise<string> {
  const photo = await renderJpeg(uri, sidePx * 4, maxChars, (decoded, keep) => {
    const { width, height } = decoded;
    const side = Math.min(width, height);
    // The web picker does not cut the photo: keep the centre.
    const crop = { originX: Math.floor((width - side) / 2), originY: Math.floor((height - side) / 2), width: side, height: side };
    return keep(ImageManipulator.manipulate(decoded)).crop(crop).resize({ width: sidePx, height: sidePx }).renderAsync();
  });
  if (photo) return photo;
  throw new Error(FAILED);
}

/** The whole photo, `max` px at most on its long side, as a JPEG data URL; null when it does not fit in `maxChars`. */
export function fittedJpeg(uri: string, max: number, maxChars: number): Promise<string | null> {
  return renderJpeg(uri, max, maxChars, async (decoded, keep) => {
    const target = fitWithin(decoded.width, decoded.height, max);
    return target ? keep(ImageManipulator.manipulate(decoded)).resize(target).renderAsync() : decoded;
  });
}

type Keep = <T extends { release(): void }>(value: T) => T;

/** Decodes a photo (at `max` px where the phone can), draws it and frees every bitmap: they are large. Null = failed. */
async function renderJpeg(uri: string, max: number, maxChars: number, draw: (decoded: ImageRef, keep: Keep) => Promise<ImageRef>): Promise<string | null> {
  const owned: { release(): void }[] = [];
  const keep: Keep = (value) => {
    owned.push(value);
    return value;
  };
  try {
    const decoded = keep(await keep(ImageManipulator.manipulate(uri, { maxWidth: max, maxHeight: max })).renderAsync());
    const image = await draw(decoded, keep);
    if (image !== decoded) keep(image);
    return await smallJpeg(image, maxChars);
  } catch (error) {
    logger.warn('photo: could not process the image', error);
    return null;
  } finally {
    for (const item of owned.reverse()) {
      try {
        item.release();
      } catch (error) {
        logger.debug('photo: release failed', error);
      }
    }
  }
}

/** Deletes a photo the picker or the editor left in the app's cache; anything outside it is not ours. */
export function dropTemporary(uri: string): void {
  if (Platform.OS === 'web') return;
  try {
    const file = new File(uri);
    if (file.uri.startsWith(Paths.cache.uri) && file.exists) file.delete();
  } catch (error) {
    logger.debug('photo: temporary file not deleted', error);
  }
}

/** The image as a JPEG data URL of at most `maxChars`, lowering the quality once; null when it does not fit. */
async function smallJpeg(image: ImageRef, maxChars: number): Promise<string | null> {
  for (const compress of [0.7, 0.4]) {
    const saved = await image.saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
    dropTemporary(saved.uri);
    const photo = `data:image/jpeg;base64,${stripDataUrlPrefix(saved.base64 ?? '')}`;
    if (saved.base64 && photo.length <= maxChars) return photo;
  }
  return null;
}

/** The chosen photo as a JPEG data URL; null = cancelled. Throws Error with a Spanish message. */
export async function pickProfilePhoto(): Promise<string | null> {
  const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.8, exif: false });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? squareJpeg(asset.uri, SIDE, PROFILE_PHOTO_MAX_CHARS).finally(() => dropTemporary(asset.uri)) : null;
}
