# Súper mejora: todo junto (24-12-2026)

Pedida por David antes del lanzamiento. Nueve piezas hechas por separado, cada una con su nota y sus revisores, unidas en `feat/super-mejora` con las PR 27, 28, 29, 36 y 37 y el ánimo del coach. **Sin subir.**

| Pieza | Nota | ARCHITECTURE |
| --- | --- | --- |
| Actividad completa y pulso con permiso | [[2026-12-24-actividad-completa]] | §37 |
| Feed con mapa, me gusta y fotos | [[2026-12-24-feed-social]] | §38 |
| Entreno del día en el reloj | [[2026-12-24-entreno-al-reloj]] | §39 |
| Esfera de reloj | [[2026-12-24-esfera-reloj]] | §40 |
| Carreras cerca y aviso de inscripciones | [[2026-12-24-carreras-cerca]] | §41 |
| Botón de información | [[2026-12-24-botones-info]] | §42 |
| Rutas de bici | [[2026-12-24-rutas-bici]] | §43 |
| Iconos de nutrición | [[2026-12-24-iconos-nutricion]] | §44 |
| Motivo de la baja oculto en el ranking | [[2026-12-24-ranking-sin-motivo-de-baja]] | §31 |
| Ánimo del coach y mentalización | [[2026-12-24-animo-y-mentalizacion]] | §45 |

**Decidido al unir**

- La migración de privacidad de la liga pasa a `20261226000900`: chocaba con la `300` del reloj.
- `20261226000290` rehace `get_feed_activity`: el mapa de una quedada sigue la misma regla en la actividad que en el feed. Sin ella un amigo vería en la actividad lo que el feed esconde.
- Un solo componente de mapa para el recorrido hecho (`lines`, `stretch`, `cursor`) y la ruta propuesta (`highlights`, `label`).
- Las reacciones y los comentarios se ven también dentro de la actividad, propia o de un amigo.
- La actividad enseña también el RPE y las sensaciones a los amigos con «todo»: está en la política.
- Al entrar se abre una sola cosa: «Sobre ti», informe, ranking del lunes, mentalización y, la última, la pregunta del pulso.

**Orden de despliegue (Diego).** Corregido el 25-12 ([[2026-12-25-union-y-mesa-de-revision]]): `npm run deploy:backend` (todas las migraciones pendientes, también `20261223*` y `20261224000100`, y todas las funciones, porque cambia código compartido de `coach`, `meal`, `weather` y `planning`); web pública; app el mismo día; y, cuando el equipo ya tenga la versión nueva, `select private.schedule_race_jobs();`.

**Revisión del conjunto.** Tres revisores independientes que no habían visto las piezas: servidor y privacidad, pantallas y datos, y pérdidas al unir. Aprueban los tres (dos, en la segunda ronda). Lo que encontraron y se corrigió:

- Los recorridos guardados antes de esta versión tienen un recorte centrado en la puerta de casa. Con varios mapas en el feed se deducía el domicilio: un disparador (`20261226000290`) deja sin mapa compartido a los que no tienen `waypoints`, hasta que la sincronización los vuelve a leer.
- El coach tapaba «Enviar» en una actividad e «Inscribirse» en una carrera.
- Un fallo de red al refrescar borraba la actividad; un «Hecho» sin enviar ofrecía publicarse.

**Sin comprobar.** iPhone real (cámara, mapas, avisos, VoiceOver), cuentas reales de Garmin y COROS, esfera en un reloj, cron y despliegue. La app se recorrió en la versión web de demostración.
