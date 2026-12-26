/** Photos of the social feed: a face used as a reaction and the photo of a session (docs/ARCHITECTURE.md §38). */
import { CameraType } from 'expo-image-picker';

import { PICK_FAILED, launchPicker, type MealPhotoSource } from './mealPhoto';
import { dropTemporary, fittedJpeg, squareJpeg } from './profilePhoto';

const FACE_SIDE = 360;
/** The server takes 45 000 bytes; base64 is a third longer. */
const FACE_MAX_CHARS = 58_000;
const SESSION_MAX_SIDE = 1080;
/** The server takes 200 000 bytes. */
const SESSION_MAX_CHARS = 260_000;

/** A selfie taken now, always with the camera; null = cancelled. The system's own preview asks before using it. */
export async function takeFace(): Promise<string | null> {
  const result = await launchPicker('camera', { cameraType: CameraType.front }).catch((error: unknown) => {
    // There is no library to fall back on here.
    throw error instanceof Error && error.message === PICK_FAILED ? new Error('No se ha podido abrir la cámara.') : error;
  });
  const asset = result.canceled ? null : result.assets[0];
  return asset ? squareJpeg(asset.uri, FACE_SIDE, FACE_MAX_CHARS).finally(() => dropTemporary(asset.uri)) : null;
}

/** The photo of a session; null = cancelled. Re-encoded, so it leaves without its location. */
export async function pickSessionPhoto(source: MealPhotoSource): Promise<string | null> {
  const result = await launchPicker(source);
  const asset = result.canceled ? null : result.assets[0];
  if (!asset) return null;
  try {
    // A smaller second try for a photo with a lot of detail.
    for (const max of [SESSION_MAX_SIDE, 720]) {
      const photo = await fittedJpeg(asset.uri, max, SESSION_MAX_CHARS);
      if (photo) return photo;
    }
  } finally {
    dropTemporary(asset.uri);
  }
  throw new Error('No se ha podido preparar la foto. Prueba con otra.');
}
