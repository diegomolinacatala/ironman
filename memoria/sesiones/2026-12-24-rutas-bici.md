# Rutas de bici que encajan con el entreno

**Autor:** David con Claude Code · 24-12-2026 · rama `claude/rutas-bici-3b2159` desde `feat/super-mejora` (`f8b2a48`).

**Petición de David.** Que un entreno de bici al aire libre proponga rutas de tu zona que encajen con él: con su duración y, sobre todo, con tramos seguidos sin semáforos donde caen las series.

**Cambios.**
- **Servidor**: función `routes` y migración `20261226000700_ride_routes.sql`. Busca rutas alrededor del centro de la ciudad del día y las guarda 60 días para todos.
- **App**: sección «Rutas» en la sesión planificada, con hasta tres propuestas, y pantalla de cada una con mapa, perfil, dónde cae cada serie, qué la corta y el GPX.
- **Demo**: nueve rutas reales de Castellón.

**Decisiones y por qué.** Detalle en `docs/ARCHITECTURE.md` §43.
- Motor: Valhalla de FOSSGIS. Es gratis, sin clave, nunca usa vías cerradas a bicis y dice qué carretera hay en cada metro. BRouter público, openrouteservice, GraphHopper y overpass-api.de quedaron descartados.
- El servidor busca y el móvil encaja: si cambia la sesión o el FTP no hay que volver a buscar.
- Nunca se manda dar media vuelta en una nacional ni en una vía de un solo sentido. En una nacional, solo en rotondas.
- Si ninguna ruta encaja, se dice.
- Salir desde la zona habitual es una elección («Salir desde donde sueles»), no lo normal: ese punto llega a un servicio externo. Esas rutas son solo del deportista, porque una caché común delataría de dónde sale cada uno.
- Sin viento: la previsión guardada tiene velocidad, pero no dirección.

**Comprobado con datos reales** (FTP 220, desde el centro).

| Sesión | Castellón | Madrid (Sol) |
| --- | --- | --- |
| 2 h con 1 h seguida | Orpesa por la N-340, 54 km: 1 cruce en la hora | Boadilla, 40 km: sin paradas, pero 13 rotondas en la hora |
| Series cortas | Caminos al nordeste, sin paradas | Ninguna encaja, y se dice |
| Cuestas | Coll de la Garrofera, 6 subidas sin cortes | Ninguna encaja, y se dice |

**Revisiones independientes.** Tres (lógica, privacidad, interfaz). Primera ronda: ninguna aprobó. Lo más serio, ya corregido: la caché común permitía deducir la zona de casa de otro; una búsqueda que fallaba a medias dejaba la app esperando para siempre; «2 h con 4x8» se calculaba como 44 minutos; «evita las subidas» se entendía como cuestas; búsquedas cortadas por tiempo se guardaban como completas. Segunda ronda: tras elegir la zona habitual no se podía volver al centro si la búsqueda fallaba, y dos lecturas malas de los descansos. En la tercera aprobaron las tres.

**Aprendido.**
- Overpass responde 429 si se le pregunta mucho seguido: se pide por filas y se guarda cada una.
- Madrid desde el centro necesita más kilómetros de los que da una sesión corta para salir de los semáforos.

**Pendiente.**
- Desplegar, en este orden: migración, función `routes`, app. Lo hace Diego.
- FOSSGIS pide que las apps que usan su servidor avisen en su foro. Lo decide David.
- En iPhone: mapa de Apple con los tramos marcados, hoja de compartir del GPX y abrirlo en Garmin Connect.
- Hacer una de las rutas en la calle y comparar semáforos y tiempos.
