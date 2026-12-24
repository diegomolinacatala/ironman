# Identidad: de «Señal» a «Pastel»

> **Lo vigente está al final** («La 4 en pastel, en la app»). Lo de en medio es el camino: el amarillo como marca se descartó el mismo día.

**Autor.** Diego con Claude Code. **Rama.** `feat/identidad-senal`, desde `docs/envio-app-review` (`e5449e0`, `main` más la nota del envío a Apple). En GitHub pero sin fusionar: la 1.0.0 (45) está en App Review y un merge en `main` generaría otra build.

**Objetivo.** La app se veía plana en marca y colores. Estudiar la teoría del color en interfaces, elegir un estilo y aplicarlo, de forma que dentro de un año se pueda explicar por qué.

**Diagnóstico (medido).** Natación, bici y carrera tenían la misma claridad y eran los tres fríos. Con daltonismo casi se confundían: natación/bici ΔE 3 en deutan, natación/carrera ΔE 3 en tritan. El icono blanco se perdía entre iconos blancos.

**Decisión.** Amarillo de señal `#FFCE1F` con tinta: «por aquí». Es relleno de la acción, de hoy y de la carrera, nunca texto. «Elegido» es tinta. Los paneles y discos de deporte son vivos y llevan tinta encima. Las tres calles del logo son la firma. Teoría, alternativas, riesgos y fuentes en `docs/BRAND.md`; reglas en `docs/DESIGN.md` v6.

**Cambios.**
- `src/ui/theme.ts`: paleta completa, `selected`, `onFill`, `navActive`, cinco tonos por deporte, zonas y cumplimiento. Barlow Condensed y cifras más grandes.
- Piezas nuevas: `Lanes`, `RaceSign` (la carrera es la misma señal en Progreso, Temporada y Carreras). `SportBadge` pasa a disco.
- Logo a un color, iconos claro/oscuro/tintado, arranque claro y oscuro, favicon y Android (`scripts/render-brand-assets.cjs`). Widgets, web pública y plantilla del correo.
- Avisos: solo el primer botón es amarillo. Podio: quien lidera va de amarillo. Temporada: los nombres de fase ya no se pisan.
- `src/ui/__tests__/palette.test.ts` vigila contraste, daltonismo y que el amarillo no se use como texto. Cazó un fallo de la primera versión: «hecha» y «saltada» daban ΔE 3.
- Demo local: `npx expo export -p web` y `node scripts/serve-web.mjs` (http://localhost:8082).

**Comprobaciones.** Tipos, lint, jest, base de datos, funciones y worker en verde. Revisión de código sin nada grave, corregida. Recorrido en web en claro y oscuro, a 393 y 320 px. **No** se ha visto en un iPhone.

**Pendiente.**
1. Esperar a que Apple apruebe la 1.0.0 (45). Después PR, build de TestFlight y recorrido en iPhone: icono, arranque, widgets, sol directo, Dynamic Type y VoiceOver.
2. Rehacer las capturas de la ficha (`scripts/store-screenshots.mjs`) y revisar el texto de la tienda.
3. Subir la plantilla del correo a Supabase (`supabase/templates/otp.html`): el código sigue llegando con el diseño anterior.
4. Las PR abiertas que toquen pantallas pueden chocar con esta rama: fusionarlas antes y rehacer aquí los conflictos.

## Revisión de Diego y David (mismo día)

- Diego prefiere el logo de tres colores. David dijo «me gusta más el actual», que entendemos como el mismo, el publicado; falta confirmarlo (`git show e5449e0:assets/brand/mark.svg`). A Diego sí le parece bien que la app lleve por dentro los colores del logo.
- David ve la app todavía muy plana: al entrar nada llama la atención. Medido sobre las capturas, el color vivo ocupa un 1 % de Plan, un 2 % de Juntos, un 18 % de Progreso y un 29 % de Hoy. Se cambió qué colores hay, no cuánto espacio ocupan.
- Tres direcciones dibujadas con el logo de tres colores (son bocetos, no están en el código): **1 Tres calles** (cabecera a sangre con un color del logo por pestaña), **2 Noche** (siempre oscura, con degradados) y **3 Bloques** (cada dato es un bloque de color). En las tres, el muñeco del coach sale en grande.
- **Pendiente:** que Diego y David elijan. Hasta entonces la rama sigue con el amarillo y `docs/BRAND.md` y `docs/DESIGN.md` v6 no son definitivos.

## Diez reglas de rapidez y propuesta 4 (mismo día)

**Pedido de Diego.** Aplicar en la interfaz todo lo del reel «UX Rules Behind Fast Apps», de nuhushaik (https://www.instagram.com/reel/DhUZ49IRRj7/), y otra propuesta visual: le gusta la 1, «pero ni tanto ni tan poco».

**Reglas.** El reel se vio fotograma a fotograma, sin audio. Las diez, con su pieza de código, están en `docs/DESIGN.md` §10. En corto:
- Hecho, saltar, mover, borrar, aceptar, reaccionar, comentar y añadir comida se ven al momento y se deshacen con un aviso si el servidor los rechaza (`src/data/optimisticMutation.ts`, `undoEdit.ts`).
- Bloques grises con la forma de lo que viene en unas 30 pantallas, en lugar de la rueda.
- Las esperas largas enseñan sus pasos reales y el tiempo que falta, sacado de las últimas esperas del propio móvil (`src/lib/waitTimes.ts`).
- Fechas, horas, ritmos, distancias y macros se entienden como se escriban (`src/lib/typedInput.ts`), con tic verde al acertar.
- Comidas recientes y lugares de otras quedadas para tocar en vez de escribir; «Recomendado» en preparación de carrera y tipo de semana; lo raro del entreno, bajo «Más».

**Fallos cazados antes de dar esto por bueno.**
- Deshacer una acción restauraba la lista entera y borraba otra hecha mientras tanto. Ahora solo deshace lo suyo.
- Al buscar amigos se sugería gente de quedadas pasadas, y podía salir alguien bloqueado: el servidor no devuelve los bloqueos. Se quitó (norma 1.2 de Apple).
- En la demo, una carrera con fecha ilegible se guardaba con la fecha anterior. Ahora el formulario la rechaza.

**Propuesta «4 · Punto medio».** Boceto, no está en el código. Logo de tres colores; cada pestaña abre con una cabecera corta de su color (Hoy azul, Plan violeta, Juntos verde) y todo lo demás va en blanco; amarillo solo en la acción; el muñeco más pequeño. Color vivo medido: Hoy 37 %, Plan 30 %, Juntos 37 % (la 1: 61, 48 y 57; la app ahora: 29, 1 y 2).

**Retoque pastel.** Diego pidió la 4 con colores un poco más pastel. Azul `#8CC3FC`, violeta `#A382E9`, verde `#89EFCA`, coral `#E1897E` y amarillo `#FFD566`, con texto e iconos en tinta en vez de blanco (contraste mínimo 6,1). Los tonos salen de una búsqueda que maximiza la distancia entre deportes: ΔE mínimo 16 en visión normal, 13 en deutan, 15 en protan y 9 en tritan. Los puntos pequeños de la semana van en un tono más oscuro (`#3F8BEA`, `#7F5FEC`, `#12996F`, `#D9604F`) para que se vean. Sigue siendo un boceto.

**Comprobaciones.** Tipos y lint sin errores, 3.136 pruebas de la app, 212 de base de datos, 784 de funciones y 38 del worker. Recorrido en la demo web a 393 px. En la demo todo responde al instante, así que los pasos y el tiempo restante solo están vistos en pruebas. **No** se ha visto en un iPhone.

**Aviso conocido de la demo.** La consola del navegador repite «Requiring unknown module» al cargar cada pantalla. Viene del cargador de trozos de la exportación web, ya salía antes de este cambio y la pantalla carga bien.

## La 4 en pastel, en la app (mismo día)

**Pedido de Diego.** «Si me gusta esa versión, pero no lo subas a TestFlight», y dejarla donde el equipo pueda seguir.

**Cambios.**
- Colores nuevos en `src/ui/theme.ts` y logo de tres colores recuperado (`e5449e0`), con sus iconos, arranque, web, correo y widgets.
- `ColorScreen` (`src/ui`): cabecera de color con las calles y la hoja blanca encima. De noche, el mismo color a media luz.
- **Hoy**: la sesión que toca va en la cabecera, con el muñeco y «Ver entreno». Debajo, cómo estoy y las demás sesiones en una sola tarjeta. El muñeco flotante no sale en Hoy, porque ya está arriba.
- **Plan**: horas grandes, barra de avance y siete barras por día y deporte. Temporada: semanas que faltan y carrera en la cabecera.
- **Juntos**: la próxima quedada en la cabecera y el podio de la semana pasada visible toda la semana (antes, solo los lunes).
- «Hoy» pasa a ser tinta en tiras y calendarios; el amarillo queda para la acción, la carrera y el primer puesto.

**Cazado al revisar.** Si fallaba la carga de quedadas no quedaba forma de proponer una; la quedada de la cabecera no decía «sin confirmar»; y sin conexión Hoy escondía la sesión principal aunque la tuviera guardada. Los tres, corregidos y con prueba.

**Comprobaciones.** Tipos, lint y todas las pruebas en verde. Demo web en claro y oscuro, a 393 y 320 px. **No** se ha visto en un iPhone.

**Cómo seguir sin lanzar TestFlight.** `git fetch`, `git switch feat/identidad-senal`, una rama propia desde ahí y la PR hacia `feat/identidad-senal`, no hacia `main`.

**Pendiente.**
1. Tras la aprobación de Apple: PR a `main`, build y recorrido en iPhone (icono, arranque, widgets, sol directo, Dynamic Type, VoiceOver).
2. Capturas de la ficha y plantilla del correo en Supabase, como arriba.
3. Los amigos salen con su inicial en la cabecera de Juntos. Para ver sus muñecos habría que guardar el aspecto en el servidor; hoy vive en el móvil de cada uno.
