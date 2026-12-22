# Despliegue de las PR de David: coach flotante, nota y podio, mapa

**Autor:** Diego con Claude Code · 22-12-2026 · desde `main` en `18de5f5`.

**Petición.** Aceptar las PR de David y subir la compilación nueva a TestFlight.

**Fusionado en `main`, en este orden.**

| PR | Commit | Qué trae |
| --- | --- | --- |
| #24 | `25c57fe` | Nota del entreno, stickers, podio semanal y actividad en Juntos. Ver [[2026-12-22-nota-stickers-liga]]. |
| #23 | `e8fa5b2` | El coach como muñeco flotante. Ver [[2026-12-10-coach-flotante]]. |
| #25 | `98515dc` | Mapa del recorrido. Ver [[2026-12-22-mapa-recorrido]]. |

**PR apiladas y squash.** La #25 llevaba dentro el commit de la #24. Al fusionar la #24 con squash, la #25 pasó a estar en conflicto aunque el código no chocaba. Se resolvió con un commit de unión con `main` en su rama (`2c7e257`), sin reescribir historial. En una PR apilada, contar siempre con ese paso.

**Desplegado en producción el 22-12-2026** (con el OK de Diego):
- Migraciones `20261222000100_score_stickers_league.sql` y `20261222000200_workout_routes.sql`, con `npx supabase db push --remote --yes`.
- Función `garmin` (versión 11), con `npx supabase functions deploy garmin --use-api --yes`. `coach` no hace falta: sincroniza Garmin con `analyze: false` y no lee los ficheros de actividad.
- Compilación 41 subida a TestFlight por `ios.yml` desde `98515dc`.

**Comprobaciones.** Las tres ramas juntas en local antes de fusionar: tipos, jest 3015, base de datos 212 y funciones 784. El árbol de `main` quedó idéntico al probado. `migration list` muestra las dos migraciones aplicadas y `garmin` responde 401 sin sesión.

**Pendiente.**
- Recorrido en iPhone, sin hacer en ninguna de las tres: arrastrar el muñeco y ver qué tapa, VoiceOver, stickers y actividad de un amigo con dos cuentas, podio del lunes, y que las teselas del mapa cargan y se ven nítidas.
- Comprobar que la próxima salida de bici o carrera con Garmin (20 min o más) guarda su recorrido. Las ya analizadas no tienen mapa.
- Diego: revisar si el recorrido GPS y las teselas de OpenStreetMap cambian las etiquetas de privacidad de App Store.
