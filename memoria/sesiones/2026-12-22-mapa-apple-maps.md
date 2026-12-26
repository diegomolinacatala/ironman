# Mapa del recorrido interactivo con Apple Maps

**Autor:** David con Claude Code · 22-12-2026 · rama `feat/mapa-interactivo` desde `main` (`3389d5a`). Continúa [[2026-12-22-mapa-recorrido]].

**Petición de David.** Que el mapa sea como el de Strava y no una imagen fija. Eligió Apple Maps entre las opciones (gratis y sin clave; Mapbox, que es lo que usa Strava, necesita cuenta y clave).

**Cambios.**
- `expo-maps` añadido, **fijado en 58.0.10**. La 58.0.11 que instala `npx expo install` no pasa `scripts/ios/check-prebuilt-abi.mjs`: está compilada contra un `expo-modules-core` más nuevo que el nuestro y cerraría la app al arrancar, como la build 7. Al subir `expo`, volver a probar la última.
- `features/workouts/RouteMap.ios.tsx`: Apple Maps con el recorrido en el color del deporte y banderas de salida y llegada. Se mueve y se amplía, y sigue el modo claro u oscuro del teléfono.
- `domain/route.ts` `routeCamera`: centro y zoom para encuadrar el recorrido (la librería no tiene «ajustar a estos puntos»).
- La imagen con teselas de OpenStreetMap pasa a `RouteMapStatic.tsx` y queda para web y para iPhone con iOS anterior a 17 (Apple Maps en `expo-maps` pide iOS 17).
- `docs/PRIVACY.md`: Apple como servicio del mapa en iPhone.

**Decisiones y por qué.**
- Sin plugin de `expo-maps` en `app.config.ts`: solo sirve para pedir el permiso de ubicación, y no la usamos.
- Fichero `.ios.tsx` en vez de un `if`: importar `expo-maps` en web carga un módulo nativo que no existe.

**Comprobaciones.** `npm run test:all`, comprobación de ABI en verde con la 58.0.10, vista previa web (sigue la imagen de OpenStreetMap). Pruebas nuevas: `RouteMap.ios.test.tsx` y `routeCamera` en `route.test.ts`.

**Sin comprobar: nada de esto se ha visto en un iPhone.** Desde Windows no se puede compilar ni abrir la app nativa. Al llegar la build a TestFlight, mirar:
1. Que la app arranca (módulo nativo nuevo).
2. Que el recorrido queda encuadrado entero y con margen. Si queda muy lejos o cortado, se ajusta en `routeCamera` (un comentario `shortcut:` explica de qué depende).
3. Que mover el mapa con un dedo no hace incómodo el scroll de la pantalla. La librería no deja desactivar los gestos; si molesta, la salida es dejar la imagen fija en la pantalla y abrir el mapa interactivo a pantalla completa al tocarla.
4. Banderas de salida y llegada, y modo oscuro.

**Pendiente.**
- Es dependencia nativa: llega con una build nueva, no vale una actualización de solo JavaScript.
- Lo demás que tiene Strava y no está: mapa en la tarjeta del feed, perfil de altitud y ritmo por tramos (hoy solo se guardan posiciones), estilo propio del mapa.
