# Feed social de Juntos

**Autor:** David con Claude Code · 24-12-2026 · rama `claude/feed-social-beb3cc` desde `feat/super-mejora`.

**Petición de David.** Que la parte social sea mucho más entretenida: desplazamiento como el de Strava con el mapa visible en cada tarjeta, el me gusta por un lado y las reacciones por otro, y reacciones con foto como las de BeReal (una tuya guardada y otra hecha en el momento). Analizar las apps deportivas, los foros y las redes, e incluir lo que tenga mucho apoyo.

**Cambios.**
- **Investigación**: `docs/research/07-feed-social.md`, con fuentes, votos y lo que queda fuera.
- **Juntos** en dos vistas: Actividad (el feed) y Agenda (próximas y carreras).
- **Tarjeta**: quién y cuándo, distancia, ritmo, tiempo y nota, mapa y fotos, caras que han reaccionado, me gusta, reacción, comentarios. Una quedada es una sola tarjeta con los números de cada uno.
- **Reacciones**: seis pegatinas, tu cara guardada para cada una («Mis caras») o «Enviar una foto» hecha en el momento (con un rayo).
- **Comentarios** con me gusta, «Responder» con @usuario y borrar. Pantalla `/post/[id]`, a la que llevan los avisos.
- **De la investigación**: filtro por deporte, deportes que no se publican, silenciar a un amigo o una publicación, «Devolver» el me gusta desde Avisos, imagen para compartir, con y sin fondo, la semana entre todos, animar a un amigo en su carrera.
- **Moderación**: filtro de insultos, denunciar publicación, comentario y foto (la foto se oculta al momento), borrar en lo tuyo.
- `ActivitySocial.tsx`, listo para la pantalla de la actividad y sin montar: lo monta quien junta las ramas.

**Decisiones y por qué.**
- Las fotos viven en Postgres, no en Storage: gratis y con las mismas reglas de amistad que lo demás. Al pasar de 200 MB, moverlas.
- Las del momento y las de entrenos duran 30 días: menos espacio y menos datos personales guardados.
- El mapa de una quedada solo sale si todos comparten «todo»: en Strava, el de un compañero enseña la salida que tú escondes.
- El mapa de calles solo se carga en las tarjetas que están en pantalla: OpenStreetMap prohíbe pedir teselas por adelantado.
- «Enviar una foto» no manda al disparar: la cámara del iPhone pide confirmar. Instagram tuvo quejas por hacerlo al revés.
- `list_feed`, `toggle_kudos` y `react_to_event` siguen en el servidor para las builds ya instaladas.
- Sin dependencias nuevas.

**Comprobaciones** (sobre `b039795`).
- Tipos sin errores; lint sin errores (53 avisos); app 3.192, base de datos 247 y funciones 797 pruebas, todas pasan. Con el equipo cargado, seis suites de la app no arrancaron (`UNKNOWN` de Windows al abrir `node_modules`) y pasaron al repetirlas solas.
- Vista previa web en modo demo, claro y oscuro: feed, filtro, me gusta, reacción, publicación, comentario, imagen para compartir, «Devolver», Agenda y Avisos.
- Tres revisores independientes (lógica y datos; privacidad y seguridad; interfaz): aprobado los tres tras tres rondas, con la condición de publicar junto con `actividad-completa`.

**Pendiente.**
- **Antes de publicar, junto con `actividad-completa`:** montar `ActivitySocial` en `/activity/[id]` (con `eventId`) y en la sesión propia terminada `/workout/[id]` (con `workoutId`), y desplegar una migración posterior a `20261226000200` que ponga en `get_feed_activity` la misma regla del mapa de las quedadas. Sin eso, un amigo puede ver por esa pantalla un recorrido que el feed esconde.
- Desplegar `20261226000200_social_feed.sql` y `20261226000210_social_feed_platform.sql`, y después la app.
- En iPhone: cámara frontal, Apple Maps al desplazar el feed, PNG transparente en Instagram y WhatsApp, avisos con dos cuentas, VoiceOver.
- Que un abogado mire si nos aplican los artículos 16 y 17 de la DSA.
