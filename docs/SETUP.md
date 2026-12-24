# Puesta en marcha de RoadTo (de cero a TestFlight)

Todo se hace desde **Windows**. La app de iPhone la compila un **Mac de GitHub Actions** y la sube a
TestFlight, igual que Tasks (`.github/workflows/ios.yml`). No hace falta cuenta de Expo.

Orden: **1 Supabase → 2 Apple → 3 secretos de Apple en Supabase → 4 GitHub → 5 primera build →
6 TestFlight → 7 en el iPhone → 8 Garmin y Claude → 9 política de privacidad.**

> **Estado (26-oct-2026):** hechos el paso 1 completo (proyecto `gganxjgvdbcwuahfrlvy`, migraciones,
> configuración de login, SQL de una vez, `GARMIN_KEY_SECRET`, funciones desplegadas) y, del paso 4,
> las variables `APPLE_TEAM_ID`, `EXPO_PUBLIC_SUPABASE_*` y los secretos `ASC_KEY_P8` / `ASC_KEY_ID` /
> `ASC_ISSUER_ID`. Pasos 2, 3, 5 y 6 hechos: la build 5 está en TestFlight y abre bien en el iPhone
> (la 4 se cerraba al arrancar, ver ARCHITECTURE §14). Grupo interno «Road to Ironman» (recibe todas
> las builds) con Diego y David. Pendiente: lo de cada usuario en el iPhone (pasos 7 y 8).
>
> **v2 (27-oct-2026):** IA gratis con Cloudflare Workers AI: worker `ironman-ai` desplegado
> (`https://ironman-ai.<tu-subdominio>.workers.dev`) y secretos `AI_WORKER_URL` / `AI_WORKER_SECRET` en
> Supabase. Garmin, Claude y el calendario se conectan desde el onboarding de la app (paso 8).
>
> **Login por email:** en el plan gratuito Supabase envía un **enlace** (no un código); la app lo
> acepta (`roadtoironman://auth/callback`). Para recibir un código de 6 dígitos hace falta SMTP propio y
> descomentar las plantillas en `supabase/config.toml`.

> Antes de nada, para probar sin servidor: `npm install` y `npm run web` (modo demo en el navegador).

---

## 1. Supabase (≈25 min)

1. **Proyecto:** supabase.com → *New project* → nombre `road-to-ironman`, región **West EU (Paris)** o
   **Central EU (Frankfurt)**. Guarda la contraseña de la base de datos.
2. **Claves** (*Project Settings → API Keys*): apunta la **Project URL** (`https://XXXX.supabase.co`,
   `XXXX` es el *project ref*), la **publishable key** (`sb_publishable_…`) y la **secret key**
   (`sb_secret_…`, solo para el servidor).
3. **Conectar el repo** (en la carpeta del proyecto; el segundo pide la contraseña):

```bash
npx supabase login
```

```bash
npx supabase link --project-ref XXXX
```

4. **Base de datos** (tablas, permisos, funciones SQL):

```bash
npx supabase db push
```

5. **Login con Apple y correo con código.** Crea `supabase/.env` (no se sube a git) con:

```
SUPABASE_AUTH_EXTERNAL_APPLE_CLIENT_ID=io.github.diegomolinacatala.ironman
```

y sube la configuración de autenticación (incluye la plantilla del email con el código de 6 dígitos):

```bash
npx supabase config push
```

6. **Una sola vez, en el SQL Editor** (push al crearse un aviso y tareas programadas):

```sql
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
select vault.create_secret('https://XXXX.supabase.co', 'project_url');
select vault.create_secret('sb_secret_TU_CLAVE', 'secret_key');
select private.schedule_platform_jobs();
```

7. **Clave que cifra las claves de Garmin** (Git Bash; no la cambies nunca después):

```bash
npx supabase secrets set GARMIN_KEY_SECRET="$(openssl rand -base64 48)"
```

8. **Desplegar las funciones del servidor** (sin Docker):

```bash
npx supabase functions deploy mcp ics push-dispatch garmin apple-revoke coach briefing meal morning weather routes races coros watch-workouts watch-face --use-api
```

9. *Recomendado:* *Authentication → Emails → SMTP* con un proveedor propio (p. ej. Resend, gratis): el
   correo por defecto de Supabase solo envía unos pocos emails por hora.

> En el plan gratuito, un proyecto sin uso durante 7 días se pausa: *Restore* en el dashboard.

---

### 1.10 IA gratuita (Cloudflare Workers AI)

El coach, el informe de la mañana y las fotos de comidas usan modelos abiertos de Cloudflare con el
plan gratuito (10.000 neuronas al día, compartidas con Tasks). Con la sesión de `wrangler` iniciada:

```bash
cd cloudflare/ai && npx wrangler deploy
```

```bash
openssl rand -hex 32 > ai_secret.tmp && npx wrangler secret put AI_SHARED_SECRET < ai_secret.tmp
```

```bash
npx supabase secrets set AI_WORKER_URL=https://ironman-ai.TU-SUBDOMINIO.workers.dev AI_WORKER_SECRET="$(cat cloudflare/ai/ai_secret.tmp)" && rm cloudflare/ai/ai_secret.tmp
```

Si se agota la cuota del día, la app sigue funcionando con su informe y su motor de reglas locales.

### 1.11 Informe al despertar (opcional para cada atleta)

En *Tú › Informe de cada mañana* (o *Notificaciones*), «Aviso del informe: A una hora fija | Al
despertar». Al despertar, «Tu informe de hoy» llega 5, 10, 15 (por defecto) o 30 minutos después de que el
reloj registre que se ha despertado; si el reloj no dice nada, al final de su franja habitual (o a su hora
fija si es más tarde). El servidor lo envía con push, así que necesita las push de Apple configuradas
(`APNS_*`, sección 3) y, para mirar el sueño de Garmin durante la franja, `GARMIN_KEY_SECRET` (el mismo del
paso 7). Para ponerlo en marcha:

1. Base de datos: `npx supabase db push` (aplica `20261128000400_wake_notification.sql` y
   `20261128000500_wake_notification_platform.sql`).
2. Función: `npx supabase functions deploy morning --use-api`.
3. Tareas programadas, **una vez** en el SQL Editor (añade `rti-morning-wake`, cada 5 minutos, a las que ya
   había):

```sql
select private.schedule_platform_jobs();
select jobname, schedule from cron.job;   -- rti-garmin-sync, rti-push-sweep, rti-morning-wake
```

4. App: una build nueva (push a `main` → TestFlight). Activa la entrega en segundo plano de Apple Salud
   (entitlement `com.apple.developer.healthkit.background-delivery`), con la que el iPhone se entera del
   sueño de COROS, Garmin Connect o el Apple Watch sin abrir la app. iOS decide cuándo despierta a la app:
   es un camino «si se puede»; el aviso de respaldo del servidor siempre está. Si la exportación de la
   build se queja de ese entitlement, revisa en developer.apple.com › *Identifiers* › la app que
   **HealthKit** siga marcado (la entrega en segundo plano va dentro de esa capacidad).

Coste en Garmin: solo para quien tiene este modo y Garmin, como mucho una consulta cada 10 minutos dentro de
su franja (2 llamadas: canjear la clave y el sueño de ese día), es decir ≈ 4–12 llamadas en un día normal y
36 como máximo con una franja de 3 h. Se para en cuanto aparece la noche.

---

## 2. Apple Developer y App Store Connect (≈30 min)

En **developer.apple.com → Certificates, Identifiers & Profiles**:

1. **Team ID:** *Membership details* → apúntalo.
2. **App Group:** *Identifiers* → **+** → *App Groups* → `group.io.github.diegomolinacatala.ironman`.
3. **Identificador de la app:** *Identifiers* → **+** → *App IDs* → *App* → descripción
   `RoadTo`, *Bundle ID* explícito `io.github.diegomolinacatala.ironman`. Marca:
   - **App Groups** → *Configure* → el grupo del paso 2.
   - **HealthKit**.
   - **Push Notifications**.
   - **Sign In with Apple** (como *primary App ID*).
4. **Identificador de los widgets:** otro *App ID* con *Bundle ID*
   `io.github.diegomolinacatala.ironman.ExpoWidgetsTarget` y solo **App Groups** (el mismo grupo).

   Marcar *App Groups* no basta: en cada identificador hay que pulsar **Configure** en esa fila,
   marcar el grupo → **Continue** → **Save** (arriba a la derecha) → **Confirm**. Al volver a
   abrirlo, la fila dice *1 App Group*. La clave de la API no puede hacer esta asignación.
5. **Clave para push y Sign in with Apple:** *Keys* → **+** → nombre `RoadTo` → marca
   **Apple Push Notifications service (APNs)** y **Sign in with Apple** (*Configure* → primary App ID
   `io.github.diegomolinacatala.ironman`) → *Register* → **descarga el `.p8`** (solo una vez) y apunta el
   **Key ID**. Si ya tienes una clave de APNs (p. ej. la de Tasks) sirve para las push de todas tus
   apps; entonces crea una clave solo con *Sign in with Apple* para esta app.

En **appstoreconnect.apple.com**:

6. **Crear la app:** *Apps* → **+** → *Nueva app* → iOS, nombre `RoadTo`, idioma principal
   **Español (España)**, bundle ID `io.github.diegomolinacatala.ironman`, SKU `road-to-ironman`.
   Si el nombre está cogido en la App Store usa una variante (p. ej. `RoadTo · Tri`): en la
   pantalla del iPhone se seguirá viendo "RoadTo".
7. **Clave de API de App Store Connect** (la que usa GitHub para subir las builds): si conservas el
   `.p8` de la de Tasks, reutilízalo (mismo Key ID e Issuer ID). Si no: *Usuarios y acceso* →
   *Integraciones* → *App Store Connect API* → *Claves de equipo* → **+** → rol **App Manager** →
   descarga el `.p8` y apunta **Key ID** e **Issuer ID**.

> "IRONMAN" es una marca registrada. Para TestFlight interno (vosotros y amigos invitados) no hay
> problema; si algún día la publicáis en la App Store, Apple podría pedir cambiar el nombre.

---

## 3. Secretos de Apple en Supabase (≈5 min)

Desde la carpeta donde tengas el `.p8` del paso 2.5 (Git Bash). Push:

```bash
npx supabase secrets set APNS_TEAM_ID=TU_TEAM_ID APNS_KEY_ID=TU_KEY_ID APNS_TOPIC=io.github.diegomolinacatala.ironman
```

```bash
npx supabase secrets set APNS_PRIVATE_KEY="$(cat AuthKey_TU_KEY_ID.p8)"
```

Sign in with Apple (revocar el acceso al borrar la cuenta; misma clave si la creaste con ambas casillas):

```bash
npx supabase secrets set APPLE_TEAM_ID=TU_TEAM_ID APPLE_KEY_ID=TU_KEY_ID APPLE_CLIENT_ID=io.github.diegomolinacatala.ironman
```

```bash
npx supabase secrets set APPLE_PRIVATE_KEY="$(cat AuthKey_TU_KEY_ID.p8)"
```

Guarda los `.p8` en un sitio seguro fuera del repo.

---

## 4. GitHub (≈10 min)

1. **Subir el código** a `github.com/diegomolinacatala/ironman` y crear `main` (te lo puedo hacer yo).
2. **Secretos y variables del repo** (en la carpeta del proyecto, con `gh` ya autenticado; o en la web:
   *Settings → Secrets and variables → Actions*). Secretos, con la clave de API del paso 2.7:

```bash
gh secret set ASC_KEY_P8 < AuthKey_TU_ASC_KEY_ID.p8
```

```bash
gh secret set ASC_KEY_ID --body TU_ASC_KEY_ID
```

```bash
gh secret set ASC_ISSUER_ID --body TU_ISSUER_ID
```

Variables:

```bash
gh variable set APPLE_TEAM_ID --body TU_TEAM_ID
```

```bash
gh variable set EXPO_PUBLIC_SUPABASE_URL --body https://XXXX.supabase.co
```

```bash
gh variable set EXPO_PUBLIC_SUPABASE_KEY --body sb_publishable_TU_CLAVE
```

3. **Minutos de Mac:** el repo `ironman` es **privado**. El plan gratis de GitHub da unos 200 minutos
   de Mac al mes (unas 6 builds). Si lo haces **público** (como Tasks) son ilimitados.

---

## 5. Primera build (≈40 min, solo esperar)

Cada push a `main` que toque la app lanza la build. También a mano:

```bash
gh workflow run ios.yml --ref main
```

Sigue el progreso en la pestaña **Actions** del repo. El workflow genera el proyecto de Xcode,
compila, firma con tu clave de App Store Connect y sube a TestFlight. Si falla, pásame el enlace de la
ejecución y lo arreglo.

---

## 6. TestFlight (≈10 min)

1. La build aparece en App Store Connect → la app → **TestFlight** tras 10–15 min de procesado.
2. **Tu compañero:** *Usuarios y acceso* → **+** → su email → rol **Developer** o **Marketing**, acceso
   solo a esta app. Él acepta el email.
3. *TestFlight* → *Internal Testing* → grupo **Road to Ironman** (ya creado, con distribución
   automática y Diego dentro) → *Testers* → **+** → añade a tu compañero.
4. Instalad **TestFlight** desde la App Store y aceptad la invitación.

---

## 7. En el iPhone (cada uno, ≈10 min)

1. Abre la app → entra con **Apple** o con tu email (llega un enlace: ábrelo desde el iPhone).
2. El onboarding te guía paso a paso: para qué quieres la app, **tu reloj (Garmin o COROS)**, **Claude**, **calendario**,
   hora del informe de la mañana, unas preguntas sobre ti y tu primer plan (ver pasos 8 y 8b).
4. **Salud:** en Garmin Connect activa *Apple Salud*; luego en la app **Yo → Conexiones → Apple Salud**.
5. **Amigos:** **Juntos → Añadir** → busca el @usuario del otro.
6. **Widgets:** mantén pulsada la pantalla de inicio → **+** → RoadTo.

---

## 8. Garmin y tu Claude (cada uno)

> **Entrenos al reloj Garmin:** la clave personal solo lee. El envío está hecho y apagado hasta que Garmin apruebe el nivel Starter. La
> solicitud, lista para enviar, y los pasos de después están en `docs/GARMIN_STARTER.md`.

> Desde la v2 el onboarding hace esto contigo: abre la página de Garmin, pega la clave, copia el enlace de
> Claude y comprueba en directo que Claude se ha conectado. Lo de abajo es por si lo haces a mano.

- **Garmin:** en la web de Garmin Connect, `connect.garmin.com/app/settings/personalApiToken` → crea una
  clave de **1 año** → pégala en **Yo → Conexiones → Garmin**. Se sincroniza sola por la mañana.
- **Conecta tu Claude** (usa tu suscripción de claude.ai, sin coste extra):
  1. En la app: **Yo → Conecta tu Claude → Generar URL** y cópiala (es como una contraseña).
  2. En claude.ai (web o escritorio): *Ajustes → Conectores → Añadir conector personalizado* → pega la
     URL → **sin inicio de sesión**. En el plan gratuito solo cabe 1 conector personalizado.
  3. En un chat activa **RoadTo** y tu conector de **Garmin**. Ejemplos:
     "Planifica mi semana en RoadTo con mis datos de Garmin y mis huecos" ·
     "Hoy he jugado al pádel 90' a tope, reorganiza mi semana".
  4. Los cambios llegan como **propuesta** (notificación) y los aceptas en la app.

### 8b. Amigos con COROS (en vez de Garmin)

> Desde la v4 el onboarding pregunta **"Tu reloj: Garmin o COROS"** y guía cada paso; la guía completa
> está en la app en **Tú → Conexiones → COROS → Guía paso a paso**. COROS no da una clave personal como
> Garmin, así que usamos dos caminos gratuitos que se complementan.
>
> **Nuevo (nov-2026): conexión directa.** En **Tú → Conexiones → COROS «Conexión directa» → Conectar con
> COROS** el atleta entra con su cuenta de COROS (página oficial) y el servidor sincroniza solo, dos veces
> al día (≈06:35 y 09:35), actividades con distancia, pulso y carga, y sueño, VFC, pulso en reposo,
> recuperación y VO2max, a través del MCP oficial de COROS. Con ella conectada, la app deja de importar las
> copias de COROS que hay en Apple Salud (llevan el tiempo total con paradas y duplicaban natación y bici).
> Puesta en marcha (Diego): `supabase db push` (migraciones `20261127000100_coros_mcp.sql` y
> `20261127000900_coros_platform.sql`), secreto `COROS_TOKEN_SECRET` y `supabase functions deploy coros`
> (ver `supabase/functions/README.md`). Los caminos de abajo siguen valiendo sin ella.
>
> **Entrenos en el reloj (dic-2026).** Con la conexión directa, la carrera y la bici de hoy y de mañana se ponen solas en el
> calendario de COROS y se actualizan si cambia el plan. Se ve en *Tú → Reloj*. Puesta en marcha (Diego): `supabase db push`
> (`20261226000300_watch_workouts.sql` y `20261226000310_watch_workouts_platform.sql`) y `supabase functions deploy watch-workouts coros mcp`.
> Sin secretos nuevos. **Quien ya tenga COROS conectado empieza a recibirlos al desplegar**, sin hacer nada, y la
> migración le deja un aviso (con notificación) que lo cuenta. El interruptor para apagarlo llega con la versión nueva de la app: conviene publicarla el mismo día.

1. **Apple Salud (automático).** En la app **COROS**: *Perfil → Ajustes → Apps de terceros →
   Sincronización de datos → Apple Health* → actívalo y, cuando Salud lo pida, *Activar todo* → *Permitir*.
   Después, en RoadTo, *Conectar Apple Salud* (lo hace el propio onboarding). Llegan los entrenos,
   el sueño, el pulso en reposo y los pasos. Solo lo nuevo (COROS no envía el histórico) y en cuanto la app
   COROS sincroniza el reloj: ábrela después de entrenar y por la mañana.
2. **Tu Claude con el conector de COROS (recomendado).** En claude.ai: *Personalizar → Conectores →
   Explorar conectores → COROS → Conectar* e inicia sesión con tu cuenta COROS. Si no aparece, *Añadir
   conector personalizado* con `https://mcp.coros.com/mcp` (en Europa, si falla, `https://mcpeu.coros.com/mcp`).
   Permisos: lectura en *Permitir siempre*; crear entrenos en *Necesita aprobación*; planes de COROS en
   *Bloqueado* (el plan manda desde RoadTo). Conecta también **RoadTo** (paso 8).
   - Primera vez: «Lee de COROS mi VFC, FC en reposo, sueño y recuperación de los últimos 14 días y
     guárdalos en RoadTo. Después registra mis entrenos de COROS de esas dos semanas.»
   - Cada mañana (30 s): «Guarda en RoadTo mi sueño, VFC y recuperación de COROS de anoche.»
   - El resto de la semana al reloj: «Pasa a mi calendario de COROS los entrenos de carrera y bici de esta semana de
     RoadTo.» (Hoy y mañana van solos con la conexión directa. COROS no recibe natación ni fuerza, ni deja mover o borrar desde fuera.)
3. **Mismos umbrales en las dos apps**: FC máxima, FC umbral, ritmo umbral y FTP en RoadTo
   (*Tú → Perfil*) y en COROS, para que el reloj y la app hablen de las mismas pulsaciones.
4. Sin Claude: copia la sesión del día en *COROS → Perfil → Biblioteca de entrenamientos → «+»*.

---

## 9. Política de privacidad (≈15 min)

1. `docs/PRIVACY.md` y `docs/TERMS.md` se publican solos en GitHub Pages (`.github/workflows/pages.yml`):
   https://diegomolinacatala.github.io/ironman/privacy/
2. Pega la URL en App Store Connect → *Privacidad de la app*. El resto de la ficha: `docs/APP_STORE.md`.
3. Para que la pantalla *Privacidad* de la app enlace a ella:

```bash
gh variable set EXPO_PUBLIC_PRIVACY_URL --body https://diegomolinacatala.github.io/ironman/privacy/
```

(Entra en la siguiente build.)

---

## Opcional

- **IA de pago (Claude API)** en lugar de Cloudflare: solo si algún día quieres más calidad. Con
  `ANTHROPIC_API_KEY` y `AI_ALLOW_PAID=1` en Supabase y sin `AI_WORKER_*`, las funciones usan Claude
  (sin `AI_ALLOW_PAID=1` la clave se ignora, para no pagar por un despiste). `EXPO_PUBLIC_AI_COACH=0`
  apaga toda la IA de la app.
- **Garmin "Starter"** (gratis, con solicitud en developer.garmin.com): permitiría enviar los entrenos
  directamente al reloj desde la app.

## Problemas frecuentes

| Síntoma | Solución |
|---|---|
| La app entra en modo demo | Faltan las variables `EXPO_PUBLIC_SUPABASE_*` en GitHub (paso 4). |
| La build falla al firmar con *"Authentication failed"* y *"No profiles for … were found"* | El App Group no está asignado a los identificadores (paso 2.4: *Configure* → grupo → *Save*). La clave de API no puede asignarlo y Xcode lo traduce en ese error. El artefacto `xcodebuild-log` trae los logs de la firma. |
| La build falla al firmar (otro error) | Revisa que existan los identificadores del paso 2 con sus capacidades y que la clave de API sea de equipo con rol Admin. |
| No llegan push | Revisa los secretos `APNS_*` (paso 3) y el SQL del paso 1.6. |
| Widgets vacíos | Abre la app una vez; comprueba el App Group en ambos identificadores. |
| Proyecto de Supabase "paused" | Plan gratis tras 7 días sin uso: *Restore*. |
