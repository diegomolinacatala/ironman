# Publicar RoadTo en la App Store

Casi todo está automatizado:

| Qué | Cómo |
|---|---|
| Build firmada en App Store Connect | Cada push a `main` (`.github/workflows/ios.yml`) |
| Web: soporte, privacidad y normas | Cada cambio en `site/`, `docs/PRIVACY.md` o `docs/TERMS.md` (`pages.yml`) |
| Ficha completa: nombre, subtítulo, descripción, palabras clave, URLs, categorías, edad, precio gratis, disponibilidad, copyright, datos para el revisor, build y capturas | Workflow **App Store** (`app-store.yml` → `scripts/asc/app-store-connect.mjs`), con los textos de `store/listing.json` y las capturas de `store/screenshots/` |
| Envío a revisión | El mismo workflow con `submit=true` |
| Capturas (1290 × 2796) | `scripts/store-screenshots.mjs` sobre la demo web |

**URLs públicas:** soporte https://diegomolinacatala.github.io/ironman/ · privacidad
https://diegomolinacatala.github.io/ironman/privacy/ · normas https://diegomolinacatala.github.io/ironman/terms/

---

## Lo que tiene que hacer una persona

1. **Base de datos de producción** (bloquear y denunciar):

   ```bash
   npx supabase db push --remote
   ```

2. **Cuenta del revisor.** Crea `revision@roadtoironman.app` en Supabase con un código de 6 dígitos y lo
   guarda en el secreto `ASC_REVIEW_CODE` de GitHub. No pide ninguna clave: usa tu sesión de Supabase y la
   de `gh`.

   ```bash
   node scripts/review-account.mjs
   ```

3. **Teléfono de contacto** para el equipo de revisión de Apple (obligatorio):

   ```bash
   gh secret set ASC_CONTACT_PHONE --body "+34 6XX XXX XXX"
   ```

4. **Privacidad de la app** (App Store Connect → la app → *Privacidad de la app*; Apple no tiene API para
   esto). *¿Recopilas datos?* **Sí**. En cada tipo: vinculado a tu identidad **sí**, rastreo **no**, fin
   **Funcionalidad de la app**.

   | Tipo | Datos |
   |---|---|
   | Salud y forma física | Salud · Forma física |
   | Información de contacto | Dirección de correo electrónico · Nombre |
   | Contenido del usuario | Fotos o vídeos · Otro contenido del usuario |
   | Identificadores | ID de usuario |
   | Datos de uso | Interacción con el producto |
   | Ubicación | Ubicación exacta · Ubicación aproximada |
   | Contactos | Contactos (la red de amigos) |

   *Ubicación aproximada* (desde el 26-11-2026): la ciudad que el atleta elige para el tiempo (*Tú ›
   Sitios y tiempo*) se guarda con sus coordenadas en el perfil. Nunca se pide
   la ubicación del iPhone (no hay permiso de ubicación) y las coordenadas solo salen del servidor hacia
   MET Norway y, para buscar rutas de bici, hacia Valhalla (FOSSGIS) y Overpass (OpenStreetMap), redondeadas a unos 1 km. Rastreo **no**, fin **Funcionalidad de la app**.

   *Ubicación exacta* (desde el 23-12-2026): el recorrido GPS de los entrenos que llegan de Garmin o COROS
   (`workout_routes`), que los amigos pueden ver en el mapa de la actividad. Desde el 24-12-2026 también sirve para
   proponer rutas de bici desde la zona de la que sale el atleta, solo si lo elige; al servicio de rutas llega redondeada a 1 km. *Contactos*: Apple incluye
   aquí la red social del usuario; no se lee la agenda del iPhone.

   *Fotos o vídeos* (desde el 23-12-2026): la foto de perfil, opcional, que ven los amigos y quien
   busca al atleta por su @usuario. Desde el feed social (§38), también la foto de un entreno y las de la cara usadas como
   reacción, solo entre amigos. La respuesta en App Store Connect no cambia.

   Después pulsa **Publicar**.

5. **Comerciante en la UE (DSA)**: *App Store Connect → Negocio → Cumplimiento*. Si te declaras **no
   comerciante** (app gratuita y personal), no se publica ningún dato tuyo. Sin esta declaración, la app no
   sale en los países de la UE.

6. **Rellenar y enviar:** *GitHub → Actions → App Store → Run workflow*. Primero sin marcar *submit*
   y revisa el resultado; después con *submit*. También desde la terminal:

   ```bash
   gh workflow run app-store.yml -f submit=false
   ```

   ```bash
   gh workflow run app-store.yml -f submit=true
   ```

Apple tarda de 1 a 3 días. Si la rechaza, copia el mensaje del *Centro de resoluciones* y se arregla.

### Rechazo del 22-11-2026 (build 19): qué se cambió y qué falta

| Guideline | Qué pedía Apple | Arreglo |
| --- | --- | --- |
| 5.1.1(iv) | Antes del permiso del calendario había un botón «Permitir» y un «Ahora no». | En *¿Qué conectamos?* todo está apagado: «Apple Watch» (Apple Salud), el calendario, los avisos y el informe. Al tocar uno sale el aviso de iOS, sin pantalla nuestra en medio. Garmin y COROS abren su guía. En Tú, «Activar avisos» / «Conectar calendario». |
| 2.5.4 | `audio` en `UIBackgroundModes` sin audio persistente. | Quitado de `app.config.ts` (el informe hablado solo suena con la app abierta). |
| 2.1 | Vídeo con un iPhone real y el «hardware» (el reloj). | Notas aclaran que no hay emparejamiento. Se reenvía sin vídeo por decisión de Diego (23-12); si Apple lo vuelve a pedir, guion abajo. |

**Sin vídeo, el workflow no envía:** rellena la ficha y marca con ✗ «Información para la revisión» (los datos sí
quedan guardados). El envío se hace a mano en App Store Connect: *Información de la app › Derechos sobre el
contenido* = sí usa contenido de terceros (OpenStreetMap, MET Norway), y en la versión, *Actualizar revisión* y
*Volver a enviar*.

**Vídeo, solo si Apple insiste (2-3 min, grabado con otro móvil para que se vean a la vez el iPhone y el reloj):**

1. iPhone y reloj Garmin en plano. Abre RoadTo (build nueva) e inicia sesión.
2. En el alta, *¿Qué conectamos?* › Garmin: «Abrir Garmin Connect», copiar la clave personal, pegarla, «Garmin conectado».
3. Di o rotula: *no hay emparejamiento Bluetooth; los datos llegan desde Garmin Connect*.
4. Termina una actividad corta en el reloj (o enseña una reciente), sincroniza con Garmin Connect y muestra en
   la app que la sesión aparece hecha (Hoy / Progreso) con su FC.
5. (Opcional) En el alta, *¿Qué conectamos?* › Apple Watch y el aviso de iOS de Apple Salud.

Súbelo a YouTube como **oculto** (no privado), pon el enlace en `review.demoVideoUrl` de
`store/listing.json` (o en el secreto `ASC_DEMO_VIDEO_URL`), lanza una build nueva, ejecuta el
workflow con *submit* y responde en el Centro de resoluciones:

> Hello, thank you for the review. We have addressed all three issues in the new build. The app has also been renamed from Road to Ironman to RoadTo:
> 5.1.1(iv): setup lists Apple Watch (Apple Health), calendar, alerts and morning report, all off; tapping one opens the system prompt at once. Garmin and COROS open their own guide. The old screen with "Permitir" and "Ahora no" is gone.
> 2.5.4: the "audio" value has been removed from UIBackgroundModes.
> 2.1: RoadTo does not pair with any hardware (no Bluetooth or accessories). A watch is optional: «Apple Watch» only reads Apple Health, Garmin data arrives from Garmin's cloud with the user's Garmin Connect personal key, and COROS data through Apple Health. The demo video is linked in the App Review Information notes: <ENLACE>. Without a watch, leave everything off and tap «Continuar».
> Thank you!

---

## Notas

- **El nombre:** RoadTo desde el 22-12-2026 (antes Road to Ironman, con una marca registrada de World
  Triathlon Corporation). Está en `APP_NAME` (`app.config.ts`) y en `appInfo.name` (`store/listing.json`).
- **Cuenta del revisor:** el código es su contraseña y solo tiene 6 dígitos. Cámbialo después de cada
  aprobación ejecutando otra vez `node scripts/review-account.mjs`, y relanza el workflow antes de la
  siguiente revisión.
- **Denuncias:** Supabase → *Table editor* → `user_reports` (pendientes: `reviewed_at` vacío). Respóndelas
  en menos de 24 h: borra el contenido o la cuenta y rellena `reviewed_at`. Por ahora no hay botón para
  desbloquear: se hace borrando la fila `blocked` en `friendships`.
- **Denuncias del feed:** `context` dice qué es y `target_id` cuál. En el *SQL editor*, con ese id:

  | `context` | Dónde está | Retirar | Si no incumple |
  |---|---|---|---|
  | `post` | `activity_events` | borrar la fila | nada |
  | `post_comment` | `activity_comments` | borrar la fila | nada |
  | `photo` | `feed_photos` (ya oculta a todos) | borrar la fila | `update feed_photos set hidden_at = null where id = '…'` |

  Lo denunciado queda copiado en `user_reports.evidence`, aunque después se borre. **Marca primero la denuncia como revisada**
  (`update user_reports set reviewed_at = now() where id = '…'`): hasta entonces una foto no se borra, solo se oculta. Si al
  devolver una foto da error de duplicado, su dueño ya puso otra: borra la denunciada.
- **No publiques §38 sin** `ActivitySocial` montado y `get_feed_activity` corregido para las quedadas (nota `2026-12-24-feed-social`).
- **Tras desplegar §38**, comprueba en el *SQL editor* que la limpieza de fotos está programada:
  `select jobname, schedule, active from cron.job where jobname = 'rti-photo-purge'` (una fila, activa). Sin ella no se cumplen
  los 30 días de la política de privacidad.

  Para ver una foto: `select 'data:image/jpeg;base64,' || encode(image, 'base64') from feed_photos where id = '…'` y pega
  el resultado, sin saltos de línea, en la barra del navegador. Avisa a quien la subió de por qué se retira.
- **Norma 1.2 (contenido de usuarios):** filtro de insultos antes de publicar (`private.reject_offensive`), denunciar en cada
  publicación, comentario y foto, bloquear, y contacto en la política de privacidad y en la página de soporte. Cuéntalo en las notas de
  revisión de la primera versión que lleve el feed.
- **Capturas nuevas:** `npx expo start --web --port 8081`, luego
  `PLAYWRIGHT=…/node_modules/playwright/index.mjs node scripts/store-screenshots.mjs`, y relanza el
  workflow.
- **Nuevas versiones:** sube `version` en `app.config.ts` y en `store/listing.json` (1.0.1, 1.1.0…), haz
  push, espera la build y relanza el workflow con *submit*.
