# Ranking: un amigo ya no ve que estás lesionado o enfermo

**Autor:** David con Claude Code · 24-12-2026 · rama `claude/dreamy-sutherland-a7309f` desde `feat/super-mejora` (`f8b2a48`).

**Objetivo.** `/ranking` decía «Lesión o enfermedad» y «De baja» en la fila de un amigo. `docs/PRIVACY.md` y `privacyPolicy.ts` prometen que los amigos nunca ven tus lesiones.

**Cambio.** `leagueRow` (`src/features/social/leagueModel.ts`): cualquier amigo sin puntuar pone «Esta semana no cuenta», sin nada a la derecha. Tu propia fila sigue explicando el motivo.

**Por qué el mismo texto para todos.** Debajo de la lista se lee «Una lesión o enfermedad registrada no penaliza». Si solo las bajas dijeran «no cuenta», se deduciría el motivo. A cambio, ya no se ve «1 de 5 sesiones» en un amigo que no llegó al mínimo.

**Revisado y sin fuga.** Feed y actividad abierta, calendario del amigo (`friend_week_items` excluye lesión, enfermedad, sobrecarga y estrés), aviso local del lunes (texto fijo), podio y su etiqueta de VoiceOver, avisos de quedadas. Los títulos de sesión que genera la app no nombran lesiones; los que escribe el deportista sí se comparten con visibilidad «completo».

**Comprobaciones.** Prueba nueva en `leagueModel.test.ts`; 6 suites y 66 pruebas en verde (liga, lunes, nota, avisos, Hoy, feed). `tsc` solo falla en `RouteMap.ios.tsx` porque `expo-maps` no está instalado en este ordenador. Sin probar en pantalla.

**Pendiente: el servidor.** `week_standings` sigue enviando `excused` y `excused_days` de cada amigo a su móvil. No se ven, pero se pueden leer en la respuesta. No se ha tocado la base de datos; opciones:

| Opción | Qué cambia | A favor | En contra |
| --- | --- | --- | --- |
| A. Dejarlo | Nada | Sin despliegue | El dato llega al móvil del amigo |
| B. Ocultarlo en el servidor (recomendada) | Migración nueva: para los amigos, `planned` ya sin las bajas y `excused` = `excused_days` = 0; tu fila igual | Mismos puntos y mismo formato, la app no cambia | La racha de un amigo puede salir más corta tras una baja; comparando con su calendario visible aún se notan sesiones de menos |
| C. Calcular la liga en el servidor | Devuelve puntos, racha y puesto ya hechos | El más privado, racha exacta | Llevar `buildLeague` a SQL, más trabajo y dos copias de la regla |
