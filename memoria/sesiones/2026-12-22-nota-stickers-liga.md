# Juntos: nota del entreno, stickers, liga semanal y seguimiento de lesión

**Autor:** David con Claude Code · 22-12-2026 · rama `feat/juntos-nota-ranking` desde `main` (`18de5f5`).

**Petición de David.** Una parte social que nos diferencie de Strava usando lo que solo nosotros sabemos (lo que cada uno tenía planeado): nota del entreno en el feed de forma automática, stickers como reacción, ranking de los lunes justo con quien entrena más y con quien entrena menos, y que una lesión no penalice, reajuste el plan y se vaya preguntando. La parte artística (muñequitos, árbol) queda fuera por decisión suya.

**Cambios.**
- **Nota 0–100** (`domain/score.ts`): mitad duración, mitad ejecución según el veredicto del análisis post-entreno. Pasarse puntúa peor que quedarse corto y hacer de más no suma. La calcula la app del propio deportista (`useScoreSync`) y la guarda con `set_workout_score`; el feed la lee en vivo.
- **Stickers**: seis reacciones fijas en vez del corazón. `react_to_event`; `toggle_kudos` sigue para las builds ya instaladas.
- **Liga semanal** (`week_standings` + `buildLeague`): 50 puntos por cuánto del plan se hizo, 35 por la nota media y 15 por días entrenados (tope en 5 sesiones). Mínimo 3 sesiones para puntuar. Racha de semanas con el 80 % del plan, con un comodín cada 4 semanas. Comparación con las 4 semanas propias anteriores. Premios que rotan: el más constante, mejor ejecución, el que más mejora.
- **Lunes**: el ranking solo existe ese día. Se abre solo a pantalla completa la primera vez que entras (`/ranking`), con podio y medallas que se descubren del 3.º al 1.º, y tu fila debajo si no estás en él. También notificación local a las 09:00 si tienes amigos, y una fila en Juntos para volver a verlo ese día.
- **Actividad del feed**: al tocar una sesión completada se abre con sus estadísticas (`/activity/[id]`, `get_feed_activity`); la tuya abre tu entreno. La nota se ve también como insignia en el feed y junto al veredicto de tu propia sesión.
- **Pestañas** (petición de Diego): Juntos · Plan · Hoy · Progreso · Tú, con Hoy en medio; la app sigue abriendo en Hoy. Lo de dos sesiones el mismo día como dos tarjetas ya estaba en `main` (#18).
- **Lesión**: los días con lesión o enfermedad registrada no cuentan en contra y congelan la racha. Hoy pregunta cada 3 días y el último día «¿Sigues con la lesión?»; la respuesta mueve la fecha de fin y lanza el reajuste como propuesta.
- Arreglo de paso: `joint_completed` no estaba en la lista de tipos del mapeador del feed y en producción se leía como «actualizó su plan».

**Decisiones y por qué.**
- La nota se calcula en la app y no en el servidor porque depende de `review.ts` y de las zonas, que viven en TypeScript. Límite conocido: un amigo no ve la nota hasta que el deportista abre la app. Si molesta, llevar `review.ts` al espejo y calcularla en la sincronización de Garmin.
- Se guarda con una función propia que mezcla el campo, porque la app solo conoce parte de `completed` y reescribirlo entero borraría datos del reloj.
- El ranking devuelve solo recuentos: respeta «resumen» y deja fuera a «ocupado».
- Los stickers son emojis: es la única excepción a «sin emoji» de `docs/DESIGN.md`.

**Comprobaciones.** `npm run test:all`. Pruebas nuevas: `score.test.ts`, `leagueModel.test.ts`, `mondayRanking.test.tsx`, `activityModel.test.ts`, `scoreSync.test.tsx`, `supabase/tests/league.test.ts`, y casos añadidos en feed, avisos y notificaciones.

**Pendiente.**
- Desplegar `20261222000100_score_stickers_league.sql` antes de la app.
- Probar en iPhone con dos cuentas: reacción, ranking del lunes y pregunta de lesión.
- **Mapa de la actividad**: no se puede todavía; no guardamos la ruta GPS de ninguna actividad. Hace falta guardarla al sincronizar el reloj y una librería de mapas.
- Ideas que se quedaron fuera: duelos entre dos amigos, reto cooperativo con objetivo, barra de preparación en carreras compartidas, push del servidor con el puesto real.
- En el `stash` del repositorio local de David quedó el trabajo sin confirmar de `feat/coach-flotante` («Aspecto» del coach); no forma parte de esta rama.
