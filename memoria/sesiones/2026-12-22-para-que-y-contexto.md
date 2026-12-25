# Para qué usas la app, «Sobre ti» hasta contestarlo y un plan con tus días

**Autor:** David con Claude Code · 22-12-2026 · rama `feat/para-que-y-contexto`, sobre `main` en `3389d5a`.

**Petición de David.** Que la app sirva a cualquier tipo de deportista: preguntar al entrar para qué se quiere usar, hacer las preguntas personales al principio y, a quien no las haya contestado, ponérselas a pantalla completa la próxima vez que entre. Se pueden posponer a la siguiente entrada, pero no paran de salir hasta que se contestan.

Al ver el alta añadió: quien entra puede no saber qué carrera va a preparar, así que tiene que poder añadirla con el tiempo. Y según para qué use la app hay que preguntarle su nivel, cuánto quiere mejorar (o solo mantener) y cuántos días quiere entrenar; por ejemplo, tres por semana.

Después pidió que el alta sea lo más simple posible dentro de lo hablado.

**Cambios.**
- **Alta corta**: de hasta 21 pantallas a 7 u 8. Nombre; para qué y deportes; nivel; cuánto quieres mejorar (no sale al preparar una carrera ni con «Mejorar mi nivel»); días; lesiones; hora preferida; y el plan. Un toque por pregunta, sin «Saltar» y sin segunda barra de progreso; «Atrás» vuelve a la pregunta anterior.
- **Lo demás es opcional** (experiencia por deporte, estudios o trabajo, exámenes, comidas, sueño, «¿Algo más?») y solo está en Tú › Sobre ti, que se abre con las respuestas ya dadas y el botón «Contestar lo que falta».
- **Para qué** (`athleteContext.purpose`): preparar una carrera, mejorar mi nivel, ponerme en forma, volver tras una lesión o un parón, complementar otro deporte o entrenar con amigos. Es la primera pregunta del alta y de «Sobre ti», y se cambia en Tú › Sobre ti.
- **Alta**: «¿Qué preparas?» pasa a «¿Para qué quieres usar la app?» y, si se prepara una carrera, sus datos se abren con «Añadir carrera (opcional)». Se puede añadir después en Plan › Temporada o en Tú › Carreras. Paso nuevo «Sobre ti», con las preguntas personales, antes del plan. El botón «Crear plan» de ese paso ahora es «Continuar».
- **Tres preguntas nuevas** tras el objetivo: nivel (se guarda en el perfil), cuánto quieres mejorar (`aim`; para preparar una carrera o mejorar se sigue preguntando por deporte) y cuántos días a la semana (`days`: de 2 a 6, o «Decide tú»).
- **El plan hace caso.** Los días son un máximo: una sesión por día, repartidas por la semana, y dos el mismo día solo si hay muchas horas. Con más deportes que días se turnan. Las horas automáticas bajan con los días y con lo que se quiere mejorar. El resumen dice «Entrenas martes, jueves y sábado. El resto, descanso.».
- **Coach y Claude** conocen los días (`phase.maxDays`) y el código quita lo que se pase al planificar una semana (aviso `too_many_days`).
- **Pantalla completa** (`/about-you`, `useContextPrompt`): sale en cada entrada mientras quede alguna pregunta del alta y sigue por donde se dejó. «Ahora no» la pospone a la siguiente entrada. El coach flotante no sale encima (`HIDDEN_ROUTES`).
- **Fuera** la tarjeta «Cuéntale al coach cómo eres» de Hoy y de Avisos, que se podía cerrar para siempre, y su campo `promptDismissed`.
- **Coach, informe y Claude** reciben el objetivo al principio del resumen del contexto («usa la app para ponerse en forma · …»). Las instrucciones del coach no se han tocado.
- **Notas para el revisor de Apple** (`store/listing.json`): decían «3 pasos»; ahora describen el alta nueva y explican que las preguntas se dejan con «Ahora no».

**Decisiones y por qué.**
- «Entrar» es abrir la app o volver a ella desde segundo plano. Bajar el centro de control o el de avisos no cuenta.
- En el alta se queda lo que cambia el primer plan. La selección es de Claude Code y David puede cambiarla: es el campo `required` de `interviewModel.ts`. Si se quiere más corta, las siguientes en salir serían lesiones y hora preferida.
- Sin «Saltar» en esas preguntas: todas tienen una respuesta neutra («Decide tú», «Ninguna», «Me da igual»). App Review no permite obligar a dar datos personales, y no se obliga: con «Ahora no» la app funciona igual.
- Las preguntas van justo antes del plan, que usa las respuestas. La última espera a que se guarde.
- Nunca se abre encima de otra pantalla (un entreno abierto desde un widget o una notificación). El check-in de la mañana espera a que se cierre.
- Quien ya terminó las preguntas antiguas solo ve las nuevas (objetivo, nivel, cuánto mejorar y días). Las opcionales nunca hacen volver la pantalla.
- Posponer no se guarda en ningún sitio: así es imposible que deje de salir por error.
- Horas automáticas = las de su nivel × días/6 × lo que quiere mejorar (mantener 80 %, un poco 90 %, mucho 100 %), con 45 minutos como mínimo para cada uno de los tres primeros días. Con 3 días y sin carrera: unas 2,3 h principiante, 3,2 h intermedio y 3,9 h avanzado. Quien fijó sus horas a mano las conserva. Son valores de Claude Code: David puede cambiarlos en `autoVolume`.
- La carrera cuenta como día, pero nunca se quita. Una sesión hecha cuenta; una fallada, no.
- Si el atleta pide en el chat un día de más, se respeta y se le avisa. El límite solo se impone al planificar la semana.
- Los cambios se ven en el siguiente plan. Las sesiones que ya estaban puestas no se tocan.

**Comprobaciones.** Sobre `main` en `050cf44`: typecheck, 3.047 pruebas de la app, 212 de base de datos, 790 de funciones y 38 del worker de IA. En la demo web (375 × 812, claro y oscuro): alta con carrera, con la carrera en blanco y sin ella, posponer y volver a entrar desde Hoy y desde Plan, retomar a medias, terminar, y los dos casos de usuario antiguo. Repetido con el alta corta: entera con «Ponerme en forma» (8 pantallas, 3 sesiones), con «Preparar una carrera» sin carrera, «Atrás» pregunta a pregunta, posponer y volver a entrar dos veces, y Tú › Sobre ti con «Contestar lo que falta» y una fila editada. Con «Ponerme en forma», nivel intermedio, «Mejorar un poco» y 3 días, la semana del 28 de diciembre sale con 3 sesiones (martes, jueves y sábado) y 3 h. Ahí salieron tres fallos, corregidos: el alta volvía a preguntar el objetivo recién contestado, al volver a la app se abrían dos pantallas iguales, una encima de otra, y la bici larga de un martes decía «en tu día largo». No se ha pasado `npm run eval:coach`: gasta la cuota diaria de IA y las instrucciones del coach no han cambiado.

**Unión con `main` (23-12, `050cf44`).** Entraron el nombre RoadTo, el logo y los arreglos para App Review. Chocaban `docs/ARCHITECTURE.md` (esta parte es ahora §34), dos notas de la memoria y las notas para el revisor. Sin dar conflicto también se rompía `scripts/store-screenshots.mjs`: la pantalla de preguntas habría tapado todas las capturas, y ahora la cierra igual que la hoja de la mañana.

**Pendiente.**
- Desplegar las funciones (`npm run deploy:backend`) con la app. Sin migración.
- Recorrerlo en iPhone: alta, volver desde segundo plano y teclado en la pregunta de lesiones.
- Mover una sesión por lluvia o porque se falló no cuenta los días: puede proponer uno de más. El atleta acepta cada uno de esos cambios.
- Las sesiones largas se ponen siempre por la mañana, aunque se haya elegido tarde-noche (`placement.ts`, regla anterior). Con pocos días casi todo es largo y se nota: una bici de 1 h 15 entre semana sale a las 7:00.
- Con pocos días, una quedada larga puede cubrir ella sola las horas de la semana, y entonces el plan no añade nada más.
- «Volver tras una lesión o un parón» todavía no tiene reglas propias: solo cambia las preguntas y lo que sabe el coach.
- Seguimos hablando de triatlón en las instrucciones del coach (cambiarlas exige `npm run eval:coach`) y en la ficha de la App Store. No hay deportes nuevos.
- La política de privacidad (`docs/PRIVACY.md`) no menciona las respuestas de «Sobre ti» (lesiones, estudios o trabajo, horarios). Ya faltaba, pero ahora se preguntan a todos en el alta. Es texto legal: lo decide Diego.
- **Hoy se monta dos veces** al abrir la app en `/` (el ancla `(tabs)` más la redirección a `/today`). En la web, el check-in de la mañana se abre dos veces, una encima de otra. Ya pasaba antes de este cambio.
- En un worktree dentro de `.claude/worktrees`, en Windows, `npm test` dice «No tests found» y sale con código 0: parece que pasa y no ha probado nada. Hay que añadir `--testMatch "**/src/**/__tests__/**/*.test.ts?(x)"`. Y con varias sesiones pasando pruebas a la vez, Windows se queda sin memoria y da `UNKNOWN: unknown error, open …`: no es el código, se repiten con menos procesos (`--maxWorkers=2`).
