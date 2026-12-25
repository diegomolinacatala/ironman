# Carreras cerca y aviso de inscripciones

**Autor.** David con Claude Code (sesión `carreras-cerca`). **Rama.** `claude/carreras-cerca-dc9f51`, desde `feat/super-mejora` (`f8b2a48`).

**Objetivo.** Enseñar las carreras de las ciudades del deportista y las cercanas, solo las que encajan con lo que entrena, avisar cuando se abren las inscripciones y preguntar sí o no. De las distancias que hoy le quedan grandes, preguntar antes de avisar.

**Cambios.**
- `site/carreras.json`: 228 carreras revisadas a mano, 200 con la web oficial vigilada y 28 solo con enlace.
- Función `races` y `_shared/races/`: leen cada web oficial una vez al día y avisan una vez por carrera, edición y persona.
- `domain/raceFit.ts` (en el espejo): qué distancias encajan, cuáles se preguntan y cuáles no salen.
- App: `/races/near`, `/races/near/[id]`, `/settings/races`, Sí y No en Avisos y en la notificación, «Añadir» rellena el formulario de carrera.
- Migraciones `20261226000500_races_nearby.sql` y `20261226000501_races_nearby_platform.sql`. Detalle en `docs/ARCHITECTURE.md` §41.

**De dónde salen.** Ningún calendario gratuito permite reutilizar sus datos (RFEA, FETRI, TRICV, FACV, FNCV, rockthesport, cronoaddiction, runnea, runedia…). Se leen datos abiertos (Madrid, CC BY 4.0; coordenadas de Wikidata, CC0) y la web de cada organizador, respetando robots.txt.

**Cobertura, contra 72 carreras buscadas aparte.** Castellón y 60 km: 9 de 42 (con aviso las 9). València y 20 km: 18 de 30 (con aviso 14). Lo que falta en Castellón son sobre todo carreras de pueblo que solo están en cronoaddiction, que exige permiso por escrito.

**Comprobaciones.** Tipos, 3.210 pruebas de la app, 230 de base de datos, 823 de funciones y 38 del worker. Tres revisores independientes (lógica y datos, privacidad y seguridad, interfaz) dan el visto bueno tras corregir lo que encontraron. Lectura real de las 200 webs vigiladas: 197 leídas, 78 con la misma fecha que la comprobada a mano. Pantallas vistas en la web, en claro y oscuro.

**Pendiente.**
1. Desplegar en este orden: migraciones, funciones `races` y `push-dispatch`, web pública y app. Con la versión nueva ya publicada, ejecutar `select private.schedule_race_jobs();`: hasta entonces la lista sale vacía y no hay avisos.
2. David decide si se pide permiso a cronoaddiction: son unas 26 carreras de Castellón.
3. Probar en un iPhone los botones Sí y No de la notificación.
