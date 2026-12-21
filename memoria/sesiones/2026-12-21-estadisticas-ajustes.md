# Estadísticas: ritmo de carrera en su zona, histogramas y rodajes suaves

**Autor:** Nico con Claude Code · 21-12-2026 · rama `feat/estadisticas-ajustes` desde `main`, sobre [[2026-12-20-estadisticas-rewind]].

**Petición de Nico (al ver la build).**
1. «Ritmo carrera» no es una zona: depende de la carrera.
2. La intensidad, mejor como histograma por disciplina, con una barra por zona.
3. El dato de qué días se entrena más no aporta: cambiarlo por algo útil.

**Cambios.**
- `domain/periodStats.ts`:
  - `racePaceZone` (5K → VO2max; 10K, sprint y olímpico → umbral; media maratón, maratón, medio Ironman y otras → tempo; Ironman → base) y `raceFor` (la próxima carrera desde el día de la sesión, o la última pasada). Los bloques a ritmo de carrera cuentan en esa zona, y sin carreras cuentan como tempo.
  - El 10K va a umbral y no a VO2max porque un 10K de unos 40 minutos se corre muy cerca del umbral.
- Intensidad: cada disciplina (y «Todo») es un histograma de 5 columnas (Rec, Z2, Tempo, Umbral, VO2) con el porcentaje encima, en los colores de zona.
- «Cuándo entrenas» (día de la semana y franja) sale. Entra **Rodajes suaves**:
  - Los rodajes de recuperación o base de 3 km o más: ritmo medio (ponderado por distancia) y pulso medio (ponderado por tiempo).
  - Comparación con el periodo anterior («9 s/km más rápido y 3 ppm menos que noviembre»).
  - Una línea con cada rodaje. Mide la mejora aeróbica: más rápido con el mismo pulso.

**Comprobaciones.** 15 pruebas de dominio, incluido ritmo de carrera antes y después de la 10K y rodajes suaves con comparación. Vista web en modo demo sin errores en la consola. `npm run test:all`.

**Pendiente.** Strava, una descripción automática tras cada entreno: Nico lo pidió, pero queda fuera de esta PR (ver la respuesta en la conversación: hace falta una app de API de Strava).
