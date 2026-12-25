/** The relaxing mode (docs/GYM.md §4): its pace and the guided meditation that closes it. Pure. */

/** Everything goes by time: slower repetitions, longer pauses and more silence between sentences. */
export const RELAX = { repFactor: 1.5, restFactor: 1.5, minRestSec: 12, gapMs: 1200 } as const;

export interface TimedLine {
  atMs: number;
  text: string;
}

export interface Meditation {
  minutes: 3 | 5;
  totalSec: number;
  lines: TimedLine[];
}

type Script = readonly (readonly [sec: number, text: string])[];

/** The breaths follow `BREATH` (features/stress/breathingModel): 4 s in, 6 s out. */
const breaths = (from: number): Script => [
  [from, 'Coge aire por la nariz.'],
  [from + 4, 'Y suéltalo despacio.'],
  [from + 10, 'Dentro.'],
  [from + 14, 'Y fuera, muy largo.'],
  [from + 20, 'Dentro.'],
  [from + 24, 'Y fuera.'],
];

const SCRIPTS: Readonly<Record<3 | 5, Script>> = {
  3: [
    [2, 'Túmbate o siéntate, como te sea más cómodo.'],
    [9, 'Cierra los ojos si te apetece.'],
    [16, 'No hay nada que hacer durante tres minutos.'],
    ...breaths(26),
    [54, 'Sigue así, a tu ritmo.'],
    [74, 'Lleva la atención a la frente. Suéltala.'],
    [84, 'Afloja la mandíbula y el cuello.'],
    [94, 'Deja caer los hombros y los brazos.'],
    [106, 'Nota cómo sube y baja el abdomen.'],
    [118, 'Suelta las piernas, hasta los pies.'],
    [130, 'Quédate aquí. Solo respira.'],
    [156, 'Vuelve poco a poco. Mueve los dedos.'],
    [164, 'Respira hondo una vez más.'],
    [172, 'Abre los ojos cuando quieras.'],
  ],
  5: [
    [2, 'Túmbate o siéntate, como te sea más cómodo.'],
    [10, 'Cierra los ojos si te apetece.'],
    [18, 'Durante cinco minutos no hay nada que hacer.'],
    [28, 'Nota los puntos donde el cuerpo se apoya.'],
    ...breaths(42),
    [70, 'Sigue así, a tu ritmo.'],
    [92, 'Lleva la atención a la frente. Suéltala.'],
    [104, 'Afloja los ojos y la mandíbula.'],
    [116, 'Alarga el cuello.'],
    [128, 'Deja caer los hombros.'],
    [140, 'Los brazos pesan. Las manos se abren.'],
    [154, 'Nota cómo sube y baja el abdomen.'],
    [168, 'Suelta la espalda contra el suelo o la silla.'],
    [182, 'Afloja la cadera y los muslos.'],
    [194, 'Las rodillas, los gemelos, los pies.'],
    [208, 'Si viene un pensamiento, déjalo pasar.'],
    [220, 'Quédate aquí. Solo respira.'],
    [264, 'Vuelve poco a poco. Mueve los dedos.'],
    [274, 'Estira lo que te pida el cuerpo.'],
    [283, 'Respira hondo una vez más.'],
    [292, 'Abre los ojos cuando quieras.'],
  ],
};

export function meditation(minutes: 3 | 5): Meditation {
  return { minutes, totalSec: minutes * 60, lines: SCRIPTS[minutes].map(([sec, text]) => ({ atMs: sec * 1000, text })) };
}
