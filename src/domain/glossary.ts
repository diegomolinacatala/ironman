/**
 * What the technical words of the app mean, for somebody who has never trained with data. Each entry opens
 * from an `InfoButton` next to the word: two or three sentences with what it is, what it is for and why it
 * matters (docs/DESIGN.md §5). They describe what the app computes, so change the text with the maths.
 * No metric trademarks (docs/ARCHITECTURE.md §10) and no promises about health or food. Sources: §42.
 *
 * New term: one entry here, then `<InfoButton term="…" />` beside the word, or the `info` prop of `Section`,
 * `Metric` or `TextField`. `glossary.test.ts` checks the length and the words.
 */
import { LEAGUE } from './score';

export interface GlossaryEntry {
  title: string;
  text: string;
}

export const GLOSSARY = {
  // Thresholds and zones
  ftp: {
    title: 'FTP',
    text: 'Es la potencia media más alta que puedes sostener en bici durante una hora, más o menos, en vatios. Con ella la app calcula tus zonas y los vatios de cada sesión. Si el dato se queda viejo, los entrenos te saldrán demasiado fáciles o demasiado duros.',
  },
  thresholdPace: {
    title: 'Ritmo umbral',
    text: 'Es el ritmo más rápido que puedes sostener corriendo durante una hora, más o menos. Con él la app calcula a qué ritmo van tus rodajes, tus series y la carrera. Actualízalo cuando mejores, para que los ritmos sigan siendo los tuyos.',
  },
  css: {
    title: 'CSS',
    text: 'Es tu velocidad crítica de nado: el ritmo más rápido que puedes sostener mucho rato sin tener que aflojar, en minutos por cada 100 m. Se calcula con dos pruebas a tope, de 400 y de 200 m. En el agua hace de ritmo umbral: con ella la app marca el ritmo de tus series.',
  },
  maxHr: {
    title: 'FC máxima',
    text: 'Son las pulsaciones por minuto más altas a las que llega tu corazón en un esfuerzo a tope. Sirven para calcular tus zonas de pulso si no sabes tu FC umbral. La fórmula de 220 menos la edad es una media y puede fallar en más de diez pulsaciones: vale más un dato medido.',
  },
  thresholdHr: {
    title: 'FC umbral',
    text: 'Son las pulsaciones por minuto que llevas en el esfuerzo más duro que puedes sostener una hora, más o menos. Por encima de ellas el cansancio se acumula mucho más deprisa. Con este dato la app calcula tus zonas de pulso.',
  },
  restingHr: {
    title: 'FC en reposo',
    text: 'Son las pulsaciones por minuto de tu corazón en calma, mejor medidas al despertar. En adultos lo normal es de 60 a 100, y quien entrena resistencia suele tenerlas más bajas. Si un día suben frente a tu media, puede ser por estrés, calor, una mala noche o una enfermedad: es una pista, no un diagnóstico.',
  },
  zones: {
    title: 'Zonas',
    text: 'Son cinco niveles de esfuerzo, del más suave al más duro: recuperación (Z1), fondo (Z2), tempo (Z3), umbral (Z4) y VO2 (Z5). Tus umbrales dan a cada uno su ritmo, su pulso o sus vatios; el RPE es lo que te cuesta, del 1 al 10. Respetarlos hace que lo suave sea suave de verdad y llegues con fuerzas a lo duro.',
  },
  rpe: {
    title: 'Esfuerzo (RPE)',
    text: 'Es lo duro que se hace el entreno entero, del 1, un paseo, al 10, al límite. Completa lo que dice el reloj, porque también recoge el calor, el sueño o el estrés. Si no hay datos del reloj, la app calcula con él la carga de la sesión.',
  },
  intensityModel: {
    title: 'Polarizado y piramidal',
    text: 'Son dos formas de repartir la semana, las dos con la mayor parte suave. En la polarizada, lo demás es duro de verdad; en la piramidal hay más esfuerzo medio, el tempo, y poco muy duro. Ninguna gana siempre: si dudas, deja Automático y el plan decide según la fase.',
  },

  // Load and form
  load: {
    title: 'Carga',
    text: 'Resume en un número lo que exige un entreno: junta duración e intensidad, y una hora al máximo que puedes sostener son 100. Con ella se comparan semanas distintas aunque tengan las mismas horas. Subirla poco a poco le da tiempo al cuerpo a adaptarse.',
  },
  fitness: {
    title: 'Forma física',
    text: 'Es la media de tu carga, lo que te exigen los entrenos, en las últimas seis semanas; pesan más los días recientes. Sube cuando entrenas con constancia y baja cuando paras. Sirve para ver si llegas a la carrera con más base que antes; no dice lo rápido que eres.',
  },
  fatigue: {
    title: 'Fatiga',
    text: 'Es la media de tu carga de la última semana, así que cambia deprisa. Sube con varios días duros seguidos y baja en cuanto descansas. Tenerla alta es normal en las semanas fuertes; lo importante es bajarla antes de competir.',
  },
  freshness: {
    title: 'Frescura',
    text: 'Es tu forma física menos tu fatiga. En positivo, has descansado; en negativo, arrastras cansancio, algo normal cuando entrenas fuerte. Lo que buscas es llegar a la carrera en positivo.',
  },
  intensitySplit: {
    title: 'Reparto de intensidad',
    text: 'Es cómo se reparte tu tiempo entre las zonas, de recuperación, lo más suave, a VO2, lo más duro, según lo que pedía cada sesión; el ritmo de carrera cuenta en la zona de tu prueba. En resistencia lo habitual es que la mayor parte sea suave: así sumas horas y llegas con fuerzas a lo duro.',
  },
  easyRuns: {
    title: 'Rodajes suaves',
    text: 'Son tus carreras tranquilas de este periodo, con su ritmo y su pulso medios. Correr igual de rápido con menos pulso, o más rápido con el mismo, suele indicar que tu resistencia mejora. El calor, las cuestas y el cansancio también mueven el dato: mira la tendencia, no un rodaje suelto.',
  },
  compliance: {
    title: 'Cumplimiento',
    text: 'Es la parte del tiempo previsto que has entrenado; alargar una sesión no compensa otra que falta. Con el 80 % o más la semana cuenta como cumplida, desde el 50 % como desviada y por debajo como muy desviada. Si no llegas semana tras semana, conviene ajustar el plan a tu vida.',
  },

  // Recovery
  recovery: {
    title: 'Recuperación',
    text: 'Junta tres señales de cómo te sientan el entreno y el descanso: VFC, pulso en reposo y sueño, cada una frente a tu rango habitual. Si varias empeoran a la vez durante unos días, conviene aflojar. Es una orientación, no un diagnóstico.',
  },
  hrv: {
    title: 'VFC',
    text: 'Es la variabilidad de la frecuencia cardiaca: lo que cambia el tiempo entre un latido y el siguiente, en milisegundos (ms). Suele bajar con el estrés, el poco sueño o un entreno muy duro, y subir al recuperarte. Compárala solo con tu propia media y mira la tendencia, no un día suelto.',
  },
  readiness: {
    title: 'Disposición',
    text: 'Resume de 0 a 100 cómo llegas hoy al entreno, con tu sueño, tu pulso, tu VFC y lo que respondes por la mañana. Cuanto más baja, más conviene suavizar la sesión. Es una orientación, no un diagnóstico: si te encuentras mal, hazle caso a tu cuerpo.',
  },
  bodyBattery: {
    title: 'Body Battery',
    text: 'Es la energía que te calcula tu reloj Garmin, hasta 100, a partir de tu VFC, el estrés, el sueño y la actividad. Sube cuando descansas y baja cuando te esfuerzas. Sirve para ver si la noche te ha recargado; es una estimación, no una medida exacta.',
  },
  sleepScore: {
    title: 'Puntuación de sueño',
    text: 'Es la nota que tu reloj le pone a la noche, hasta 100, según cuánto y cómo has dormido. Una noche floja importa poco; varias seguidas ayudan a entender por qué te cuesta entrenar. Cada marca la calcula a su manera, así que compárala solo contigo.',
  },

  // Plan
  phases: {
    title: 'Semanas y fases',
    text: 'En las semanas de carga sumas horas poco a poco y, tras dos o tres, una de descarga deja que el cuerpo las asimile. Las fases marcan en qué te centras: base, en la resistencia; construcción, en lo que pide la prueba; pico y afinamiento, en llegar con las piernas frescas. Así cada semana tiene un fin.',
  },
  recoveryWeek: {
    title: 'Descarga',
    text: 'Es una semana con más o menos un 40 % menos de horas, después de dos o tres de carga. Sirve para soltar el cansancio acumulado y que el cuerpo asimile lo entrenado. No es tiempo perdido: sin ella cuesta más sostener el plan.',
  },
  taper: {
    title: 'Afinamiento',
    text: 'Son las últimas semanas antes de la carrera, de una a tres, con menos horas pero sin perder los ratos rápidos. Sirven para quitarte cansancio sin perder forma, y en los estudios suelen mejorar un poco el resultado. No es momento de recuperar entrenos que no hiciste.',
  },
  keySession: {
    title: 'Sesión clave',
    text: 'Es de las sesiones que más te acercan a tu objetivo: hay pocas por semana y en el plan llevan una estrella. Si una semana no llegas a todo, salva estas y recorta de las demás.',
  },
  brick: {
    title: 'Brick',
    text: 'Es una sesión con dos deportes seguidos, casi siempre bici y carrera a pie sin descanso en medio. Sirve para acostumbrar las piernas a correr cuando vienen cansadas de pedalear, como en un triatlón. Que los primeros minutos corriendo se noten raros es normal.',
  },

  // Races and ranking
  prediction: {
    title: 'Previsión',
    text: 'Es el tiempo que puedes esperar en la carrera, del mejor caso al más prudente, calculado sobre todo con tus umbrales. Supone un recorrido llano, sin viento, y que sigues el plan. Sirve para elegir con qué ritmo salir; no es una promesa.',
  },
  score: {
    title: 'Nota',
    text: 'Dice de 0 a 100 cuánto se parece lo hecho a lo previsto: la mitad por la duración y la mitad por la intensidad. Pasarse también resta, porque un día suave hecho fuerte quita fuerzas para el siguiente. No mide quién es más rápido.',
  },
  league: {
    title: 'Puntos del ranking',
    text: `Suma hasta ${LEAGUE.compliance} puntos por hacer tu plan, hasta ${LEAGUE.execution} por la nota media de tus sesiones y hasta ${LEAGUE.consistency} por las veces que entrenas, que se completan con ${LEAGUE.consistencySessions}. Cada cual se mide con su propio plan, así que no gana quien más horas entrena. Hacen falta ${LEAGUE.minSessions} sesiones, y una lesión o enfermedad registrada no penaliza.`,
  },

  // Food
  dayTarget: {
    title: 'Objetivo del día',
    text: 'Es una horquilla de lo que conviene comer ese día, según tu peso y lo que entrenas: los días largos piden más hidratos. Comer lo suficiente ayuda a rendir y a recuperarte. Es una guía para adultos sanos, no una dieta para adelgazar.',
  },
  macros: {
    title: 'Hidratos, proteína y grasa',
    text: 'Los hidratos son el combustible de los esfuerzos largos e intensos, y el cuerpo guarda pocos: por eso los días duros piden más. La proteína repara y mantiene el músculo. La grasa da energía en los esfuerzos suaves y ayuda a absorber varias vitaminas.',
  },
  carbLoading: {
    title: 'Carga de hidratos',
    text: 'Es comer más hidratos de lo normal uno o dos días antes de una carrera larga, para salir con las reservas de los músculos llenas. Tiene sentido en esfuerzos de más de hora y media; en los cortos no hace falta. Ensáyala antes de un entreno largo, para saber qué te sienta bien.',
  },
  carbsPerHour: {
    title: 'Hidratos por hora (g/h)',
    text: 'Son los gramos de hidratos que conviene tomar en cada hora de esfuerzo; un gel suele llevar unos 25. Hasta una hora basta con agua, y cuanto más largo es el entreno, más hacen falta. Sirven para no quedarte sin energía, y conviene ensayarlos para acostumbrar el estómago.',
  },
  sodium: {
    title: 'Sodio',
    text: 'Es la parte de la sal que pierdes al sudar. Conviene reponerlo en esfuerzos de más de dos horas, con calor o si sudas mucho; en los cortos no hace falta. No compensa beber de más: pasarse mucho de agua también es peligroso.',
  },

  // Watch data of one activity: also read on a friend's, so nothing says «tu»
  avgHr: {
    title: 'FC media',
    text: 'Son las pulsaciones por minuto de media en toda la sesión. Dicen si se fue en la zona prevista y, frente a sesiones parecidas, si el mismo ritmo cuesta menos que antes. El calor y el cansancio las suben.',
  },
  normalizedPower: {
    title: 'Potencia normalizada',
    text: 'Es la potencia constante que habría cansado lo mismo que la salida real, con sus cuestas, acelerones y paradas. Por eso casi siempre sale más alta que la media. Cuanto más se parecen las dos, más regular fue el esfuerzo.',
  },
  best20: {
    title: 'Mejores 20 minutos',
    text: 'Es la potencia media más alta sostenida durante 20 minutos seguidos en esta salida. Si fueron a tope, el FTP suele rondar el 95 % de ese dato: sirve para saber si toca actualizarlo.',
  },
  decoupling: {
    title: 'Desacople',
    text: 'Compara la segunda mitad de la sesión con la primera: cuánto más late el corazón para ir al mismo ritmo o a los mismos vatios. En una sesión larga y suave, menos de un 5 % suele indicar buena resistencia. El calor y beber poco también lo suben.',
  },
  efficiency: {
    title: 'Eficiencia',
    text: 'Compara lo rápido que se fue con las pulsaciones que costó, frente a otras sesiones suaves parecidas. Si mejora, se va más deprisa con el mismo pulso, que suele ser señal de más resistencia. Mira la tendencia: el calor y las cuestas también cuentan.',
  },
} satisfies Record<string, GlossaryEntry>;

export type TermId = keyof typeof GLOSSARY;
