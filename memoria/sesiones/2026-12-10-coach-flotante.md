# El coach como muñeco flotante en toda la app

**Autor:** Claude Code, para David · 10-12-2026 · rama `feat/coach-flotante` (sale de `main` en `a675704`).

**Objetivo.** David quiere tener al coach siempre a mano, como un muñeco animado que flota sobre todas las pantallas: vestido según el entreno del día, se toca para hablar con él, se puede mover y apartar (nunca cerrar). A mitad de tarea añadió: estilo cabezón (cabeza grande, cuerpo pequeño) y personalizable por cada persona.

## Cambios

- **`src/features/buddy/` (nuevo).**
  - `buddyModel.ts`: reglas puras. Posición (lado + altura como proporción, apartado o no), deporte del día (`buddySport`: la siguiente sesión por hacer, si no la ya hecha, si no descanso), equipación por deporte (`gearFor`) y aspecto (piel, peinado, color de pelo).
  - `CoachFigure.tsx`: el muñeco en SVG. Natación = gorro y gafas; bici y brick = casco y gafas de sol; carrera = cinta; fuerza = cinta y mancuerna; descanso, movilidad y otros = gorra de coach y silbato. La camiseta y las zapatillas llevan el color del deporte. Parpadea.
  - `CoachBuddy.tsx`: la burbuja flotante, montada en `src/app/_layout.tsx` después del navegador. Toque = abre `/talk` (el chat de voz y texto que ya existía). Arrastrar = se mueve y al soltar se pega al lado más cercano con muelle. Sacarlo por un borde = queda apartado asomando; un toque lo trae de vuelta. La posición se recuerda (`rti.coachBuddy.place.v1`).
  - `BuddyLookPicker.tsx` + ruta `/settings/coach-look`: «Aspecto del coach», con vista previa en las cinco equipaciones. Se guarda en el dispositivo (`rti.coachBuddy.look.v1`).
- **Tú › Tu coach:** fila nueva «Aspecto del coach» junto a «Voz del coach».
- `docs/DESIGN.md` §6 actualizado.

## Decisiones

- **Oculto** sin sesión, en la entrada, el alta y dentro del propio chat (`/talk`).
- **Arrastre con `PanResponder`** (estándar de React Native) moviendo valores de Reanimated, sin tocar la API nueva de gesture-handler 3. Probado con dedo y con ratón.
- **Accesibilidad:** botón con etiqueta «Habla con tu coach», pista con el deporte del día y acción de VoiceOver «Apartar / Traer de vuelta» para quien no puede arrastrar. Respeta «Reducir movimiento».
- **El aspecto vive en el dispositivo**, no en el perfil: no hace falta migración. Si se quiere que siga a la cuenta o que lo vean los amigos, pasarlo a `profiles`.
- La tarjeta «Habla con tu coach» de Hoy se queda como estaba (también lleva la cámara de comidas).

## Comprobaciones

- `npm run test:all` en verde. Test nuevo `src/features/buddy/__tests__/buddy.test.tsx` (12 casos).
- Web en modo demo a 375 pt, oscuro y claro: aparece en Hoy, Plan, ritual de la mañana y ajustes; no aparece en entrada, alta ni chat; arrastre a ambos lados, apartado y vuelta; toque abre el chat; el aspecto cambia en vivo y se recuerda.

## Pendiente

- **Sin probar en iPhone.** Falta ver en una build: que flota sobre la barra de pestañas nativa, el arrastre con el dedo y VoiceOver.
- **Las hojas de iOS lo tapan** mientras están abiertas (check-in, comida, editar entreno…), porque se presentan por encima de la vista raíz. Para que flote también sobre ellas habría que envolverlo en `FullWindowOverlay` de react-native-screens y probarlo en dispositivo.
- Ideas no hechas: más opciones de aspecto (gafas, barba, color de camiseta), que reaccione (celebrar una sesión hecha, avisar de una propuesta pendiente) y que los amigos vean tu muñeco en Juntos.

## Actualización del 22-12-2026: adaptado a «tinta y deporte»

La rama se ha puesto al día con `main` (`18de5f5`), que traía el rediseño v5. Lo escrito arriba sobre muelles, sombra, `HubSections` y «Tú › Tu coach» ya no vale.

- **Diseño:** burbuja lisa con el `tint` del deporte, sin borde ni sombra. Gorra de descanso en tinta. La pantalla «Aspecto» usa `Section` y no lleva textos explicativos. La fila está en Tú › Coach › Aspecto, con el peinado como valor.
- **Movimiento:** la burbuja se desliza con `timing.sheetIn`, sin muelles, y ya no flota sola. Solo el muñeco respira y parpadea: es la única excepción a «quieto por defecto» y está escrita en `docs/DESIGN.md` §4 y §8. David pidió un muñeco animado; Diego debería saberlo al revisar.
- **Fallo corregido:** en web, soltar el muñeco tras arrastrarlo contaba como toque y abría el chat.
- **Carpeta:** el trabajo está en `.claude/worktrees/coach-flotante`, porque otra sesión usa la carpeta principal con `feat/juntos-nota-ranking`. Desde ahí Jest y Metro necesitan una configuración temporal, porque ignoran las rutas con `.claude`.
- **Hombre y mujer (pedido por David):** `BuddyLook.body` (`man | woman`, los aspectos ya guardados quedan en `man`). En natación, él va sin camiseta con bañador triangular de competición y ella con bañador de una pieza de competición; los dos descalzos. Ella tiene cintura en todas las equipaciones y pestañas cuando no lleva gafas. Peinado nuevo: «Coleta».
- **Sigue pendiente** la prueba en iPhone y que flote sobre las hojas (ahora también el check-in de la mañana).
