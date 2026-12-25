# Alimentación al lado del entreno

**Autor:** David con Claude Code · 23-12-2026 · rama `feat/alimentacion` desde `main` (`050cf44`).

**Petición de David.** Que la alimentación importe casi tanto como el entreno, sin quitar nada de lo que había: apuntar una comida con solo hacer la foto, recetas sanas según lo que cada uno suele comer, y un menú semanal con su lista de la compra para quien quiera seguirlo, ajustado a lo que entrena.

**Cambios.**
- **Foto y ya**: la foto cierra la pantalla y se analiza y guarda sola (`features/meal/mealQueue.ts`). Sin conexión o sin cupo de IA espera y se analiza después. Si la IA duda queda «Por revisar», con media ración, una, una y media o doble. Lo que se repite sale para apuntarlo con un toque, sin IA.
- **Objetivo del día**: un rango de energía, hidratos y proteína según el peso y lo que toca entrenar (`domain/nutritionTargets.ts`). No es un plan para adelgazar. En Hoy, una línea.
- **Tú › Tu alimentación**: peso, dieta, alergias y lo que no gusta.
- **Recetas**: 60 recetas propias, filtradas por dieta y alergias y ordenadas por lo que cada uno come.
- **Plan › Comidas**: menú voluntario de la semana, cambio de plato, «Ajustar» si cambia el entreno, y lista de la compra sumada por secciones.
- **Coach y Claude**: el coach no veía las comidas apuntadas (error que ya existía). Ahora recibe siempre la dieta y las alergias, y las comidas y el objetivo si la pregunta es de comida.
- Límite de análisis de comidas: de 40 a 15 por persona y día, porque el cupo gratis se comparte.

**Decisiones y por qué.** Ver [[Decisiones]] y `docs/ARCHITECTURE.md` §36. Lo principal: guardar sin confirmar (la fricción mata el registro), recetas no generadas por IA (alergias), menú solo si se pide, rango en vez de cifra exacta.

**Revisiones independientes.** Tres (lógica, seguridad y alergias, interfaz), con 37 hallazgos, algunos repetidos. Lo más serio ya corregido: el coach podía recomendar comida sin saber las alergias; el pan de paquete solo llevaba gluten (falta soja, leche y sésamo en muchas marcas); lo escrito mientras se analizaba la foto se perdía; guardar desde un móvil con datos viejos podía borrar una alergia.

Al recorrer la app salió otra: marcar «Frutos secos» no quitaba el cacahuete. Ahora sí.

**Aprendido.**
- `npx jest` desde un worktree dentro de `.claude/` no encuentra ninguna prueba y termina con código 0: parece verde y no lo es. Usar `--testMatch "**/__tests__/**/*.test.ts" "**/__tests__/**/*.test.tsx" --passWithNoTests=false`.
- `UNKNOWN: unknown error, open` en las pruebas es falta de memoria del portátil, no un fallo del código.

**Pendiente.**
- Desplegar, en este orden: migración `20261224000100_nutrition.sql`, funciones, app. Lo hace Diego.
- Diego tiene que ver que Hoy lleva ahora una línea de comidas y Plan una tercera vista: cambia `docs/DESIGN.md`.
- **El gasto real de IA por foto no está medido**: hacen falta las credenciales de Cloudflare. Estimación por tokens: unas 100 neuronas por foto, o sea unas 100 fotos al día entre todos con el cupo gratis de 10.000, sin contar el coach. Mirarlo en el panel de Cloudflare la primera semana.
- Probar en iPhone la foto en segundo plano (cerrar la app justo después de hacerla).
- Que un dietista repase recetas y rangos antes de anunciarlo fuera del equipo.
