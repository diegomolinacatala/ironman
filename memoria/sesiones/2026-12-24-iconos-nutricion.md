# Qué comer y beber, con iconos en la tarjeta

**Autor:** David con Claude Code · 24-12-2026 · rama `claude/iconos-nutricion-eaa112` desde `feat/super-mejora` (`f8b2a48`).

**Petición de David.** Que la nutrición de antes, durante y después se vea desde Hoy sin abrir nada y sin agobiar: un icono de preentreno si la sesión es dura, uno o dos geles o guayabas si tocan, electrolitos. Arriba a la derecha de la tarjeta si hay hueco.

**Cambios.**
- **Reglas** (`domain/fueling.ts`): según duración, intensidad, calor (o bajo techo), hora de salida y las demás sesiones del día. Un rodaje suave de menos de 75 minutos no enseña nada. Tabla y fuentes en `docs/research/02-reglas-entrenamiento.md` §12.1.
- **Iconos propios** (`features/workouts/FuelIcon.tsx`): comida, gel, guayaba, electrolitos, agua y recuperación. Una tinta, 18 pt en la tarjeta. Si hay más de uno, el número al lado.
- **Hoy**: la tira va arriba a la derecha y baja una línea si no cabe. Al tocarla, una hoja con qué, cuánto, en qué minuto y un plato de ejemplo con cantidades para el peso de cada uno.
- **Sesión** (`/workout/[id]`): «Nutrición» ya no está plegada y usa los mismos iconos. En `/nutrition`, «Antes, durante y después» (antes «Combustible») enseña la misma tira en cada sesión del día.
- **Dieta, alergias y gustos**: quien no puede tomar gel ve guayaba, o al revés; si ninguno, los hidratos van en la bebida. Sin rellenar «Tu alimentación», o sin poder leerla, salen cantidades y ningún alimento, con una fila para rellenarla.
- La estrella de sesión clave y el estado («Hecho», «Saltado») pasan a estar junto a la hora, para que no parezcan un icono más de comida.
- **Fuera de la tarjeta**, para que nada la contradiga: el informe de la mañana, los consejos de las sesiones y el plan de carrera ya no nombran comidas que no todos pueden tomar, y el coach sin IA responde con la dieta y las alergias. El plan de carrera ya no pasa de 700 ml por hora, el mismo tope que la tarjeta, y lleva el aviso de salud y el de etiquetas.
- **Alérgenos** (`domain/foods.ts`): tortitas de arroz, panes y pipas de calabaza llevan los que avisan sus envases. Cambia también las recetas: quien evita la leche, el huevo, la mostaza, el sésamo, la soja o los frutos secos ve menos (a quien come de todo le quedan al menos 4 desayunos y 9 comidas con una sola alergia). Escribir «gluten» en «No me gusta» quita ahora lo que lo lleva, no lo que dice «sin gluten».

**Decisiones y por qué.**
- Número y no iconos repetidos: tres guayabas dibujadas no caben con el deporte y la hora a 375 pt.
- El día de carrera los iconos solo recuerdan qué llevar: las cantidades son las de su plan, para no dar dos cifras distintas.
- Hecha la sesión queda solo la recuperación, dos horas.
- Los umbrales de 45, 75 y 90 minutos, cada cuánto se toma algo y los 25 °C son criterio nuestro dentro de lo que dicen las fuentes. Están marcados con [H] en la tabla.

**Aprendido.**
- El React Compiler congela un `new Date()` escrito en el render: la hora va en estado (`lib/useNow.ts`).
- Un botón dentro de otro no existe para VoiceOver: se pone al lado y encima.
- «No ha rellenado sus alergias» no es «no tiene alergias»: el dato que falta se trata como desconocido.
- Hay geles que avisan de seis alérgenos y otros de ninguno: la app no puede decir que un gel es apto, solo qué evitar al elegir marca.

**Revisión.** Tres rondas con tres revisores independientes (lógica y datos, privacidad y salud, interfaz) hasta el visto bueno de los tres.

**Pendiente.**
- El catálogo no tiene ningún desayuno vegano sin soja. Ya pasaba antes.
- Los relojes cuentan la recuperación desde que sincronizan, no desde que acaba la sesión: hace falta guardar la hora real de fin.
- El coach con IA sigue con sus propias cifras de hidratos por hora: cambiarlo exige pasar `npm run eval:coach`.
- Enseñar las fuentes en pantalla antes de enviar la app a Apple.
- Verlo en un iPhone, con VoiceOver y con la letra grande: aquí solo se ha visto en la web.
- Que un dietista repase las cantidades antes de anunciarlo, igual que con las recetas ([[2026-12-23-alimentacion]]).
