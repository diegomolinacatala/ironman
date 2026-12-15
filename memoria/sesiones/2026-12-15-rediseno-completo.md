# Rediseño completo: tinta y deporte

**Autor:** Claude Code (Fable 5.2 dirige, Sonnet 5.5 implementa), para Diego · 15-12-2026 · rama `feat/rediseno-completo`, desde `main` en `a675704`.

**Objetivo.** Diego dijo que la app funcionaba pero era incómoda de abrir cada día. Lo que veía:

- Al cerrar un pliegue la tarjeta rebotaba.
- Hoy estaba desordenado (nueve bloques iguales, uno encima de otro).
- El check-in de la mañana tenía animaciones pobres (siete pantallas, siete transiciones para siete toques).
- Había demasiado texto de tono «IA» que explicaba lo obvio.

Quería rehacer toda la interfaz y terminar con una build en TestFlight.

## Cómo se hizo

Fable 5.2 dirigió y revisó. Sesiones de Sonnet 5.5 implementaron por áreas (Hoy, mañana, Plan, entreno, Juntos, Progreso, Tú, coach y ajustes) en una sola carpeta compartida, sin ramas por área. Las fronteras entre áreas eran los archivos, no los commits. El contrato es `docs/DESIGN.md` v5 (escrito antes que el código); si el código y el contrato discrepan, manda el contrato.

## Causa del rebote (observada en el código anterior)

- Los muelles que se creían críticamente amortiguados no lo eran. `spring.smooth` era `damping 24, stiffness 220, mass 1`. El amortiguamiento crítico exige `2·√(220·1) = 29,7`, así que 24 rebota. Estaba en `src/ui/motion.tsx` de `a675704`.
- Además `Disclosure` usaba `layout={layoutGlide}` (`LinearTransition.springify()`), que mueve la tarjeta mientras los vecinos saltan a su sitio final de golpe.
- Ahora hay una sola curva (`easeOut`, `Easing.bezier(0.22, 1, 0.36, 1)`) con `withTiming`. `Disclosure` anima un único valor, la altura medida del contenido recortado, y los vecinos se mueven con él porque es layout real. No queda en el repositorio ningún `withSpring`, `springify`, `LinearTransition`, `layout=` ni `FadeInDown` y similares (comprobado con `grep` en `src/`).

## Qué cambia por pantalla

- **Hoy** (`(tabs)/today.tsx`). Título con el día («Martes 15») y, si hay carrera, una línea «N días para…» que abre Carreras. Después van, en orden: tira de la semana con puntos por deporte (`WeekStrip`), línea de disposición solo para hoy (`ReadinessLine`; sin check-in pregunta «¿Cómo has dormido?» y abre `/morning`), sesiones del día elegido (primera pendiente como `SessionHero`, el resto `SessionRow`; descanso = «Descanso»), un solo pendiente (`PendingBlock`) con «N más» hacia Avisos, y la barra del coach (`CoachBar`). El orden de pendientes está en `features/today/pending.ts`: invitación, propuesta, alivio de carga, oferta de adaptar, pregunta de la semana (incluido el acompañante de la salida en bici) y contexto.
- **Check-in de la mañana** (`/morning`, `MorningSheet`). Una hoja, una pantalla, sin pasos: pregunta de enfermedad si hay señal, Sueño y Piernas con selectores de cinco niveles, hábitos de ayer como chips, «Listo» fijo abajo. Al guardar, un solo fundido (160 ms) deja paso al resultado (`CheckinResult`). Se sigue abriendo solo la primera vez de la mañana (`useMorningRitual`).
- **Plan** (`WeekView`). Cambio entre Semana y Temporada, cabecera de semana (`WeekHeader`) y agenda de siete días (`WeekAgenda`). La rejilla por horas es la segunda vista, tras un icono de la cabecera. El menú «+» (`PlanAddMenu`) lleva Entreno, Imprevisto, Planificar semana e Importar plan. Temporada se rehace con un gráfico de volumen por semanas (`SeasonChart`, `chartModel.ts`) y el detalle al tocar una semana.
- **Entreno** (`workout/[id]`). `SessionHero` arriba, pasos como lista (`StepsSection`), objetivo y claves (`PlanBlocks`), y si está hecho, plan frente a hecho con cifras (`DoneSection`). Las acciones secundarias pasan al menú «…» (`useDetailMenu`). El gráfico de pasos (`StepGraph`) dibuja un bloque por repetición.
- **Juntos**. Solicitudes e invitaciones como filas, amigos como fila de avatares, «Próximas» con «Proponer», «Carreras» en común y «Actividad» con las cinco últimas y «Ver más». Sin pliegues.
- **Progreso**. Línea de carrera, tres gráficos a todo el ancho con una cifra grande (Esta semana, Forma, Recuperación) y, debajo, la lista Nutrición, Hábitos y Carreras. Cada gráfico abre `stats/[section]`, que es nueva. Las sugerencias de umbrales siguen arriba (`ThresholdSuggestions`).
- **Tú**. Estilo Ajustes de iOS: nombre y usuario, y grupos Entrenamiento, Conexiones, Coach, App y cuenta, con cada fila visible y su valor a la derecha.
- **Coach** (`/talk`). `ProposalBlock` y `ChangeDetails` hacen que una propuesta sea un bloque con lo que cambia y sus acciones. La barra de Hoy sustituye al accesorio del coach de la barra de pestañas.
- **Avisos**. Primero «Por responder» (la misma lista de pendientes de Hoy, completa) y después las novedades agrupadas por Hoy, Esta semana y Antes.

## Qué se quita y dónde vive ahora

- **Comidas.** Ya no hay tira de comidas en Hoy. La foto está en el icono de cámara de la barra del coach (`openMealCamera` abre `/meal`) y el registro en Progreso › Nutrición (`/nutrition`).
- **Respuestas del check-in.** Están en «Mis respuestas» al pie del informe (`/briefing`, que abre `/checkin`).
- **Tiempo.** La línea completa del tiempo está solo en el detalle de la sesión (`SessionWeatherLine` dentro de `PlanBlocks`). Hoy no tiene bloque del tiempo, pero **la tarjeta de la sesión en Hoy sí lleva una línea cuando hay lluvia o viento que merece aviso** (`weather.onCard` en `TodaySessionSection`), y las propuestas por el tiempo salen como pendiente. La pista «pon tu ciudad» de Plan (`WeatherPlaceHint`) se ha borrado.
- **Rutas nuevas.** `settings/appearance`, `settings/morning`, `settings/coach-notes`, `settings/calendar` y `stats/[section]` (`week`, `form`, `recovery`, `habits`).
- **Componentes borrados** (unos 110 archivos de `src/features`). Entre ellos: `CoachAccessory`, `NativeCoachAccessory`, `HubSections`, `MorningCard`, `MorningFlow`, `BriefingCard`, `WorkoutCard`, `ComplianceDot`, `MealsStrip`, `WeekGlanceCard`, `TodaySocialCard`, las tarjetas de Progreso y las secciones de Juntos. Los sustituyen `SessionHero`, `SessionRow`, `CoachBar`, `WeekStrip`, `PendingBlock`, `MorningSheet` y los gráficos de `features/progress/`.
- **Texto.** Se han quitado subtítulos explicativos, mayúsculas de etiqueta (`overline` retirado), iconos en cajita y el icono `sparkles`. El informe del coach se muestra con su primera frase y «Leer más».

## Comprobaciones

- Comprobado en el código: no queda ningún muelle ni animación de layout, y las rutas y componentes de las notas y docs existen (se corrigieron las referencias que ya no existían, ver abajo).
- `npm run test:all` en verde: tipos, 238 suites de jest, 205 pruebas de base de datos y 394 de funciones.
- `expo export --platform ios` compila y `check-prebuilt-abi` da OK.
- Todas las pestañas y casi todas las pantallas, vistas en la web con los datos de demostración, en claro y oscuro a 393×852 y las principales a 375×667.
- Arreglado de paso: al abrir una hoja desde un widget o una notificación y cerrarla, la app caía en Tú; ahora cae en Hoy (`unstable_settings.anchor` en `(tabs)`).
- Revisión independiente del cambio completo: no se ha perdido ninguna función ni hay rutas rotas. De ella salen tres arreglos: las hojas conservan su contenido hasta terminar de bajar (`useSheetTarget`), el día elegido en Hoy caduca a medianoche y «¿Bajo la carga?» vuelve a salir en Plan para las semanas siguientes.

## No verificado

- En iPhone real: arrastrar la hoja (`Sheet`, cierre al 25 % o con un gesto rápido), Dynamic Type, VoiceOver (cada gráfico como una frase), la escucha por voz y el comportamiento con Reduce Motion.
- Los pasos Calendario y Mañana del alta (`onboarding`): la web los salta (`onboardingModel.ts`, «Needs the iPhone»), así que solo se han probado con pruebas unitarias.
- La build de TestFlight: sale cuando la PR se fusione en `main`, y hay que abrirla.

## Pendiente

- Probar en iPhone lo de arriba con la build de TestFlight que sale al fusionar la PR.
