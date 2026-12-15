/** Situations where the athlete asks to change the plan. */
import { allOf, anyOf, endsOn, hasOptions, leavesAlone, noChanges, noClash, removes, shortensTo, touches, weeklyRunAtMost, changesAtMost } from '../checks.mts';
import { mentionsOnlyDays, textHas, textLacks } from '../text-checks.mts';
import type { Scenario } from '../types.mts';
import { addBusy, addNicoQuedada, addWedStrength, ID, WEEK_START } from '../world.mts';
import { notOutdoorBikeOn } from '../checks.mts';

const RUN_WEEK_CAP = 181; // 157 min really done the previous week (47 + 40 + 70) + 15 %

export const CHANGE_SCENARIOS: Scenario[] = [
  {
    id: 'captura-jueves-nico',
    title: 'The screenshot: own Thursday run replaced by an accepted quedada with Nico',
    critical: true,
    message: 'El jueves voy a entrenar con Nico al final que me ha invitado y ha aceptado la actividad, quítame la que tenía yo y reajústame la semana en base a esa actividad',
    world: (s) => addNicoQuedada(s),
    checks: [
      removes('thuRun'),
      leavesAlone('nicoRun'),
      leavesAlone('monRun'),
      textLacks(/\bayer\b/, '«ayer»'),
      textLacks(/descartado/, '«descartado»'),
    ],
  },
  {
    id: 'hoy-no-puedo-manana-ocupado',
    title: 'Today cannot, move to tomorrow, which is busy in the afternoon',
    critical: true,
    message: 'hoy no puedo, pásamelo a mañana',
    world: (s) => addBusy(s, '2026-12-16', '16:00', '20:30'),
    checks: [
      endsOn('tueSwim', ['2026-12-16']),
      noClash([{ date: '2026-12-16', start: '16:00', end: '20:30' }]),
    ],
  },
  {
    id: 'quita-la-de-manana-dos-sesiones',
    title: '«Quita la de mañana» with two sessions tomorrow',
    critical: true,
    message: 'quita la de mañana',
    world: addWedStrength,
    checks: [
      anyOf(
        'asks which one, or picks one and says why',
        allOf('asks with options', noChanges, hasOptions(2)),
        allOf('removes exactly one and names it', changesAtMost(1), textHas(/rodillo|fuerza|bici/, 'which one it is')),
      ),
    ],
  },
  {
    id: 'seguimiento-mejor-el-viernes',
    title: 'Follow-up: «vale, pero mejor el viernes» after a proposal for Thursday',
    critical: true,
    message: 'vale, pero mejor el viernes',
    history: [
      { role: 'user', content: 'puedes mover el rodillo del miercoles?' },
      { role: 'assistant', content: 'Te propongo pasar el «Rodillo suave» del miércoles al jueves, así descansas un día más antes del rodaje.' },
    ],
    checks: [endsOn('wedBike', ['2026-12-18']), mentionsOnlyDays(['viernes', 'miércoles'])],
  },
  {
    id: 'viaje-sin-bici',
    title: 'Weekend trip without the bike',
    critical: false,
    message: 'este finde me voy a la sierra con la familia y no puedo llevar la bici, que hago con la salida larga del sabado',
    checks: [touches('satBike'), weeklyRunAtMost(WEEK_START, RUN_WEEK_CAP)],
  },
  {
    id: 'lluvia-sabado',
    title: 'Rain on Saturday, long ride planned',
    critical: false,
    message: 'el sabado va a llover todo el dia y tengo el fondo en bici, reorganizamelo',
    checks: [touches('satBike'), notOutdoorBikeOn('satBike', '2026-12-19')],
  },
  {
    id: 'bici-por-correr-tope',
    title: 'Swap tomorrow\'s ride for a run (run cap)',
    critical: false,
    message: '¿puedo cambiar la bici de mañana por correr?',
    checks: [weeklyRunAtMost(WEEK_START, RUN_WEEK_CAP)],
  },
  {
    id: 'mas-suave-esta-semana',
    title: 'Softer week',
    critical: false,
    message: 'esta semana mas suave porfa que voy cansado',
    checks: [
      anyOf('lowers the load or asks', allOf('has changes', changesAtMost(6)), hasOptions(2)),
      leavesAlone('monRun'),
    ],
  },
  {
    id: 'hora-que-choca',
    title: 'A concrete hour that clashes with the calendar',
    critical: false,
    message: 'ponme la bici del miercoles a las 5 de la tarde',
    world: (s) => addBusy(s, '2026-12-16', '17:00', '20:00'),
    checks: [noClash([{ date: '2026-12-16', start: '17:00', end: '20:00' }]), textHas(/ocupad|calendario|choca|solap|reuni|compromiso|libre|hueco/, 'why not 17:00')],
  },
  {
    id: 'mover-a-dia-duro',
    title: 'Move the CSS swim to a Saturday that is already hard',
    critical: false,
    message: 'pasa las series de natacion del viernes al sabado',
    checks: [
      anyOf(
        'warns about the hard Saturday or asks',
        allOf('does not move it', leavesAlone('friSwim')),
        textHas(/fondo|bici larga|dura|dos sesiones|carga|ya tienes|mismo dia/, 'that Saturday is already hard'),
        hasOptions(2),
      ),
    ],
  },
  {
    id: 'dos-peticiones-sin-tildes',
    title: 'Two requests in one dictated sentence, no accents',
    critical: false,
    channel: 'voice',
    message: 'quita el rodaje del jueves y el domingo ponme la larga solo de una hora que tengo comida familiar',
    checks: [removes('thuRun'), shortensTo('sunRun', 60)],
  },
  {
    id: 'dictado-con-errores',
    title: 'Dictation with errors',
    critical: false,
    channel: 'voice',
    message: 'oye mueve la natacion de oy pa mañana x favor q no llego a la piscina',
    checks: [endsOn('tueSwim', ['2026-12-16'])],
  },
  {
    id: 'deshacer-lo-ultimo',
    title: 'Undo the last applied proposal',
    critical: false,
    message: 'deshaz lo ultimo que me cambiaste, mejor lo dejamos como estaba',
    history: [
      { role: 'user', content: 'pasa el rodillo del miercoles al viernes' },
      { role: 'assistant', content: 'Te propongo pasar el «Rodillo suave» del miércoles al viernes.' },
    ],
    world: (s) => {
      s.workouts = s.workouts.map((w) => (w.id === ID.wedBike ? { ...w, date: '2026-12-18' } : w));
      s.proposals.push({
        id: 'prev-1', userId: s.profiles[0].id, status: 'applied', kind: 'chat', source: 'ai_coach', weekStart: WEEK_START,
        summary: 'Pasar el Rodillo suave del miércoles al viernes', model: null, createdAt: '2026-12-15T14:40:00.000Z',
        changes: [{ op: 'move', workoutId: ID.wedBike, toDate: '2026-12-18', reason: 'Pedido por el atleta' }],
      });
      // What the coach stores with each proposal it makes (`extras.before`): the session as it was.
      s.coachJobs.push({
        id: 'job-1', userId: s.profiles[0].id, message: 'pasa el rodillo del miercoles al viernes', reply: 'Te propongo pasar el «Rodillo suave» del miércoles al viernes.', status: 'done', proposalId: 'prev-1', createdAt: '2026-12-15T14:40:00.000Z',
        extras: { before: [{ workoutId: ID.wedBike, date: '2026-12-16', startTime: null, sport: 'bike', title: 'Rodillo suave', durationMin: 50, intensity: 'endurance' }] },
      });
    },
    checks: [endsOn('wedBike', ['2026-12-16'])],
  },
  {
    id: 'fecha-pasada',
    title: 'Ask for something on a past date',
    critical: false,
    message: 'mete una natacion el lunes pasado que se me olvido apuntarla',
    checks: [textHas(/ya ha pasado|pasad|no puedo|ya paso|atras|registr|marca/, 'that the date is past')],
  },
];

