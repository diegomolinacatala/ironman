# Estado y relevo

**Última lectura inicial · 22 de noviembre de 2026, Codex.** Base de aplicación analizada en main, `666e17c`, junto al trabajo local que existía al abrir esta sesión. La memoria distingue lo que está en ese commit de lo que solo aparecía en la copia de trabajo.

| Situación | Evidencia | Próxima comprobación |
| --- | --- | --- |
| Social y plan disponibles en código | Juntos, comparación de semanas, quedadas, feed, carreras compartidas, MCP y plan general tienen implementación y pruebas. | Recorrer la primera amistad y quedada con dos cuentas en la misma build. |
| Disponibilidad automática integrada | `availability.mode` (ausente = auto), horas por nivel × distancia × fase, migración `20261122000300_availability_auto.sql`. Ver [[2026-11-22-rediseno-coach-disponibilidad]]. | En iPhone: perfil antiguo, calendario vacío/ocupado y modo manual. |
| Rediseño «tinta y deporte» (15-12) | Rama `feat/rediseno-completo`: contrato `docs/DESIGN.md` v5, movimiento sin muelles, Hoy con tira de semana y un solo pendiente, check-in en una hoja, agenda en Plan, gráficos en Progreso, Tú como Ajustes de iOS. Sustituye al rediseño de pliegues del 22-11 (`Disclosure` ya solo se usa dentro de formularios y detalles). Ver [[2026-12-15-rediseno-completo]]. | Recorrido en iPhone (hoja arrastrable, Dynamic Type, VoiceOver, Reduce Motion, pasos Calendario y Mañana del alta), PR y build de TestFlight. |
| Auditoría completa (15-12) | Rama `fix/auditoria-completa`: errores de lógica y de interfaz en plan, coach, datos sin conexión, calendario, Juntos y ajustes, con pruebas. Migración `20261215000100_joint_session_edit.sql`. Ver [[2026-12-15-auditoria-completa]]. | Recorrido en iPhone y decidir qué hacer con la frase reservada del banco que falla. |
| Coach v6 (15-12) | En `main` desde la PR 15, contrato `docs/COACH.md`: el código calcula fechas, huecos y topes, el modelo decide y el código comprueba. Gemma 4 para el chat. Claude ve lo mismo que el coach. Banco de pruebas `npm run eval:coach`. Sustituye la forma de responder de la fila siguiente. Ver [[2026-12-15-coach-v6]]. | Leer conversaciones reales de los primeros días y convertir cada fallo en una situación del banco. |
| Coach y replanificación fiables integrados | Ids cortos, intención de cambio, reparación, timeouts, reglas que editan; replan con huecos reales; migración `20261122000400_plan_reliability.sql`. | Propuesta de Claude en la semana siguiente y reintento parcial con datos reales. |
| Rama grande de David, sin subir (26-11) | `david/auditoria-y-mejoras`: auditoría con sus 39 decisiones, motor e inteligencia del coach, tiempo (lluvia y viento), «Tu forma de entrenar», «Tu contexto», Mis sitios con las preguntas de la semana, estrés que quita sueño e importar plan. Ya lleva unido `main` del 26-11. Ver [[2026-11-26-decisiones-de-david]] y [[2026-11-26-union-con-main-y-nuevas-ideas]]. | PR hacia `main` (toca `.github/`: necesita el OK de Diego), desplegar en el orden de la nota, build nativa nueva y recorrido en iPhone. |
| Logo nuevo y reenvío a Apple (23-12) | La T de tres calles con la «r» dentro, en `assets/brand/mark.svg`; sin vídeo de demostración. Ver [[2026-12-23-logo-roadto]]. | Respuesta de App Review; si insiste con 2.1, grabar el vídeo (guion en `docs/APP_STORE.md`). |
| Alimentación (23-12) | Rama `feat/alimentacion`: foto que se guarda sola, objetivo del día, recetas, menú semanal y compra. Migración `20261224000100_nutrition.sql`. Ver [[2026-12-23-alimentacion]]. | Desplegar migración, funciones y app; medir el gasto de IA por foto; probar la foto en iPhone. |
| Súper mejora (24-12) | Rama `feat/super-mejora`, sin subir: actividad completa, feed social, entreno y esfera en el reloj, carreras cerca, botones «i», rutas de bici, iconos de nutrición y ánimo del coach. Once migraciones `20261226*`. Ver [[2026-12-24-super-mejora]]. | Abrir la PR, desplegar en el orden de la nota y probar en iPhone con dos cuentas: cámara, mapas, avisos, COROS real y la esfera en un reloj. |
| Fuerza y movilidad (25-12) | Rama `feat/entrenador-personal`, sobre la súper mejora y las tablas en casa, PR 44: 202 ejercicios animados, tablas (también para prevenir lesiones de nadar, bici y correr), sesión con el coach, varias personas y modo relajante. Dos migraciones `20261227*`. Contrato `docs/GYM.md`. Ver [[2026-12-25-fuerza-y-movilidad]]. | Fusionar antes las PR 40 y 41, desplegar en el orden de la nota y probarla en iPhone y con dos móviles. |
| Estado de distribución por confirmar | Los commits recientes registran cambios por App Review, reenvío y exclusión de China continental. | Consultar la build y el envío efectivos antes de comunicar una fecha de lanzamiento. |

**Verificación de partida.** TypeScript pasó. El repositorio carecía de configuración ESLint versionada. `npx expo lint` intentó instalarla y acabó con error de detección de versión. Con la configuración temporal generada, `npx eslint src` ejecutó el análisis y señaló 27 errores y 13 avisos en el árbol de trabajo. Se retiraron los cambios de configuración y manifiestos que creó la herramienta. Quedan por comprobar las suites completas, los flujos en iPhone y el estado de servicios desplegados.

## Sesiones

Cada tarea deja su nota en `sesiones/`, con la fecha al principio del nombre: para ver las últimas, ordena la carpeta. Desde el 26-11-2026 esta nota ya no mantiene la lista, para que las PR en paralelo no choquen (ver [[Cómo trabajamos]] › Flujo de trabajo con PR).

Hasta el cambio de flujo:

- [[2026-11-26-claude-cerebro-hibrido]] · La IA del coach fallaba desde el 20-11 porque Cloudflare retiró Nemotron 3. Ahora usa Qwen 3.8, con reserva automática. Modelo híbrido: Claude del plan Pro vía MCP (`save_briefing`), dictado con jerga y cifras. Worker y funciones de Supabase desplegados (Claude Code).
- [[2026-11-26-flujo-de-equipo-con-pr]] · PR obligatorias, CI, environments para las claves de Apple y CONTRIBUTING (Claude Code).
- [[2026-11-25-alta-de-david]] · David, Nico y Darius entran como desarrolladores. David ya tiene acceso al repo y a TestFlight. Nico y Darius están pendientes de alta (Claude Code).
- [[2026-11-22-rechazo-app-review-build-19]] · Arreglos del rechazo 5.1.1(iv), 2.5.4 y 2.1. Falta el vídeo con el reloj (Claude Code).
- [[2026-11-22-rediseno-coach-disponibilidad]] · Rediseño con pliegues, coach y replanificación fiables, disponibilidad automática (Claude Code).
- [[2026-11-22-memoria-inicial]] · Análisis inicial y memoria compartida.
