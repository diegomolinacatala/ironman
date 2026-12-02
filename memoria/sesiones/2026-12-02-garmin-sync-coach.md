# Garmin: un 504 dejaba el día sin sincronizar y el coach decía «no se ha subido»

**Autor:** Diego con Claude Code · 02-12-2026 · rama `fix/garmin-sync-coach` desde `main` (`45deeb4`).

**Problema observado.** Diego nadó a las 11:52 (3150 m, unos 50 min). La actividad estaba en Garmin Connect, pero a las 19:04 la sesión de las 11:30 seguía «planned», las métricas de hoy eran las de la mañana y el coach dijo que el entreno no se había subido.

**Diagnóstico (con datos reales, solo lectura).**
- En Garmin Connect la natación (`lap_swimming`, 2976 s) casa con la sesión planificada (60 min, 11:30: ratio 0,83). El emparejamiento estaba bien.
- `integration_credentials` de Diego: `state = 'error'`, `last_sync_at = 08:27 UTC`, `updated_at = 08:30 UTC`, `last_error = «Garmin rechazó la clave (HTTP 504)»`. El cron de las 08:30 UTC recibió un **504 de Garmin** al canjear la clave y no hubo ni un intento más en todo el día.
- La causa es que el estado `error` se trataba como «clave caducada» en la app. `isGarminSyncDue` (sincronización al abrir) exigía `connected`; `garminState` devolvía `expired`, así que tirar para recargar en Hoy no sincronizaba Garmin y el informe pedía conectar el reloj; y en Conexiones se mostraba el formulario para pegar una clave nueva en lugar de «Sincronizar». Un solo 504 dejaba a la cuenta sin datos hasta el cron del día siguiente.
- No hubo tiempo de espera de la función: el fallo fue en la primera llamada.

**Cambios.**
- **El fallo real.** `src/domain/garminSync.ts` (`isGarminLinked`): `error` sigue enlazado en la sincronización al abrir, en `garminState`, en Conexiones, en Tú › Conexiones («No se pudo sincronizar» con «Reintentar») y en el onboarding. Solo `expired` (401/403) pide clave nueva.
- **Garmin API** (`_shared/garmin/api.ts`): un fallo puntual (sin respuesta o 5xx) se reintenta una vez al cabo de 1 s, y un 5xx ya no se describe como «rechazó la clave», sino como «Garmin no responde (HTTP 504)».
- **El coach refresca Garmin** (`_shared/coach/garmin.ts`). Lo hace antes de llamar al modelo cuando el mensaje habla de una sesión hecha («he nadado», «¿qué tal me ha ido?», «no aparece»…) o cuando hay una sesión de hoy con hora que ya debería haber terminado y sigue «planned». Antigüedad mínima de 10 min, como mucho 20 s dentro del límite del job, sin descargar FIT (`analyze: false`, opción nueva de `syncWithCredential`). El refresco a demanda lo comparten `briefing` y `coach` (`_shared/garmin/refresh.ts` y `_shared/platform/garmin-refresher.ts`).
- **Hablar claro.** El prompt recibe un bloque «Garmin» con `lastSync` («hoy a las 09:27»), `refreshedNow`, `lastAttemptFailed` y `keyExpired`. La regla del sistema prohíbe decir «no se ha subido»: el coach dice cuándo fue la última sincronización y que le dé a sincronizar.
- **Aviso en Hoy** (`GarminSyncNotice`): si el último intento falló o Garmin lleva más de 6 h sin sincronizar, aparece una línea discreta con «Sincronizar». Solo para relojes Garmin.

**Decisiones.**
- El coach refresca con 10 min de antigüedad (el informe usa 30) porque solo lo hace cuando la pregunta lo pide.
- No se ha hecho la sincronización ligera solo de actividades para el refresco al abrir. Si movía `last_sync_at`, el informe de la mañana podía quedarse sin el sueño. El coach usa la completa sin FIT.
- No se ha hecho el cron «45 min después de cada sesión» (opcional): necesita migración y otra acción en `garmin`. Queda como idea.

**Comprobaciones.** Tests nuevos: `_shared/garmin/refresh.test.ts` (estado enlazado, refresco, reintento de la API), `_shared/coach/garmin.test.ts` (intención, sesión vencida, refresco antes del modelo, prompt), `garmin.test.ts` (`analyze: false` no descarga FIT), `src/domain/__tests__/garminSync.test.ts` y TodayScreen (aviso y reintento). Se han actualizado los tests de `garminState`, `garminModel`, Conexiones e `isGarminSyncDue`. `npm run test:all` en verde. Jest ignora las rutas bajo `.claude/`, así que en un worktree hay que lanzar jest desde una copia.

**Pendiente.**
- Desplegar las funciones `garmin`, `briefing`, `coach` y `morning`; no hay migración. Hasta entonces, el estado `error` de Diego se arregla con la app nueva (tirar para recargar o «Sincronizar») o con el cron de mañana.
- En TestFlight: con `state = 'error'`, abrir la app y comprobar que sincroniza sola; preguntar al coach por una sesión hecha antes de sincronizar.
- Idea: el cron por sesión terminada, por ejemplo cada 15 min, solo para quien tenga una sesión que acabó hace unos 45 min y siga planificada.
