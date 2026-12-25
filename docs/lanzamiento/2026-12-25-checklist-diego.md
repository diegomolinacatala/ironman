# Checklist de Diego antes de lanzar (25-12-2026)

Rama `feat/super-mejora`, una sola PR. Qué trae: `2026-12-25-novedades.md`. El orden importa: cada bloque depende del anterior.

## 1. Antes de fusionar

- [ ] Leer la PR y decidir lo que estaba pendiente de ti: **la alimentación** (Hoy y Plan › Comidas; sustituye al «No meals» de `docs/DESIGN.md`) no la has visto.
- [ ] Tu rama `feat/identidad-senal` («Pastel», 209 archivos) choca con esta en unas 29 pantallas (`today.tsx`, `together.tsx`, `activity/[id].tsx`, `queries.ts`…). Decidir cuál entra primero; la segunda tendrá que unir `main`.
- [ ] Tus PR 17 (`fix/coach-cuanto-llevo`) y 35 (`docs/envio-app-review`) siguen abiertas y no están en esta rama. La 17 se une sin conflictos.
- [ ] La rama toca 10 archivos de `supabase/functions/_shared/coach` (dossier, temas y guardas). No hemos pasado `npm run eval:coach` porque gasta el cupo diario compartido: pasarlo antes de desplegar (≥ 90 % y todas las situaciones críticas, `docs/COACH.md`).
- [ ] Estado de App Review: la 1.0.0 (45) se envió el 23-12. Decidir si esta versión espera a esa respuesta o la sustituye.
- [ ] La PR no toca `.github/`, `scripts/asc/` ni `scripts/ios/`: no necesita tu aprobación por CODEOWNERS.

## 2. Probar COROS con una cuenta real (antes de migrar producción)

La migración deja el envío al reloj **apagado** para quien ya tenía COROS conectado, porque solo se probó con un simulador y COROS no deja borrar lo enviado.

- [ ] Con una cuenta COROS real (Nico): encender en Tú › Reloj y comprobar crear, cambiar el plan, mover de día y quitar una sesión. Mirar que no aparezcan entrenos duplicados en el calendario de COROS.
- [ ] Si va bien y queréis encenderlo a todos: `update public.watch_deliveries set enabled = true where provider = 'coros_mcp';`
- [ ] Decidir: la app publicada hoy no tiene el interruptor. Una conexión COROS nueva hecha desde ella después de migrar nacería encendida. Publicar la app el mismo día lo evita.

## 3. Despliegue, en este orden

| Paso | Qué | Comprobación |
| --- | --- | --- |
| 1 | Fusionar la PR en `main` (Pages publica `site/carreras.json`; se genera la build de TestFlight) | Web pública con la política nueva |
| 2 | `npm run deploy:backend` (14 migraciones, todas las funciones y el worker de Cloudflare) | `npm run check:backend` |
| 3 | Comprobar los cron | `select jobname, schedule from cron.job;` debe incluir `rti-watch-workouts` y `rti-photo-purge` |
| 4 | Publicar la app el mismo día | Build nueva en TestFlight |
| 5 | Probar `GET /functions/v1/watch-face` con `Authorization: Bearer rb_<64 hex>` | Devuelve `{code, every}` |
| 6 | Cuando el equipo ya tenga la versión nueva: `select private.schedule_race_jobs();` | Las versiones antiguas no tienen la pantalla del aviso |

Antes del paso 2:

- [ ] `pg_cron`, `pg_net` y el secreto de Vault activos en producción (sin ellos las migraciones no fallan, pero no programan nada).
- [ ] `node scripts/ios/check-prebuilt-abi.mjs` si la rama añadió o actualizó algún paquete de Expo (no lo hemos comprobado).

## 4. Secretos y variables

| Nombre | Cuándo |
| --- | --- |
| `COROS_TOKEN_SECRET` | Ya existe; lo usa también `watch-workouts` |
| `GARMIN_CLIENT_ID`, `GARMIN_CLIENT_SECRET`, `GARMIN_TOKEN_SECRET` (≥ 32 caracteres) | Solo cuando Garmin apruebe (`docs/GARMIN_STARTER.md`). Sin ellos Garmin queda apagado y no rompe nada |
| `RACES_CATALOG_URL`, `VALHALLA_URL`, `OVERPASS_URLS` | Opcionales |
| `CIQ_SDK`, `CIQ_KEY` y la clave de desarrollador de Connect IQ | Para compilar la esfera. Guardar la clave fuera del repositorio: si se pierde no hay actualizaciones |
| `WATCH_FACE_STORE_URL` (`watchFaceModel.ts`) | Tras publicar la esfera |

## 5. App Store Connect

- [ ] **Etiquetas de privacidad**: añadir fotos y contenido de usuario (caras, fotos de entreno, comentarios), recorridos GPS, datos de salud (pulso, peso, dieta y alergias). Valorar «historial de búsquedas» (ciudades) e «ID de dispositivo» (token de avisos).
- [ ] **Clasificación por edad**: declarar contenido generado por usuarios.
- [ ] **Notas de revisión** (`docs/APP_STORE.md`): contar el feed (filtro de insultos, denunciar, bloquear, fotos opcionales, sin reconocimiento facial), que la app escribe entrenos en la cuenta de COROS, y dónde están las fuentes de nutrición (hoja de la «i» de Objetivo del día, Hidratos por hora y Sodio).
- [ ] `app.config.ts` declara `NSHealthUpdateUsageDescription` y las notas dicen «nunca escribe en Salud»: comprobar que no se contradicen.
- [ ] `docs/APP_STORE.md:116` dice «COROS data through Apple Health»; `listing.json` ya dice «COROS's cloud or Apple Health». Igualarlos.
- [ ] Carreras leídas de webs de organizadores (guideline 5.2.2): el servidor respeta `robots.txt`; tenerlo a mano si preguntan.
- [ ] Declaración de comerciante de la DSA (`docs/APP_STORE.md:70`).

## 6. Textos legales (tu decisión)

| Dónde | Qué no cuadra |
| --- | --- |
| `docs/TERMS.md:3` | Fecha del 12-11 con contenido del feed nuevo |
| `docs/TERMS.md:17` frente a `:28` | «Solo ves lo que comparten tus amigos» y los comentarios de amigos de amigos |
| `src/features/settings/privacyPolicy.ts:107` | «Nunca quién eres», pero las teselas del mapa se piden desde el teléfono (Apple u OpenStreetMap ven la IP). `PRIVACY.md` sí lo dice |
| `privacyPolicy.ts:72` | El resumen no nombra peso, dieta, alergias, comentarios ni reacciones |
| `privacyPolicy.ts:113` | No dice que se lee el calendario de COROS |
| `docs/PRIVACY.md:45` | Dice que no se comparten umbrales; un amigo con «todo» puede calcular el FTP (mejora 4) |
| `docs/PRIVACY.md:47` | Con «resumen» declara hora e intensidad que la actividad no enseña (declara de más) |

Al cambiar `PRIVACY.md` o `TERMS.md`, comprobar que `pages.yml` publicó.

## 7. Denuncias (guideline 1.2)

La app y los términos prometen revisar una denuncia en menos de 24 h y hoy nada avisa de una nueva.

- [ ] Crear un Database Webhook en Supabase sobre `insert` en `user_reports` que te mande un correo.
- [ ] Decidir quién mira las denuncias cada día, también en vacaciones.

## 8. Recorrido en iPhone (nadie lo ha hecho todavía)

Todo se ha probado en la demo web y con pruebas automáticas. En un iPhone real, con dos cuentas amigas:

- [ ] Alta completa: permisos de calendario, avisos y Apple Salud desde «¿Qué conectamos?»; guías de Garmin y COROS encima del alta.
- [ ] Entrar varias veces: se abre como mucho una pantalla sola cada vez («Sobre ti», hoja de la mañana, ranking del lunes, mentalización, pregunta del pulso).
- [ ] Guía de cinco días: globo del coach en Hoy, sin tapar botones.
- [ ] Foto de comida: cerrar la app justo después y comprobar que se guarda.
- [ ] Feed: publicar, me gusta, reacción con foto de la cámara frontal, comentario, mención, silenciar, denunciar y bloquear.
- [ ] Actividad de un amigo: sin pulso hasta que diga que sí; mapa sin salida ni llegada.
- [ ] Mapa con Apple Maps (iOS 17 o más) y con teselas (anterior).
- [ ] Aviso de carrera con los botones Sí y No, con la app cerrada.
- [ ] Mentalización la víspera de una carrera A: vibración y pantalla encendida.
- [ ] VoiceOver y letra grande en Hoy, la «i», el feed y la actividad.
- [ ] Esfera en un reloj Garmin real: enlazar con el código y ver el entreno de hoy.

## 9. Después del lanzamiento

- [ ] Solicitud del nivel Starter a Garmin y publicación de la esfera en su tienda.
- [ ] Cerrar a mano las PR 27, 28, 29, 36, 37, 38 y 39: el squash no las cierra solo.
- [ ] Decidir las mejoras de `2026-12-25-novedades.md` §5.
