/** Where the coach and what there is to show go, for any phone (docs/GYM.md §4). Pure. */
import type { Step } from '@/domain/gym/session';

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** `talk` = the coach alone in the centre; `work` = doing the exercise; `rest` = small, next to what there is to write down. */
export type Scene = 'talk' | 'work' | 'rest';

export const sceneOf = ({ kind }: Step): Scene => (kind === 'rest' ? 'rest' : kind === 'explain' || kind === 'set' ? 'work' : 'talk');

/** Width over height of the drawings of an exercise. */
const DRAWING = 1.2;
const MAX_FIGURE = 460;
/** Under the coach when only talking: what is said. */
const TALK_TEXT = 76;
/** What a rest needs to show everything. */
const REST_PANEL = 330;

export function stageLayout(scene: Scene, w: number, h: number, landscape: boolean): { figure: Box; panel: Box } {
  if (scene === 'talk') {
    const size = Math.min(MAX_FIGURE, w * 0.86, h - TALK_TEXT);
    const y = (h - TALK_TEXT - size) / 2;
    return { figure: { x: (w - size) / 2, y, w: size, h: size }, panel: { x: 0, y: y + size, w, h: h - y - size } };
  }
  if (landscape) {
    const side = scene === 'work' ? w * 0.48 : w * 0.24;
    const width = scene === 'work' ? Math.min(side, h * DRAWING) : Math.min(side, h * 0.7);
    const height = scene === 'work' ? width / DRAWING : width;
    return { figure: { x: (side - width) / 2, y: (h - height) / 2, w: width, h: height }, panel: { x: side, y: 0, w: w - side, h } };
  }
  const height = scene === 'work' ? Math.min(MAX_FIGURE / DRAWING, w / DRAWING, h * 0.46) : Math.min(180, Math.max(64, h - REST_PANEL));
  const width = scene === 'work' ? height * DRAWING : height;
  return { figure: { x: (w - width) / 2, y: 0, w: width, h: height }, panel: { x: 0, y: height, w, h: h - height } };
}
