# COROS se sincroniza al abrir la app

**Autor:** Nico con Claude Code · 30-11-2026 · rama `feat/coros-sync-al-abrir` desde `main` (`2dbce36`).

**Problema observado.** Nico nadó a las 11:17 y la sesión no apareció en la app: la sincronización automática de COROS solo corre a las 05:35 y 08:35 UTC (06:35 y 09:35 en Madrid). Hoy seguía la sesión planificada y el entreno hecho no entraba hasta el día siguiente, salvo que pulsara «Sincronizar» en Conexiones. Con la respuesta real de COROS de ese día se comprobó que el lector (`_shared/coros/parse.ts`) sí reconocía la natación, así que el fallo era de cuándo se sincroniza.

**Cambio.** `src/integrations/effects/useCorosSync.ts`, con el mismo patrón que `useGarminSync`. Al abrir la app o volver a ella, si el atleta tiene reloj COROS y la conexión directa (`coros_mcp`) está activa, y la última sincronización tiene 30 min o más, la app llama a `repo.syncCoros()` en segundo plano y refresca métricas y entrenos. Un intento como mucho cada 10 min por cuenta, sin bloquear la interfaz. Se engancha en `AppEffects`.

**Comprobaciones.** Pruebas en `integrationsV2Helpers.test.ts`: cuándo toca sincronizar (proveedor, estado y antigüedad) y que tras sincronizar se refrescan los datos. `npm run test:all` en verde.

**Pendiente.** Probar en TestFlight: entrenar, abrir la app pasados 30 min de la última sincronización y ver la sesión hecha sin pulsar nada. Idea: sincronizaciones programadas más frecuentes en el servidor (por ejemplo, cada 2 h de 7 a 23) para quien no abre la app.
