/** Photos of the social feed: a face used as a reaction and the photo of a session (docs/ARCHITECTURE.md §38). */
import { ImageManipulator } from 'expo-image-manipulator';
import { CameraType } from 'expo-image-picker';

import { logger } from '@/lib/logger';

import { launchPicker, type MealPhotoSource } from './mealPhoto';
import { fitWithin } from './photoMath';
import { smallJpeg, squareJpeg } from './profilePhoto';

const FACE_SIDE = 360;
/** The server takes 45 000 bytes; base64 is a third longer. */
const FACE_MAX_CHARS = 58_000;
const SESSION_MAX_SIDE = 1080;
/** The server takes 200 000 bytes. */
const SESSION_MAX_CHARS = 260_000;

/** A selfie taken now, always with the camera; null = cancelled. The system's own preview asks before using it. */
export async function takeFace(): Promise<string | null> {
  const result = await launchPicker('camera', { cameraType: CameraType.front });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? squareJpeg(asset.uri, FACE_SIDE, FACE_MAX_CHARS) : null;
}

/** The photo of a session; null = cancelled. Re-encoded, so it leaves without its location. */
export async function pickSessionPhoto(source: MealPhotoSource): Promise<string | null> {
  const result = await launchPicker(source);
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  try {
    // A smaller second try for a photo with a lot of detail.
    for (const max of [SESSION_MAX_SIDE, 720]) {
      const decoded = await ImageManipulator.manipulate(asset.uri).renderAsync();
      const target = fitWithin(decoded.width, decoded.height, max);
      const image = target ? await ImageManipulator.manipulate(decoded).resize(target).renderAsync() : decoded;
      const photo = await smallJpeg(image, SESSION_MAX_CHARS);
      if (photo) return photo;
    }
  } catch (error) {
    logger.warn('session photo: could not process the image', error);
  }
  throw new Error('No se ha podido preparar la foto. Prueba con otra.');
}
