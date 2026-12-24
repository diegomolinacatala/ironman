# Qué comer y beber, con iconos en la tarjeta

**Autor:** David con Claude Code · 24-12-2026 · rama `claude/iconos-nutricion-eaa112` desde `feat/super-mejora` (`f8b2a48`).

**Petición de David.** Que la nutrición de antes, durante y después se vea desde Hoy sin abrir nada y sin agobiar: un icono de preentreno si la sesión es dura, uno o dos geles o guayabas si tocan, electrolitos. Arriba a la derecha de la tarjeta si hay hueco.

**Cambios.**
- **Reglas** (`domain/fueling.ts`): según duración, intensidad, calor (o bajo techo), hora de salida y las demás sesiones del día. Un rodaje suave de menos de 75 minutos no enseña nada. Tabla y fuentes en `docs/research/02-reglas-entrenamiento.md` §12.1.
- **Iconos propios** (`features/workouts/FuelIcon.tsx`): comida, gel, guayaba, electrolitos, agua y recuperación. Una tinta, 18 pt en la tarjeta. Si hay más de uno, el número al lado.
- **Hoy**: la tira va arriba a la derecha y baja una línea si no cabe. Al tocarla, una hoja con qué, cuánto, en qué minuto y un plato de ejemplo con cantidades para el peso de cada uno.
- **Sesión** (`/workout/[id]`): «Nutrición» ya no está plegada y usa los mismos iconos. En `/nutrition`, «Combustible» enseña la misma tira en cada sesión del día.
- **Dieta, alergias y gustos**: quien no puede tomar gel ve guayaba, o al revés; si ninguno, los hidratos van en la bebida. Sin poder leer la dieta salen cantidades y ningún alimento.
- La estrella de sesión clave pasa a estar junto a la hora, para que no parezca un icono más de comida.

**Decisiones y por qué.**
- Número y no iconos repetidos: tres guayabas dibujadas no caben con el deporte y la hora a 375 pt.
- El día de carrera los iconos solo recuerdan qué llevar: las cantidades son las de su plan, para no dar dos cifras distintas.
- Hecha la sesión queda solo la recuperación, dos horas.
- Los umbrales de 45, 75 y 90 minutos, cada cuánto se toma algo y los 25 °C son criterio nuestro dentro de lo que dicen las fuentes. Están marcados con [H] en la tabla.

**Aprendido.**
- El React Compiler congela un `new Date()` escrito en el render: la hora va en estado (`lib/useNow.ts`).
- Un botón dentro de otro no existe para VoiceOver: se pone al lado y encima.

**Pendiente.**
- Verlo en un iPhone, con VoiceOver y con la letra grande: aquí solo se ha visto en la web.
- Que un dietista repase las cantidades antes de anunciarlo, igual que con las recetas ([[2026-12-23-alimentacion]]).
