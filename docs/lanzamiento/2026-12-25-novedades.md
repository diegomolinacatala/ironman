# RoadTo · todo lo nuevo del 22 al 25 de diciembre de 2026

**Para:** Diego, Nico y Darius · **De:** David (con Claude Code) · **Rama:** `feat/super-mejora` · **Sustituye a las PR** 27, 28, 29, 36, 37, 38 y 39.

Todo el trabajo de estos días está unido en una sola rama, revisado por una mesa de once revisores independientes en tres rondas y con las pruebas en verde. Falta desplegar el servidor, probar en iPhone y con relojes reales, y lo que decide Diego (`2026-12-25-checklist-diego.md`).

| Dato | Valor |
| --- | --- |
| Tamaño frente a `main` | 813 archivos, +51.520 / −5.483 líneas |
| Migraciones nuevas | 14 (`20261223000100` a `20261226000900`) |
| Pruebas | 3.645 de app, 291 de base de datos y 878 de funciones; 0 fallos |
| Sin comprobar | iPhone real, cuentas reales de Garmin y COROS, esfera en un reloj, despliegue y cron |

## 1. Qué hay de nuevo

### Empezar a usar la app

| Novedad | Qué ve el deportista | Detalle técnico |
| --- | --- | --- |
| Alta en cinco pasos | Nombre, para qué usa la app y deportes, preguntas de un toque, «¿Qué conectamos?» y el plan. Solo se escribe el nombre | `ARCHITECTURE` §34 y §46 |
| «¿Qué conectamos?» | Reloj (Garmin, COROS, Apple Watch), calendario, avisos, informe de la mañana y Claude en una sola pantalla, todo opcional | `steps/ConnectStep.tsx` |
| «Sobre ti» | Las preguntas obligatorias que falten salen a pantalla completa al entrar, hasta contestarlas | `/about-you` |
| La carrera es opcional | Se puede usar la app sin carrera y añadirla cualquier día | Plan › Temporada |
| El plan respeta tus días | Nunca más días de entreno de los elegidos; horas automáticas según días y objetivo | `autoVolume`, `fitToDays` |
| Guía de cinco días | El coach enseña una función cada vez, dos al día como mucho, dentro de la pantalla. Lo cerrado no vuelve | `src/features/guide` |
| Una sola cosa se abre sola | Al entrar se abre como mucho una pantalla: «Sobre ti», hoja de la mañana, ranking, mentalización o la pregunta del pulso | `src/lib/entry.ts` |
| Cuenta nueva tranquila | Solo el recordatorio del entreno y las novedades de amigos; el resto de avisos se encienden en Tú | `calmPrefs` |

### Coach

| Novedad | Qué ve el deportista | Detalle técnico |
| --- | --- | --- |
| Coach con nombre y aspecto | Se le pone nombre y figura; se queda en el teléfono | §35 |
| Ánimo en Hoy | Una frase corta de vez en cuando, por reglas y sin IA. Con lesión, enfermedad o síntomas no dice nada | §45, `cheer.ts` |
| Mentalización | Cinco minutos antes de una carrera A (o B con objetivo): respiración, lo entrenado, lo que salió bien, el muro y una frase | `/mindset` |
| Botón «i» | Cada término técnico abre una hoja corta que lo explica; las de nutrición citan su fuente | §42, `glossary.ts` |
| Dato clave en los bloques | El ritmo o los vatios de cada bloque, a la vista | PR 27 |
| Ciudades y máximos | Ciudad por día, tiempo de cada una y un máximo de minutos por día y semana | §35 |
| Mis carreras y foto de perfil | Historial de carreras y foto reducida sin datos de ubicación | §35 |

### Entrenos y reloj

| Novedad | Qué ve el deportista | Detalle técnico |
| --- | --- | --- |
| Actividad completa | Gráficas, zonas, parciales, vueltas, subidas y mejores marcas de cada sesión, propia o de un amigo | §37 |
| Pulso solo con permiso | La app pregunta una vez si los amigos pueden ver el pulso; sin un sí no se comparte | `/heart-rate` |
| Mapa interactivo | Recorrido con Apple Maps en iOS; el mapa compartido oculta la zona de salida y llegada | §32, PR 28 |
| Entreno del día en el reloj | Carrera y bici de hoy y mañana llegan al COROS y se sustituyen si cambia el plan. Garmin está construido y apagado | §39 |
| Esfera de reloj | Esfera Garmin con el entreno de hoy, enlazada con un código; para COROS, un fondo | §40 |
| Rutas de bici | Propone recorridos alrededor de la ciudad que encajan con la sesión | §43 |

### Juntos

| Novedad | Qué ve el deportista | Detalle técnico |
| --- | --- | --- |
| Feed nuevo | Publicaciones con mapa, me gusta, reacciones con sticker o foto, comentarios y menciones | §38 |
| Fotos | Solo las ven los amigos y duran 30 días | cron `rti-photo-purge` |
| Moderación | Silenciar, bloquear y denunciar publicaciones, comentarios y fotos | guideline 1.2 |
| Ranking sin motivo de baja | Los amigos no ven si alguien no puntuó por lesión o enfermedad | §31 |

### Comida

| Novedad | Qué ve el deportista | Detalle técnico |
| --- | --- | --- |
| Foto de la comida | Se hace la foto, la pantalla se cierra y se analiza sola; lo dudoso queda «Por revisar» | `mealQueue.ts` |
| Objetivo del día | Un rango según peso y entreno; no es un plan para adelgazar | `nutritionTargets.ts` |
| Recetas propias | Catálogo revisado a mano, filtrado por dieta, alergias y lo que no gusta | `foods.ts`, `recipes.ts` |
| Menú y compra | Menú semanal voluntario en Plan › Comidas y su lista de la compra | `/shopping` |
| Qué tomar en cada sesión | Iconos de qué comer y beber antes, durante y después | §44, `fueling.ts` |

### Carreras

| Novedad | Qué ve el deportista | Detalle técnico |
| --- | --- | --- |
| Carreras cerca | Lista propia de 228 carreras; la app dice cuáles encajan | §41, `site/carreras.json` |
| Aviso de inscripciones | Avisa cuando abre la inscripción y pregunta sí o no | cron `private.schedule_race_jobs()` |

## 2. Cómo se ha revisado

| Ronda | Quién | Resultado |
| --- | --- | --- |
| 1. Revisión por áreas | Seis revisores independientes: alta y guía, coach, comida, actividad y mapas, Juntos y privacidad, reloj y carreras | 11 puntos a corregir y 11 mejoras |
| 2. Debate | Tres miembros que no se veían entre sí: ingeniero escéptico, deportista y producto, privacidad y App Review. Votaron cada punto | Ningún hallazgo falso. Acuerdo en qué se arregla ahora y qué espera |
| 3. Verificación | Dos verificadores intentaron romper los arreglos | Los dos aprueban: no queda nada bloqueante |

Antes, cada pieza había pasado sus propias revisiones y el conjunto otra de tres revisores (notas de `memoria/sesiones/2026-12-24-*`).

## 3. Errores encontrados y corregidos

| Error | Qué pasaba | Arreglo |
| --- | --- | --- |
| Ánimo con síntomas | Con «síntomas» en el check-in el coach podía decir «Hoy toca dura. Tú puedes con todo» | Con lesión, enfermedad o síntomas no dice nada, tampoco el día de carrera |
| Alergia al cacahuete | Quien marcaba solo «Cacahuetes» recibía recetas con frutos secos como aptas | Cacahuete y frutos secos se excluyen juntos, en los dos sentidos |
| Domicilio en el mapa | Un primer punto GPS desviado dejaba la puerta de casa a la vista en el recorrido compartido | El hueco se calcula con varios puntos y tapa también los pasos por casa a mitad de sesión |
| «Quitar reacción» | El botón fallaba al quitar una reacción propia en la publicación de otro | Cada uno puede quitar la suya |
| Podio dos veces | Abrir el ranking desde el aviso del lunes y cerrarlo lo reabría solo | Abrirlo cuenta como visto |
| Dos pantallas seguidas | Tras unir las ramas, la mentalización y la pregunta del pulso podían abrirse encima de otra | Usan el mismo turno que el resto |
| COROS sin preguntar | Quien ya tenía COROS empezaba a recibir entrenos en su cuenta sin haberlo elegido, y COROS no deja borrarlos | Empiezan con el envío apagado y un aviso que dice dónde encenderlo. Las conexiones nuevas nacen encendidas |
| Fuentes de nutrición | Las cifras no citaban fuente (motivo de rechazo de Apple, 1.4.1) | La hoja de la «i» cita la fuente |
| «Comido» sin perfil | El botón estaba activo antes de saber las alergias | Espera al perfil |
| Nota de despliegue | Faltaban tres migraciones y varias funciones | `npm run deploy:backend` |
| Contrato desfasado | `ARCHITECTURE` §46 decía lo contrario del código | Corregido |
| Pruebas que no corrían | Desde un worktree, `npm test` no encuentra pruebas y sale en verde | Se ejecutaron con el patrón correcto |

## 4. Decisiones tomadas por la mesa que David o Diego pueden revertir

| Decisión | Por qué | Cómo revertir |
| --- | --- | --- |
| COROS apagado para quien ya estaba conectado | Solo se probó con un simulador y COROS no borra | Tras probar con una cuenta real: `update public.watch_deliveries set enabled = true where provider = 'coros_mcp';` |
| La mentalización espera su turno | Regla de «una sola cosa por entrada» | Darle prioridad la víspera (ver mejora 1) |

## 5. Mejoras a futuro que tenemos que decidir

Ordenadas por lo que más notaría el deportista. Ninguna bloquea el lanzamiento.

| # | Mejora | Por qué | Coste |
| --- | --- | --- | --- |
| 1 | Mentalización con prioridad la víspera y el día de carrera, y un «Ya estoy listo» | Hoy pierde el turno frente a «Sobre ti» o la hoja de la mañana | Bajo |
| 2 | Ánimo del coach con una carrera B antes que la A | Hoy calla la víspera de la B aunque se hiciera la mentalización | Bajo |
| 3 | Aviso al equipo en cada denuncia | La app promete revisión en menos de 24 h y hoy nadie se entera sin mirar la tabla. Mientras, webhook a correo (checklist de Diego) | Bajo |
| 4 | Quitar `intensityFactor` y `tss` de lo que ve un amigo | Con ellos se calcula el FTP exacto y la política dice que no se comparten umbrales | Bajo |
| 5 | Alergias con dos dispositivos | Guardar desde un teléfono con datos viejos puede borrar una alergia añadida en otro | Bajo |
| 6 | Día de carrera en modo tranquilo | Una sola pantalla con hora, plan de comida y la frase elegida | Medio |
| 7 | Carreras: avisar solo si la web confirma que abrió | Si el organizador retrasa la apertura sale un aviso falso | Bajo |
| 8 | Fecha de apertura puesta a mano para carreras sin web legible | Los Ironman y València nunca avisan | Bajo |
| 9 | Revisar el catálogo de Madrid | 49 carreras con fecha de 2025 | Medio |
| 10 | Alérgenos de cada ingrediente a la vista en la receta | Más confianza que el resumen | Bajo |
| 11 | Un único orden de prioridad de lo que se abre solo | Hoy depende de cinco retardos (750 a 2.400 ms) | Medio |
| 12 | Prueba que monte todos los avisos de Hoy juntos | Protege la regla de «una sola cosa» | Bajo |
| 13 | Lista de bloqueados en Tú | Hoy solo se desbloquea por SQL | Bajo |
| 14 | Un «me gusta» a un comentario no mira bloqueos | Molestia menor | Bajo |
| 15 | Valhalla propio para las rutas de bici | El servicio público solo da para dos búsquedas a la vez | Medio |
| 16 | Estado de cada denuncia para quien la hizo | «Recibida», «revisada» | Medio |
| 17 | Publicar la esfera en la tienda de Garmin y pedir el nivel Starter | Sin eso Garmin no recibe entrenos ni esfera | Trámite |
| 18 | Suelo del objetivo en día de descanso | Ronda 29 kcal/kg; que lo revise un dietista | Bajo |
| 19 | Foto en bucle con la IA apagada | Solo si se apaga la IA en el servidor | Bajo |
| 20 | Ideas ya apuntadas | Live Activity de una quedada, retos semanales compartidos, chat de grupo, Android | Alto |
