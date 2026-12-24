# Garmin: solicitud del acceso Starter (Training API)

La clave personal que usamos solo lee. Para poner entrenos en el calendario de Garmin Connect hace falta la **Training API**, que
Garmin da en el nivel **Starter** del Garmin Connect Developer Program, gratis y con solicitud. El código está hecho y apagado
(`docs/ARCHITECTURE.md` §39). Comprobado el 24-12-2026.

- **Formulario:** <https://www.garmin.com/en-US/forms/StarterGarminConnectDeveloperAccess/>
- **Plazo de respuesta:** Garmin no lo publica.
- Lo tiene que enviar quien sea titular de la app. Los campos personales (dirección, código postal, teléfono, cargo) se rellenan allí, no aquí.

## Antes de enviarlo

1. **Decidir a nombre de quién va.** El formulario pide un nombre legal de empresa. Hoy la política de privacidad y la cuenta de
   Apple van a nombre de Diego como particular. Si no hay sociedad, poner su nombre legal y decirlo en el modelo de negocio, como en el texto de abajo. No inventar una empresa.
2. Comprobar que la web y la política de privacidad publicadas son las de `docs/PRIVACY.md`, con el envío a Garmin ya descrito.
3. Leer el acuerdo que se acepta al enviar. Lo que nos toca: no pedir nunca la contraseña de Garmin, atribuir los datos a Garmin,
   declarar los terceros que tratan sus datos y explicar en la política el uso de la IA.

## Respuestas (en inglés, para copiar)

| Campo | Respuesta |
| --- | --- |
| Company Name | *(nombre legal del titular)* |
| Company Website URL | *(la web pública de RoadTo)* |
| Company Privacy Policy URL | *(la dirección pública de la política)* |
| Primary business service | Coaching & Training Programs |
| Industry | Fitness & Wellness |
| APIs | Training |
| Expected users in 12 months | 0-100 |
| Already in contact with Garmin | No |

Se pide solo **Training**. Las actividades y la salud ya llegan con la clave personal de cada uno.

**Overview of the application, user experience and use of the APIs**

> RoadTo is an iPhone app for triathletes. It builds a weekly plan of swim, bike, run and strength sessions around the athlete's
> races, availability and recovery, and adapts it when something changes.
>
> We want to use the Training API for one thing: to have today's and tomorrow's planned run and bike sessions in the athlete's Garmin
> Connect calendar, as structured workouts, so they can start them from the watch.
>
> User experience: in the app, under You > Watch, the athlete taps "Send workouts to Garmin" and authorizes RoadTo on Garmin's own
> consent page (OAuth 2.0 with PKCE). We never ask for or see Garmin credentials. From then on our server creates and schedules
> each session. When the plan changes, the same workout is updated in place; when a session is moved or removed, its workout is
> deleted. Nothing is sent when nothing has changed. The screen shows what has been sent and when, a switch stops the sending, and
> "Stop sending to Garmin" (or deleting the account) deletes the user registration and our copy of the tokens.
>
> Data sent to Garmin: workout name, sport, date, steps (warm-up, intervals, recovery, cool-down), durations or distances, and
> targets in heart rate, pace or power. The name is the title the athlete sees in RoadTo, which they can edit. We do not send health metrics,
> notes or contact details. We read the schedules of those two days to find and update our own workouts, and nothing else.
>
> Expected volume: two or three workouts per athlete per day, plus changes.

**Business model**

> RoadTo is free: no subscription, no in-app purchases, no advertising, and we do not sell data. It is developed by a team of
> four people. The account holder publishes it as an individual.

*(Revisar la última frase con lo que se decida sobre el titular.)*

**Third parties that process or store Garmin data, including AI providers**

> - Supabase (database, authentication and server functions, hosted in the EU): stores the encrypted OAuth tokens and the identifiers of
>   the workouts we create.
> - Cloudflare Workers AI: powers the in-app coach, only for athletes who give their consent in the app. It receives a summary of the plan
>   and training metrics, which can include metrics the athlete imported from Garmin with their own personal key. According to Cloudflare it
>   does not store the inputs or train models with them. It does not receive tokens or anything returned by the Training API.
> - Anthropic (Claude): only if the athlete connects their own Claude account to RoadTo through a personal link. They choose what it reads and can revoke the link at any time.
> - Apple: delivers push notifications.

## Cuando lo aprueben

1. En el portal de Garmin, registrar la dirección de vuelta: `https://<ref>.supabase.co/functions/v1/watch-workouts/garmin/callback`.
2. Guardar las claves (nunca en el repositorio):

   ```bash
   npx supabase secrets set GARMIN_CLIENT_ID=... GARMIN_CLIENT_SECRET=... GARMIN_TOKEN_SECRET="$(openssl rand -base64 48)"
   ```

   No hace falta volver a desplegar ni publicar otra versión de la app: el botón «Enviar entrenos a Garmin» aparece solo.
3. Probar con una cuenta y un reloj, en este orden, lo que la documentación pública no deja claro:
   - la forma exacta de la respuesta de `POST /training-api/schedule/` y del listado por fechas;
   - que un cambio con `PUT` llega al reloj tras sincronizar, sin dejar la versión anterior;
   - que al abrir Carrera o Bici el reloj ofrece el entreno del día antes que su sugerencia diaria;
   - si admite natación y fuerza (hoy no se envían).
4. Si Garmin exige avisos de baja o de cambio de permisos (*deregistration* / *user permission* endpoints) para pasar a producción, añadirlos: no están hechos.
   Hoy, si el deportista quita el permiso en Garmin, lo sabemos en el siguiente envío y la app pide conectar otra vez.
5. En la app, cambiar «Tu cuenta de COROS» por «Tu cuenta de COROS o Garmin» en la pantalla de privacidad (`privacyPolicy.ts`), y en `docs/PRIVACY.md` quitar «aún no está activo».
6. Poner la atribución que piden las [normas de marca](https://developer.garmin.com/brand-guidelines/api-brand-guidelines/).

Límites que cita la prensa para Starter: 100 peticiones por minuto y 200 al día por usuario, hasta 1.000 usuarios
([DC Rainmaker](https://www.dcrainmaker.com/2026/10/garmin-connect-api-revamps-connect-developer.html)). Enviar un entreno nuevo son dos.

Fuentes: [niveles](https://developer.garmin.com/gc-developer-program/overview/) ·
[Training API](https://developer.garmin.com/gc-developer-program/training-api/) ·
[preguntas del programa](https://developer.garmin.com/gc-developer-program/enterprise/program-faq/).
