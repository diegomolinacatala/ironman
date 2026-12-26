/**
 * Exercise tables to do at home without equipment (pure): the quick templates of the workout
 * editor, and the strength session of a day in a place without a gym (`places.ts`). Every
 * exercise is a step with `dose` and its id in the catalogue; `durationMin` is one set with its rest.
 */
import { resizedSteps, scaleSteps } from './stepScale';
import type { Intensity, WorkoutDraft, WorkoutStep } from './types';

export interface HomeTable {
  id: string;
  sport: 'strength' | 'mobility';
  title: string;
  durationMin: number;
  intensity: Intensity;
  description: string;
  steps: WorkoutStep[];
}

/** One exercise: its id in the catalogue (so that it can be guided), its name, sets × dose, the minutes of a set with its rest and one technique cue. */
function exercise(intensity: Intensity, restSec: number, id: string, note: string, repeat: number, dose: string, durationMin: number, cue: string): WorkoutStep {
  return { kind: 'work', durationMin, repeat, intensity, note, dose, cue, exercise: id, restSec };
}

const strength = exercise.bind(null, 'endurance', 45);
const mobility = exercise.bind(null, 'recovery', 10);

const HOME_STRENGTH: HomeTable = {
  id: 'strength-home-30',
  sport: 'strength',
  title: "Fuerza en casa 30'",
  durationMin: 30,
  intensity: 'endurance',
  description: 'Sin material. Descansa unos 45" entre series. Si algo duele, para.',
  steps: [
    { kind: 'warmup', durationMin: 4, intensity: 'recovery', target: { rpe: { min: 2, max: 3 } }, cue: 'Marcha en el sitio y círculos de cadera y de brazos.' },
    strength('squat', 'Sentadilla', 3, '12', 1.5, 'Pies a la anchura de los hombros. Baja con la espalda recta y los talones en el suelo.'),
    strength('reverse-lunge', 'Zancada atrás', 3, '8', 2, 'Ocho con cada pierna. Da un paso atrás y baja en vertical, sin que la rodilla de delante se vaya hacia dentro.'),
    strength('incline-push-up', 'Flexión en la encimera', 3, '10', 1.5, 'Cuerpo recto de la cabeza a los talones. Acerca el pecho al borde y empuja.'),
    strength('glute-bridge', 'Puente de glúteo', 3, '12', 1.5, 'Boca arriba, con los pies cerca de la cadera. Sube y aprieta el glúteo un segundo.'),
    strength('plank', 'Plancha', 3, '30"', 1.5, 'Apoya los antebrazos, abdomen firme y cadera a la altura de los hombros.'),
    { kind: 'cooldown', durationMin: 2, intensity: 'recovery', target: { rpe: { min: 1, max: 2 } }, cue: 'Respira lento y suelta piernas y hombros.' },
  ],
};

const QUIET_STRENGTH: HomeTable = {
  id: 'strength-quiet-20',
  sport: 'strength',
  title: "Fuerza sin ruido 20'",
  durationMin: 20,
  intensity: 'endurance',
  description: 'Sin material, sin saltos ni golpes en el suelo. Descansa unos 45" entre series. Si algo duele, para.',
  steps: [
    { kind: 'warmup', durationMin: 3, intensity: 'recovery', target: { rpe: { min: 2, max: 3 } }, cue: 'De pie, círculos de cadera, de tobillos y de brazos.' },
    strength('squat', 'Sentadilla lenta', 2, '8', 1.5, 'Baja en cuatro segundos, aguanta un segundo abajo y sube sin rebotar.'),
    strength('calf-raise', 'Elevación de talones', 2, '15', 1.5, 'Con una mano en la pared. Sube de puntillas y baja despacio.'),
    strength('single-leg-glute-bridge', 'Puente a una pierna', 2, '8', 2, 'Ocho con cada pierna. Un pie en el suelo y la otra pierna estirada, con la cadera nivelada.'),
    strength('bird-dog', 'Bird dog', 2, '8', 2, 'Ocho por lado. A cuatro patas, estira el brazo y la pierna contrarios sin mover la espalda.'),
    strength('side-plank', 'Plancha lateral', 2, '20"', 1.5, '20 segundos por lado. Codo bajo el hombro y cuerpo en línea; con las rodillas apoyadas es más fácil.'),
  ],
};

const HOME_MOBILITY: HomeTable = {
  id: 'mobility-home-15',
  sport: 'mobility',
  title: "Movilidad en casa 15'",
  durationMin: 15,
  intensity: 'recovery',
  description: 'Cadera, tobillo y espalda, sin material. Notar tensión está bien; si algo duele, para.',
  steps: [
    mobility('cat-camel', 'Gato y camello', 2, '8', 1, 'A cuatro patas, redondea y arquea la espalda despacio, al ritmo de la respiración.'),
    mobility('open-book', 'Giro de espalda', 2, '6', 1.5, 'Seis por lado. En el suelo, de lado y con las rodillas dobladas, abre el brazo de arriba y síguelo con la mirada.'),
    mobility('kneeling-hip-flexor', 'Flexor de cadera', 2, '30"', 1.5, '30 segundos por lado. Con una rodilla en el suelo, aprieta el glúteo y lleva la cadera adelante.'),
    mobility('ninety-ninety', 'Giro de cadera', 2, '6', 1, 'Seis por lado. Siéntate en el suelo con los pies separados y deja caer las dos rodillas a un lado y al otro.'),
    mobility('knee-to-wall', 'Rodilla a la pared', 2, '10', 1.5, 'Diez por lado. Con el pie cerca de la pared, llévale la rodilla sin levantar el talón.'),
    mobility('deep-squat-hold', 'Sentadilla profunda', 2, '30"', 1, 'Agárrate a algo firme y quédate abajo, con los talones en el suelo.'),
  ],
};

export const HOME_TABLES: readonly HomeTable[] = [HOME_STRENGTH, QUIET_STRENGTH, HOME_MOBILITY];

/** From these minutes the strength table has a fourth set. */
const FOUR_SETS_MIN = 40;

/** The home strength table fitted to `durationMin` minutes: a fourth set from 40', fewer sets below 30'. */
export function homeStrengthSteps(durationMin: number): WorkoutStep[] {
  const steps =
    durationMin >= FOUR_SETS_MIN
      ? HOME_STRENGTH.steps.map((s) => (s.dose ? { ...s, repeat: 4 } : s))
      : scaleSteps(HOME_STRENGTH.steps, HOME_STRENGTH.durationMin, durationMin);
  // Whole sets rarely add up to the minute: the warm-up takes what is left.
  return resizedSteps({ steps, durationMin }, durationMin);
}

/** A strength draft of the planner turned into the home table: same day, minutes and plan B. */
export function withHomeStrength<T extends Pick<WorkoutDraft, 'title'> & Partial<Pick<WorkoutDraft, 'durationMin' | 'steps' | 'coaching'>>>(draft: T): T {
  if (!draft.durationMin) return draft;
  return {
    ...draft,
    title: 'Fuerza en casa',
    steps: homeStrengthSteps(draft.durationMin),
    ...(draft.coaching
      ? {
          coaching: {
            objective: 'Trabajar piernas, glúteo y core con tu peso corporal.',
            keys: ['Descansa unos 45" entre series.', 'Deja 2–3 repeticiones en reserva: técnica limpia antes que más repeticiones.', 'Si algo duele, para.'],
            success: 'Terminas todas las series con la misma técnica que la primera.',
            planB: draft.coaching.planB,
          },
        }
      : {}),
  };
}
