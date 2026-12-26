# Alta en cinco pasos y una app que se enseña en cinco días

**Autor:** David con Claude Code · 23-12-2026 · sale de `feat/para-que-y-contexto` (`0caf91c`), la rama de «para qué y Sobre ti»: esa va antes.

**Objetivo.** Acordado por David y Diego: un alta rápida, con botones y sin rellenar nada, que además conecte con todo; enseñar primero lo básico y el resto conforme se usa, en pocos días; preguntar cosas muy sencillas más adelante; y no ser pesados, porque lo que sale en cada entrada se cierra sin leer. David puso el tope: **cinco días como máximo**.

**Cambios comunes.**
- **Alta en cinco pasos**: nombre, para qué y deportes, las preguntas de un toque, «¿Qué conectamos?» y el plan. Unas 9 pantallas, de 11 a 13 toques y solo el nombre por escribir. Ningún deporte viene marcado (el aviso, si falta, sale junto al botón), la barra avanza con cada respuesta y «Atrás» reabre la última pregunta. Quien las deja con «Ahora no» sin decir su nivel empieza con un plan de principiante.
- **«¿Qué conectamos?»**: reloj con tres botones (Garmin y COROS abren su guía encima del alta; Apple Watch se conecta con un toque por Apple Salud), calendario (con sus calendarios a la vista, para quitar los que no se quieran leer), avisos, informe de la mañana con su hora y Claude, todo apagado y opcional. Al encender uno sale el aviso de iOS, sin pantalla nuestra en medio. Reúne en una pantalla los pasos guiados de Diego (Garmin, COROS, Claude, calendario e informe), que estaban detrás de «Conectar primero»: las guías son las mismas de Tú. Claude dice ahora qué va a leer.
- **Avisos tranquilos en una cuenta nueva**: el recordatorio antes de cada entreno y las novedades de los amigos. El informe, solo si lo pide en el alta. La pregunta de la noche, el recordatorio del domingo y el de acostarse se encienden en Tú. El permiso ya no sale de golpe al acabar el alta.
- **Una cosa como mucho se abre sola en cada entrada** (`src/lib/entry.ts`): «Sobre ti», la hoja de la mañana o el ranking del lunes. En una cuenta nueva, la hoja de la mañana solo se abre mientras se conteste.
- **La app se abre por fases** (`guide/stage.ts`): el primer día, lo básico; una fase más cada día, o antes si se usa; todo al tercero. No se bloquea nada y Tú › «Ver todo» lo abre al momento.
- **La guía** (`src/features/guide`): catálogo de funciones, una frase y un botón cada una; se aprende al abrir la pantalla, por el camino que sea. Una cosa por entrada y dos al día. Desde el segundo día, una pregunta opcional de «Sobre ti» al día como mucho. El quinto se despide. Tú › Guía es el índice de todo.
- **Durante esos cinco días Hoy no riñe** por sesiones perdidas: nadie ha aprendido aún a marcarlas.
- **Tú › Reloj** dice de dónde llegan los datos de verdad. Antes ponía «Garmin» sin nada conectado.
- **Privacidad**: la política, `/privacy` y el permiso de la IA nombran lo que se cuenta en «Sobre ti» y que los títulos del calendario se guardan (solo los ve su dueño).

**Cómo se enseña: «El coach te lo enseña».** En Hoy, si no hay nada pendiente, la figura del coach dice una frase con un botón, o hace una pregunta con sus respuestas. Se despide el quinto día. Desde el 26-12 lo básico va en un tutorial aparte: [[2026-12-26-tutorial-rapido]]. Una cosa por entrada y dos al día. Apartar al coach también lo calla.

**Decisiones y por qué.**
- Lo que ha visto cada uno se guarda solo en su teléfono (`rti.guide.v1`): no hay migración, no sale nada de uso y al borrar la cuenta se borra. Quien ya tenía cuenta no ve ninguna guía.
- Quien ya tenía cuenta no nota nada: ve toda la app, como siempre, y conserva su hoja de la mañana. Solo cambian dos cosas para todos: el ranking del lunes espera a la siguiente entrada si ya se ha abierto algo, y la figura del coach descansa justo encima de las pestañas, sin taparlas; Hoy deja sitio debajo para poder apartar lo que cubra.
- No se vuelve a ofrecer lo que ya se ofreció en el alta (reloj, calendario, avisos, Claude): solo está en Tú › Guía. Además evita el patrón que Apple rechazó (una tarjeta con «Ahora no» antes de un permiso).
- Sin tutorial de pantallas al entrar, sin ventanas encima y sin avisos push para enseñar funciones.

**Revisión (24-12).** Seis agentes de IA con miradas distintas (usuaria nueva, diseño, accesibilidad, datos, ingeniería y escéptico) recorrieron las tres maneras de enseñar en la web y en el código, en cuatro rondas y una confirmación. Acabaron en 9 o más todas. Lo que más cambió: los días con dos entrenos la guía va encima de ellos en vez de callar (a quien entrena mucho solo le hablaba en 1 de 9 entradas), y quien no dice su nivel empieza con un plan de principiante.

**Pendiente.**
- David elige la A, «El coach te lo enseña» (24-12), rama `feat/onboarding-coach`. La PR 29 va antes. La 37 y la 38 ya están encajadas (abajo).
- Probar en un iPhone: permisos de iOS, Apple Salud, vibración y VoiceOver. Solo se ha visto en la web.
- Enseñar a Diego cómo quedan sus pasos guiados en una pantalla y las notas de App Review.

## Unión con las PR 37 y 38 (24-12)

- La rama lleva dentro la 37 (nombre del coach, ciudades, máximos, Mis carreras, foto) y la 38 (ánimo y mentalización). Orden de subida: 29, 37, 38 y esta. La 37 lleva dos migraciones que van antes.
- La figura del coach tiene una sola voz: los cinco primeros días habla la guía y después empiezan los ánimos. Descansa abajo a la derecha, encima de las pestañas.
- Revisión del reloj: tocar otra marca por curiosidad ya no cambia el reloj conectado, y salir de la guía de Garmin a medio importar no deja el primer plan sin ese historial.
- Sin comprobar en un iPhone: permisos, Apple Salud, y las claves reales de Garmin y COROS.
