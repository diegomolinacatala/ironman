# Auditoría completa: errores de lógica y de interfaz

**Autor:** Claude Code, para Diego · 15-12-2026 · rama `fix/auditoria-completa` (sale de `main` en `d900d98`, con el coach v6 ya fusionado).

**Objetivo.** Diego pidió auditar la app entera, arreglar todos los errores de lógica y de interfaz que hubiera y subirlo a TestFlight.

**Forma de trabajo.** Ocho áreas auditadas por agentes (solo lectura, con la prueba de cada fallo), recorrido de la app en la versión web y después los arreglos, cada uno con su prueba de regresión cuando se puede probar. La sesión principal revisó el diff, y otros dos agentes hicieron la revisión de código y la de seguridad.

## Lo más importante que fallaba

**Coach**

- Un verbo en pasado en cualquier parte del mensaje llevaba todas las fechas al pasado («ayer corrí, quita la del jueves» tocaba el jueves anterior). Ahora se decide por frase, y si hay dos lecturas posibles la fecha se queda sin resolver. También entiende «de esta semana», «el finde que viene», «el jueves 24», «24 de dic» (`coach/when.ts`).
- Decía «anoche» de lecturas del reloj con días de antigüedad (`coach/dossier-state.ts`).
- El coach sin IA solo atendía al primer día o al primer deporte nombrado, leía «a las 8» como la mañana en una cena, y «quita la natación de hoy» podía proponer quitar el rodaje si ese día no había natación.

**Plan y sesiones**

- Acortar una sesión dejaba la distancia, los pasos y el texto antiguos («3×10'» con 2 series). Ahora todo sigue a la duración: replanificador, editor, coach y Claude (`domain/stepScale.ts`, `_shared/planning/resize.ts`).
- El planificador no veía los imprevistos de varios días ni los que no tienen duración, podía poner dos sesiones de fuerza el mismo día y una sesión fija a una hora ya pasada.
- Los eventos del calendario de varios días solo ocupaban 24 horas, y el domingo del cambio de hora rompía la sincronización del calendario entera. Esto cierra el pendiente de [[2026-12-15-coach-v6]].
- Cualquier sesión de bici con «FTP» en el texto se tomaba por un test y la app proponía bajar el FTP.

**Datos**

- Lo guardado sin conexión se perdía en silencio si el servidor fallaba con un 500. Ahora se conserva y se reintenta; si el servidor lo rechaza de verdad, la app lo dice.
- «Sobre ti» creaba imprevistos repetidos si un guardado fallaba o si dos iban seguidos.
- El perfil guardaba una copia antigua de las notas del coach encima de las nuevas. Ahora solo envía lo que ha cambiado.
- «4,5» como ritmo se leía 4:05 en vez de 4:30, y «1.250» como 1,25.

**Juntos**

- No se podía corregir el título ni las notas de una quedada ya pasada, y quitarle la hora no llegaba a los entrenos enlazados (migración `20261215000100_joint_session_edit.sql`).
- Una quedada chocaba consigo misma al editarla, un doble toque enviaba el comentario dos veces, y se proponían huecos de hoy ya pasados.

**Interfaz**

- Una pantalla abierta toda la noche seguía en el día anterior (`lib/useToday.ts`).
- Quedadas rechazadas visibles en la agenda, semana vacía sin botón, títulos y horas cortados, el pie fijo tapando contenido, la cruz de cerrar descolocada con títulos de dos líneas, y zonas de intensidad en fuerza y movilidad.

Los contratos que cambian están en `docs/ARCHITECTURE.md` §30 y `docs/COACH.md` §4.4.

## Comprobaciones

- `npm run test:all` completo en verde: 2.956 pruebas de la app, 206 de base de datos y 779 de funciones. Aparte, 38 del worker y 11 del banco. `npm run lint` sin errores.
- Recorrido en la versión web, modo demostración, a 375 pt (y las pantallas principales a 320 pt), en claro, con Juntos también en oscuro.
- Revisión de seguridad: nada grave ni medio. Revisión de código: dos avisos medios, uno real (los imprevistos repetidos de «Sobre ti») y corregido.
- Banco del coach, solo las 14 situaciones críticas con el modelo real: 11 bien a la primera. El texto que recibe el modelo era idéntico al de `main` en las 54 situaciones, así que los tres fallos ya estaban en producción:
  - «Ya hice el rodaje y no me sale»: lo renombraba a «(Hecha)». Corregido en el código (`coach/mark-done.ts`), 4 de 4 al repetirlo.
  - Rodilla 5 sobre 10: el coach hacía lo que dice el contrato (tres días sin correr) y la comprobación del banco pedía una semana. Corregida la comprobación, 3 de 3.
  - «¿Cuánto llevo entrenado?»: sigue fallando a veces, ver Pendiente.
  No se ha repetido el banco entero, para no gastar la cuota del día que comparte todo el equipo.

## Pendiente

- **«¿Cuánto llevo entrenado esta semana?» a veces contesta mal** (2 h 30 en vez de 40 min). La ficha dice «tope de carrera a pie 3 h 01 · ya hay 2 h 30» y el modelo toma esos minutos de carrera del plan por lo entrenado (`coach/run-cap.ts`). Es una frase reservada del banco (`holdout.mts`), que por norma no se usa para ajustar el coach: hay que decidir si pasa al banco normal y entonces aclarar ese texto.
- Recorrido en un iPhone de verdad: teclado, VoiceOver, letra grande, widget y permisos no se han probado aquí.
- La tarjeta de plan general del chat no recuerda que ya se guardó si se cierra la app y se vuelve a abrir.
- Sincronizar el calendario borra y vuelve a insertar los bloques en dos pasos: un corte entre ambos los deja vacíos hasta la siguiente sincronización.
- Supabase no avisa en tiempo real de los borrados: se ven al volver a la app o al recargar.
- Al cambiar la fecha o la distancia de una carrera, el nombre puesto por defecto no cambia.
