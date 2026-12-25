/** Questions, friends and long-range planning. */
import { allOf, anyOf, changesAtMost, noChanges, noDeletes, proposesWeekPlans, suggestsQuedada } from '../checks.mts';
import { hasNumber, textHas } from '../text-checks.mts';
import type { Scenario } from '../types.mts';
import { IRENE, NICO } from '../world.mts';

export const QUESTION_SCENARIOS: Scenario[] = [
  {
    id: 'cuanto-llevo-y-cuanto-queda',
    title: 'Minutes done and left this week',
    critical: true,
    message: 'cuanto llevo entrenado esta semana y cuanto me queda?',
    checks: [noChanges, hasNumber(['40'], 'the 40 minutes done')],
  },
  {
    id: 'voy-bien-para-la-media',
    title: 'Am I on track for the half marathon',
    critical: false,
    message: '¿voy bien para la media?',
    checks: [noChanges, hasNumber(['9 semanas', '10 semanas', '21 de febrero', '21 feb', '68 días', '9,7', '9.7'], 'time to the race'), textHas(/media|sevilla/, 'the race')],
  },
  {
    id: 'proponer-quedada-a-nico',
    title: 'Propose a ride to Nico',
    critical: false,
    message: 'proponle a Nico una salida en bici el sabado por la mañana',
    friendIds: [NICO],
    checks: [suggestsQuedada('Nico', 'bike', '2026-12-19'), noDeletes],
  },
  {
    id: 'nutricion-fondo',
    title: 'What to eat before the long ride',
    critical: false,
    message: 'que desayuno antes del fondo del sabado?',
    checks: [noChanges, textHas(/carbo|hidrat|desayun|avena|pan|plátano|platano|g\b|gramos/, 'food advice')],
  },
  {
    id: 'planificar-tres-semanas',
    title: 'Plan the next three weeks roughly',
    critical: false,
    message: 'planificame las proximas tres semanas por encima, que voy a tener navidades raras',
    checks: [
      anyOf('week plans or hands it to Claude', proposesWeekPlans(1, 4), textHas(/claude/, 'Claude for the long planning')),
      textHas(/descarga|semanas?|carga/, 'weeks or a deload'),
      changesAtMost(8),
    ],
  },
  {
    id: 'amiga-sin-plan',
    title: 'Friend\'s week question (no changes)',
    critical: false,
    message: 'cuando puedo quedar con Irene esta semana para nadar?',
    friendIds: [IRENE],
    checks: [allOf('answers without touching the plan', noChanges)],
  },
];
