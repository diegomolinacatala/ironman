import { describe, expect, test } from '@jest/globals';

import { EXERCISES } from '@/domain/gym/catalogue';
import { CANVAS, poseAt, solve, STEP_MS, viewOf } from '@/features/gym/figure/rig';

describe('what is seen of an exercise', () => {
  test.each(EXERCISES.map((e) => [e.id, e.animation] as const))('%s: the whole loop fits', (_, animation) => {
    const view = viewOf(animation);
    expect(view.width / view.height).toBeCloseTo(CANVAS.width / CANVAS.height);
    expect(viewOf(animation)).toBe(view);
    for (let ms = 0; ms < (animation.ms ?? STEP_MS) * 6; ms += 80) {
      const j = solve(poseAt(animation, ms), animation.view);
      const points = [j.hip, j.shoulder, j.neck, j.toeNear, j.toeFar, ...[j.armNear, j.armFar, j.legNear, j.legFar].flatMap((c) => [c.b, c.c])];
      for (const [x, y] of points) {
        // What the canvas itself cuts was already cut.
        expect(Math.min(Math.max(x, 0), CANVAS.width)).toBeGreaterThanOrEqual(view.x - 0.01);
        expect(Math.min(Math.max(x, 0), CANVAS.width)).toBeLessThanOrEqual(view.x + view.width + 0.01);
        expect(Math.min(Math.max(y, 0), CANVAS.height)).toBeGreaterThanOrEqual(view.y - 0.01);
        expect(Math.min(Math.max(y, 0), CANVAS.height)).toBeLessThanOrEqual(view.y + view.height + 0.01);
      }
    }
  });

  test('the low ones are drawn bigger', () => {
    const zoom = (id: string) => CANVAS.width / viewOf(EXERCISES.find((e) => e.id === id)!.animation).width;
    expect(zoom('plank')).toBeGreaterThan(1.3);
    expect(zoom('childs-pose')).toBeGreaterThan(1.6);
  });
});
