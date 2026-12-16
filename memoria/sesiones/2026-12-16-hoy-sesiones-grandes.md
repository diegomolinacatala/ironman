# 2026-12-16 · Hoy: todas las sesiones del día como tarjeta grande

- **Autor:** Diego, con Claude Code.
- **Rama de partida:** `main` (8a11bbf). Rama `feat/hoy-sesiones-grandes`.
- **Objetivo:** con dos entrenos el mismo día, Hoy mostraba la siguiente pendiente como tarjeta grande y la otra como fila pequeña, aunque fuera antes (natación 12:00 en fila debajo del rodaje de las 17:00).
- **Cambio:** `src/features/today/TodaySessionSection.tsx` pinta cada sesión del día (sin descansos) como `SessionHero`, ordenadas por hora con `workoutsOn` (la más temprana arriba). Cada tarjeta tiene su «…». La línea del tiempo (lluvia) sigue solo en la siguiente pendiente. `docs/DESIGN.md` §Hoy actualizado.
- **Comprobaciones:** test nuevo en `TodayScreen.test.tsx` (dos sesiones: dos tarjetas, orden 12:00 → 17:00, dos botones «Más opciones»); `npm run test:all` en verde.
- **Pendiente:** ninguno. David parte de este cambio para sus siguientes ajustes de Hoy.
