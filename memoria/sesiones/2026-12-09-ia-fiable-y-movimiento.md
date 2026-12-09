# IA que funciona de verdad y una app que se mueve como iOS

**Autor:** Claude Code, para Diego · 09-12-2026 · rama `fix/ia-fiable-y-rediseno` (sale de `main` en `381e4ea`).

**Objetivo.** Diego veía a menudo «Algo ha fallado. Inténtalo de nuevo.» al hablar con el coach y en «Tu contexto» (al responder la primera pregunta), y sentía que la IA no funcionaba. Además, el ritual de la mañana y los pop-ups «saltaban por la cara» sin animación. Pidió arreglarlo de raíz y rehacer la sensación de la app al estilo Apple y Linear con el skill `ui-ux-pro-max`.

## Causa del fallo (observada)

- **Producción iba diez migraciones por detrás.** `supabase migration list` mostraba sin aplicar todo lo del 28-11 (PR #8 de David en adelante): `athlete_context`, tiempo, preferencias, Mis sitios, preguntas de la semana, importar plan, aviso al despertar, enfermedad, `races.prep`… Al guardar «Tu contexto», PostgREST respondía `PGRST204` (no existe la columna `athlete_context`), un código sin traducir en `errors.ts`, y la app mostraba el mensaje genérico.
- **Faltaban funciones.** `morning`, `plan-import` y `weather` no estaban desplegadas. `coach`, `briefing`, `mcp`, `analysis`, `garmin` y `coros` tenían código del 27-11.
- **La reserva de IA era lenta.** Prueba real con `wrangler dev --remote` y una pregunta corta del coach: Qwen 3.8 respondió en 2,5 s, Gemma 4 en 6 s y gpt-oss-120b (la reserva) en 100 s, ignorando el límite de tokens y con markdown. Además la reserva solo saltaba si el modelo estaba retirado, no si no tenía capacidad.

## Cambios

- **Despliegue (con el OK general de Diego en el chat: «arréglalo de la manera que sea»).** `supabase db push` con las 10 migraciones (todas aditivas; revisadas antes: los `drop constraint` se vuelven a crear con listas más amplias), las 14 funciones y el worker `ironman-ai`. Las seis funciones de la app responden 401 sin sesión (existen).
- **Worker:** reserva de texto = Gemma 4 sin razonamiento; también reintenta en la reserva con `3040`/`3043`/5xx (`isTransientModelError`), nunca con cuota ni timeout. Tests 38/38.
- **App, errores:** `PGRST204`, `PGRST205` y `42703` dicen «El servidor no está actualizado…» en lugar de «Algo ha fallado». «Tu contexto» explica que reintenta al responder la siguiente pregunta (cada guardado lleva el contexto entero).
- **`npm run deploy:backend`** y **`npm run check:backend`** para que un merge con migraciones no se quede sin desplegar.
- **Movimiento (`src/ui/motion.tsx`, nuevo):** muelles compartidos, `usePressMotion` (escala con muelle en `Button`, `IconButton`, `Card`, `Chip`), `Appear`, `FadeInView`, `Glide`, `layoutGlide`, giro del chevron y barras que se deslizan.
- **Primitivas:** `Disclosure` crece con muelle y el contenido entra con fundido; `ErrorNotice` más tranquilo (superficie con icono rojo), entra deslizándose y sus vecinos se apartan suavemente; `Loading` aparece a los 180 ms (sin parpadeo en cargas rápidas); `ProgressBar` se desliza; `Screen` con título grande que se desvanece y barra compacta de 44 pt con línea fina al hacer scroll.
- **Tema:** neutros fríos (fondo agrupado de iOS en claro, lienzo casi negro tipo Linear en oscuro), radio de tarjeta 18 y hoja 24, esquinas continuas, título grande 32/38. Los widgets reflejan los nuevos valores.
- **Navegación:** hojas nativas con deslizar para cerrar; el ritual de la mañana es ahora una hoja (no pantalla completa), se abre 900 ms después de ver Hoy y deslizar hacia abajo equivale a «Ahora no». Entrada, alta y pestañas con fundido.
- **Ritual y «Tu contexto»:** contenido anclado arriba y hueco fijo para la pregunta (ya no se recoloca al cambiar de altura), puntos de progreso que se deslizan, el revelado entra con fundido; en «Tu contexto» cada respuesta y la siguiente pregunta suben suavemente.
- `docs/DESIGN.md` §2, §3, §4 y §5 actualizados.

## Comprobaciones

- `npm run test:all` en verde: typecheck, 241 suites y 2801 tests de Jest, 205 de base de datos y 394 de funciones. Worker 38/38.
- Web en modo demo a 375 pt, oscuro y claro: Hoy, ritual (transición entre preguntas fotografiada a mitad: la nueva entra en el mismo sitio), «Tu contexto» con «1-2 años» sin error, Progreso con el pliegue abriéndose y la barra compacta al hacer scroll. Se corrigió un hueco en Hoy que causaba envolver cada bloque de `Screen` en una vista animada (los bloques que devuelven `null` ocupaban un hueco del `gap`); se quitó ese envoltorio.

## Pendiente

- Probar en iPhone (TestFlight tras el merge): hoja del ritual al abrir por la mañana, muelles al pulsar, barra compacta, que «Tu contexto» guarda y que el coach responde con la IA (no con el aviso del motor de reglas).
- Siguiente paso recomendado: un workflow que ejecute `deploy:backend` al fusionar en `main` (toca `.github/`, necesita el OK de Diego y los secretos `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD` y `CLOUDFLARE_API_TOKEN` en el environment `production`).
- Ideas de movimiento no hechas: transición compartida tarjeta → detalle del entreno; esqueletos con brillo en lugar del spinner de Hoy.
