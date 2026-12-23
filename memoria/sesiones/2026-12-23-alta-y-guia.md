# Alta en cinco pasos y una app que se enseña en cinco días

**Autor:** David con Claude Code · 23-12-2026 · sale de `feat/para-que-y-contexto` (`0caf91c`), la rama de «para qué y Sobre ti»: esa va antes.

**Objetivo.** Acordado por David y Diego: un alta rápida, con botones y sin rellenar nada, que además conecte con todo; enseñar primero lo básico y el resto conforme se usa, en pocos días; preguntar cosas muy sencillas más adelante; y no ser pesados, porque lo que sale en cada entrada se cierra sin leer. David puso el tope: **cinco días como máximo**.

**Cambios comunes.**
- **Alta en cinco pasos**: nombre, para qué y deportes, las preguntas de un toque, «¿Qué conectamos?» y el plan. Unas 9 pantallas, 10 toques y solo el nombre por escribir.
- **«¿Qué conectamos?»**: reloj (Apple Salud, valga para la marca que valga), calendario, avisos y Claude en una lista, todo apagado y opcional. Al encender uno sale el aviso de iOS, sin pantalla nuestra antes. Sustituye a los pasos guiados de Garmin, COROS, Claude, calendario e informe, que estaban detrás de «Conectar primero». La clave de Garmin y el enlace de Claude siguen en Tú.
- **Una cosa como mucho se abre sola en cada entrada** (`src/lib/entry.ts`). Antes podían encadenarse el permiso de avisos, «Sobre ti» y la hoja de la mañana.
- **La hoja de la mañana** solo se abre a quien la ha contestado en los últimos tres días. Al resto le queda «¿Cómo has dormido?» en Hoy.
- **El permiso de avisos** ya no sale de golpe al acabar el alta.
- **La guía** (`src/features/guide`): catálogo de funciones, una frase y un botón cada una; se aprende al abrir la pantalla, por el camino que sea. Desde el segundo día pregunta lo opcional de «Sobre ti» que se contesta con un toque, empezando por estudios o trabajo y su carga, que son las que cambian el plan. Tú › Guía es el índice de todo.
- **Tú › Reloj** dice de dónde llegan los datos de verdad. Antes ponía «Garmin» sin nada conectado.

**Cómo se enseña: «El coach te lo enseña».** En Hoy, si no hay nada pendiente, la figura del coach dice una frase con un botón, o hace una pregunta con sus respuestas. Se presenta con el primer entreno y se despide el quinto día. Una cosa por entrada y dos al día. Apartar al coach también lo calla.

**Decisiones y por qué.**
- Lo que ha visto cada uno se guarda solo en su teléfono (`rti.guide.v1`): no hay migración, no sale nada de uso y al borrar la cuenta se borra. Quien ya tenía cuenta no ve ninguna guía.
- Los avisos del alta encienden solo el recordatorio de 30 min, que es lo que dice la fila. El informe y la pregunta de la noche se encienden en Tú.
- Sin tutorial de pantallas al entrar, sin ventanas encima y sin avisos push para enseñar funciones.
