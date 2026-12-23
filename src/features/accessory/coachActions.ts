import { router } from 'expo-router';

import { haptics } from '@/ui';

export const TALK_ROUTE = '/talk';
export const MEAL_CAMERA_ROUTE = '/meal?source=camera';

/** The floating coach → the chat. */
export function openTalk(): void {
  haptics.impact();
  router.push(TALK_ROUTE);
}

/** Camera: photograph a meal → analysis sheet. */
export function openMealCamera(): void {
  haptics.impact();
  router.push(MEAL_CAMERA_ROUTE);
}
