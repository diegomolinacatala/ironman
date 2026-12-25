# El entreno del día va solo al reloj

**Autor.** David con Claude Code. **Rama.** `claude/entreno-al-reloj-e872ff`, desde `feat/super-mejora` (PR 27, 28, 36 y 37 unidas).

**Objetivo.** Que la carrera o la bici de hoy esté en el Garmin o el COROS, estructurada y en su última versión, sin que el deportista haga nada.

**Qué llega hoy.**

| | Carrera y bici | Natación y fuerza | Falta |
| --- | --- | --- | --- |
| COROS | Sí, con la conexión directa que ya existía | No: su conector no las admite | Desplegar y probar con un reloj |
| Garmin | Hecho y apagado | No se envían | Aprobación de Garmin (nivel Starter): `docs/GARMIN_STARTER.md` |

**Cambios.**
- Servidor: función `watch-workouts`, `_shared/watch-workouts/` y migraciones `20261226000300` y `20261226000310`. Cualquier cambio del plan, lo haga quien lo haga, pide un envío; sin cambios no se llama a nadie.
- App: «Entrenos en el reloj» en Tú › Reloj, con interruptor, qué hay y desde cuándo, y el fallo con su próximo intento.
- El JSON de Garmin que da `get_plan_for_device` llevaba dos objetivos en algún paso y el ritmo solo en la descripción. Ahora hay uno por paso y el ritmo es objetivo.
- Claude sabe que hoy y mañana van solos, para no crearlos dos veces.

**Por qué así.** Se envía también mañana porque el reloj solo recibe al sincronizar con el móvil. COROS deja crear y sustituir, no borrar: lo que se quita queda como «Sin entreno» y ese hueco se reutiliza. No se usan accesos no oficiales de Garmin: obligarían a guardar contraseñas. Detalle en `docs/ARCHITECTURE.md` §39.

**Comprobado.** Tres revisores independientes (lógica, privacidad e interfaz) dan el visto bueno tras tres rondas. Tipos y suites completas de funciones, base de datos y app, bien; la migración de plataforma, en PGlite con la llamada HTTP simulada. COROS y Garmin, contra servidores simulados según su documentación: nada se ha probado con una cuenta ni un reloj reales.

**Pendiente.**
- Decidir a nombre de quién va la solicitud a Garmin y enviarla (David o Diego).
- Diego: `supabase db push`, desplegar `watch-workouts`, `coros` y `mcp`, y después la app. Sin secretos nuevos para COROS. Quien ya tenga COROS conectado empieza a recibir entrenos en ese momento, con un aviso; publicar la app el mismo día para que pueda apagarlo.
- Con un COROS real: que al abrir Carrera ofrezca el entreno, y que un cambio del plan llegue al reloj. COROS solo documenta la llegada de entrenos nuevos.

**Encontrado de paso, sin tocar.** La vuelta del permiso de COROS (`coros/callback`) conecta sin comprobar qué cuenta de RoadTo tiene abierta la app: quien reciba un enlace de otra persona y lo acepte le daría su COROS. En Garmin ya se comprueba (`finish`); llevarlo a COROS exige que la app antigua deje de usarse. El 17-12 COROS retiró herramientas de lectura que `_shared/coros/sync.ts` sigue llamando (`getActivityDetail`, `queryRestingHeartRate`, `queryRecoveryStatus`, `queryTrainingLoadAssessment`, `queryFitnessAssessmentOverview`): esos datos se pierden sin avisar.
