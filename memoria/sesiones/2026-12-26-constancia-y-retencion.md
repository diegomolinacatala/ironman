# Constancia y retención

**Autor:** David con Claude Code · 26-12-2026 · rama `feat/constancia`, desde `feat/entrenador-personal` (PR 44, que contiene la 40 y la 41).

**Encargo.** Un sistema que retenga usuarios con recompensas o aversión a la pérdida, a partir de un vídeo sobre crecimiento y tres capturas (Duolingo, Snapchat, Apple), decidido por un comité de agentes con distintos puntos de vista.

**Decidido.** Votos, motivos y descartes en `docs/retencion/2026-12-26-comite.md`; hechos de partida en `docs/retencion/2026-12-26-dossier.md`.

**Montado** (detalle en `docs/ARCHITECTURE.md` §48)
- Hoy: «3 de 5 sesiones · 4 semanas seguidas» y la hoja «Tu semana».
- «Hecho»: cómo queda la semana y «Semana cumplida» una vez.
- Regla de semana más justa, también en el ranking del lunes: algunas rachas pueden subir.
- Vuelta suave tras 7 días sin entrenar y un solo aviso a los 7 días sin abrir la app.
- Alta: «3 sesiones esta semana». Consulta `scripts/retention.sql`.

**Añadido el 27-12, a petición de David** (cambia dos descartes del comité)
- Racha con un amigo: opcional, por semanas; una baja la congela y avisa al otro sin decir por qué; un fallo la pone a cero, sin comodín.
- «Te falta 1» y «Tu racha peligra»: solo el día con sesión pendiente, en Hoy y en el recordatorio de esa sesión. Se apaga en Tú › Notificaciones.
- Política de privacidad actualizada.

**Encontrado al probar en la demo.** La vuelta suave dejaba intactas las sesiones clave (3 h de bici el primer día y series el miércoles), porque el replanificador las protege siempre. En la vuelta ya no. Y la frase del coach animaba a «una de las que cuentan» encima de la tarjeta: ahora calla.

**Comprobaciones.** Tipos, lint (0 errores) y todas las pruebas en verde: 5.372 de app, 324 de base de datos y 879 de funciones. En la demo web se recorrieron el alta, Hoy en claro y oscuro, «Tu semana», «Hecho», «Semana cumplida», la propuesta de vuelta, la racha con Álex y Hoy con sesión y con descanso.

**Sin comprobar.** La racha con dos cuentas reales, los avisos en un iPhone, VoiceOver, el aviso real a los 7 días y la consulta de retención con datos reales.

**Pendiente.** Fusionar antes las PR 40, 41 y 44. Desplegar `20261228000100_shared_streaks.sql` antes que la app; no hay funciones que desplegar.
