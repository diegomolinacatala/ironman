# Mapa del recorrido en la actividad y en el entreno

**Autor:** David con Claude Code · 22-12-2026 · rama `feat/mapa-recorrido` desde `feat/juntos-nota-ranking` (`a86bd63`, PR 24 sin fusionar).

**Petición.** Que al abrir una sesión completada se vea el mapa del recorrido, como en Strava, sin servicios de pago.

**Decisiones y por qué.**

| Pregunta | Decisión | Motivo |
| --- | --- | --- |
| De dónde sale la ruta | Del fichero FIT de Garmin que la sincronización ya descarga para las métricas por segundo | Cero llamadas nuevas a Garmin. Apple Salud necesita una consulta nativa y build nueva; el conector de COROS solo da resúmenes. Quedan fuera por ahora. |
| Cómo se guarda | Polilínea codificada (algoritmo de Google) y simplificada, en la tabla `workout_routes` | Unos cientos de bytes por sesión y las lecturas del plan no engordan. |
| Privacidad | Dos versiones: entera para el deportista, sin los 200 m de salida y llegada para amigos, y solo con visibilidad `full` | La zona de casa no se comparte. `summary` y `busy` no reciben ruta. |
| Con qué se pinta | Trazado con `react-native-svg` (ya instalado), sin mapa base | Sin teselas, sin clave, sin coste, igual en iOS y web, sin dependencia nativa ni build nueva. |

**Cambios.**
- `garmin/fit.ts` lee la posición de cada muestra; `garmin/route.ts` simplifica, recorta y codifica; `garmin/analysis.ts` la pasa a `saveActivityAnalysis`, que la guarda en `workout_routes`.
- Migración `20261222000200_workout_routes.sql`: tabla con RLS (solo lee su dueño, solo escribe el servidor) y `get_feed_activity` con `route`.
- App: `domain/route.ts`, `features/workouts/RouteMap.tsx`, encima de las estadísticas en `/activity/[id]` y bajo la cabecera en `/workout/[id]` (`useWorkoutRoute`). Modo demo con un circuito de ejemplo.
- `metro.config.js`: el bloqueo de `.claude/` es ahora relativo a la raíz del proyecto. Antes, la vista previa web no arrancaba desde un worktree de asistente (que vive dentro de `.claude/`).

**Comprobaciones.** `npm run test:all` y mapa visto en la vista previa web en modo demo. Desde un worktree bajo `.claude/`, jest no encuentra pruebas con el `testMatch` del repo: ahí hay que lanzarlo con `npx jest --testMatch "**/src/**/__tests__/**/*.test.ts?(x)"`. En una copia normal y en la CI no pasa.

**Límites conocidos.**
- Solo bici y carrera de 20 min o más sincronizadas desde Garmin a partir del despliegue. Las ya analizadas no se vuelven a descargar. Para recuperar las recientes de alguien: quitar `analyzedAt` de su `completed` y esperar a la siguiente sincronización (máximo 4 ficheros por sincronización).
- Natación en aguas abiertas, caminatas y actividades de COROS o Apple Salud no tienen mapa.
- El recorte oculta salida y llegada, no un paso por casa a mitad de recorrido.
- No visto en iPhone.

**Pendiente.**
- Desplegar la migración `20261222000200_workout_routes.sql` (después de la `20261222000100`), luego la función `garmin` y la app.
- Decisión de Diego: ¿mapa base de verdad? En iOS, Apple Maps con `expo-maps` es gratis pero es dependencia nativa (comprobar ABI, build nueva); en web haría falta un proveedor de teselas.
- Ruta desde Apple Salud (cubre COROS y Apple Watch) si se quiere para quien no usa Garmin.
