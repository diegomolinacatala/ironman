# La app pasa a llamarse RoadTo

**Autor.** Diego con Claude Code. **Rama.** `feat/nombre-roadto`, desde `main` (`98515dc`).

**Objetivo.** Un nombre corto, que funcione en español e inglés y sin la marca Ironman. Se barajó Routu y Roadtu; el equipo decidió **RoadTo**.

**Cambios.** Nombre en app, permisos de iOS, widgets, ficha de la App Store, web pública, prompts, conector MCP, calendario `.ics`, correos y documentación. El calendario del iPhone «Road to Ironman» se reconoce como nuestro y se renombra en la siguiente sincronización; si el atleta le puso otro nombre, se respeta.

**No cambia a propósito** (detalle en `docs/ARCHITECTURE.md` §33): `roadtoironman://`, bundle id, slug, dominio de los UID, `revision@roadtoironman.app`, repositorio, migraciones aplicadas. Las notas de sesiones anteriores, la investigación y la auditoría conservan el nombre de su fecha.

**Comprobaciones.** Tipos, jest (3017), base de datos (212), funciones (784) y worker (38), todo en verde. Banco del coach, críticas: 12 de 14. Los dos fallos son `sueno-de-la-semana` (respuesta correcta, «seis horas y media», que la comprobación no reconoce escrita con letras) y `cuanto-llevo-y-cuanto-queda` (suma mal lo hecho; con el prompt de `main` falla igual, 2 de 2). Falta probar en un iPhone.

**Pendiente.**
1. Reservar «RoadTo» en App Store Connect: solo ahí se confirma que está libre.
2. Desplegar las funciones (`npm run deploy:backend`) tras fusionar.
3. Cambiar a mano el nombre en las plantillas de correo de Supabase y, si se quiere, el grupo de TestFlight «Road to Ironman».
4. Quien ya conectó su Claude puede renombrar el conector; con el nombre antiguo sigue funcionando.
