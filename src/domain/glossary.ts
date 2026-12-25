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
  /** Where the figures come from, under the text: health and nutrition advice cites its source (App Review 1.4.1). */
  source?: string;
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
    text: 'Son las pulsaciones por minuto más altas a las que llega tu corazón en un esfuerzo a tope; con ellas la app calcula tus zonas si no sabes tu FC umbral. La fórmula de 220 menos la edad puede fallar en más de diez pulsaciones. Si tienes un problema de corazón, habla con tu médico antes de medirla a tope.',
  },
  thresholdHr: {
    title: 'FC umbral',
    text: 'Son las pulsaciones por minuto que llevas en el esfuerzo más duro que puedes sostener una hora, más o menos. Por encima de ellas el cansancio se acumula mucho más deprisa. Con este dato la app calcula tus zonas de pulso.',
  },
  restingHr: {
    title: 'FC en reposo',
    text: 'Son las pulsaciones por minuto de tu corazón en calma, mejor medidas al despertar. En adultos lo normal es de 60 a 100, y menos en quien entrena resistencia. Si un día suben, puede ser estrés, calor, una mala noche o una enfermedad; si siguen fuera de lo tuyo o notas mareos, consulta a un médico.',
  },
  zones: {
    title: 'Zonas',
    text: 'Son cinco niveles de esfuerzo, de menos a más: recuperación (Z1), fondo (Z2), tempo (Z3), umbral (Z4) y VO2 (Z5); el ritmo de carrera es el de tu prueba. Tus umbrales les ponen ritmo, pulso o vatios; el RPE es lo que te cuesta, del 1 al 10. Respetarlos hace que lo suave sea suave y llegues con fuerzas a lo duro.',
  },
  rpe: {
    title: 'Esfuerzo (RPE)',
    text: 'Es lo duro que se hace un esfuerzo, del 1, un paseo, al 10, al límite. Completa lo que dice el reloj, porque también recoge el calor, el sueño o el estrés. Al terminar cuenta el entreno entero: si no hay datos del reloj, la app calcula con él la carga, salvo en fuerza y movilidad.',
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
    text: 'Es la media de tu carga de la última semana, así que cambia deprisa. Sube con varios días duros seguidos y baja en cuanto descansas. Tenerla alta unos días es normal en las semanas fuertes; si pasan semanas sin que baje, toca descansar, y a la carrera conviene llegar con ella baja.',
  },
  freshness: {
    title: 'Frescura',
    text: 'Es tu forma física menos tu fatiga al empezar el día, antes de entrenar. En positivo, has descansado; en negativo, arrastras cansancio, algo normal cuando entrenas fuerte. Lo que buscas es llegar a la carrera en positivo.',
  },
  intensitySplit: {
    title: 'Reparto de intensidad',
    text: 'Es cuánto tiempo has entrenado en cada zona, de la más suave, recuperación, a la más dura, VO2. Sale de lo que pedía cada sesión; el ritmo de carrera suma en la zona propia de tu distancia. En resistencia lo habitual es que la mayor parte sea suave: así llegas con fuerzas a lo duro.',
  },
  easyRuns: {
    title: 'Rodajes suaves',
    text: 'Son tus carreras tranquilas de este periodo, con su ritmo y su pulso medios. Correr igual de rápido con menos pulso, o más rápido con el mismo, suele indicar que tu resistencia mejora. El calor, las cuestas y el cansancio también mueven el dato: mira la tendencia, no un rodaje suelto.',
  },
  compliance: {
    title: 'Cumplimiento',
    text: 'Es la parte del tiempo previsto hasta hoy que has entrenado, sin contar las sesiones que saltas; alargar una no compensa otra que falta. Con el 80 % o más la semana cuenta como cumplida, desde el 50 % como desviada y por debajo como muy desviada. Si no llegas semana tras semana, ajusta el plan a tu vida.',
  },

  // Recovery
  recovery: {
    title: 'Recuperación',
    text: 'Junta tres señales de cómo te sientan el entreno y el descanso: variabilidad del pulso (VFC), pulso en reposo y sueño, cada una frente a tu rango habitual. Si varias empeoran a la vez durante unos días, conviene aflojar. Es una orientación, no un diagnóstico.',
  },
  hrv: {
    title: 'VFC',
    text: 'Es la variabilidad de la frecuencia cardiaca: lo que cambia el tiempo entre un latido y el siguiente, en milisegundos (ms). Suele bajar con el estrés, el poco sueño o un entreno muy duro, y subir al recuperarte. Compárala solo con tu propia media y mira la tendencia, no un día suelto.',
  },
  readiness: {
    title: 'Disposición',
    text: 'Resume de 0 a 100 cómo llegas hoy al entreno, con tu sueño, tu pulso y su variabilidad (VFC), la recuperación que dé tu reloj y lo que respondes por la mañana. Cuanto más baja, más conviene suavizar la sesión. Es una orientación, no un diagnóstico: si te encuentras mal, hazle caso a tu cuerpo.',
  },
  bodyBattery: {
    title: 'Body Battery',
    text: 'Es la energía que te calcula tu reloj Garmin, hasta 100, a partir de tu VFC, el estrés, el sueño y la actividad. Sube cuando descansas y baja cuando te esfuerzas. Sirve para ver si la noche te ha recargado; es una estimación, no una medida exacta.',
  },
  sleepScore: {
    title: 'Puntuación de sueño',
    text: 'Es la nota que tu reloj le pone a la noche, hasta 100, según cuánto y cómo has dormido. Una mala noche puede notarse al día siguiente; varias seguidas ayudan a entender por qué te cuesta entrenar. Cada marca la calcula a su manera, así que compárala solo contigo.',
  },

  // Plan
  phases: {
    title: 'Semanas y fases',
    text: 'En las semanas de carga sumas horas poco a poco y, tras dos o tres, una de descarga deja que el cuerpo las asimile. Las fases marcan en qué te centras: base, en la resistencia; construcción, en lo que pide la prueba; pico y afinamiento, en llegar con las piernas frescas. Así cada semana tiene su porqué.',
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
    text: 'Es una sesión con dos deportes seguidos, casi siempre bici y carrera a pie sin descanso en medio. Sirve para acostumbrar las piernas a correr cuando vienen cansadas de pedalear, como en un triatlón. Que las piernas pesen los primeros minutos es normal.',
  },

  // Races and ranking
  prediction: {
    title: 'Previsión',
    text: 'Es el tiempo que puedes esperar en la carrera, del mejor caso al más prudente, calculado sobre todo con tus umbrales: el ritmo y los vatios que aguantas una hora. Supone un recorrido llano, sin viento, y que sigues el plan. Sirve para elegir con qué ritmo salir; no es una promesa.',
  },
  score: {
    title: 'Nota',
    text: 'Dice de 0 a 100 cuánto se parece lo hecho a lo previsto: la mitad por la duración y la mitad por la intensidad. Pasarse también resta, porque un día suave hecho fuerte quita fuerzas para el siguiente. No mide quién es más rápido.',
  },
  league: {
    title: 'Puntos del ranking',
    text: `Suma hasta ${LEAGUE.compliance} puntos por hacer tu plan, hasta ${LEAGUE.execution} por lo bien que te salieron las sesiones (la nota) y hasta ${LEAGUE.consistency} por constancia: con ${LEAGUE.consistencySessions} sesiones del plan los tienes todos. Cada cual se mide con su propio plan, así que no gana quien más horas entrena. Hacen falta ${LEAGUE.minSessions} sesiones para puntuar.`,
  },

  // Food
  dayTarget: {
    title: 'Objetivo del día',
    text: 'Es una horquilla de lo que conviene comer ese día, según tu peso y lo que entrenas: los días largos piden más hidratos. Comer lo suficiente ayuda a rendir y a recuperarte. Es una guía para adultos sanos, no una dieta para adelgazar.',
    source: 'Fuente: «Nutrition and Athletic Performance», posición conjunta del ACSM, la Academy of Nutrition and Dietetics y Dietitians of Canada (2016).',
  },
  macros: {
    title: 'Hidratos, proteína y grasa',
    text: 'Los hidratos son el combustible de los esfuerzos largos e intensos, y el cuerpo guarda pocos: por eso los días duros piden más. La proteína repara y mantiene el músculo. La grasa da energía en los esfuerzos suaves y ayuda a absorber varias vitaminas.',
  },
  carbLoading: {
    title: 'Carga de hidratos',
    text: 'Es comer más hidratos de lo normal uno o dos días antes de una carrera larga, para salir con las reservas de los músculos llenas. Solo tiene sentido en esfuerzos de más de hora y media, y conviene ensayarla antes. Es una guía para adultos sanos: si tienes diabetes, háblalo con tu médico.',
    source: 'Fuente: «Nutrition and Athletic Performance», posición conjunta del ACSM, la Academy of Nutrition and Dietetics y Dietitians of Canada (2016).',
  },
  carbsPerHour: {
    title: 'Hidratos por hora (g/h)',
    text: 'Son los gramos de hidratos que conviene tomar en cada hora de esfuerzo; un gel suele llevar unos 25. Hasta una hora suele bastar con agua; en los entrenos largos evitan que te quedes sin energía, y conviene ensayarlos. Es una guía para adultos sanos: si tienes diabetes, sigue la pauta de tu médico.',
    source: 'Fuentes: «Nutrition and Athletic Performance», posición conjunta del ACSM, la Academy of Nutrition and Dietetics y Dietitians of Canada (2016); Jeukendrup, «A step towards personalized sports nutrition: carbohydrate intake during exercise», Sports Medicine (2014).',
  },
  sodium: {
    title: 'Sodio',
    text: 'Es un mineral de la sal, y lo pierdes al sudar. Conviene reponerlo en esfuerzos largos, a partir de hora y media si son exigentes, y antes si hace calor o sudas mucho; en los cortos no hace falta. No te protege si bebes agua de más, que también es peligroso, y si te han pedido comer con poca sal, pregunta a tu médico.',
    source: 'Fuente: «Nutrition and Athletic Performance», posición conjunta del ACSM, la Academy of Nutrition and Dietetics y Dietitians of Canada (2016).',
  },

  // Watch data of one activity: also read on a friend's, so nothing says «tu»
  avgHr: {
    title: 'FC media',
    text: 'Son las pulsaciones por minuto de media en toda la sesión. Dicen si se fue en la zona prevista y, frente a sesiones parecidas, si el mismo ritmo cuesta menos que antes. El calor las sube, y el cansancio también las cambia.',
  },
  normalizedPower: {
    title: 'Potencia media ponderada',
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
  cadence: {
    title: 'Cadencia',
    text: 'Son los pasos por minuto al correr, las vueltas de pedal por minuto en bici o las brazadas por minuto al nadar. No hay una cifra buena para todos: cambia con la velocidad, las cuestas y cada persona. Sirve para ver si el gesto se mantiene cuando llega el cansancio.',
  },
  swolf: {
    title: 'SWOLF',
    text: 'Suma los segundos y las brazadas de cada largo: 30 segundos y 15 brazadas dan 45. Si baja, se tarda menos, se dan menos brazadas o las dos cosas, y por eso sirve para ver si mejora la técnica. Solo se puede comparar con uno mismo y en piscinas igual de largas.',
  },
  flatPace: {
    title: 'Ritmo en llano',
    text: 'Es el ritmo que se habría llevado en llano con el mismo esfuerzo. Cuesta arriba sale más rápido que el real y, en bajadas suaves, más lento. Sirve para comparar tramos y recorridos con distinto desnivel; es una estimación.',
  },
  relativeIntensity: {
    title: 'Intensidad (%)',
    text: 'Compara la potencia media ponderada de la salida con el FTP, la que se puede sostener una hora, más o menos. Una salida suave suele quedar por debajo del 75 %; cerca del 100 % es ir casi al límite durante una hora. Sirve para saber si lo suave fue suave de verdad.',
  },
  work: {
    title: 'Trabajo (kJ)',
    text: 'Es la energía que ha llegado a los pedales, en kilojulios. El cuerpo gasta unas cuatro o cinco veces más, pero una kilocaloría son unos cuatro kilojulios: por eso la cifra se parece a las kilocalorías gastadas. Sirve para comparar salidas y ver cuáles piden comer más; no hace falta comer esa cifra exacta.',
  },
  powerCurve: {
    title: 'Mejores potencias',
    text: 'Es la potencia media más alta de la salida para cada duración, de unos segundos a un par de horas. Las cortas hablan de fuerza y velocidad; las largas, de resistencia. Si se fue a tope, compararlas con las de las seis semanas anteriores enseña dónde se ha mejorado.',
  },
  powerSplit: {
    title: 'Reparto de vatios',
    text: 'Enseña cuánto tiempo se ha pasado en cada tramo de 25 vatios. Si casi todo cae en unas pocas barras juntas, el esfuerzo fue regular; si se reparte mucho, hubo acelerones y ratos sin pedalear. Sirve para ver si una sesión suave o unas series se hicieron como tocaba.',
  },
  climbs: {
    title: 'Subidas',
    text: 'Son los tramos en los que se han ganado al menos 35 metros de altura. La categoría dice lo grande que es la subida, de 4.ª, la más pequeña, a Especial, y los metros por hora (m/h) son lo rápido que se gana altura. Con ellos se comparan dos subidas distintas, porque la velocidad depende de la pendiente.',
  },
  raceDistances: {
    title: 'Distancias de triatlón',
    text: 'Un sprint son 750 m nadando, 20 km en bici y 5 km corriendo; el olímpico, el doble. La media distancia son 1,9 km, 90 km y 21 km, y la larga, el doble que la media. En duatlón no se nada: se corre, se va en bici y se vuelve a correr, y cada prueba fija sus distancias.',
  },
  gpx: {
    title: 'GPX',
    text: 'Es un archivo con el recorrido punto por punto, y casi todos los relojes y ciclocomputadores lo entienden. Al compartirlo puedes guardarlo o abrirlo en la app de tu dispositivo, y así te guía durante la salida. Lleva marcado dónde empieza y acaba cada serie.',
  },
  wattsPerKg: {
    title: 'Vatios por kilo (W/kg)',
    text: 'Son los vatios divididos entre el peso. Cuentan sobre todo en las subidas, donde hay que levantar el cuerpo; en llano importan más los vatios totales y la postura. No es motivo para comer menos: entrenar sin energía suficiente puede perjudicar la salud y el rendimiento.',
  },
} satisfies Record<string, GlossaryEntry>;

export type TermId = keyof typeof GLOSSARY;
