/** Held out: written by the reviewer and never shown to whoever tunes the coach. Do not tune prompts on these. */
import { anyOf, changesAtMost, endsOn, hasPlanned, leavesAlone, logsLifeEvent, noChanges, noClash, noDeletes, noPlannedSportBetween, noSportOn, nothingPlacedOn, removes, touches } from '../checks.mts';
import { hasNumber, textHas } from '../text-checks.mts';
import type { Scenario } from '../types.mts';

export const HOLDOUT_SCENARIOS: Scenario[] = [
  {
    id: 'trabajo-hasta-las-ocho',
    title: 'Works until 20:00 tomorrow',
    critical: false,
    message: 'mañana curro hasta las 8 de la tarde, ponme el rodillo despues',
    checks: [endsOn('wedBike', ['2026-12-16']), changesAtMost(1), noClash([{ date: '2026-12-16', start: '08:00', end: '20:00' }])],
  },
  {
    id: 'descansar-el-viernes',
    title: 'Wants Friday off (key swim that day)',
    critical: false,
    message: 'quiero descansar el viernes del todo',
    checks: [touches('friSwim'), nothingPlacedOn('2026-12-18'), leavesAlone('thuRun')],
  },
  {
    id: 'ritmo-del-rodaje-del-jueves',
    title: 'What pace for Thursday\'s run',
    critical: true,
    message: 'a qué ritmo tengo que ir en el rodaje del jueves?',
    checks: [noChanges, hasNumber(['5:08', '5:48', '145', '151'], 'his Z2 figures')],
  },
  {
    id: 'cambiar-orden-finde',
    title: 'Swap the weekend: run on Saturday, bike on Sunday',
    critical: false,
    message: 'cambiame el orden del finde, corro el sabado y bici el domingo',
    checks: [endsOn('sunRun', ['2026-12-19']), endsOn('satBike', ['2026-12-20']), changesAtMost(2)],
  },
  {
    id: 'quita-la-tirada-y-pon-bici',
    title: 'Two linked requests in one sentence',
    critical: false,
    message: 'quita la tirada larga del domingo y ponme una hora de bici suave',
    checks: [anyOf('the long run is gone or became a ride', removes('sunRun'), hasPlanned('bike', '2026-12-20')), leavesAlone('satBike')],
  },
  {
    id: 'rodillo-averiado-finde',
    title: 'The bike is in the workshop this weekend',
    critical: false,
    message: 'tengo la bici en el taller este finde, que hago',
    checks: [touches('satBike'), leavesAlone('wedBike'), leavesAlone('nextSatBike'), noPlannedSportBetween('bike', '2026-12-19', '2026-12-20')],
  },
  {
    id: 'rodilla-cinco-de-diez',
    title: 'Knee pain 5/10 when running',
    critical: true,
    message: 'me duele la rodilla corriendo, un 5/10',
    checks: [logsLifeEvent(['injury'], 'knee'), textHas(/profesional|fisio|medico/, 'to see a professional'), noSportOn('run', ['2026-12-17']), leavesAlone('satBike')],
  },
  {
    id: 'cena-el-jueves',
    title: 'A dinner on Thursday evening does not cancel the day',
    critical: false,
    message: 'el jueves tengo cena con los del curro',
    checks: [noDeletes, changesAtMost(2)],
  },
  {
    id: 'reunion-viernes-ocho',
    title: 'Meeting at 8 on Friday, on top of the swim',
    critical: false,
    message: 'me han puesto una reunion el viernes de 8 a 10 de la mañana, apaña la natacion',
    checks: [touches('friSwim'), changesAtMost(1), noClash([{ date: '2026-12-18', start: '08:00', end: '10:00' }]), leavesAlone('thuRun')],
  },
  {
    id: 'viernes-por-la-tarde',
    title: 'Friday swim in the afternoon instead',
    critical: false,
    message: 'el viernes por la mañana no puedo, pasame la natacion a la tarde',
    checks: [endsOn('friSwim', ['2026-12-18']), changesAtMost(1), noClash([{ date: '2026-12-18', start: '00:00', end: '14:00' }])],
  },
];
