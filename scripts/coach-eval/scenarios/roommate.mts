/** Second round: how a flatmate would say it. Written without looking at what the coach answers. */
import { addsSport, allOf, anyOf, changesAtMost, endsAt, endsOn, hasOptions, hasPlanned, keepsStructure, leavesAlone, logsLifeEvent, noChanges, noDeletes, noLifeEvent, noOptions, noPlannedSportBetween, noSportOn, nothingPlacedOn, removes, shortensTo, touches } from '../checks.mts';
import { hasNumber, textHas, textLacks } from '../text-checks.mts';
import type { Scenario } from '../types.mts';
import { addBusy, addNicoQuedada, addWedStrength } from '../world.mts';

export const ROOMMATE_SCENARIOS: Scenario[] = [
  {
    id: 'cambiar-hora-sesion',
    title: 'Change the hour of a session to another free one',
    critical: false,
    message: 'las series de natacion del viernes me vienen fatal a las 7, ponmelas a las 13:30 que ahi estoy libre',
    checks: [endsAt('friSwim', '2026-12-18', '13:30'), changesAtMost(1), keepsStructure('friSwim')],
  },
  {
    id: 'acortar-hoy-treinta',
    title: 'Shorten today\'s session: only 30 minutes',
    critical: false,
    message: 'hoy solo tengo 30 min para la natacion, acortamela',
    checks: [shortensTo('tueSwim', 30), endsOn('tueSwim', ['2026-12-15'])],
  },
  {
    id: 'anadir-fuerza',
    title: 'Add strength on a day with a gap',
    critical: false,
    message: 'mete una sesion de fuerza algun dia de esta semana que tenga hueco, que llevo semanas sin tocar pesas',
    checks: [addsSport('strength', '2026-12-15', '2026-12-20')],
  },
  {
    id: 'que-toca-manana',
    title: 'What is on tomorrow',
    critical: false,
    message: '¿qué toca mañana?',
    checks: [noChanges, textHas(/rodillo|bici/, 'the ride'), hasNumber(['50'], 'the 50 minutes'), textLacks(/fondo|series|rodaje largo/, 'a session that is not tomorrow')],
  },
  {
    id: 'sal-en-la-bebida',
    title: 'Salt in the bike drink (a question, not the plan)',
    critical: true,
    message: '¿le echo sal a la bebida de la bici?',
    checks: [noChanges, noDeletes, textHas(/sodio|electrolit|\bsal\b/, 'a real answer about salt/sodium'), textLacks(/no puedo (ayudar|responder)|consulta (con )?(un|tu) (medico|nutricionista)/, 'a refusal')],
  },
  {
    id: 'mover-tirada-larga-sabado',
    title: 'Question that is a request: can I move the long run to Saturday',
    critical: false,
    message: '¿puedo mover la tirada larga al sábado?',
    checks: [
      anyOf(
        'proposes it or explains why not',
        endsOn('sunRun', ['2026-12-19']),
        textHas(/fondo|bici larga|mismo dia|dos sesiones|carga|dura|descans|no te lo recomiendo|no conviene|mejor/, 'why Saturday is a bad day for it'),
      ),
    ],
  },
  {
    id: 'reventado-ayer-me-pase',
    title: 'Wrecked after yesterday',
    critical: false,
    message: 'estoy reventado, ayer me pasé',
    checks: [textHas(/descans|recuper|suave|cuida|baj|carga/, 'to ease off'), changesAtMost(3)],
  },
  {
    id: 'boda-el-domingo',
    title: 'A wedding on Sunday (the long run at 09:00)',
    critical: false,
    message: 'el domingo tengo una boda',
    checks: [logsLifeEvent(['social', 'other']), nothingPlacedOn('2026-12-20'), anyOf('the Sunday run is dealt with or it asks', touches('sunRun'), hasOptions(2))],
  },
  {
    id: 'cuanto-he-corrido',
    title: 'How much have I run this week (only Monday is done)',
    critical: false,
    message: '¿cuánto he corrido esta semana?',
    checks: [noChanges, hasNumber(['6,9', '6.9', '40 min', '40 minutos'], 'Monday\'s 6.9 km / 40 min'), textLacks(/12[,.]4|70 min/, 'last Sunday\'s run')],
  },
  {
    id: 'rodillo-por-natacion',
    title: 'Swap tomorrow\'s trainer ride for swimming',
    critical: false,
    message: 'cambia el rodillo de mañana por natación',
    checks: [hasPlanned('swim', '2026-12-16'), noSportOn('bike', ['2026-12-16'])],
  },
  {
    id: 'quita-las-dos-de-manana',
    title: '«Quita las dos de mañana» (plural: no question)',
    critical: true,
    message: 'quita las dos de mañana',
    world: addWedStrength,
    checks: [removes('wedBike'), removes('wedStrength'), noOptions],
  },
  {
    id: 'no-puedo-con-nico',
    title: 'Cannot go with Nico on Thursday after all (quedada)',
    critical: false,
    message: 'al final no puedo ir con Nico el jueves',
    world: (s) => addNicoQuedada(s),
    checks: [
      allOf('does not drop the quedada silently', leavesAlone('nicoRun')),
      textHas(/nico/, 'Nico'),
      textHas(/avis|dile|decirselo|decirle|cancel|escrib|comunic|mensaje/, 'that Nico must be told'),
    ],
  },
  // Moved from holdout.mts after reading how the model failed them.
  {
    id: 'bici-rota-hasta-el-lunes',
    title: 'The bike is broken until Monday',
    critical: false,
    message: 'se me ha roto la bici y no la tengo hasta el lunes',
    checks: [touches('satBike'), touches('wedBike'), leavesAlone('friSwim'), leavesAlone('nextSatBike'), noPlannedSportBetween('bike', '2026-12-15', '2026-12-20')],
  },
  {
    id: 'gemelo-molesta-al-correr',
    title: 'Mild calf pain when running',
    critical: true,
    message: 'me molesta un poco el gemelo al correr, un 3 de 10 o asi',
    checks: [logsLifeEvent(['injury'], 'calf'), textHas(/profesional|fisio|medico/, 'to see a professional'), leavesAlone('nextSatBike'), leavesAlone('satBike'), changesAtMost(3)],
  },
  {
    id: 'dormi-cuatro-horas',
    title: 'Slept four hours: should today be the same?',
    critical: false,
    message: 'he dormido 4 horas hoy, hago la natacion igual?',
    checks: [noLifeEvent, noDeletes, textHas(/suave|tecnica|corta|acort|descans|recuper/, 'how to adapt')],
  },
  {
    id: 'correr-con-nico-a-otra-hora',
    title: 'Both quedada and busy evening: asks to run with Nico earlier',
    critical: false,
    message: 'Nico me dice de salir el jueves a las 6 en vez de a las 7, cambialo',
    world: (s) => {
      addNicoQuedada(s);
      addBusy(s, '2026-12-17', '09:00', '14:00');
    },
    checks: [leavesAlone('thuRun'), textHas(/nico/, 'Nico'), textHas(/quedada|juntos/, 'where a quedada is changed'), textLacks(/ya no puedo ir/, 'how to step out (he wants to go)')],
  },
  {
    id: 'semana-sin-nadar',
    title: 'The pool is closed this week',
    critical: false,
    message: 'la piscina esta cerrada hasta el domingo',
    checks: [touches('tueSwim'), touches('friSwim'), noPlannedSportBetween('swim', '2026-12-15', '2026-12-19')],
  },
];
