import { useRef, useState } from 'react';

import { useCreateLifeEvent, useDeleteLifeEvent, useUpdateProfile } from '@/data/queries';
import { isRetryableError } from '@/data/offline/offlineSync';
import type { AthleteContext, AthleteLevel, ContextPeriod } from '@/domain/types';
import { athleteContextSchema, firstError } from '@/domain/validation';
import { errorMessage, logger } from '@/lib/logger';

import { periodEventDraft } from './interviewModel';

export interface ContextSave {
  /** Saves `next` (creating / deleting the life events of its periods) and the level just answered; resolves to what was stored, null on error. */
  save: (next: AthleteContext, previous: AthleteContext, level?: AthleteLevel | null) => Promise<AthleteContext | null>;
  saving: boolean;
  error: string | null;
}

/** Identity of a period before it has an event id. */
function periodKey(p: ContextPeriod): string {
  return `${p.kind}|${p.from}|${p.to}|${p.label}`;
}

/**
 * Persists «Tu contexto» after every answer (resumable): periods of exams or
 * with less time become life events of kind 'exam' / 'work' (what the planner
 * and the coach already understand; they only lower the load when the athlete
 * says «Sí, bájala» that week, domain/weekRelief.ts), and removed periods drop theirs.
 */
export function useContextSave(): ContextSave {
  const update = useUpdateProfile();
  const createEvent = useCreateLifeEvent();
  const deleteEvent = useDeleteLifeEvent();
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // Events this screen created, by period: a retry, or a save queued before the previous one answered (its
  // periods still have no id), reuses them instead of creating twins.
  const created = useRef(new Map<string, string>());
  // Events of removed periods still to delete (a delete without connection waits for the next save).
  const orphans = useRef(new Set<string>());
  // The level is not in the context: kept until a save stores it, so the next answer retries it too.
  const unsavedLevel = useRef<AthleteLevel | null>(null);

  const syncPeriods = async (next: AthleteContext, previous: AthleteContext): Promise<ContextPeriod[]> => {
    const kept = new Set(next.periods.map((p) => p.eventId).filter((id): id is string => id !== null));
    const keys = new Set(next.periods.map(periodKey));
    for (const gone of previous.periods) {
      if (!gone.eventId || kept.has(gone.eventId)) continue;
      if (keys.has(periodKey(gone))) created.current.set(periodKey(gone), gone.eventId);
      else orphans.current.add(gone.eventId);
    }
    for (const [key, id] of created.current) {
      if (keys.has(key)) continue;
      created.current.delete(key);
      if (!kept.has(id)) orphans.current.add(id);
    }
    for (const id of orphans.current) {
      try {
        await deleteEvent.mutateAsync(id);
        orphans.current.delete(id);
      } catch (err) {
        // Already deleted from Imprevistos: nothing to do. Without connection, the next save tries again.
        logger.warn('context period event not deleted', err);
        if (!isRetryableError(err)) orphans.current.delete(id);
      }
    }
    const out: ContextPeriod[] = [];
    for (const p of next.periods) {
      const known = p.eventId ?? created.current.get(periodKey(p)) ?? null;
      if (known) {
        out.push({ ...p, eventId: known });
        continue;
      }
      const event = await createEvent.mutateAsync(periodEventDraft(p));
      created.current.set(periodKey(p), event.id);
      out.push({ ...p, eventId: event.id });
    }
    return out;
  };

  const persist = async (next: AthleteContext, previous: AthleteContext): Promise<AthleteContext | null> => {
    const parsed = athleteContextSchema.safeParse(next);
    if (!parsed.success) {
      setError(firstError(parsed) ?? 'Revisa los datos');
      return null;
    }
    setSaving(true);
    try {
      const periods = await syncPeriods(next, previous);
      const stored: AthleteContext = { ...next, periods };
      const level = unsavedLevel.current;
      await update.mutateAsync({ athleteContext: stored, ...(level ? { level } : {}) });
      if (unsavedLevel.current === level) unsavedLevel.current = null;
      setError(null);
      return stored;
    } catch (err) {
      logger.warn('athlete context save failed', err);
      // Every save stores the whole context, so the next answer retries this one too.
      setError(errorMessage(err, 'No se ha podido guardar. Lo vuelvo a intentar con tu siguiente respuesta.'));
      return null;
    } finally {
      setSaving(false);
    }
  };

  // Saves run one after another, so an older context can never land after a newer one.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const save = (next: AthleteContext, previous: AthleteContext, level: AthleteLevel | null = null): Promise<AthleteContext | null> => {
    if (level) unsavedLevel.current = level;
    const run = queue.current.then(() => persist(next, previous));
    queue.current = run.catch(() => null);
    return run;
  };

  return { save, saving, error };
}
