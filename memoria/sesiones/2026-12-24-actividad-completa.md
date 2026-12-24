# Una actividad terminada, entera

**Autor:** David con Claude Code · 24-12-2026 · rama `claude/actividad-completa-f4ecf4` desde `feat/super-mejora` (`f8b2a48`).

**Petición.** Que una actividad, propia o de un amigo, enseñe como mínimo lo que enseña Strava, empezando por el pulso durante el entreno.

**Resultado.** Inventario de 186 elementos de Strava con su veredicto en `docs/research/06-strava-actividad.md`. Contrato en `docs/ARCHITECTURE.md` §37.

**Decisiones y por qué.**

| Pregunta | Decisión | Motivo |
| --- | --- | --- |
| Qué se guarda | Un resumen de como mucho 360 puntos por sesión en `workout_streams`, no el fichero | Unos 15 KB como mucho en ficheros reales; el original sigue en Garmin o COROS |
| El pulso | En su propia columna. La app pregunta una vez si se comparte y, sin un «sí», nadie lo ve | Es un dato de salud. Lo decidió David; antes estaba encendido de serie en la rama |
| COROS | Sí se puede: el conector oficial da el FIT. Con permiso aparte | COROS pide que la persona lo acepte |
| Apple Salud | Solo el pulso | Ritmo, potencia y ruta piden permisos nuevos |
| Subidas | Detectadas solas: 500 m, 35 m y 3 % como mínimo | Los segmentos de Strava necesitan a millones de personas. Las categorías sí son las suyas |
| Series de fuerza | Tabla solo si el reloj separó las series | 36 de 37 ficheros reales traen una sola serie para toda la sesión y tres ejercicios adivinados |

**Lo que enseñaron los ficheros reales.** Probado en local con 172 ficheros de Garmin (no se han copiado a ningún sitio). El reloj parte a veces un largo de 50 m en dos y daba un 100 m en 0:39; y un salto de altitud con el reloj parado parecía una subida del 12 %. Las dos cosas están corregidas y con prueba.

**Lo que corrigieron los revisores.**
- Un reloj que graba cada 6-8 s parecía en pausa y daba ritmos absurdos.
- Un fichero que siempre falla ya no bloquea la cola, y una respuesta de COROS sin fichero se vuelve a pedir en vez de darse por leída.
- El hueco del mapa de los amigos tenía la casa justo en el centro. Ahora se centra en una cuadrícula fija de unos 200 m.
- Desplazar la página con el dedo sobre una gráfica cambiaba lo que leían todas.
- La mejor marca de 100 m en piscina salía del calentamiento y no de las series. Ahora se calcula por largos enteros.
- La política decía que los datos de Apple Salud no llegan a los amigos.

**Comprobaciones.** Tipos, pruebas de la app, de base de datos y de funciones, y recorrido en la vista previa web (claro, oscuro y letra grande). Tres revisores independientes (lógica, privacidad e interfaz): los tres aprueban en la tercera ronda. Conjunto completo tras la pregunta del pulso: 3.284 pruebas de la app, 229 de base de datos, 808 de funciones; las 38 del worker, antes de ella.

**La pregunta del pulso.** David decidió que solo se comparte con un «sí». Se abre sola una vez, en una entrada en la que no se haya abierto nada más en Hoy; nunca en lunes, por el ranking. Los tres revisores aprueban también este cambio. Si alguien tiene dos ciudades y toca el selector justo al entrar, puede salirle encima.

**Sin comprobar.**
- COROS con una cuenta real: la forma de la respuesta no está documentada.
- En iPhone: Apple Maps con la línea de color y a pantalla completa, el gesto sobre las gráficas dentro del desplazamiento (si la página se mueve al leer), el globo que marca el punto en el mapa, VoiceOver y el pulso de Apple Salud.

**Pendiente.**
- Desplegar en orden: `20261226000100_workout_streams.sql`, funciones `garmin` y `coros`, app.
- Nico (y quien ya tenga COROS conectado): activar «Recorrido y gráficas» en Tú › Reloj.
- Antes de desplegar, confirmar que ninguna base tiene ya `profiles.share_heart_rate`: una versión anterior de esta migración, que nunca se ha desplegado, la creaba en `true`.
- Avisar al equipo: al desplegar, los amigos dejan de ver también la media y la máxima hasta que cada persona actualice la app y diga que sí.
- Elegir ideas: están en el inventario, con «serie a serie» como primera recomendación.
- La documentación de COROS nombra ahora `queryActivitySummary` y nuestra sincronización llama a `getActivityDetail`: revisarlo.
