/** Demo of «Cerca de ti»: real races of Castelló, València and around, with an example registration state. */
import { addDays } from '@/domain/dates';
import { estimatedDate } from '@/domain/raceFit';
import type { ISODate, RaceEvent, RaceTier } from '@/domain/types';

import type { Repository } from '../../repository';
import { notFound, requireMe, type DemoDeps } from './common';

const CASTELLO = { city: 'Castelló de la Plana', province: 'Castellón', lat: 39.986, lon: -0.0374 };
const VALENCIA = { city: 'València', province: 'Valencia', lat: 39.47, lon: -0.3764 };

type Seed = Omit<RaceEvent, 'date' | 'dateConfirmed' | 'opensOn' | 'registration' | 'entry'> & Partial<Pick<RaceEvent, 'registration' | 'entry'>> & { day: ISODate; opensIn?: number };

const RACES: readonly Seed[] = [
  { id: '10k-facsa-castello', name: '10K FACSA Castelló', ...CASTELLO, options: [{ kind: 'run', km: 10 }], day: '2027-02-14', registration: 'open', web: 'https://www.10kcastellon.es/', entry: 'https://www.rockthesport.com/es/evento/10kcastello' },
  { id: 'marato-bp-castello', name: 'Marató bp Castelló', ...CASTELLO, options: [{ kind: 'run', km: 42.2 }], day: '2027-02-14', registration: 'open', web: 'https://www.maratonbpcastellon.com/', entry: 'https://www.rockthesport.com/es/evento/marato-bp-castello-2027' },
  { id: 'media-maraton-castello', name: 'Media Maratón de Castelló', ...CASTELLO, options: [{ kind: 'run', km: 21.1 }], day: '2027-01-31', registration: 'sold_out', web: 'https://www.mediamaratoncastellon.com/' },
  { id: 'infinitri-113-peniscola', name: 'Infinitri 113 Peñíscola', city: 'Peníscola', province: 'Castellón', lat: 40.358, lon: 0.406, options: [{ kind: 'triathlon', format: 'half' }], day: '2027-04-25', web: 'https://www.infinitri.es/' },
  { id: 'infinitri-burriana', name: 'Infinitri Burriana', city: 'Borriana', province: 'Castellón', lat: 39.889, lon: -0.084, options: [{ kind: 'triathlon', format: 'sprint' }, { kind: 'triathlon', format: 'olympic' }], day: '2027-06-05', opensIn: 12, registration: 'soon', web: 'https://www.infinitri.es/' },
  { id: '10k-valencia', name: '10K Valencia Ibercaja', ...VALENCIA, options: [{ kind: 'run', km: 10 }], day: '2027-01-10', registration: 'sold_out', web: 'https://www.10kvalencia.com/' },
  { id: 'maraton-valencia', name: 'Maratón Valencia Trinidad Alfonso', ...VALENCIA, options: [{ kind: 'run', km: 42.2 }], day: '2027-12-05', web: null, entry: 'https://www.valenciaciudaddelrunning.com/maraton/maraton/' },
  { id: 'valencia-duatlon-by-mtri', name: 'València Duatlón by MTRI', ...VALENCIA, options: [{ kind: 'duathlon', format: 'sprint' }], day: '2027-02-20', registration: 'open', web: 'https://mediterraneatriatlon.com/', entry: 'https://www.rockthesport.com/es/evento/valencia-duatlon-by-mtri-2027' },
];

export function demoRaceEvents(today: ISODate): RaceEvent[] {
  return RACES.map(({ day, opensIn, registration = 'unknown', entry = null, ...race }) => {
    const confirmed = day >= today;
    return { ...race, entry, date: estimatedDate(day, today), dateConfirmed: confirmed, registration, opensOn: opensIn === undefined ? null : addDays(today, opensIn) };
  });
}

export function racesNearDemo({ store }: DemoDeps): Pick<Repository, 'listRaceEvents' | 'answerRaceNotice'> {
  return {
    async listRaceEvents() {
      await requireMe(store);
      return demoRaceEvents(store.clock().today);
    },
    /** Same as `answer_race_notice` on the server. */
    async answerRaceNotice(notificationId, yes) {
      const me = await requireMe(store);
      await store.update((db, clock) => {
        const notice = db.notifications.find((n) => n.id === notificationId && n.userId === me && n.type === 'race_open');
        const question = notice?.data.question;
        if (!notice || typeof question !== 'string') throw notFound('Este aviso ya no existe');
        return {
          db: {
            ...db,
            notifications: db.notifications.map((n) => (n === notice ? { ...n, data: { ...n.data, answer: yes }, readAt: n.readAt ?? clock.now } : n)),
            profiles: db.profiles.map((p) => {
              if (p.id !== me) return p;
              if (question === 'openings') return { ...p, notificationPrefs: { ...p.notificationPrefs, raceOpenings: yes } };
              return { ...p, notificationPrefs: { ...p.notificationPrefs, raceOpenings: yes || p.notificationPrefs.raceOpenings }, racePrefs: { ...p.racePrefs, tiers: { ...p.racePrefs?.tiers, [question as RaceTier]: yes } } };
            }),
          },
          result: undefined,
        };
      });
    },
  };
}
