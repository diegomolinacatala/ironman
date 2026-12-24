# Ranking: un amigo ya no ve que estás lesionado o enfermo

**Autor:** David con Claude Code · 24-12-2026 · rama `claude/dreamy-sutherland-a7309f` desde `feat/super-mejora` (`f8b2a48`).

**Objetivo.** `/ranking` decía «Lesión o enfermedad» y «De baja» en la fila de un amigo. `docs/PRIVACY.md` y `privacyPolicy.ts` prometen que los amigos nunca ven tus lesiones.

**Cambio.** `leagueRow` (`src/features/social/leagueModel.ts`): cualquier amigo sin puntuar pone «Esta semana no cuenta», sin nada a la derecha. Tu propia fila sigue explicando el motivo.

**Por qué el mismo texto para todos.** Debajo de la lista se lee «Una lesión o enfermedad registrada no penaliza». Si solo las bajas dijeran «no cuenta», se deduciría el motivo. A cambio, ya no se ve «1 de 5 sesiones» en un amigo que no llegó al mínimo.

**Revisado y sin fuga.** Feed y actividad abierta, calendario del amigo (`friend_week_items` excluye lesión, enfermedad, sobrecarga y estrés), aviso local del lunes (texto fijo), podio y su etiqueta de VoiceOver, avisos de quedadas. Los títulos de sesión que genera la app no nombran lesiones; los que escribe el deportista sí se comparten con visibilidad «completo».

**Comprobaciones.** Prueba nueva en `leagueModel.test.ts`; 6 suites y 66 pruebas en verde (liga, lunes, nota, avisos, Hoy, feed). `tsc` solo falla en `RouteMap.ios.tsx` porque `expo-maps` no está instalado en este ordenador. Sin probar en pantalla.

**Servidor (decisión de David, mismo día).** `week_standings` enviaba `excused` y `excused_days` de cada amigo a su móvil. La migración `20261226000300_league_injury_privacy.sql` los deja a 0 para los amigos y quita de `planned` las sesiones perdidas en días de baja. Mismos puntos y mismo formato; tu fila no cambia. La demo hace lo mismo (`weekStandingsFor`).

- **Descartado:** calcular la liga entera en el servidor. Es lo más privado, pero duplica `buildLeague` en SQL.
- **Límites aceptados:** la racha de un amigo puede salir más corta en tu móvil que en el suyo tras una baja, porque esa semana ya no la congela. Comparando con su calendario visible aún se notan sesiones de menos.
- **Comprobaciones:** todas las pruebas de base de datos, `demoSocial`, `demoTogether` y `leagueModel` en verde.

**Pendiente.** Desplegar la migración (Diego, tras fusionar). `20261222000100` está en producción desde el 22-12, así que hasta entonces el dato sigue saliendo. No depende de la versión de la app: también corrige las ya instaladas, donde un amigo de baja pasará a «Sin puntuar».
