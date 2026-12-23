# Preparar RoadTo para volver a App Review

**Autor.** Diego con Claude Code. **Rama.** `fix/app-review-roadto`, desde `main` (`d9f5c50`).

**Objetivo.** Publicar RoadTo en la App Store sin repetir el rechazo del 22-11 (build 19, ver [[2026-11-22-rechazo-app-review-build-19]]).

**Encontrado y corregido.**
- Las capturas de la ficha eran del 12-11, con el diseño antiguo: rehechas con la app actual. `scripts/store-screenshots.mjs` cierra la hoja de la mañana, que tapaba Hoy.
- Apple pide dos respuestas nuevas de edad: `sharedLocation: true` (los amigos ven el mapa del recorrido) y `datingAndRelationships: false`, en `store/listing.json`.
- Las notas para el revisor empiezan por cómo se resolvió cada punto del rechazo.
- El consentimiento de la IA nombra los modelos actuales y los planes importados. `docs/PRIVACY.md` y el resumen de la app, al día (recorridos y ciudad).
- La guía de COROS ya no dice que se pulse «Permitir». El aviso de fallo ya no nombra a Diego: remite al correo de soporte.

**Pendiente.** El vídeo con iPhone y reloj reales que pidió Apple (guion en `docs/APP_STORE.md`): sin él no se envía. Después: enlace en `review.demoVideoUrl`, workflow App Store con *submit* y respuesta al mensaje de Apple.
