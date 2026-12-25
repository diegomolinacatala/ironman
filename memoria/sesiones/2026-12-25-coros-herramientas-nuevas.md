# COROS: herramientas renombradas y relleno de lo perdido

**Autor:** Nico con Claude Code · 25-12-2026 · rama `fix/coros-herramientas-nuevas` desde `main`.

**Problema.** Hacia el 17-12 COROS retiró cinco herramientas de su MCP y cambió un formato. El sync las registraba como fallidas y seguía, así que nadie lo veía: actividades sin carga y con intensidad «base», y días sin pulso en reposo, estrés, estado de carga, recuperación ni VO2max. Sueño, VFC y pasos no se vieron afectados.

**Cambios.**

| Antes | Ahora |
|---|---|
| `getActivityDetail` | `queryActivitySummary` (mismo informe) |
| `queryRestingHeartRate` | línea «Test RHR» de `queryDailyHealthData` |
| `queryTrainingLoadAssessment` | `queryEvoLab`, sección `trainingLoad` |
| `queryRecoveryStatus` | `queryEvoLab`, sección `recovery` |
| `queryFitnessAssessmentOverview` | `queryEvoLab`, sección `overview` |
| «Stress: Avg N» | «Average Stress: N» |

- Cada sync completa ahora las actividades de su ventana (14 días) que COROS importó sin carga. Antes, una actividad ya importada no se volvía a consultar nunca. A las que no estaban en el plan también les corrige la intensidad, solo si siguen en «base» (`setImportedIntensity`). La intensidad de una sesión planificada no se toca.

**Comprobaciones.** El sync nuevo contra una cuenta real de COROS, con el almacén en memoria (sin escribir en la app): primero con el detalle fallando y luego bien; todas las actividades recuperan la carga, y pulso en reposo y estrés salen en los 14 días. El pulso en reposo nuevo coincide con el antiguo en los días que tenían los dos. Prueba nueva del relleno en `coros.test.ts`.

**Pendiente.**
- Diego: desplegar la función `coros`. No hay migración ni cambios en la app.
- La ventana es de 14 días: desplegado después del 30-12, los primeros días del hueco solo se recuperan desconectando y volviendo a conectar COROS (28 días).
- La recuperación y el VO2max son una foto del día: los días pasados sin dato se quedan así.
- La PR #40 también toca `coros/sync.ts`; se mezclan sin conflictos.

**Después de fusionar (#42).** Recolocado para que no choque con la #40, con el mismo comportamiento: los dos métodos del almacén que usa el relleno se declaran en `CorosSyncDeps`, y su prueba va un bloque más abajo.
