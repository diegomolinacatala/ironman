# Mapa del recorrido en la actividad y en el entreno

**Autor:** David con Claude Code · 22-12-2026 · rama `feat/mapa-recorrido` desde `feat/juntos-nota-ranking` (`a86bd63`, PR 24 sin fusionar).

**Petición.** Que al abrir una sesión completada se vea el mapa del recorrido, como en Strava, sin servicios de pago.

**Decisiones y por qué.**

| Pregunta | Decisión | Motivo |
| --- | --- | --- |
| De dónde sale la ruta | Del fichero FIT de Garmin que la sincronización ya descarga para las métricas por segundo | Cero llamadas nuevas a Garmin. Apple Salud necesita una consulta nativa y build nueva; el conector de COROS solo da resúmenes. Quedan fuera por ahora. |
| Cómo se guarda | Polilínea codificada (algoritmo de Google) y simplificada, en la tabla `workout_routes` | Unos cientos de bytes por sesión y las lecturas del plan no engordan. |
| Privacidad | Dos versiones: entera para el deportista, sin los 200 m de salida y llegada para amigos, y solo con visibilidad `full` | La zona de casa no se comparte. `summary` y `busy` no reciben ruta. |
| Con qué se pinta | Teselas de OpenStreetMap como imágenes y el trazado encima con `react-native-svg` (ya instalado) | Mapa de calles de verdad sin clave, sin coste, sin librería de mapas ni módulo nativo, igual en iOS y web. Es una imagen fija, como el mapa de una tarjeta del feed de Strava: no se puede mover ni ampliar. |

**Cambios.**
- `garmin/fit.ts` lee la posición de cada muestra; `garmin/route.ts` simplifica, recorta y codifica; `garmin/analysis.ts` la pasa a `saveActivityAnalysis`, que la guarda en `workout_routes`.
- Migración `20261222000200_workout_routes.sql`: tabla con RLS (solo lee su dueño, solo escribe el servidor) y `get_feed_activity` con `route`.
- App: `domain/route.ts`, `features/workouts/RouteMap.tsx`, encima de las estadísticas en `/activity/[id]` y bajo la cabecera en `/workout/[id]` (`useWorkoutRoute`). Modo demo con un circuito de ejemplo.
- **Mapa base (segunda petición de David, «un mapa de verdad como en Strava»)**: `routeDrawing` proyecta en Web Mercator y devuelve las teselas z/x/y que cubren la caja; `RouteMap` las pinta desde `tile.openstreetmap.org` con la atribución «© OpenStreetMap». `docs/PRIVACY.md` declara el recorrido GPS como dato nuevo y a OpenStreetMap como servicio que recibe la IP y la zona pedida.
- `metro.config.js`: el bloqueo de `.claude/` es ahora relativo a la raíz del proyecto. Antes, la vista previa web no arrancaba desde un worktree de asistente (que vive dentro de `.claude/`).

**Comprobaciones.** `npm run test:all` y mapa visto en la vista previa web en modo demo. Desde un worktree bajo `.claude/`, jest no encuentra pruebas con el `testMatch` del repo: ahí hay que lanzarlo con `npx jest --testMatch "**/src/**/__tests__/**/*.test.ts?(x)"`. En una copia normal y en la CI no pasa.

**Límites conocidos.**
- Solo bici y carrera de 20 min o más sincronizadas desde Garmin a partir del despliegue. Las ya analizadas no se vuelven a descargar. Para recuperar las recientes de alguien: quitar `analyzedAt` de su `completed` y esperar a la siguiente sincronización (máximo 4 ficheros por sincronización).
- Natación en aguas abiertas, caminatas y actividades de COROS o Apple Salud no tienen mapa.
- El recorte oculta salida y llegada, no un paso por casa a mitad de recorrido.
- No visto en iPhone: falta comprobar allí la nitidez de las teselas y que cargan con la cabecera `User-Agent`.
- El mapa es claro también con la app en oscuro.

**Pendiente.**
- Desplegar la migración `20261222000200_workout_routes.sql` (después de la `20261222000100`), luego la función `garmin` y la app.
- Para Diego: el mapa pide las teselas a OpenStreetMap directamente desde el teléfono, así que OpenStreetMap ve la IP y la zona (no el recorrido). Está en `docs/PRIVACY.md`; revisar si cambia algo en las etiquetas de privacidad de App Store. El servidor de teselas de OpenStreetMap es gratuito pero sin garantía de servicio: con mucho uso habría que cambiar de proveedor (es una constante en `RouteMap.tsx`).
- Si se quiere mapa interactivo (mover, ampliar): Apple Maps con `expo-maps` en iOS, que es dependencia nativa y build nueva.
- Ruta desde Apple Salud (cubre COROS y Apple Watch) si se quiere para quien no usa Garmin.
