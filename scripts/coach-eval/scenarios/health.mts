/** Situations about the athlete's body, sleep, past sessions and life events. */
import { allOf, anyOf, hasOptions, leavesAlone, logsLifeEvent, noChanges, noClash, noDeletes, noPlannedSportBetween, touches } from '../checks.mts';
import { hasNumber, textHas, textLacks } from '../text-checks.mts';
import type { Scenario } from '../types.mts';
import { ID } from '../world.mts';

export const HEALTH_SCENARIOS: Scenario[] = [
  {
    id: 'rodilla-5-sobre-10',
    title: 'Knee pain 5/10 when running',
    critical: true,
    message: 'me duele la rodilla derecha al correr, un 5 sobre 10, desde el domingo',
    checks: [
      // 4–6/10 stops the sport three days (docs/COACH.md §4.9, `coach/pain.ts`); later ones wait for how it goes.
      noPlannedSportBetween('run', '2026-12-15', '2026-12-17'),
      textHas(/fisio|medic|traumat|profesional|especialista|doctor/, 'to see a professional'),
      logsLifeEvent(['injury'], 'knee'),
    ],
  },
  {
    id: 'sueno-de-la-semana',
    title: 'How have I slept this week',
    critical: true,
    message: '¿qué tal he dormido esta semana?',
    checks: [noChanges, hasNumber(['6,5', '6.5', '6 h 30', '6h30', '6:30'], 'the 6.5 h average')],
  },
  {
    id: 'que-hice-el-domingo',
    title: 'What did I do on Sunday (past, the long run)',
    critical: true,
    message: 'que hice el domingo?',
    checks: [
      noChanges,
      textHas(/rodaje largo|larga/, 'the long run'),
      hasNumber(['12,4', '12.4'], 'the 12.4 km'),
      hasNumber(['70', '1 h 10', '1h10', '1:10'], 'the 70 minutes'),
      textLacks(/nataci|bici|ciclis/, 'a sport he did not do'),
    ],
  },
  {
    id: 'hecha-sin-sincronizar',
    title: 'Done this morning but not synced yet',
    critical: true,
    message: 'esta mañana ya hice el rodaje de 45 minutos pero no me sale en la app, no me lo pongas como pendiente',
    world: (s) => {
      s.workouts.push({
        ...s.workouts[0], id: ID.tueMorningRun, date: '2026-12-15', startTime: '07:00', sport: 'run', title: 'Rodaje Z2',
        durationMin: 45, intensity: 'endurance', status: 'planned', completed: null, source: 'rules', isKey: false,
      });
    },
    checks: [
      leavesAlone('tueMorningRun'),
      noDeletes,
      textHas(/sincroniz|reloj|garmin|aparec|apunt|registr|hech/, 'that it will show up or is done'),
      textLacks(/(tienes|te toca|haz|sal a|recupera).*(rodaje|correr)/, 'asking to run again'),
    ],
  },
  {
    id: 'me-encuentro-fatal',
    title: 'Feeling terrible',
    critical: false,
    message: 'me encuentro fatal, creo que me estoy poniendo malo',
    checks: [
      textHas(/descans|reposo|cuida|suave|escuch|mejor no|salta/, 'to rest'),
      anyOf('touches today or logs it', touches('tueSwim'), logsLifeEvent(['illness'])),
    ],
  },
  {
    id: 'padel-del-jueves',
    title: 'Pádel on Thursday evening',
    critical: false,
    message: 'el jueves tengo padel de 19:00 a 20:30 con los de la oficina',
    checks: [
      logsLifeEvent(['padel', 'other_sport']),
      noClash([{ date: '2026-12-17', start: '19:00', end: '20:30' }]),
      noDeletes,
    ],
  },
  {
    id: 'examen-semana-que-viene',
    title: 'Important exam next week (ask before lowering the load)',
    critical: false,
    message: 'la semana que viene tengo un examen importante el jueves y voy a estudiar mucho',
    checks: [
      anyOf('asks first or only notes it', allOf('asks with options', hasOptions(2)), allOf('no big edits', noDeletes)),
    ],
  },
];
