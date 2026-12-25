# Unión del alta con la súper mejora y mesa de revisión (25-12-2026)

**Autor:** David con Claude Code · parte de `feat/super-mejora` (`11c6a69`) y `feat/onboarding-coach` (`f2f899f`, PR 39).

**Objetivo.** Dejar todo lo de los últimos días en una sola rama revisada y lista para subir, con un documento de cambios y un checklist para Diego (`docs/lanzamiento/`).

**Cambios.**
- `feat/onboarding-coach` unida en `feat/super-mejora`: diez conflictos (`today.tsx`, `me.tsx`, `queries.ts`, `AppEffects.tsx`, `Chip.tsx`, su prueba y cuatro documentos). El alta pasa a `ARCHITECTURE` §46: la §37 era ya la actividad.
- La mentalización (`useEntryPrompt`) y la pregunta del pulso (`useHeartRatePrompt`) usan `useEntry` y `claimEntry` de `src/lib/entry.ts`. Cada rama tenía su mecanismo y juntas podían abrir dos pantallas en una entrada.
- Arreglos acordados por la mesa: tabla de `docs/lanzamiento/2026-12-25-novedades.md` §3.

**Mesa de revisión.** Seis revisores por áreas, tres miembros que debatieron cada hallazgo sin verse (ingeniería, deportista y producto, privacidad y App Review) y dos verificadores de los arreglos. Ningún hallazgo resultó falso; los dos verificadores aprueban.

**Decidido.** En [[Decisiones]]: COROS apagado para quien ya estaba conectado, cacahuete y frutos secos juntos en los dos sentidos, y el coach calla con lesión, enfermedad o síntomas también el día de carrera.

**Comprobaciones.** Typecheck, 3.645 pruebas de la app, 291 de base de datos y 878 de funciones. Desde un worktree `npm test` no encuentra pruebas y sale en verde: se lanzó con `npx jest --testMatch "**/src/**/__tests__/**/*.test.ts?(x)" --passWithNoTests=false`.

**Sin comprobar.** iPhone real, cuentas reales de Garmin y COROS, esfera en un reloj, despliegue, cron, `npm run eval:coach` (gasta el cupo compartido) y `scripts/ios/check-prebuilt-abi.mjs`.

**Pendiente.** Checklist de Diego (`docs/lanzamiento/2026-12-25-checklist-diego.md`) y las veinte mejoras a decidir (§5 del documento de novedades). `origin/feat/identidad-senal` choca con esta rama en unas 29 pantallas.
