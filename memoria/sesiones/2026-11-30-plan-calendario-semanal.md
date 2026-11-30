# Plan semanal como calendario (estilo Notion Calendar)

**Autor:** Claude Code, para Diego · 30-11-2026 · rama `feat/plan-calendario-semanal` (sale de `main` en `e04b14a`).

**Objetivo.** Diego no veía de un vistazo qué le tocaba en la semana: la pestaña Plan mostraba los días plegados en una línea de texto. Pidió una vista por semana tipo Notion Calendar con la hora estimada, un color por deporte y una marca para la sesión o sesiones más importantes.

## Cambios

- **Plan › Semana abre en un calendario** (`src/features/week/WeekCalendar.tsx`). Tiene siete columnas (L–D, fecha y total del día, con una luna en los días de descanso) y una rejilla horaria. Cada sesión es un bloque del color de su deporte a su hora, con icono y duración («1h30»). En tablet el bloque añade también el título y la hora. El tiempo ocupado del calendario sale en gris y la columna de hoy en azul suave, con una línea en la hora actual. Tocar un bloque abre el entreno y una pulsación larga abre el menú de siempre.
- **Hora estimada.** Las sesiones sin hora se colocan en la ventana habitual de ese día (`availability.windows`), detrás de lo ocupado y de las sesiones con hora. Llevan borde discontinuo y VoiceOver dice «hora estimada». Si ese día no hay ventana, van a la fila superior junto a los imprevistos.
- **Sesión clave.** Arriba aparece una tarjeta con la más importante (`WeekKeyCard`): la `isKey` más exigente, con día, hora y duración, más una línea «También clave: …» con el resto. Si ninguna está marcada, sale la más exigente con el texto «La sesión más exigente». La estrella es la marca de sesión clave en toda la app: bloques del calendario, leyenda y `KeyTag`, que antes usaba una llave.
- **Leyenda** sobre el calendario: el color de cada deporte con sus horas de la semana, y después las marcas Clave, Hora estimada y Ocupado.
- **Colores por deporte.** Movilidad pasa de lavanda (`#6A83C2`), casi igual que natación, a arena (`#A27B4A`). También se cambia en el widget. El resto de deportes no cambia, y verde, amarillo, naranja y rojo siguen reservados para estados.
- **La lista de siempre** sigue disponible con el icono de la cabecera («Ver como lista» / «Ver como calendario»). El dispositivo recuerda la elección en `plan.listView`, usando el mismo almacén que los pliegues.
- La lógica pura está en `calendarModel.ts`: rango de horas (las sesiones ±1 h, mínimo 8 h y de 07 a 21 si la semana está vacía), carriles para sesiones solapadas, estimación de horas, `weekKeys` y `sportTotals`.
- `docs/DESIGN.md` §4c documenta el calendario. Iconos nuevos: `star`, `list`, `calendarWeek`.

## Comprobaciones

- `npm run test:all` en verde. Tests nuevos: `calendarModel.test.ts` y `WeekCalendar.test.tsx`. `WeekScreen.test.tsx` se ha adaptado al modo calendario y añade el caso de la sesión clave y del cambio a lista.
- Una revisión de código (agente) detectó y se corrigió: columnas desalineadas unos píxeles con la cabecera (margen derecho), sesiones cortas seguidas que se tapaban (los carriles usan ahora la altura dibujada, mínimo 34 pt ≈ 47 min), duración mal dicha en sesiones que cruzan la medianoche y bloques que se salían por abajo.
- Probado en web con el modo demo, en móvil (375 pt) claro y oscuro y en tablet (768 pt), sin errores en consola.
- El skill `ui-ux-pro-max` no tiene sus scripts de búsqueda instalados en este equipo (solo ficheros vacíos). Se aplicaron sus reglas de referencia: contraste, objetivos táctiles, color acompañado de icono y etiquetas de VoiceOver.

## Pendiente

- Probarlo en iPhone (TestFlight). Hay que revisar el borde discontinuo en iOS y la legibilidad con texto dinámico grande: las columnas miden unos 44 pt.
- Ideas: tocar un hueco vacío para crear un entreno a esa hora (la pantalla de edición todavía no acepta `time`), arrastrar bloques para moverlos y una vista de 3 días en móvil.
