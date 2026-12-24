# Marca RoadTo: «Pastel» (24-12-2026)

Por qué RoadTo se ve así, qué leímos para decidirlo, qué medimos y qué riesgos aceptamos. Las reglas de uso
en pantalla están en `docs/DESIGN.md` (v7). Los valores, en `src/ui/theme.ts`.

## 1. La idea en una frase

**Tres calles, tres colores.** El logo son tres calles (natación azul, bici violeta, carrera verde) y la app abre
cada pestaña con una cabecera de uno de esos colores, en tono pastel y con tinta encima. Debajo, todo es blanco.

En este orden de importancia:

1. **Las tres calles.** Son el dibujo del logo y salen recortadas en las cabeceras. Es lo que nos distingue aunque
   alguien vea la app en blanco y negro.
2. **Una cabecera de color por pestaña.** Hoy toma el color del deporte del día, Plan es violeta y Juntos, verde.
3. **El muñeco del coach**, que asoma por la cabecera vestido para el deporte.
4. **Amarillo `#FFD566` con tinta `#12141C`** para lo que hay que tocar. Nada más grita.
5. **Barlow Condensed** en títulos y cifras. Nace de la rotulación de carreteras y deja poner los números mucho más
   grandes en el mismo ancho.

**Cómo llegamos.** La primera versión del mismo día, «Señal», era amarilla: logo a un color y acento amarillo. A Diego
le gustaba más el logo de tres colores y a David la app le seguía pareciendo plana. Tenía razón: habíamos cambiado
*qué* colores había, no *cuánto sitio* ocupaban. El color vivo cubría un 1 % de Plan y un 2 % de Juntos; en la propuesta
elegida ronda un tercio de lo que se ve al abrir. De «Señal» se quedan la tinta sobre color, el amarillo para la acción y la letra.

## 2. Qué fallaba

Medido sobre la paleta anterior, no a ojo:

- Natación `#2F80C9`, bici `#7B61D1` y carrera `#12928C` tenían casi la **misma claridad** (OKLCH L 0,57–0,60)
  y los tres eran fríos. Sin diferencia de claridad ni de temperatura, todo queda en el mismo plano: eso es lo
  que se percibe como «plano».
- **No era segura para daltónicos.** Distancia OKLab × 100 (por debajo de 8 dos marcas se confunden): natación y
  bici daban 3 en deutan, y natación y carrera, 3 en tritan.
- **El color no ocupaba sitio.** Casi todo era blanco sobre gris.
- El acento era negro o blanco: correcto, pero no recordaba a nada. El icono blanco se perdía entre iconos blancos.

## 3. Qué dice la teoría

**Contraste de claridad antes que de tono.** Schloss y Palmer (2011) midieron qué parejas de color gustan: se
prefieren tonos parecidos que contrastan en claridad, y el fondo pesa más que la figura. Por eso la jerarquía
de la app la hace la claridad (tinta sobre color vivo, blanco sobre gris azulado) y no una colección de tonos.

**El amarillo oscuro es el color que menos gusta.** El mismo estudio y la teoría de la valencia ecológica
(Palmer y Schloss, 2010) sitúan los amarillos y naranjas oscuros al final: recuerdan a cosas desagradables. De
ahí la regla: *nunca se oscurece el amarillo para que «funcione» como texto*. Si hace falta texto, es tinta.

**Amarillo es alegría, casi en todas partes.** Una revisión de 2025 de 132 estudios (42.266 personas, 64 países)
encuentra amarillo–alegría en el 90 % de los que lo miran. Y gris–tristeza en el 75 %: una app gris de
principio a fin tampoco es neutral. Límite honesto: son asociaciones de laboratorio, no prueba de que un botón
amarillo haga entrenar más.

**Un solo color para actuar.** Refactoring UI parte de muchos grises y pocos acentos, y Apple pide no usar un
mismo color con dos significados. Nuestra conclusión: el acento se gasta. Si todo es amarillo, nada señala.

**Tinta sobre fondo claro se lee mejor; el oscuro es una opción, no la marca.** Piepenbrock (2013) y el resumen
de Nielsen Norman Group. Se diseñan los dos modos y manda el del teléfono.

**Forma antes que color.** El trabajo de Jenni Romaniuk sobre activos distintivos sostiene que un color solo
cuesta mucho de poseer y que la forma se reconoce mejor. Por eso la firma son las calles y el amarillo las viste.

**El color tiene que encajar con lo que promete la marca** (Bottomley y Doyle, 2006; Labrecque y Milne, 2012).
RoadTo promete un camino: el color de las señales encaja más que el de la tecnología o el de la salud.

## 4. Las alternativas

De los 39 iconos de apps de entrenamiento que miramos, casi todos son de un solo color: negro (WHOOP, Nike, COROS,
Oura), azul (TrainingPeaks, Garmin), naranja (Strava, Zwift) o rojo (TriDot, Polar). Uno de tres calles de colores no se
parece a ninguno, y dice triatlón sin escribirlo.

Dibujamos cuatro direcciones: **1 Tres calles** (cabeceras enormes a sangre), **2 Noche** (siempre oscura),
**3 Bloques** (cada dato, un bloque de color) y **4 Punto medio** (la 1 con cabecera corta). Diego eligió la 4 en pastel.

**Por qué pastel y no vivo.** Un color vivo en un tercio de la pantalla cansa si se abre a diario. En pastel, la
tinta se lee mejor encima (mínimo 6,1:1) y el amarillo sigue ganando.

## 5. Las reglas que protegen la decisión

Casi todas las vigila una prueba (`src/ui/__tests__/palette.test.ts`):

1. El amarillo es un **relleno**, nunca texto, icono ni línea sobre claro. Encima va siempre tinta.
2. Amarillo = la acción principal, la carrera y quien va primero. El gorro y la ropa del muñeco son la excepción.
3. «Elegido» y «hoy» son tinta. «Encendido» es verde. «Error» es rojo.
4. Tinta sobre el pastel de cada deporte (mínimo 6,1:1). De noche la cabecera es el mismo color a media luz, con el
   texto claro (mínimo 4,5:1 en todo el degradado).
5. Los tres deportes se distinguen con cualquier visión (≥ 8). El par más justo es azul y verde menta en tritan, 9.
6. Puntos, líneas y barras finas usan un tono más oscuro (`base`): un pastel pequeño sobre blanco no se ve.
7. «Hecha» es un verde claro y «saltada» un rojo oscuro, a propósito: con la misma claridad, un daltónico no las separa.
8. El color nunca lo dice solo: siempre con glifo o palabra.
9. El degradado solo existe en las cabeceras, y es del mismo color. Sin brillos ni neón.

## 6. Riesgos que aceptamos

- **Azul y violeta son frecuentes** en apps. Lo que nos distingue es la forma (calles y muñeco), no cada color.
- **Fuerza (coral) y error (rojo) son parientes.** El deporte lleva siempre su glifo dentro de un cuadrado y el error,
  siempre texto.
- **Los pasteles pueden parecer infantiles.** Lo compensan la tinta, la letra condensada y las cifras grandes.
- **En pantallas al sol** no está probado. Pendiente en un iPhone real.

## 7. Cuándo volver a tocarlo

No por cansancio: quien trabaja en la app la ve cien veces más que quien la usa. Motivos válidos: usuarios que no
encuentran la acción principal, texto que no se lee al sol, o una app grande del deporte con tres calles. Si se
cambia, cambiar los tonos y conservar las calles.

## 8. Fuentes, y hasta dónde las leímos

**Leídas en texto completo**
- Schloss y Palmer (2011), *Aesthetic response to color combinations*: https://pmc.ncbi.nlm.nih.gov/articles/PMC3037488
- *Do we feel colours?* (2025), revisión sistemática: https://pmc.ncbi.nlm.nih.gov/articles/PMC12325498

**Solo el resumen**
- Palmer y Schloss (2010), valencia ecológica (PMC2889342) · Wilms y Oberfeld (2018) · Jonauskaite et al. (2020)
  · Elliot y Maier (2014) · Piepenbrock et al. (2013) · Labrecque y Milne (2012), doi 10.1007/s11747-010-0245-y
  · Bottomley y Doyle (2006), https://orca.cardiff.ac.uk/id/eprint/2579/

**Páginas y capítulos abiertos**
- Refactoring UI, capítulo de paleta: https://www.refactoringui.com/previews/building-your-color-palette
- Apple, Human Interface Guidelines, *Color* y *Dark Mode*
- Nielsen Norman Group, modo oscuro: https://www.nngroup.com/articles/dark-mode/
- Entrevista a Jenni Romaniuk: https://contagious.com/io/article/jenni-romaniuk-on-distinctive-assets

**No leídos enteros:** los libros de Albers (*Interaction of Color*), Itten, Romaniuk (*Building Distinctive
Brand Assets*) y Refactoring UI completo. Son de pago; usamos resúmenes, entrevistas y capítulos abiertos.

**Método propio:** contraste WCAG 2, distancia en OKLab y simulación de daltonismo de Machado et al. (2009).
