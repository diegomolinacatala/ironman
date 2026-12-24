import type { Sport } from '@/domain/types';

/** [to do, done]. The app's sport colours lifted for a black screen, as in garmin/face/source/FaceView.mc: change both. */
export const SPORTS: Record<Sport, [string, string]> = {
  swim: ['#4DA3F0', '#1D4A74'],
  bike: ['#9B83F0', '#473A78'],
  run: ['#2CC4BC', '#0D5A56'],
  brick: ['#D070BE', '#64305A'],
  strength: ['#A3ADBB', '#3C434D'],
  mobility: ['#CC9F67', '#5E492C'],
  other: ['#E87BA8', '#70344D'],
  rest: ['#FFFFFF', '#FFFFFF'],
};
export const MAIN = '#FFFFFF';
export const SOFT = '#A9B0BB';
export const DONE = '#3DBE7C';
export const TRACK = '#2A303A';
