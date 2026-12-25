/**
 * Preventing the usual injuries of swimming, cycling and running (docs/GYM.md §2): the exercises made for it, and what
 * each one of the catalogue that serves the goal looks after.
 */
import type { Exercise, Pose, TriSport } from '../types';

const ALL_FOURS: Pose = { hip: [98, 144], lean: 75, armNear: { to: [142, 176] }, armFar: { to: [138, 176] }, legNear: { to: [67, 175] }, legFar: { to: [64, 175] }, footNear: -90, footFar: -90 };
const PRONE = { hip: [96, 171], lean: 85, legNear: [-90, -90], legFar: [-90, -90], footNear: -90, footFar: -90 } as const;
const HIGH_PLANK = { legNear: { to: [50, 171], depth: 0 }, legFar: { to: [49, 171], depth: 0 }, footNear: 30, footFar: 30 } as const;
const BRIDGE = { hip: [100.5, 145], lean: -124, head: 34, armNear: [86, 86], armFar: [86, 86] } as const;
const ON_WALL = { armNear: { to: [147, 88] }, armFar: { to: [144, 88] } } as const;
const ON_HIPS = { armNear: [-28, 24], armFar: [-28, 24] } as const;
const FRONT = { hip: [120, 114], lean: 0, legNear: { to: [130, 176], depth: 0.3 }, legFar: { to: [110, 176], depth: 0.3 } } as const;

export const PREVENTION: readonly Exercise[] = [
  // --- Running ---------------------------------------------------------------------------------
  {
    id: 'soleus-raise', name: 'Sóleo de pie', kind: 'strength', pattern: 'calf', muscles: { primary: ['calves'], secondary: ['quads'] },
    equipment: [], level: 1, measure: 'reps', repSec: 4, stress: ['calf', 'achilles', 'foot', 'ankle', 'knee'],
    setup: 'De pie frente a una pared, apoya las manos y dobla un poco las rodillas.',
    steps: ['Sube los talones sin estirar las rodillas.', 'Aguanta un segundo arriba y baja contando hasta tres.'],
    care: 'Mantén las rodillas igual de dobladas todo el tiempo.',
    cheers: ['Rodillas dobladas, talones arriba', 'Este músculo aguanta tus tiradas largas', 'Baja en tres tiempos'],
    animation: { view: 'side', props: [{ type: 'wall', x: 152 }], frames: [
      { ...ON_WALL, hip: [106, 122], lean: 5, legNear: { to: [112, 176] }, legFar: { to: [106, 176] } },
      { ...ON_WALL, hip: [113, 111.5], lean: 5, legNear: { to: [119.2, 165.7] }, legFar: { to: [113.2, 165.7] }, footNear: 20, footFar: 20 },
    ] },
  },
  {
    id: 'eccentric-calf-lower', name: 'Gemelo con bajada a un pie', kind: 'strength', pattern: 'calf', muscles: { primary: ['calves'], secondary: [] },
    equipment: [], level: 2, measure: 'reps', perSide: true, repSec: 5, stress: ['calf', 'achilles', 'foot', 'ankle'],
    setup: 'De pie frente a una pared, apoya las manos para el equilibrio.',
    steps: ['Sube de puntillas con los dos pies.', 'Levanta uno y baja solo con el otro, contando hasta cuatro.'],
    care: 'Baja sin prisa hasta apoyar el talón, sin dejarlo caer.',
    cheers: ['Sube con dos, baja con uno', 'La bajada lenta es la que cuenta', 'Cuatro segundos hasta el suelo'],
    easier: 'calf-raise',
    animation: { view: 'side', loop: 'cycle', props: [{ type: 'wall', x: 152 }], frames: [
      { ...ON_WALL, hip: [113, 114.5], lean: 2, legNear: { to: [112, 176] }, legFar: { to: [106, 176] } },
      { ...ON_WALL, hip: [120, 104], lean: 2, legNear: { to: [119.2, 165.7] }, legFar: { to: [113.2, 165.7] }, footNear: 20, footFar: 20 },
      { ...ON_WALL, hip: [120, 104], lean: 2, legNear: { to: [119.2, 165.7] }, legFar: { to: [94, 146] }, footNear: 20, footFar: 18 },
      { ...ON_WALL, hip: [113, 114.5], lean: 2, legNear: { to: [112, 176] }, legFar: { to: [87, 156] }, footFar: 18 },
    ] },
  },
  {
    id: 'single-leg-balance', name: 'Equilibrio a una pierna', kind: 'strength', pattern: 'calf', muscles: { primary: ['calves'], secondary: ['glutes'] },
    equipment: [], level: 1, measure: 'time', perSide: true, stress: ['foot', 'ankle', 'achilles', 'calf', 'knee', 'hip'],
    setup: 'Descalzo si puedes, ponte sobre un pie, cerca de una pared por si hace falta.',
    steps: ['Dobla un poco la rodilla de apoyo y reparte el peso por toda la planta.', 'Aguanta quieto y mira un punto fijo.'],
    care: 'Agarra el suelo con la planta, sin encoger los dedos.',
    cheers: ['Un punto fijo delante y quieto', 'El tobillo aprende a corregir', 'Correr es ir de una pierna a otra'],
    animation: { view: 'front', ms: 1500, frames: [
      { hip: [116, 115], lean: -2, armNear: [58, 66], armFar: [58, 66], legNear: { to: [131, 148], depth: 0.5 }, legFar: { to: [110, 176], depth: 0.3 } },
      { hip: [114, 115], lean: 2, armNear: [70, 78], armFar: [48, 56], legNear: { to: [129, 146], depth: 0.5 }, legFar: { to: [110, 176], depth: 0.3 } },
    ] },
  },
  {
    id: 'balance-reach', name: 'Equilibrio con alcance', kind: 'strength', pattern: 'lunge', muscles: { primary: ['quads', 'glutes'], secondary: ['calves', 'hamstrings'] },
    equipment: [], level: 2, measure: 'reps', perSide: true, repSec: 6, stress: ['knee', 'hip', 'quad', 'foot', 'ankle', 'achilles', 'calf'],
    setup: 'Ponte sobre una pierna, con las manos en la cintura.',
    steps: ['Dobla la rodilla y alarga el otro pie hacia delante, casi rozando el suelo.', 'Vuelve al centro y alárgalo hacia atrás.'],
    care: 'Mantén la rodilla de apoyo en línea con el pie, sin que se vaya hacia dentro.',
    cheers: ['El pie llega lejos, la rodilla quieta', 'Delante, centro y atrás', 'Roza el suelo sin apoyarte'],
    animation: { view: 'side', loop: 'cycle', frames: [
      { ...ON_HIPS, hip: [118, 115], lean: 2, legNear: { to: [118, 176] }, legFar: { to: [122, 166] } },
      { ...ON_HIPS, hip: [111, 125], lean: 14, legNear: { to: [118, 176] }, legFar: { to: [152, 168] } },
      { ...ON_HIPS, hip: [118, 115], lean: 2, legNear: { to: [118, 176] }, legFar: { to: [114, 166] } },
      { ...ON_HIPS, hip: [120, 126], lean: 38, head: -14, legNear: { to: [118, 176] }, legFar: { to: [74, 166] }, footFar: 50 },
    ] },
  },
  {
    id: 'nordic-curl', name: 'Curl nórdico', kind: 'strength', pattern: 'hinge', muscles: { primary: ['hamstrings'], secondary: ['glutes', 'lower_back'] },
    equipment: [], level: 3, measure: 'reps', repSec: 5, stress: ['hamstring', 'knee', 'back', 'calf', 'achilles', 'ankle', 'shoulder'],
    setup: 'De rodillas sobre algo blando, sujeta los talones bajo un sofá firme o pide que te los sujeten.',
    steps: ['Déjate caer hacia delante muy despacio, recto de rodillas a cabeza.', 'Frena todo lo que puedas, para con las manos y empújate para volver.'],
    care: 'No dobles la cadera: baja en bloque y solo hasta donde controles.',
    cheers: ['Frena la caída con los muslos', 'Cuanto más lento, mejor', 'El cuerpo cae en bloque'],
    easier: 'sliding-leg-curl',
    animation: { view: 'side', ms: 1300, frames: [
      { hip: [100, 143], lean: 0, armNear: { to: [117, 106] }, armFar: { to: [115, 106] }, legNear: [0, -90], legFar: [0, -90], footNear: -60, footFar: -60 },
      { hip: [117.8, 148.6], lean: 35, armNear: { to: [160, 124] }, armFar: { to: [158, 124] }, legNear: [-35, -90], legFar: [-35, -90], footNear: -60, footFar: -60 },
      { hip: [128.1, 160.9], lean: 65, head: -10, armNear: { to: [184, 176] }, armFar: { to: [181, 176] }, legNear: [-65, -90], legFar: [-65, -90], footNear: -60, footFar: -60 },
    ] },
  },
  {
    id: 'hip-hike', name: 'Subida de cadera en el cajón', kind: 'strength', pattern: 'glute', muscles: { primary: ['glutes'], secondary: ['obliques', 'calves'] },
    equipment: ['box'], level: 1, measure: 'reps', perSide: true, repSec: 4, stress: ['hip', 'knee', 'ankle', 'foot', 'back'],
    setup: 'Junto a una pared, ponte de lado en el borde de un cajón bajo y estable, con una pierna colgando fuera.',
    steps: ['Con la pierna de apoyo estirada, deja caer la cadera del lado que cuelga.', 'Súbela un poco más que la otra y repite despacio.'],
    care: 'Mueve solo la cadera, sin doblar la rodilla de apoyo.',
    cheers: ['La cadera sube, la rodilla quieta', 'Ese glúteo sujeta cada zancada', 'Baja un poco, sube un poco más'],
    animation: { view: 'front', props: [{ type: 'box', x: 118, y: 158, w: 40 }], frames: [
      { ...ON_HIPS, armNear: [40, -30], armFar: [40, -30], hip: [121, 93], lean: 4, legNear: { to: [130, 153], depth: 0.2 }, legFar: { to: [108, 154], depth: 0 } },
      { ...ON_HIPS, armNear: [40, -30], armFar: [40, -30], hip: [122, 92], lean: -5, legNear: { to: [130, 153], depth: 0.2 }, legFar: { to: [109, 143], depth: 0 } },
    ] },
  },
  // --- Cycling and running ---------------------------------------------------------------------
  {
    id: 'clamshell', name: 'Almeja', kind: 'strength', pattern: 'glute', muscles: { primary: ['glutes'], secondary: [] },
    equipment: [], level: 1, measure: 'reps', perSide: true, repSec: 4, stress: ['hip'],
    setup: 'Túmbate de lado, con las rodillas dobladas y un pie encima del otro.',
    steps: ['Abre la rodilla de arriba sin separar los pies.', 'Para un segundo y ciérrala despacio.'],
    care: 'Mantén la cadera quieta, sin rodar hacia atrás.',
    cheers: ['Pies juntos, rodilla arriba', 'Abre con el lado del glúteo', 'La cadera ni se entera'],
    harder: 'side-lying-leg-raise',
    animation: { view: 'front', frames: [
      { hip: [110, 167], lean: -90, armNear: { to: [90, 176] }, armFar: [96, 96], legNear: { to: [150, 172], depth: 0.1 }, legFar: { to: [150, 168], bend: -1, depth: 0.1 }, footNear: 80, footFar: -80 },
      { hip: [110, 167], lean: -90, armNear: { to: [90, 176] }, armFar: [96, 96], legNear: { to: [150, 172], depth: 0.1 }, legFar: { to: [150, 168], bend: -1, depth: 1 }, footNear: 80, footFar: -80 },
    ] },
  },
  {
    id: 'slow-step-down', name: 'Bajada lenta del cajón', kind: 'strength', pattern: 'lunge', muscles: { primary: ['quads', 'glutes'], secondary: ['calves', 'hamstrings'] },
    equipment: ['box'], level: 2, measure: 'reps', perSide: true, repSec: 5, stress: ['knee', 'hip', 'quad', 'foot', 'ankle', 'achilles', 'calf'],
    setup: 'Súbete a un cajón bajo y estable y quédate sobre una pierna, cerca del borde.',
    steps: ['Baja contando hasta tres, hasta rozar el suelo con el otro talón.', 'Sube empujando solo con la pierna del cajón.'],
    care: 'Lleva la rodilla en línea con el segundo dedo del pie, sin que se meta hacia dentro.',
    cheers: ['La rodilla mira al frente', 'Roza el suelo y vuelve', 'Tres segundos de bajada'],
    easier: 'step-up',
    animation: { view: 'side', ms: 1300, props: [{ type: 'box', x: 84, y: 164, w: 44 }], frames: [
      { ...ON_HIPS, hip: [114, 97], lean: 2, legNear: { to: [114, 158] }, legFar: { to: [126, 152] } },
      { ...ON_HIPS, hip: [106, 115], lean: 18, legNear: { to: [114, 158] }, legFar: { to: [141, 165] }, footFar: 110 },
    ] },
  },
  {
    id: 'copenhagen-knee', name: 'Copenhague con rodilla', kind: 'strength', pattern: 'side_core', muscles: { primary: ['adductors', 'obliques'], secondary: ['glutes', 'shoulders'] },
    equipment: [], level: 2, measure: 'time', perSide: true, stress: ['hip', 'knee', 'shoulder', 'back'],
    setup: 'De lado, apoya el codo en el suelo y la rodilla de arriba en una silla firme, contra la pared.',
    steps: ['Aprieta la rodilla contra la silla y sube la cadera.', 'Junta la pierna de abajo y aguanta.'],
    care: 'Aleja el hombro de la oreja y para si notas un pinchazo en la ingle.',
    cheers: ['La rodilla empuja la silla', 'El interior del muslo te sujeta', 'Cadera alta y respira'],
    easier: 'side-plank', harder: 'copenhagen-plank',
    animation: { view: 'front', ms: 1500, props: [{ type: 'bench', x: 40, y: 152, w: 46 }], frames: [
      { hip: [110, 162], lean: 68, armNear: { to: [172, 176], bend: -1 }, armFar: { to: [106, 145], bend: 1 }, legNear: [-84, -92], legFar: [106, 92] },
      { hip: [110, 150], lean: 80, armNear: { to: [172, 176], bend: -1 }, armFar: { to: [106, 134], bend: 1 }, legNear: [-68, -78], legFar: [90, 90] },
    ] },
  },
  {
    id: 'copenhagen-plank', name: 'Plancha de Copenhague', kind: 'strength', pattern: 'side_core', muscles: { primary: ['adductors', 'obliques'], secondary: ['glutes', 'shoulders'] },
    equipment: [], level: 3, measure: 'time', perSide: true, stress: ['hip', 'knee', 'ankle', 'shoulder', 'back'],
    setup: 'De lado, apoya el codo en el suelo y el pie de arriba en una silla firme, contra la pared.',
    steps: ['Sube la cadera hasta alinear el cuerpo.', 'Junta la pierna de abajo con la de arriba y aguanta.'],
    care: 'No dejes caer la cadera: si baja, vuelve a la versión con la rodilla.',
    cheers: ['Los muslos se buscan', 'Una línea del pie al hombro', 'La pierna de arriba manda'],
    easier: 'copenhagen-knee',
    animation: { view: 'front', ms: 1500, props: [{ type: 'bench', x: 24, y: 152, w: 40 }], frames: [
      { hip: [110, 162], lean: 68, armNear: { to: [172, 176], bend: -1 }, armFar: { to: [106, 145], bend: 1 }, legNear: [-84, -84], legFar: [103, 103] },
      { hip: [110, 151], lean: 79, armNear: { to: [172, 176], bend: -1 }, armFar: { to: [106, 135], bend: 1 }, legNear: [-78, -78], legFar: [91, 91] },
    ] },
  },
  {
    id: 'glute-march', name: 'Puente con marcha', kind: 'strength', pattern: 'glute', muscles: { primary: ['glutes', 'abs'], secondary: ['hamstrings', 'hip_flexors'] },
    equipment: [], level: 2, measure: 'reps', repSec: 4, stress: ['hamstring', 'back', 'hip'],
    setup: 'Túmbate boca arriba, con las rodillas dobladas, y sube la cadera.',
    steps: ['Levanta un pie y lleva la rodilla hacia el pecho.', 'Apóyalo y cambia de pierna, con la cadera siempre arriba.'],
    care: 'Que la cadera no baje ni gire al levantar el pie.',
    cheers: ['La cadera no se mueve del sitio', 'Marcha despacio, sin caerte', 'Un pie y luego el otro'],
    easier: 'glute-bridge',
    animation: { view: 'side', loop: 'cycle', frames: [
      { ...BRIDGE, legNear: { to: [138, 176] }, legFar: { to: [134, 176] } },
      { ...BRIDGE, legNear: { to: [135, 134] }, legFar: { to: [134, 176] }, footNear: 110 },
      { ...BRIDGE, legNear: { to: [138, 176] }, legFar: { to: [134, 176] } },
      { ...BRIDGE, legNear: { to: [138, 176] }, legFar: { to: [135, 134] }, footFar: 110 },
    ] },
  },
  // --- Cycling ---------------------------------------------------------------------------------
  {
    id: 'reverse-plank', name: 'Plancha inversa', kind: 'strength', pattern: 'core', muscles: { primary: ['lower_back', 'glutes'], secondary: ['hamstrings', 'shoulders', 'upper_back'] },
    equipment: [], level: 2, measure: 'time', stress: ['shoulder', 'back', 'hamstring', 'neck'],
    setup: 'Sentado con las piernas estiradas, apoya las manos detrás de la cadera.',
    steps: ['Sube la cadera hasta alinear hombros, cadera y talones.', 'Abre el pecho y aguanta.'],
    care: 'Mira al techo sin dejar caer la cabeza hacia atrás.',
    cheers: ['Justo lo contrario que en la bici', 'Pecho abierto, cadera arriba', 'Empuja el suelo con los talones'],
    animation: { view: 'side', ms: 1500, frames: [
      { hip: [116, 158], lean: -52, head: 22, armNear: { to: [76, 176] }, armFar: { to: [73, 176] }, legNear: { to: [173, 176], depth: 0 }, legFar: { to: [170, 176], depth: 0 }, footNear: 165, footFar: 165 },
      { hip: [117, 149], lean: -63, head: 26, armNear: { to: [76, 175] }, armFar: { to: [74, 175] }, legNear: { to: [172, 176], depth: 0 }, legFar: { to: [169, 176], depth: 0 }, footNear: 160, footFar: 160 },
    ] },
  },
  {
    id: 'quadruped-chin-tuck', name: 'Cuello largo a cuatro patas', kind: 'strength', pattern: 'core', muscles: { primary: ['neck'], secondary: ['upper_back'] },
    equipment: [], level: 1, measure: 'reps', repSec: 5, stress: ['neck', 'knee', 'shoulder'],
    setup: 'Ponte a cuatro patas y mira al suelo, entre las manos.',
    steps: ['Mete la barbilla, como si sacaras papada, y alarga la nuca.', 'Aguanta tres segundos y suelta despacio.'],
    care: 'Mueve solo la cabeza, con suavidad y sin que duela.',
    cheers: ['La nuca se alarga hacia delante', 'Más cuello para ir acoplado', 'Barbilla dentro, hombros quietos'],
    animation: { view: 'side', ms: 1500, frames: [
      { ...ALL_FOURS, head: -26 },
      { ...ALL_FOURS, head: 14 },
    ] },
  },
  // --- Swimming --------------------------------------------------------------------------------
  {
    id: 'wall-external-rotation', name: 'Rotación externa en la pared', kind: 'strength', pattern: 'arms', muscles: { primary: ['shoulders'], secondary: ['upper_back'] },
    equipment: [], level: 1, measure: 'time', perSide: true, stress: ['shoulder'],
    setup: 'De pie, de lado a la pared, dobla el codo y apoya en ella el dorso de la mano.',
    steps: ['Empuja la pared con el dorso, a la mitad de tu fuerza.', 'Aguanta sin mover el cuerpo y respira.'],
    care: 'Deja el codo pegado a las costillas y el hombro lejos de la oreja.',
    cheers: ['Empuja suave, sin parar', 'Un hombro firme aguanta más brazadas', 'El codo no se despega'],
    harder: 'band-external-rotation',
    animation: { view: 'front', ms: 1500, props: [{ type: 'wall', x: 163 }], frames: [
      { ...FRONT, armNear: { to: [156, 97], bend: 1, depth: -1 }, armFar: [28, 8] },
      { ...FRONT, lean: 1.5, armNear: { to: [158, 96], bend: 1, depth: -1 }, armFar: [28, 8] },
    ] },
  },
  {
    id: 'band-high-external-rotation', name: 'Rotación externa con codo alto', kind: 'strength', pattern: 'arms', muscles: { primary: ['shoulders', 'upper_back'], secondary: ['traps'] },
    equipment: ['band'], level: 2, measure: 'reps', repSec: 4, stress: ['shoulder', 'neck'],
    setup: 'Engancha la goma delante, a la altura del pecho, coge las puntas y sube los codos doblados hasta los hombros.',
    steps: ['Sin mover los codos, gira los antebrazos hasta que los dedos apunten al techo.', 'Vuelve despacio, frenando la goma.'],
    care: 'Engánchala a algo firme y da un tirón de prueba. Usa una goma suave.',
    cheers: ['Los codos no bajan', 'Frena la goma al volver', 'Hombros listos para mil brazadas'],
    easier: 'band-external-rotation',
    animation: { view: 'side', props: [{ type: 'wall', x: 210 }], held: { type: 'band', to: [205, 78] }, frames: [
      { hip: [104, 118], lean: 0, armNear: [88, 92], armFar: [88, 92], legNear: { to: [116, 176] }, legFar: { to: [88, 176] } },
      { hip: [104, 118], lean: 0, armNear: [88, 172], armFar: [88, 172], legNear: { to: [116, 176] }, legFar: { to: [88, 176] } },
    ] },
  },
  {
    id: 'scapular-push-up', name: 'Flexión de omóplatos', kind: 'strength', pattern: 'push', muscles: { primary: ['chest', 'shoulders'], secondary: ['abs', 'upper_back'] },
    equipment: [], level: 1, measure: 'reps', repSec: 4, stress: ['shoulder', 'back'],
    setup: 'Ponte en plancha con las manos bajo los hombros. Si te cuesta, apoya las rodillas.',
    steps: ['Con los codos estirados, deja que el pecho baje y se junten los omóplatos.', 'Empuja el suelo hasta separarlos.'],
    care: 'No dobles los codos: el movimiento es pequeño.',
    cheers: ['Empuja el suelo hasta el final', 'Los omóplatos se juntan y se separan', 'Codos rectos, movimiento corto'],
    animation: { view: 'side', frames: [
      { ...HIGH_PLANK, hip: [107, 150], lean: 74, armNear: { to: [150, 176], depth: 0 }, armFar: { to: [147, 176], depth: 0 }, curve: -4 },
      { ...HIGH_PLANK, hip: [107, 147], lean: 67, armNear: { to: [150, 176], depth: 0 }, armFar: { to: [147, 176], depth: 0 }, curve: 5 },
    ] },
  },
  {
    id: 'prone-swimmer', name: 'Nadador boca abajo', kind: 'strength', pattern: 'row', muscles: { primary: ['upper_back', 'shoulders'], secondary: ['lower_back', 'traps', 'lats'] },
    equipment: [], level: 2, measure: 'reps', repSec: 6, stress: ['shoulder', 'neck', 'back'],
    setup: 'Túmbate boca abajo, con los brazos estirados al frente y un poco levantados.',
    steps: ['Lleva los brazos hacia los lados y luego hasta la espalda, sin tocar el suelo.', 'Vuelve al frente por el mismo camino, despacio.'],
    care: 'Mira al suelo y no subas los hombros a las orejas.',
    cheers: ['Nada sin agua', 'Las manos flotan todo el camino', 'Abre, atrás y vuelve'],
    animation: { view: 'side', frames: [
      { ...PRONE, armNear: { to: [179, 151], bend: 1 }, armFar: { to: [177, 151], bend: 1 } },
      { ...PRONE, armNear: { to: [139, 178], bend: 1, depth: 0 }, armFar: { to: [133, 141], bend: 1, depth: 0 } },
      { ...PRONE, armNear: { to: [100, 158], bend: 1, depth: 0.6 }, armFar: { to: [98, 158], bend: 1, depth: 0.6 } },
    ] },
  },
];

export interface Prevents {
  sports: readonly TriSport[];
  /** After «Ayuda a cuidar». */
  what: string;
}

const LEG: readonly TriSport[] = ['bike', 'run'];
const ACHILLES: Prevents = { sports: ['run'], what: 'el gemelo y el tendón de Aquiles' };
const KNEE: Prevents = { sports: LEG, what: 'la rodilla' };
const HIP_KNEE: Prevents = { sports: LEG, what: 'la cadera y la rodilla' };
const HAMSTRING: Prevents = { sports: ['run'], what: 'los isquios' };
const GROIN: Prevents = { sports: ['run'], what: 'la ingle y la cadera' };
const LOWER_BACK: Prevents = { sports: LEG, what: 'la zona lumbar' };
const SHOULDER: Prevents = { sports: ['swim'], what: 'el hombro' };
const UPPER_BACK: Prevents = { sports: ['swim', 'bike'], what: 'los hombros y la espalda alta' };

/** Main work of the goal `prevention`, by exercise id: only what looks after something that these three sports overload. */
export const PREVENTS: Readonly<Record<string, Prevents>> = {
  'calf-raise': ACHILLES, 'single-leg-calf-raise': ACHILLES, 'step-calf-raise': ACHILLES, 'soleus-raise': ACHILLES, 'eccentric-calf-lower': ACHILLES, 'seated-calf-raise': ACHILLES,
  'tibialis-raise': { sports: ['run'], what: 'la espinilla' },
  'single-leg-balance': { sports: ['run'], what: 'el tobillo y el pie' },
  'balance-reach': { sports: ['run'], what: 'el tobillo y la rodilla' },
  'chair-squat': KNEE, 'wall-sit': KNEE, 'split-squat': KNEE, 'step-up': KNEE, 'slow-step-down': KNEE,
  'clamshell': HIP_KNEE, 'side-lying-leg-raise': HIP_KNEE, 'band-hip-abduction': HIP_KNEE, 'band-lateral-walk': HIP_KNEE, 'hip-hike': HIP_KNEE,
  'glute-bridge': LOWER_BACK, 'single-leg-glute-bridge': HIP_KNEE, 'glute-march': LOWER_BACK,
  'hip-hinge': LOWER_BACK, 'single-leg-hinge': HAMSTRING, 'dumbbell-single-leg-rdl': HAMSTRING, 'dumbbell-rdl': HAMSTRING, 'romanian-deadlift': HAMSTRING, 'sliding-leg-curl': HAMSTRING, 'leg-curl': HAMSTRING, 'nordic-curl': HAMSTRING,
  'copenhagen-knee': GROIN, 'copenhagen-plank': GROIN,
  'side-plank-knees': LOWER_BACK, 'side-plank': LOWER_BACK, 'pallof-press-band': LOWER_BACK, 'pallof-press-cable': LOWER_BACK,
  'dead-bug': LOWER_BACK, 'bird-dog': LOWER_BACK, 'reverse-plank': LOWER_BACK,
  'quadruped-chin-tuck': { sports: ['bike'], what: 'el cuello' },
  'wall-external-rotation': SHOULDER, 'band-external-rotation': SHOULDER, 'band-high-external-rotation': SHOULDER, 'scapular-push-up': SHOULDER, 'wall-slide': SHOULDER,
  'prone-ytw': UPPER_BACK, 'prone-swimmer': UPPER_BACK, 'band-pull-apart': UPPER_BACK, 'face-pull': UPPER_BACK, 'reverse-fly': UPPER_BACK,
};
