/** The coach speaks: the cues of the step on screen, each at its time (docs/GYM.md §2, `cues.ts`). */
import { useEffect, useRef, useState } from 'react';

import { cuesFor, type Cue } from '@/domain/gym/cues';
import { LINES, pickLine, remember } from '@/domain/gym/lines';
import type { MemberId } from '@/domain/gym/pair';
import { coveredBy, elapsedMs, type Step } from '@/domain/gym/session';
import { listenersOf } from '@/domain/gym/sync';
import type { GymVoice, SayOptions } from '@/integrations/speech/gymVoice';

import type { SessionDriver } from './driver';
import { readSaid, saveSaid } from './memory';

const TICK_MS = 100;
/** Entering a step later than this, what should have been said is not said. */
const LATE_MS = 1500;
const NUMBER = /^(uno|dos|tres|cuatro|cinco)\.$/i;

/** Whose voice: a second coach with the same body sounds different on every phone. */
export function voiceOf({ people, env }: Pick<SessionDriver, 'people' | 'env'>, coach: MemberId): Pick<SayOptions, 'body' | 'nth'> {
  const body = people[coach]?.look.body ?? 'man';
  const coaches = (env?.plan.members ?? []).filter((m) => !m.startsWith('guest:') && people[m]?.look.body === body);
  return { body, nth: Math.max(0, coaches.indexOf(coach)) };
}

interface Playing {
  key: string;
  step: string;
  cues: Cue[];
  next: number;
}

/** Returns the sentence of the step being said, for who cannot hear it. `on` = the coach may speak now. */
export function useCoachCues(driver: SessionDriver, step: Step | null, { say, stop }: Pick<GymVoice, 'say' | 'stop'>, on: boolean): string {
  const { env, state, me, people, sameRoom, now } = driver;
  const history = useRef<string[]>([]);
  const [ready, setReady] = useState(false);
  const [caption, setCaption] = useState({ step: '', text: '' });
  const playing = useRef<Playing | null>(null);
  const wasPaused = useRef(false);
  const paused = state?.pausedAt !== null;

  useEffect(() => {
    let alive = true;
    void readSaid().then((lines) => {
      history.current = lines;
      if (alive) setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (on && !paused) return;
    stop();
    // Coming back from the list or from an explanation, only what is left of the step is said.
    if (!on) playing.current = null;
  }, [on, paused, stop]);

  useEffect(() => {
    if (paused) {
      wasPaused.current = true;
      return;
    }
    if (!ready || !on || !env || !state || !step) return undefined;
    const covered = coveredBy(env.plan, state, me);
    const spoken = (cue: Pick<Cue, 'coach'>) => !sameRoom || covered.includes(cue.coach);
    const keep = (lines: readonly string[]) => {
      if (lines.length === 0) return;
      history.current = remember(history.current, lines);
      void saveSaid(history.current);
    };
    const speak = (cue: Cue) => {
      const number = NUMBER.test(cue.text);
      // Also on the phones that stay silent; the numbers are on screen already.
      if (!number) setCaption({ step: step.id, text: cue.text });
      if (spoken(cue)) say(cue.text, { ...voiceOf({ people, env }, cue.coach), soft: state.calm, priority: number ? 'count' : cue.priority === 1 ? 'cheer' : 'line' });
    };

    // «+15 s» moves the countdown of the same step.
    const key = `${step.id} ${step.sec}`;
    if (playing.current?.key !== key) {
      const same = playing.current?.step === step.id;
      const at = elapsedMs(state, me, now());
      const cues = cuesFor(step, {
        exercise: env.exercise,
        tone: (m) => people[m]?.tone ?? 'friend',
        name: (m) => people[m]?.name || null,
        history: history.current,
        calm: state.calm,
        listeners: listenersOf(env.plan, state, me, sameRoom),
      });
      const from = same || at > LATE_MS ? cues.findIndex((c) => c.atMs >= at) : 0;
      playing.current = { key, step: step.id, cues, next: from < 0 ? cues.length : from };
      if (!same) stop();
      keep(cues.flatMap((c) => c.line ?? []));
    }
    if (wasPaused.current) {
      wasPaused.current = false;
      const line = pickLine(LINES[state.calm ? 'calm' : (people[me]?.tone ?? 'friend')].back, history.current);
      keep([line]);
      speak({ atMs: 0, text: line, priority: 1, coach: step.coach });
    }

    const tick = () => {
      const run = playing.current;
      const at = elapsedMs(state, me, now());
      for (let cue = run?.cues[run.next]; run && cue && cue.atMs <= at; cue = run.cues[run.next]) {
        run.next += 1;
        if (at - cue.atMs <= LATE_MS) speak(cue);
      }
    };
    tick();
    const timer = setInterval(tick, TICK_MS);
    return () => clearInterval(timer);
  }, [ready, on, paused, env, state, step, me, people, sameRoom, now, say, stop]);

  return caption.step === step?.id ? caption.text : '';
}
