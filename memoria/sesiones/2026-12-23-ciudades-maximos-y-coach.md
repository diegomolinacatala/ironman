# Dieciséis mejoras de David: coach, ciudades, máximos, carreras y foto

**Autor.** David con Claude Code. **Rama.** `feat/mejoras-coach-tiempo-carreras`, desde `feat/para-que-y-contexto` (PR 29, aún sin fusionar).

**Objetivo.** Lo que David encontró usando la app en el iPhone.

**Cambios.**
- Hoy sin la barra del coach. El chat vacío lo abre el coach en grande, saluda y pregunta. «Editar» lleva a Aspecto. La cámara de comidas pasa al chat.
- Coach con nombre («el coach Adrián»), nueve peinados de hombre y ocho de mujer (solo los del cuerpo elegido), figura de descanso nueva y accesorios y colores por deporte.
- «Mis carreras» en Juntos. Las de cada amigo, en su página, con «La corréis los dos». Fuera de Tú, de Progreso y la lista de todos.
- Foto de perfil en Tú, visible en todo Juntos.
- «¿Menos tiempo?» pregunta por las mismas fechas de los exámenes. La fecha se abre en hoy. El muñeco no sale en ajustes ni formularios: tapaba los selectores.
- El tiempo va solo con la ciudad de cada día. Con otra ciudad, se cambia desde Hoy.
- Pregunta del domingo y del miércoles, cada una con su interruptor.
- Qué se puede entrenar en cada ciudad (también correr). Al responder o cambiar de ciudad sale una propuesta.
- Las horas de la semana son un máximo, y hay máximo por día con sugerencia según el calendario.

**Por qué así.** Detalle técnico en `docs/ARCHITECTURE.md` §35. La foto va dentro del perfil, reducida, para no montar almacenamiento aparte. El coach y Claude reciben los límites como datos: el prompt no cambia, así que no hizo falta `eval:coach`.

**Encontrado de paso.** La base de datos solo admitía 8 semanas de respuestas y la app guarda 16: a partir de la novena fallaba el guardado. Corregido en `20261223000200_week_answers_kept.sql`.

**Comprobaciones.** Tipos, jest, base de datos, funciones y worker en verde. Tres revisiones independientes del código, con sus fallos corregidos y con prueba. Recorrido en la demo web a 375 px.

**Pendiente.**
- Fusionar antes la PR 29.
- Diego: aplicar las migraciones `20261223000100` y `20261223000200`, desplegar las funciones y después la app. En App Store Connect, añadir «Fotos o vídeos» a la privacidad (`docs/APP_STORE.md`).
- Probar en iPhone: elegir y recortar la foto, «Editar» desde el chat y el selector de ciudad.
