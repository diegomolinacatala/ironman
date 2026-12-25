# Edge Functions de RoadTo

Funciones de Supabase (Deno 2) que dan servicio a la app. Toda la lógica vive en módulos puros de
`_shared/**` (sin globals de Deno, probados con `node --test`); cada `index.ts` solo lee el entorno,
crea el cliente de Supabase y conecta las piezas.

| Función | URL (`https://<ref>.supabase.co/functions/v1/…`) | Autenticación | `verify_jwt` |
|---|---|---|---|
| `coach` | `POST /coach` con un `CoachRequest` | JWT del usuario | `true` |
| `briefing` (v2) | `POST /briefing` con `{ date, refresh? }` | JWT del usuario | `false` (el JWT se verifica en el código) |
| `meal` (v2) | `POST /meal` con `{ date, time, imageBase64?, text? }` | JWT del usuario | `false` (el JWT se verifica en el código) |
| `analysis` | `POST /analysis` con `{ workoutId, date, refresh? }` (análisis post-entreno, «Analizar sesión») | JWT del usuario | `false` (el JWT se verifica en el código) |
| `speech` | `POST /speech` con `{ text, voice? }` (voz natural del coach y del informe) | JWT del usuario | `false` (el JWT se verifica en el código) |
| `plan-import` | `POST /plan-import` con `{ kind: 'text', text }`, `{ kind: 'image', imageBase64 }` o `{ kind: 'pdf', pdfBase64 }` (leer el plan de un entrenador) | JWT del usuario | `false` (el JWT se verifica en el código) |
| `mcp` | `POST /mcp/u/<secreto>` (conector "Conecta tu Claude") | secreto personal en la ruta (scope `mcp`) | `false` |
| `ics` | `GET /ics/<secreto>.ics` (suscripción `webcal://`) | secreto personal en la ruta (scope `ics`) | `false` |
| `watch-face` | `GET /watch-face` (esfera de Garmin, `docs/ARCHITECTURE.md` §40) | secreto que crea cada reloj, en `Authorization: Bearer`; sin enlazar solo recibe su código | `false` |
| `push-dispatch` | `POST /push-dispatch` (trigger `pg_net` + barrido `pg_cron`) | clave secreta del servidor en `apikey` | `false` |
| `morning` | `POST /morning` con `{ action: 'sweep' }` (informe al despertar, `pg_cron` cada 5 min) | clave secreta del servidor en `apikey` | `false` |
| `races` | `POST /races` con `{ action: 'sweep' }` (carreras cerca: lee las webs oficiales y avisa de las inscripciones, `pg_cron` cada hora; `RACES_CATALOG_URL` opcional) | clave secreta del servidor en `apikey` | `false` |
| `garmin` | `POST /garmin` con `{ action }` | JWT del usuario (`connect`, `disconnect`, `sync`) · clave secreta en `apikey` (`sync_all`) | `false` (el JWT se verifica en el código) |
| `apple-revoke` | `POST /apple-revoke` con `{ authorizationCode }` | JWT del usuario | `false` (el JWT se verifica en el código) |
| `coros` | `POST /coros` con `{ action }` · `GET /coros/callback` (vuelta de COROS tras autorizar) | JWT del usuario (`start`, `sync`, `disconnect`) · clave secreta en `apikey` (`sync_all`) · `state` cifrado (callback) | `false` (el JWT se verifica en el código) |
| `watch-workouts` | `POST /watch-workouts` con `{ action }` · `GET /watch-workouts/garmin/callback` (vuelta de Garmin tras autorizar) | clave secreta en `apikey` (`run`) · JWT del usuario (`status`, `send`, `set`, `connect`, `finish`, `disconnect`) · `state` cifrado (callback) | `false` (el JWT se verifica en el código) |

En v2 (docs/V2.md) el coach con IA está encendido en la app (`EXPO_PUBLIC_AI_COACH=0` lo apaga) y
**no cuesta nada**: `coach`, `briefing` y `meal` usan **Cloudflare Workers AI** (plan gratuito, 10.000
neuronas/día) a través de nuestro worker `ironman-ai` (`cloudflare/ai`). Proveedor por orden:
1. Workers AI si están `AI_WORKER_URL` y `AI_WORKER_SECRET` (modelo `AI_COACH_MODEL` para el coach, `AI_MODEL` para informe, análisis e importación, y
   `AI_VISION_MODEL` para fotos; por defecto `@cf/qwen/qwen3.8-27b` para texto y `@cf/meta/llama-4-scout-17b-16e-instruct` para fotos);
2. Claude (`claude-opus-5-5`, de pago) si está `ANTHROPIC_API_KEY` **y además** `AI_ALLOW_PAID=1` (opcional, se conserva como alternativa; sin ese permiso nunca se paga, aunque falten los secretos del worker);
3. ninguno → `503 ai_unavailable` y la app usa el motor de reglas / el informe y la estimación locales
   (`briefing` devuelve igualmente el informe ya guardado).

Cuando se agotan las neuronas del día, el worker responde `503 { error: 'quota' }`: `briefing` y `meal`
contestan `503 ai_unavailable` con el mensaje "La IA gratuita ha llegado a su límite de hoy. Vuelve a
intentarlo mañana." y el trabajo del coach termina en `error` con ese mismo mensaje (la app usa sus
plantillas locales).

`supabase/config.toml` (lo mantiene el agente de base de datos):

```toml
[functions.coach]
verify_jwt = true

[functions.briefing]       # el JWT se verifica en el código (userIdFromJwt)
verify_jwt = false

[functions.meal]           # el JWT se verifica en el código (userIdFromJwt)
verify_jwt = false

[functions.speech]         # el JWT se verifica en el código (userIdFromJwt)
verify_jwt = false

[functions.plan-import]    # el JWT se verifica en el código (userIdFromJwt)
verify_jwt = false

[functions.mcp]
verify_jwt = false

[functions.ics]
verify_jwt = false

[functions.watch-face]
verify_jwt = false

[functions.push-dispatch]
verify_jwt = false

[functions.garmin]
verify_jwt = false

[functions.coros]
verify_jwt = false

[functions.apple-revoke]
verify_jwt = false

[functions.watch-workouts]
verify_jwt = false
```

## Secretos

Los inyecta Supabase automáticamente: `SUPABASE_URL`, `SUPABASE_SECRET_KEYS` (o el heredado
`SUPABASE_SERVICE_ROLE_KEY`). Hay que añadir:

| Secreto | Obligatorio | Para qué |
|---|---|---|
| `APNS_KEY_ID` | Sí para las notificaciones push (sin los tres `APNS_*` obligatorios no se envía nada: cada notificación queda con `push_error = 'apns_not_configured'` y la función lo avisa una vez en los logs) | Key ID de la clave `.p8` con "Apple Push Notifications service (APNs)" activado. |
| `APNS_TEAM_ID` | Igual que arriba | Team ID de Apple Developer (10 caracteres). |
| `APNS_PRIVATE_KEY` | Igual que arriba | Contenido del `.p8` (PEM `-----BEGIN PRIVATE KEY-----…`). Se aceptan saltos de línea reales o escritos como `\n`. |
| `APNS_TOPIC` | No (por defecto `io.github.diegomolinacatala.ironman`) | Bundle id de la app (cabecera `apns-topic`). |
| `APNS_HOST` | No (por defecto `api.push.apple.com`) | Pon `api.sandbox.push.apple.com` para probar con builds de desarrollo (Xcode/dev client): sus tokens son de sandbox. Los tokens del otro entorno reciben `400 BadDeviceToken` y se borran. |
| `GARMIN_KEY_SECRET` | Sí para Garmin (≥ 16 caracteres; mejor 48 bytes aleatorios) | Cifrar con AES-GCM-256 (clave derivada con HKDF-SHA-256) la Personal API Key de cada usuario. **No lo cambies**: las claves guardadas dejarían de descifrarse y habría que reconectar Garmin. |
| `GARMIN_PERSONAL_API_BASE_URL` | No | Sustituir `https://personal.connectapi.garmin.com` (pruebas). |
| `COROS_TOKEN_SECRET` | Sí para la conexión directa con COROS (≥ 16 caracteres; mejor 48 bytes aleatorios: `openssl rand -base64 48`) | Cifrar con AES-GCM-256 (HKDF-SHA-256) los tokens OAuth de COROS de cada usuario y el `state` del flujo OAuth. Sin él, `coros` responde `503 server_misconfigured`. **No lo cambies**: habría que volver a conectar COROS. |
| `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET` | No: sin ellos el envío a Garmin está apagado | Claves de la app en el Garmin Connect Developer Program, nivel Starter (`docs/GARMIN_STARTER.md`). |
| `GARMIN_TOKEN_SECRET` | Con las dos anteriores (≥ 32 caracteres: `openssl rand -base64 48`) | Cifrar los tokens de Garmin de cada usuario y el `state` del permiso. **No lo cambies**: habría que volver a conectar. |
| `COROS_MCP_URL` | No | Sustituir `https://mcp.coros.com/mcp` (por ejemplo, el regional `https://mcpeu.coros.com/mcp`). |
| `APPLE_TEAM_ID` | Sí para revocar Apple al borrar la cuenta (sin los cuatro `APPLE_*`, `apple-revoke` responde `503 apple_not_configured` y la app borra la cuenta igualmente) | Team ID de Apple Developer (el mismo que `APNS_TEAM_ID`). |
| `APPLE_KEY_ID` | Igual que arriba | Key ID de la clave con "Sign in with Apple" activado para el App ID. |
| `APPLE_PRIVATE_KEY` | Igual que arriba | Contenido del `.p8` (mismo formato que `APNS_PRIVATE_KEY`). |
| `APPLE_CLIENT_ID` | Igual que arriba | Bundle id de la app: `io.github.diegomolinacatala.ironman`. Si pones una lista separada por comas se usa la primera. |
| `AI_WORKER_URL` | Sí para la IA gratuita de v2 (`coach`, `briefing`, `meal`) y la voz natural (`speech`) | URL del worker `ironman-ai` (`https://ironman-ai.<tu-subdominio>.workers.dev`, la que imprime `wrangler deploy`). |
| `AI_WORKER_SECRET` | Igual que arriba | El mismo valor que el secreto `AI_SHARED_SECRET` del worker, **mínimo 32 caracteres** (p. ej. `openssl rand -hex 32`); más corto se ignora (y el worker responde `500 misconfigured`). |
| `AI_COACH_MODEL` | No (por defecto `@cf/google/gemma-4-26b-a4b-it`) | Modelo de Workers AI para `coach`. Gemma 4 gasta unas 65 neuronas por pregunta frente a unas 740 de Qwen 3.8 (medido con `npm run eval:coach`). Si falla, el worker reintenta con Qwen. |
| `AI_MODEL` | No (por defecto `@cf/qwen/qwen3.8-27b`) | Modelo de Workers AI para `briefing`, `analysis` y `plan-import`. Permitidos por el worker (todos del plan gratuito): `@cf/qwen/qwen3.8-27b`, `@cf/openai/gpt-oss-120b`, `@cf/meta/llama-4-scout-17b-16e-instruct`, `@cf/google/gemma-4-26b-a4b-it`. Si Cloudflare retira un modelo, el worker reintenta una vez con `gpt-oss-120b` (texto) o Llama 4 Scout (fotos). |
| `AI_VISION_MODEL` | No (por defecto `@cf/meta/llama-4-scout-17b-16e-instruct`) | Modelo de Workers AI para las fotos de `meal` (debe aceptar imágenes). |
| `SPEECH_USER_DAILY_CHARS` | No (por defecto `15000`) | Caracteres (de cualquier voz) que un usuario puede enviar a `speech` en 24 h (ventana móvil). Al llegar, `429 rate_limited` y la app usa la voz del iPhone. |
| `SPEECH_USER_PREMIUM_DAILY_CHARS` | No (por defecto `1800`) | Parte del presupuesto premium que puede gastar **un** usuario por día UTC; pasado, ese usuario recibe la voz básica y el resto sigue teniendo premium. |
| `SPEECH_PREMIUM_DAILY_CHARS` | No (por defecto `2500`) | Caracteres por día UTC (Cloudflare reinicia las neuronas a las 00:00 UTC), sumando **todos** los usuarios, que se leen con la voz premium (Deepgram Aura-2, 2.727 neuronas por 1.000 caracteres). Pasado el presupuesto, voz básica. 2500 ≈ 6.800 de las 10.000 neuronas gratuitas (el LLM usa ≤ 1.500 al día). `0` = siempre básica. |
| `SPEECH_BASIC_DAILY_CHARS` | No (por defecto `60000`) | Caracteres por día UTC, sumando todos los usuarios, con la voz básica (MeloTTS, ~18,6 neuronas por minuto de audio ≈ 1.000 caracteres): 60.000 ≈ 1.100 neuronas. Pasado, `429 rate_limited` para todos hasta las 00:00 UTC. |
| `ANTHROPIC_API_KEY` | No (opcional, de pago) | Claude `claude-opus-5-5`, solo si no está configurado el worker y además `AI_ALLOW_PAID=1`. Sin worker ni Claude permitido las tres funciones responden `503 {error:'ai_unavailable'}` y la app usa el motor de reglas, el informe local y la estimación local de comidas. `briefing` también usa `GARMIN_KEY_SECRET` (si está) para refrescar Garmin antes de preparar el informe. |
| `AI_ALLOW_PAID` | No | `1` permite usar Claude de pago cuando no hay worker. Sin él, la clave de Anthropic se ignora y nunca se paga por un despiste de configuración. |

**Una sola clave de Apple para push y Sign in with Apple.** En *Certificates, Identifiers & Profiles ›
Keys › +* crea una clave y marca a la vez **Apple Push Notifications service (APNs)** (entorno
*Sandbox & Production*; restricción *Team Scoped* o el topic `io.github.diegomolinacatala.ironman`) y
**Sign in with Apple** (App ID principal `io.github.diegomolinacatala.ironman`). Descarga el `.p8`
(solo se puede una vez) y usa el mismo contenido y el mismo Key ID en `APNS_PRIVATE_KEY`/`APNS_KEY_ID`
y en `APPLE_PRIVATE_KEY`/`APPLE_KEY_ID`. Si prefieres claves separadas, cada par de variables acepta la
suya. El App ID necesita además las capacidades *Push Notifications* y *Sign in with Apple*.

```bash
npx supabase secrets set APNS_KEY_ID=XYZ987WVU1 APNS_TEAM_ID=ABCDE12345
npx supabase secrets set APNS_PRIVATE_KEY="$(cat AuthKey_XYZ987WVU1.p8)"
npx supabase secrets set APNS_HOST=api.sandbox.push.apple.com      # opcional, solo para builds de desarrollo
npx supabase secrets set GARMIN_KEY_SECRET="$(openssl rand -base64 48)"
npx supabase secrets set APPLE_TEAM_ID=ABCDE12345 APPLE_KEY_ID=XYZ987WVU1 APPLE_CLIENT_ID=io.github.diegomolinacatala.ironman
npx supabase secrets set APPLE_PRIVATE_KEY="$(cat AuthKey_XYZ987WVU1.p8)"
npx supabase secrets set AI_WORKER_URL=https://ironman-ai.<tu-subdominio>.workers.dev AI_WORKER_SECRET=<mismo valor que AI_SHARED_SECRET>
npx supabase secrets set AI_MODEL=@cf/qwen/qwen3.8-27b AI_VISION_MODEL=@cf/meta/llama-4-scout-17b-16e-instruct   # opcional
npx supabase secrets set ANTHROPIC_API_KEY=sk-ant-... AI_ALLOW_PAID=1   # opcional (de pago), solo sin worker
npx supabase secrets list
```

## Despliegue (desde Windows, sin Docker)

Worker de IA gratuita (Cloudflare, una vez y tras cambiar `cloudflare/ai`; no necesita `npm install`):

```bash
cd cloudflare/ai
npx wrangler deploy                         # imprime la URL https://ironman-ai.<tu-subdominio>.workers.dev
npx wrangler secret put AI_SHARED_SECRET    # pega el secreto (el mismo que AI_WORKER_SECRET en Supabase)
node --test "src/**/*.test.mts"             # pruebas del worker (desde la raíz: node --test "cloudflare/ai/src/**/*.test.mts")
```

`POST /v1/chat` con `Authorization: Bearer <AI_SHARED_SECRET>` y `{ model, messages, response_format?,
max_completion_tokens?, enable_thinking?, temperature? }` (modelo de la lista permitida, cuerpo ≤ 3 MB, imágenes
solo como `data:image/…;base64`) → `200 { text, finishReason, usage: { inputTokens, outputTokens }, model }`
(`finishReason` `'stop'` o `'max_tokens'`). Errores `{ error, message }`: `401 unauthorized`, `400 bad_request`,
`404`, `405`, `413 too_large`, `429 rate_limited`, `503 quota` (neuronas gratuitas del día agotadas),
`502 model_error`, `500 misconfigured` (falta el secreto, tiene menos de 32 caracteres o falta un limitador: falla
cerrado). Límites nativos: `IP_LIMITER` 60/min por IP (`cf-connecting-ip`) **antes** de comprobar el token, y
`CHAT_LIMITER` 30/min por usuario con la cabecera `x-ai-client` = hex(HMAC-SHA256(`AI_WORKER_SECRET`, id del
usuario)) que envían las funciones (nunca el id en claro; sin cabecera válida, un cubo compartido).

Supabase:

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase db push                       # migraciones (RPC svc_* que usan estas funciones)
npx supabase functions deploy mcp ics push-dispatch garmin apple-revoke --use-api
npx supabase functions deploy coach briefing meal garmin mcp --use-api    # v2 (tras db push de 20261027000100_v2.sql)
npx supabase functions deploy speech --use-api                            # voz natural (junto con db push de 20261105000100_speech_budget.sql y 20261105000200_speech_budget_caps.sql)
npx supabase functions deploy morning --use-api                           # informe al despertar (tras db push de 20261128000400/000500_wake_notification*)
npx supabase functions deploy weather --use-api                           # tiempo de las sesiones al aire libre (tras db push de 20261128000600_weather.sql; MET Norway + Nominatim, sin secretos)
npx supabase functions deploy routes --use-api                            # rutas de bici para la sesión (tras db push de 20261226000700_ride_routes.sql; Valhalla + Overpass, sin secretos; VALHALLA_URL y OVERPASS_URLS opcionales)
npx supabase functions deploy plan-import coach --use-api                 # importar un plan (tras db push de 20261128001000_plan_import.sql)
npx supabase secrets set COROS_TOKEN_SECRET="$(openssl rand -base64 48)"   # conexión directa con COROS
npx supabase functions deploy coros --use-api                             # tras db push de 20261127000100_coros_mcp.sql y 20261127000900_coros_platform.sql
npx supabase functions deploy watch-workouts coros mcp --use-api            # entrenos al reloj (tras db push de 20261226000300/000310_watch_workouts*; usa COROS_TOKEN_SECRET)
npx supabase functions deploy analysis coach briefing mcp --use-api         # diario + análisis post-entreno (tras db push de 20261127001000_journal_and_analysis.sql)
```

**Importar un plan (2026-11-27).** Orden: `npx supabase db push` (crea `plan_imports`, `workouts.plan_import_id`,
el origen `'imported'` y las RPC `apply_plan_import` / `delete_plan_import`), después
`functions deploy plan-import coach` (el coach no añade sesiones en `plan_week` encima de una semana importada
y ve `imported: true` en esas sesiones) y por último la app. No hace falta ningún secreto nuevo: usa
`AI_WORKER_URL`/`AI_WORKER_SECRET` como `meal` (texto y PDF con `AI_MODEL`, fotos con `AI_VISION_MODEL`).

Cada función tiene su `deno.json` (`nodeModulesDir: "none"`) para que Deno no use el
`package.json`/`node_modules` de la app. Las dependencias van con versión fija en el propio import
(`npm:@supabase/supabase-js@2.118.0`, `npm:@anthropic-ai/sdk@1.3.0`).

## Contratos con la app

Errores: siempre JSON `{ "error": "<código>", "message": "<texto en español>" }`.

- **IA (coach, briefing, meal)** — el puerto `ClaudePort` tiene dos adaptadores: `platform/workers-ai.ts`
  (gratuito; prompt de sistema como mensaje `system`, bloques de imagen como `image_url` con URL `data:`, turnos
  seguidos del mismo rol fusionados, esquema JSON convertido a `json_schema` estricto —nulos como `type: [x,
  'null']`, todas las propiedades obligatorias, sin `format`—, effort `low` → `enable_thinking: false` y `medium`
  → `true`, texto limpiado de ``` y `<think>`) y `platform/anthropic.ts` (Claude). `ai_usage` guarda el nombre del
  modelo de Workers AI. Las salidas de los modelos abiertos se validan igual de estrictas y degradan con cuidado:
  el informe o la comida inválidos → `503` (la app usa su plantilla); el coach sin `reply` → trabajo en `error`,
  y con `reply` pero cambios mal formados → respuesta sin esos cambios (cuentan como descartados).
- **plan-import** — `POST { kind: 'text', text }` (≤ 20.000 caracteres) | `{ kind: 'image', imageBase64 }` (JPEG/PNG/WebP,
  ≤ 2 MB en base64) | `{ kind: 'pdf', pdfBase64 }` (≤ 6 MB en base64, ~4,5 MB de PDF) → `200 { title, confidence, warnings,
  sessions[], engine: 'ai' }` (cada sesión: `week`+`day` (0 = lunes) o `sourceDate`, `sport`, `title`, `durationMin`,
  `distanceM`, `intensity` en las zonas de la app, `steps`, `description`, `confidence`; sin descansos, máximo 400).
  Fotos al modelo de visión, texto y PDF al de texto; el texto del PDF lo saca `unpdf@2.1.0` (PDF.js sin servidor, MIT;
  30 páginas, imágenes no decodificadas) **antes** de reservar el cupo, así que un escaneado (`422 scanned_pdf`: la app
  pide fotos de las páginas) o un PDF roto (`400`) no gastan. Consentimiento de IA, 20 lecturas / 24 h (`ai_usage`,
  función `plan_import`). No guarda nada: la app revisa el plan y lo guarda con `apply_plan_import(p_import, p_workouts,
  p_replace)`, que crea `plan_imports` + los entrenos (`source 'imported'`, `plan_import_id`) y, con `p_replace`, quita
  las sesiones planificadas por la app (`rules`/`ai_coach`/`claude`, sin quedada, desde hoy) de esas semanas;
  `delete_plan_import(p_id)` borra el plan y sus sesiones aún pendientes. CSV, Excel y el calendario de TrainingPeaks
  se leen en el iPhone (no pasan por aquí).
- **coach** — `POST` `CoachRequest` (v2: `channel?: 'voice' | 'text'`) → `202 { jobId }`. El resultado se escribe en `coach_jobs`
  (`status` `done` con `reply`, `proposal_id`, `engine: 'ai'` y `extras = { memory: string[], lifeEventId: uuid | null, quedada, weekPlans }`,
  o `error` con mensaje). v2: la salida de la IA incluye `memory` (0-3 hechos o preferencias duraderas, ≤ 140
  caracteres, que se añaden a `profiles.coach_notes` como líneas `- …`, sin duplicados; nunca se borra ni reescribe
  una línea existente: si no caben en 4000 caracteres, los hechos nuevos se omiten) y `life_event` (imprevisto que
  se inserta en `life_events`; fin = inicio si no se indica, fin ≥ inicio, máximo 120 días, no se repite si ya hay
  uno igual que se solapa). Solo se guardan en modo `chat` con un mensaje del atleta (nunca en `plan_week` ni
  `replan`). Un fallo al guardar la memoria o el imprevisto no hace fallar el trabajo. `channel: 'voice'` marca el mensaje como
  transcripción (el coach corrige errores de reconocimiento y no pregunta: decide). Errores: `401`,
  `400`, `403 consent_required` (el usuario no ha aceptado enviar sus datos a Anthropic:
  `profiles.ai_consent_at` es null), `429` (30 trabajos/24 h, reservados de forma atómica con
  `svc_reserve_coach_job`), `503 ai_unavailable`. Ninguno de estos errores crea un trabajo.
  Cada trabajo tiene un límite total de 110 s (`COACH_DEADLINE_MS`, muy por debajo de los 150 s del
  runtime): al superarlo se aborta el stream de Claude y el trabajo queda en `error`, así que la app
  debe dejar de sondear algo después (≈ 130 s) y usar el motor de reglas. `finishJob`/`failJob` solo
  actualizan trabajos aún `running`. El uso (`ai_usage`) suma todos los intentos de
  `usage.iterations` (incluido el intento rechazado antes de un fallback del servidor).
  El contexto que se envía a Claude nunca incluye los títulos de las ocupaciones del calendario
  (solo inicio y fin). Las propuestas se guardan en `plan_proposals` con `source: 'ai_coach'` y
  `changes` en camelCase (`PlanChange` de `src/domain/types.ts`), ya validadas contra la semana real.
  v4: cada cambio plano lleva `steps` y la prescripción (`objective`, `keys`, `success`, `planB`), leídos con
  tolerancia (un paso o texto malo se descarta o se recorta, nunca el cambio), y la salida añade `week_plans`
  (plan general sugerido en un chat: lunes de esta semana a +26, semanas ajustables) que va a `extras.weekPlans`;
  la app lo guarda solo cuando el atleta lo toca. La fase es la misma que muestra la app (`planning/phase.ts` sobre
  el espejo `planning/domain`, con el plan general aplicado).
- **briefing** (v2) — `POST { date: 'YYYY-MM-DD', refresh?: boolean }` → `200 Briefing` (camelCase de
  `src/domain/types.ts`, `engine: 'ai'`). Si ya hay fila en `briefings` para (usuario, fecha) y no es `refresh`, la
  devuelve tal cual (sin proveedor de IA, sin consentimiento ni cupo). Si no: `503 ai_unavailable` sin
  proveedor de IA (ni worker ni `ANTHROPIC_API_KEY`); `400` si la fecha no es hoy/mañana (±2 días de la fecha UTC); `403 consent_required`;
  `429 rate_limited` (12 generaciones/24 h: `svc_reserve_ai_call` reserva de forma atómica una fila de `ai_usage`
  con `function_name = 'briefing'` ANTES de llamar a la IA —las llamadas fallidas cuentan— y después se completa
  con modelo y tokens; leer el informe guardado no consume cupo). Antes de generar
  sincroniza Garmin si está conectado y `last_sync_at` tiene más de 30 min (máx. 25 s; los fallos se ignoran).
  Contexto: sueño de anoche (fila de `daily_metrics` de esa fecha, campo a campo Garmin → Apple Salud → manual;
  VFC frente a la media de las 7 noches anteriores, con al menos 3), entrenos de hoy y mañana con su estructura,
  sesiones de ayer, carrera y fase, imprevistos activos y ocupaciones de hoy **solo como horas** (nunca títulos).
  IA (Workers AI o Claude) con effort `low`, `max_tokens` 4000 y salida estructurada `{ headline, sleep_verdict, sleep_summary,
  script, focus }` validada (texto plano sin markdown ni emojis, titular ≤ 90, guion de 40-450 palabras, veredicto
  `unknown` sin datos de sueño). Se hace upsert en `briefings` (con `sleep` = el `SleepSnapshot` calculado aquí y
  `model`) y se registra `ai_usage`. Fallos de Claude (rechazo, corte, formato, timeout de 90 s) → `503
  ai_unavailable` (con el mensaje de límite diario si se agotó la IA gratuita); otros → `500 internal`.
- **meal** (v2) — `POST { date, time: 'HH:mm', imageBase64?, text? }` (al menos uno; JPEG en base64 sin o con
  prefijo `data:`; también PNG/WebP) → `200 MealAnalysis` (`engine: 'ai'`). `400` formato, `413 too_large` si la
  foto supera 2 MB en base64, `403 consent_required`, `429 rate_limited` (40/24 h, misma reserva atómica con `function_name = 'meal'`),
  `503 ai_unavailable`. Modelo de visión (Workers AI `AI_VISION_MODEL` o Claude; imagen + texto) con effort `low`; contexto: solo los entrenos de
  ese día (para el consejo). Salida `{ meal, description, items[], kcal, carbs_g, protein_g, fat_g, confidence, tip }`
  normalizada: macros enteras en rangos razonables o `null` (kcal se calcula de las macros si falta), franja por la
  hora si la del modelo no vale, consejo ≤ 140. No guarda nada salvo la fila de `ai_usage`.
- **speech** — `POST { text, voice? }` → `200 { audio, mime, model, tier }` con `Cache-Control: no-store`:
  `audio` = bytes del audio en base64 estándar (con relleno), `mime` = `audio/mpeg` (Deepgram Aura-2) o `audio/wav`
  (MeloTTS), `model` = cabecera `x-speech-model` del worker (`unknown` si falta), `tier` = `premium` | `basic` (el
  reservado; el worker puede caer a MeloTTS si Aura-2 falla: fíate de `mime` para reproducir). `text`: 1-600
  caracteres tras recortar (se limpia de caracteres de control, markdown, emojis y espacios repetidos; si no queda
  nada, `400`); `voice`: `nestor` (por defecto), `carina`, `diana` o `alvaro`. Errores: `401`, `400`, `405`, `413`
  (cuerpo > 8 KB), `503 ai_unavailable` sin worker (`AI_WORKER_URL` + `AI_WORKER_SECRET` ≥ 32), `403 consent_required`
  (`profiles.ai_consent_at` null), `429 rate_limited` (el usuario llegó a `SPEECH_USER_DAILY_CHARS` en 24 h, o se
  agotaron los presupuestos premium y básico del día UTC), `503 ai_unavailable`
  ante cualquier fallo del worker, timeout de 15 s o respuesta que no sea audio (con mensaje de límite diario si el
  worker responde `503 quota`), `500 internal`. Ante cualquier error la app usa la voz del iPhone.
  `svc_reserve_speech(p_user, p_chars, p_user_daily_chars, p_user_premium_chars, p_premium_budget, p_basic_budget)`
  (migración `20261105000200_speech_budget_caps.sql`) reserva de forma atómica ANTES de llamar al worker (las
  llamadas fallidas cuentan) una fila de `ai_usage` con `function_name = 'speech'`, `model` = tier e
  `input_tokens` = caracteres: `null` si los caracteres del usuario en 24 h más los de esta petición superan
  `SPEECH_USER_DAILY_CHARS`; si no, `premium` cuando, desde las 00:00 UTC, los caracteres premium de todos los
  usuarios caben en `SPEECH_PREMIUM_DAILY_CHARS` **y** los del usuario en `SPEECH_USER_PREMIUM_DAILY_CHARS`; si no,
  `basic` cuando los caracteres básicos de todos caben en `SPEECH_BASIC_DAILY_CHARS`; si no, `null` (no se inserta
  fila). Llama a
  `POST ${AI_WORKER_URL}/v1/speech` con `Authorization: Bearer <AI_WORKER_SECRET>`, `x-ai-client` (el mismo HMAC que
  el chat) y `{ text, voice, tier }`. Nunca registra el texto.
- **apple-revoke** — `POST { authorizationCode }` (un código nuevo de `AppleAuthentication.signInAsync`)
  con el JWT del usuario → `200 { revoked: boolean }`. Firma un `client_secret` ES256 (5 min) con la
  clave `.p8`, canjea el código en `https://appleid.apple.com/auth/token` y revoca el refresh token en
  `/auth/revoke`. `revoked: false` si Apple lo rechaza (la app borra la cuenta igualmente); `401`,
  `400`, `429` (5/min por usuario), `503 apple_not_configured`. Nunca registra códigos ni tokens.
- **garmin**
  - `{ action: 'connect', apiKey, expiresAt? }` → `IntegrationStatus` + `sync` (`SyncResult` o `null`).
    `400 invalid_key` si Garmin rechaza la clave, `502 garmin_unavailable` si no responde.
  - `{ action: 'sync' }` → `SyncResult`. `404 not_connected`, `409 garmin_expired` (clave caducada o
    revocada; estado `expired`), `502 garmin_unavailable`.
  - `{ action: 'disconnect' }` → `{ provider, state: 'disconnected', …, ok: true }` (borra la clave).
  - `{ action: 'sync_all' }` (solo con `apikey` secreta, para `pg_cron`) → resumen `{ users, ok, expired, failed, skipped }`. Como mucho 200 usuarios por llamada, primero los que llevan más tiempo sin sincronizar.
- **coros** — COROS a través de su MCP oficial (`https://mcp.coros.com/mcp`, OAuth 2.1 + PKCE con
  registro dinámico de cliente: no hace falta pedir claves a COROS). Código en `_shared/coros/`.
  - `{ action: 'start' }` → `{ url }`: registra un cliente para esta conexión (redirect
    `${SUPABASE_URL}/functions/v1/coros/callback`) y devuelve la URL de autorización de COROS. El
    verificador PKCE y el usuario viajan cifrados en `state` (caduca a los 15 min); no hay tabla de estados.
  - `GET /coros/callback?code&state` (lo llama COROS) → canjea el código, guarda el paquete de tokens
    cifrado en `integration_credentials` (`provider 'coros_mcp'`), sincroniza 28 días y redirige a
    `roadtoironman://settings/integrations?coros=connected` (o `?coros=error&reason=…`).
  - `{ action: 'sync' }` → `SyncResult` (14 días). `404 not_connected`, `409 coros_expired`
    (COROS ya no acepta el token; estado `expired`), `502 coros_unavailable`.
  - `{ action: 'disconnect' }` → borra los tokens. `{ action: 'sync_all' }` (solo `apikey` secreta,
    `pg_cron` `rti-coros-sync` a las 05:35 y 08:35 UTC) → `{ users, ok, expired, failed, skipped }`.
  - Herramientas que usa: `querySportRecords`, `queryActivitySummary` (carga y foco de las nuevas y de las que
    entraron sin carga, máx. 30), `queryDailyHealthData` (pasos, estrés, pulso en reposo y fases del sueño),
    `querySleepOverview`, `querySleepHrv` y `queryEvoLab` (`trainingLoad`, `recovery`, `overview`). COROS cambia
    estos nombres sin avisar (lo hizo el 17-12-2026): si falta un dato, busca `coros tool failed` en los logs. Devuelven
    informes en prosa: los lee `_shared/coros/parse.ts` de forma determinista (nunca pasan por un modelo).
    Fechas en `yyyyMMdd`. Actividades → `workouts` (`source 'coros'`, `external_id 'coros:<labelId>'`, la
    misma clave que escribe `log_completed_activity` desde Claude, así que nada se duplica; las copias de
    Apple Salud se reconocen por día, deporte y hora de inicio). Bienestar → `daily_metrics (source 'coros')`.
    Duración = tiempo en movimiento (Apple Salud recibe el total con paradas). Nunca registra tokens.
- **watch-workouts** — la carrera y la bici de hoy y de mañana en el calendario de COROS (y en el de Garmin cuando haya claves).
  Código en `_shared/watch-workouts/`, contrato en `docs/ARCHITECTURE.md` §39.
  - `{ action: 'run' }` (solo `apikey` secreta: la llaman los triggers de la base de datos y `pg_cron` `rti-watch-workouts` cada 5 min) →
    `{ ok, failed }`. Envía lo pendiente, un deportista detrás de otro, durante 100 s como mucho.
  - `{ action: 'status' | 'send' | 'set', provider: 'coros_mcp' | 'garmin_training', enabled? }` → `{ provider, state, enabled, sessions, error, retryAt }`.
  - `{ action: 'connect', provider: 'garmin_training' }` → `{ url }` del permiso de Garmin. Garmin vuelve a `/garmin/callback`, que solo pasa
    `code` y `state` a la app; `{ action: 'finish', code, state }` conecta si lo pide quien lo empezó. `{ action: 'disconnect' }` borra el permiso.
- **ics** — `text/calendar` con `VTIMEZONE` Europe/Madrid, entrenos de −14 a +56 días (los saltados no
  salen) y quedadas confirmadas sin entreno enlazado. UID estable por entreno (`workout-<id>@roadtoironman.app`).
- **push-dispatch** — reclama las notificaciones sin enviar de las últimas 24 h (`pushed_at`) y las
  envía directamente a Apple (APNs, HTTP/2): `POST https://api.push.apple.com/3/device/<token>` por
  cada dispositivo iOS del usuario (`push_tokens.platform = 'ios'`, token APNs en hexadecimal de
  `getDevicePushTokenAsync`), con 8 peticiones en paralelo como máximo. Cabeceras:
  `authorization: bearer <JWT ES256 {alg, kid} + {iss: team id, iat}>` (se reutiliza 40 min),
  `apns-topic`, `apns-push-type: alert`, `apns-priority: 10` y `apns-collapse-id: <id de la
  notificación>`. Cuerpo: `{ aps: { alert: { title, body }, sound: 'default', 'thread-id': <tipo> },
  url, notificationId, type, …, body: { los mismos datos } }` (expo-notifications expone `body` como
  `content.data` en iOS). Respeta `notification_prefs.social` (tipos `friend_request`,
  `friend_accepted`, `friend_completed`, `kudos`). Respuestas de APNs:
  - `200` en algún dispositivo → enviada (`push_error` null);
  - `410`, o `400` `BadDeviceToken` / `DeviceTokenNotForTopic` / `Unregistered` → se borra ese token;
  - `403` (`InvalidProviderToken`, `ExpiredProviderToken`…) → `push_error`, se descarta el JWT en caché
    y el resto del lote vuelve a la cola para el siguiente barrido;
  - `429`, `5xx`, error de red o timeout → vuelve a la cola (`pushed_at` null) para el siguiente barrido;
  - otros `4xx` → `push_error` (`APNs <estado> <motivo>`);
  - sin `APNS_*` → `push_error = 'apns_not_configured'` (no lanza error).

  En el barrido de `pg_cron` (`{"action":"sweep"}`) borra además los tokens que no se han visto en
  90 días (`last_seen_at`).

## "Conecta tu Claude" (MCP)

1. En la app: *Tú › Conexiones › Claude* genera la URL `…/functions/v1/mcp/u/rb_<64 hex>` (se muestra una vez).
2. En claude.ai (web o escritorio): *Customize › Connectors › Add custom connector*, pega la URL y elige
   **sin inicio de sesión**. Una vez añadido, también está disponible en la app de Claude del iPhone.
3. Para revocar: borra el token en la app y genera otro (actualiza la URL del conector).

Servidor MCP propio, sin estado y "dual-era": acepta `initialize` (2025-03-26, 2025-06-18,
2025-11-25) y peticiones 2026-07-28 con `_meta` + cabeceras `MCP-Protocol-Version`/`Mcp-Method`/`Mcp-Name`
(`server/discover`, `resultType`, `ttlMs`, `cacheScope`). Notificaciones → `202`; `GET`/`DELETE` → `405`.
Valida `Origin` (permite ausente, claude.ai y claude.com) y nunca registra la ruta. Límite de peticiones
(igual en `ics`): por token; los tokens desconocidos o revocados se recuerdan 60 s sin consultar la base
de datos, cada IP tiene un cupo de tokens fallidos, y el tope global del isolate solo cuenta peticiones
con un token válido (el tráfico sin autenticar no puede dejar sin servicio a los usuarios reales).
`get_planning_context` devuelve las ocupaciones del calendario solo como franjas (sin títulos).

Herramientas: `get_planning_context`, `get_friends_availability`, `propose_joint_session` (envía una
invitación real: Claude la confirma antes contigo), `propose_plan_changes`,
`log_life_event`, `log_daily_metrics`, `log_completed_activity`, `get_plan_for_device`, `manage_race` y (v4)
`set_week_plans` (plan general: `weeks` 1-26 de `{week_start, kind, target_minutes?, note?}` y/o `clear`; lunes de esta
semana a +52, solo semanas que la periodización deja ajustar; todo o nada; se guarda directamente en `week_plans` con
`source = 'claude'` y `user_id` explícito, y devuelve las semanas resultantes). v4: `get_planning_context` añade
`athlete.zones` (Z1-Z5 y carrera con ppm, ritmo, vatios y RPE), `athlete.watchBrand`, `season` (8 semanas en `concise`,
16 en `detailed`) y, por entreno, `targets`, la prescripción y `planVsDone`; `propose_plan_changes` acepta en los pasos
`target` (rangos de FC, ritmo, potencia y RPE), `cue` y `leg`, y `coaching` en altas y cambios (`null` la quita);
`log_daily_metrics` acepta `source: garmin | coros` (por defecto, el reloj del perfil) y `log_completed_activity`
`coros_activity_id` y `feel`; `get_plan_for_device` (Garmin o COROS) agrupa las series en un bloque de repetición,
separa el brick por sus `leg` y usa el objetivo explícito del paso o las zonas de la app: `garminWorkouts` para Garmin
o `corosWorkouts` (pasos neutros: ppm y % de FC umbral, ritmo en segundos enteros, vatios; natación y fuerza «créalo a
mano en COROS»).
`log_daily_metrics` acepta también (v2) `sleep_deep_min`, `sleep_light_min`, `sleep_rem_min`, `sleep_awake_min`
(0-1440) y `sleep_start`/`sleep_end` (ISO 8601 con zona; el fin debe ser posterior y como mucho 20 h después).
Los cambios del plan se guardan como propuesta (`plan_proposals.source = 'claude'`) que el usuario
acepta en la app; `apply_now: true` los aplica con `svc_apply_plan_changes`.

Probar en remoto:

```bash
npx @modelcontextprotocol/inspector --cli "https://<ref>.supabase.co/functions/v1/mcp/u/<secreto>" --transport http --method tools/list
curl -s -X POST "https://<ref>.supabase.co/functions/v1/mcp/u/<secreto>" \
  -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'
```

## Informe al despertar (`morning`)

Opcional por usuario (`notification_prefs.morningMode = 'wake'`; por defecto la hora fija). `pg_cron`
llama a `private.morning_wake_tick()` cada 5 minutos, que solo invoca `POST /morning {"action":"sweep"}`
mientras haya alguien en modo despertar con su mañana empezada (≥ 03:00 local) y el día sin resolver. Por
cada atleta de `svc_wake_candidates(now)` (`_shared/morning/plan.ts`, con el módulo de dominio espejado
`planning/domain/wakeWindow.ts`, el mismo que usa la app):

- **ventana habitual**: de las noches de las últimas 3 semanas (`daily_metrics.sleep_end`, prioridad
  garmin > coros > healthkit > manual), de la más temprana − 30 min a la más tardía + 60 min, separando
  laborables y fin de semana si hay noches suficientes (con 7 o más se descartan la más temprana y la más
  tardía); la del usuario (`wakeWindow`) manda; sin historial, las 2 h antes de la hora fija;
- **despertar conocido** → «Tu informe de hoy» a `despertar + wakeDelayMin` (5/10/15/30, por defecto 15;
  si ya pasó, al momento) con `svc_send_morning_briefing` (fila en `notifications` tipo
  `morning_briefing`, ya leída, que el trigger de `push-dispatch` envía en el acto);
- **dentro de la ventana sin despertar** → con Garmin conectado, una consulta ligera del sueño de hoy
  como mucho cada 10 min (`_shared/garmin/sleep-pull.ts`: 2 llamadas, canje del token +
  `dailySleepSummariesByDate` de un día; como mucho ~36 llamadas/usuario/día con una ventana de 3 h, lo
  normal 4–12) que guarda la noche en `daily_metrics` y vuelve a decidir;
- **sin noticias al acabar la ventana** (o a la hora fija si es más tarde) → el informe igualmente; si se
  sabe que la noche sigue (inicio sin fin), espera hasta 3 h; más de 3 h tarde → día resuelto sin aviso
  (`svc_skip_morning_briefing`).

Nunca dos al día: `briefing_notices` (una fila por usuario y día local) pasa una sola vez de `watching` a
`push` (servidor), `device` (la app lo reclamó con `claim_wake_briefing` tras leer Apple Salud y programó
su notificación local) o `skipped`. Necesita `APNS_*` (como `push-dispatch`) y, para consultar Garmin,
`GARMIN_KEY_SECRET` (sin él solo decide con lo que ya hay en `daily_metrics`).

## Garmin Personal API

Cada usuario crea su clave en `connect.garmin.com/app/settings/personalApiToken` (30 días a 1 año) y la
pega en *Ajustes › Integraciones*. La función la valida canjeándola por un JWT
(`POST /personalapitoken-service/personal-api/personal-api-key/token`, `Authorization: ApiKey …`),
la guarda cifrada en `integration_credentials` y sincroniza los últimos 14 días (28 en la primera sincronización
tras conectar, para tener ya las medias de sueño y VFC): resúmenes diarios, sueño (duración, puntuación, fases
profundo/ligero/REM/despierto en minutos e inicio/fin de la noche → `daily_metrics.sleep_*`), VFC, Body Battery
y actividades → `daily_metrics (source 'garmin', raw.source 'Garmin')` y
entrenos (completa el planificado que encaja o crea uno completado con `external_id 'garmin:<id>'`;
pádel, tenis o fútbol entran como `other`). Si la actividad ya está como entreno completado desde otra
fuente (Garmin Connect → Apple Salud → app: mismo día, deporte compatible, duración ±max(10 min, 15 %)
e inicio ±45 min) se omite para no contarla dos veces; `log_completed_activity` (puente de Claude)
aplica la misma regla y responde `already_logged`. Si ese entreno lo marcó el atleta a mano («Hecho», sin id de
actividad en `completed`), no se omite: recibe la duración, distancia, FC media y máxima, carga, kcal, potencia,
el origen y el id de la actividad, y conserva su RPE, sensaciones y notas (`domain/watchCompletion.ts`,
`enrichCompletedWorkout` solo mientras `completed->>externalId` sea nulo; `log_completed_activity` responde
`enriched_manual` y acepta `max_hr`, `calories` y `avg_power_w`). Un `401` marca la integración como `expired`.

## Pruebas y comprobación de tipos

```bash
npm run test:functions        # node --test "supabase/functions/**/*.test.ts" (Node 24, TS nativo)
cd supabase/functions
for fn in mcp ics push-dispatch garmin apple-revoke coach briefing meal morning plan-import weather routes races coros watch-workouts watch-face; do
  npx --yes deno@2.9.6 check --config "$fn/deno.json" "$fn/index.ts"
done
```

## Estructura

```
_shared/
  schema.ts dates.ts http.ts log.ts crypto.ts secrets.ts types.ts   utilidades puras
  planning/   contexto de planificación, carga, fases (espejo de la app en planning/domain, generado), plan general,
              validación de cambios, huecos, export al reloj (Garmin y COROS)
  mcp/        protocolo JSON-RPC dual-era, guardas HTTP y las 10 herramientas
  coach/      prompt del entrenador, salida estructurada, memoria e imprevistos, trabajo en segundo plano, capa HTTP
  ai/         elección de proveedor (Workers AI / Claude), consentimiento + cupo de 24 h (ai_usage), llamada acotada
              a la IA y limpieza de texto (briefing, meal)
  briefing/   informe de la mañana: contexto de sueño y plan, prompt, salida validada, refresco de Garmin, HTTP
  meal/       análisis de fotos de comida: validación de la petición, prompt, normalización de macros, HTTP
  ics/ push/ garmin/   feed iCalendar, envío a APNs, integración Garmin (y la consulta ligera del sueño de hoy)
  morning/    informe al despertar: decisión por atleta (ventana, retraso, respaldo), barrido y HTTP
  plan-import/ lectura de planes externos (foto, PDF, texto): petición, prompt, salida validada, texto del PDF, HTTP
  apple/      JWT ES256 con la clave .p8, client_secret y revocación de Sign in with Apple
  db/rows.ts  filas de Postgres → tipos (puro)
  platform/   adaptadores supabase-js, SDK de Anthropic (no se cargan en los tests) y Workers AI (fetch inyectado, con pruebas)
  testing/    dobles de prueba en memoria
```
