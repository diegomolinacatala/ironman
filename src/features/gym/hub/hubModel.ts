import { addDays } from '@/domain/dates';
import { exerciseById } from '@/domain/gym/catalogue';
import type { LiveSession } from '@/domain/gym/live';
import type { ExerciseLog } from '@/domain/gym/types';
import type { ISODate, UUID } from '@/domain/types';
import { musclesOf, type WorkedMuscles } from '@/features/gym/muscles/muscleModel';

/** Muscles of the strength work of the last seven days, today included; null without any. */
export function weekMuscles(logs: readonly ExerciseLog[], today: ISODate): WorkedMuscles | null {
  const from = addDays(today, -6);
  const done = logs.filter((log) => log.date >= from && log.date <= today && exerciseById(log.exerciseId)?.kind === 'strength');
  return done.length > 0 ? musclesOf(done.map((log) => ({ exerciseId: log.exerciseId, sets: log.sets.length })), exerciseById) : null;
}

const firstName = (name: string): string => name.split(' ')[0] ?? name;

/** «Marta te invita a entrenar»; «Con Marta y Nico», with how it is going. */
export function liveRow({ hostId, members, status }: LiveSession, myId: UUID | undefined): { title: string; value?: string } {
  const host = members.find((m) => m.userId === hostId);
  if (host && members.find((m) => m.userId === myId)?.status === 'invited') return { title: `${firstName(host.displayName)} te invita a entrenar` };
  const others = members.filter((m) => m.userId !== myId && (m.status === 'invited' || m.status === 'joined')).map((m) => firstName(m.displayName));
  const last = others.pop();
  const names = others.length > 0 ? `${others.join(', ')} y ${last}` : last;
  return { title: names ? `Con ${names}` : 'Entrenar a la vez', value: status === 'live' ? 'En marcha' : 'Sin empezar' };
}
