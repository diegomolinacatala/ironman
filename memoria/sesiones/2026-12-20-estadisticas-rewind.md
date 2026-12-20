# Estadísticas: resumen de semana, mes y año naturales

**Autor:** Nico con Claude Code · 20-12-2026 · rama `feat/estadisticas-rewind` desde `main` (`50175013`).

**Petición de Nico.** Una sección de estadísticas tipo «rewind», con semanas, meses y años naturales (no los últimos 7, 30 o 365 días). Que sea muy visual: sesiones dobles, días entrenados sobre días totales, horas por disciplina y, en carrera y bici, el reparto por intensidad («76 % base, 20 % umbral…»), y más cosas que aporten.

**Cambios.**
- Progreso tiene ahora un selector «Evolución | Estadísticas» (en la URL, `?view=stats`, como Plan). Evolución es la pantalla de antes, sin cambios.
- `src/domain/periodStats.ts` (puro, con pruebas):
  - Periodo natural (`periodFor`, `shiftPeriod`).
  - Cifras del periodo: días entrenados sobre días transcurridos, sesiones, días dobles, comparación con el periodo anterior, horas y distancia por disciplina, reparto por intensidad (total, carrera, bici y natación, con el 80/20), barras por día o por mes, calendario, día de la semana y franja horaria, racha más larga, plan cumplido, carga, kcal, media semanal y récords (tirada, salida y nado más largos, mejor ritmo medio a partir de 5 km, sesión más larga).
- `src/features/stats/`:
  - `StatsView`: selector Semana | Mes | Año y periodo con flechas.
  - Tarjetas (`StatsCards`): total con comparación, días entrenados (anillo, días dobles, racha y calendario), disciplinas, intensidad, día a día o mes a mes, cuándo entrenas, récords y en números.
  - Gráficos SVG (`charts`): barra proporcional, barras apiladas por deporte, calendario (semana, mes y cuadrícula de 53 semanas en el año) y columnas. Colores de deporte y de zona, sin degradados ni animación (DESIGN §2 y §4). Cada tarjeta se lee con VoiceOver en una frase.

**Decisión sobre la intensidad.** No hay tiempo por zona segundo a segundo en los datos. Una sesión con pasos reparte el tiempo hecho según la intensidad de cada paso (con repeticiones, escalado a lo que duró de verdad). Una sesión sin pasos cuenta entera con su intensidad, y las de COROS sin plan la toman de su «Training Focus». Se avisa en una línea al pie.

**Comprobaciones.** Pruebas de dominio (periodos, reparto por intensidad y cifras del periodo). Revisado en la vista web en modo demo, en Semana, Mes y Año, en claro y oscuro, y sin errores en la consola. En modo claro se corrigió la legibilidad de los números del calendario en días con poco entreno.

**Pendiente.**
1. Probar en el iPhone (TestFlight) con datos reales.
2. Idea: tiempo real por zona de pulso con las vueltas de COROS (`queryActivityLapData`) o la serie del FIT, guardado en `completed` al sincronizar. Haría exacto el reparto de intensidad de las sesiones sin estructura.
