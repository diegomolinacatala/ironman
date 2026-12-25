# Una «i» junto a cada término técnico

**Autor:** David con Claude Code · 23 y 24-12-2026 · rama `claude/botones-info-c3cdce` desde `feat/super-mejora` (`f8b2a48`).

**Petición de David.** Un botón de información junto a cada métrica, gráfica o concepto deportivo o de alimentación que alguien sin formación pueda no entender, con un recuadro breve que diga qué es, para qué sirve y por qué importa. Lo cotidiano, no.

**Cambios.**
- `InfoButton` (`src/ui`) y el glosario tipado `src/domain/glossary.ts`, con 46 términos. `Section`, `Metric` y `TextField` aceptan `info="…"`.
- Montado en umbrales y zonas, preferencias, Progreso, Forma, Recuperación, Semana, Estadísticas, informe, check-in, sesión, «Hecho», Temporada, Carreras, Nutrición, receta y ranking. La tabla está en `docs/ARCHITECTURE.md` §42.
- Se quitan las notas de pantalla que repetían lo que ahora dice la «i»: reglas del ranking, márgenes de «Cumplida», cómo se calcula la intensidad, qué son Forma y Fatiga y qué es g/h. En el ranking sigue a la vista que una lesión o enfermedad no penaliza.
- En «En números», VoiceOver lee cada cifra por separado: antes la tarjeta era una sola frase y no dejaba llegar al botón.

**Decisiones y por qué.** Ver [[Decisiones]].
- Una «i» por concepto y pantalla, junto a la palabra que explica.
- Se abre en la hoja de siempre (`Sheet`), no en un globo: sirve con letra grande y con VoiceOver.
- Nunca dentro de algo que ya se pulsa: VoiceOver no llegaría. En una fila que es un botón no hay «i»; está en la pantalla a la que lleva.
- Los textos cuentan lo que calcula la app, no la definición de manual: el reparto de intensidad sale de la estructura de la sesión, no del pulso medido.

**Añadir un término.** Una entrada en `glossary.ts` y `info="id"` junto a la palabra.

**Comprobado.** Tipos y lint limpios. Pruebas de la app: 273 suites, 3.290 en verde. Base de datos, funciones y worker no cambian. Vista previa web a 390 y 320 px, en claro y en oscuro: todas las pantallas de la tabla, la hoja dentro de «Hecho», que ningún botón se salga, se pise con otro o quede dentro de otro.

**Aspecto del botón (petición de David, después de verlo).** De color, algo más pequeño y mejor colocado.
- Referencias en sus fichas de la App Store: Gentler Streak lleva varias «i» por pantalla, cada una detrás de su etiqueta, centrada y del tamaño de la letra. WHOOP y Oura ponen una sola arriba a la derecha: sirve para explicar la pantalla entera, no cada dato. Garmin escribe «Help» en azul.
- Elegido: lo de Gentler Streak con el azul de nuestros enlaces (`accentInk`). 14 pt en vez de 16, a 4 pt de la palabra (a 16 junto a «Sesión clave», para no quitarle toques al chip). Si la palabra está dentro de un párrafo, lleva su propio rótulo debajo («Sodio»). En las tarjetas pasa de la esquina a detrás del título.
- Descartado el círculo relleno: donde hay varias (siete en Perfil) compite con las cifras.
- Revisión de interfaz de este cambio: primera pasada con cambios (la «i» tras un párrafo quedaba lejos de su palabra), segunda aprobada.

**Revisiones independientes.** Tres revisores (lógica y datos; privacidad, seguridad y salud; interfaz), tres rondas; los tres aprueban. Corrigieron sobre todo textos que no coincidían con el cálculo, cautelas de salud (diabetes, corazón, dieta baja en sal) y botones que se salían a 320 pt con letra grande.

**Aprendido.**
- El texto de la «i» tiene que cuadrar con el consejo que sale al lado: el del sodio decía «más de dos horas» y la app ya lo recomienda desde hora y media en sesiones exigentes.
- Las filas de cifras necesitan `flexWrap`: con letra al 140 % en 320 pt la última se salía.

**Pendiente.**
- Decidir si se enlazan las fuentes dentro de la app: Apple ha pedido citas a otras apps de nutrición y salud (norma 1.4.1). Hoy solo están en §42.
- El ranking dice a los amigos «Lesión o enfermedad» (`leagueModel.ts`), y la política de privacidad promete que no ven las lesiones. Es anterior a esta rama.
- En iPhone: VoiceOver, letra grande y la hoja que se abre sobre otra hoja (Esfuerzo en «Hecho» y Nutrición en Carreras).
- Colocar los textos de la actividad y del feed al juntar las ramas. Están escritos los de la pantalla de hoy y los de las gráficas nuevas (cadencia, SWOLF, ritmo en llano, intensidad, trabajo, mejores potencias y W/kg).
- El rótulo «Potencia normalizada» de la actividad debe pasar a «Potencia media ponderada»: el nombre en inglés es una marca.
- Que Diego vea la excepción en `docs/DESIGN.md` §5.
- Fuera de este encargo: la actividad enseña «TSS» (`activityModel.ts`) e «IF» (`activityInsights.ts`), que §10 no permite; y en Temporada se pisan los rótulos de las fases cortas de la gráfica.
