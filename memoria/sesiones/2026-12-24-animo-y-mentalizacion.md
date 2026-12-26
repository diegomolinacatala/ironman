# Ánimo del coach, mentalización antes de la carrera y muñeco en su esquina

**Autor.** David con Claude Code. **Rama.** `feat/animo-y-mentalizacion`, desde `feat/mejoras-coach-tiempo-carreras` (PR 37, aún sin fusionar).

**Objetivo.** Que el coach anime de vez en cuando, que prepare la cabeza antes de una carrera importante y que el muñeco no tape la barra.

**Cambios.**
- El muñeco descansa abajo a la derecha, por encima de la barra. Se puede mover a cualquier sitio menos encima de ella. Todos empiezan una vez desde la esquina nueva.
- En Hoy dice una frase corta en un globo que se cierra con un toque: sesión dura, sesión bien hecha, víspera, día de carrera y dos días sueltos por semana.
- Mentalización de cinco minutos (`/mindset`), con los datos reales de las últimas 16 semanas. Se abre sola la víspera y el día de la carrera hasta terminarla. Aviso a las 20:00 de la víspera. También desde Carreras.
- La frase elegida al final es la que dice el muñeco el día de la carrera.

**Por qué así.** Detalle en `docs/ARCHITECTURE.md` §45. Reglas y no IA: sale al instante, sin conexión y sin gastar la cuota compartida. No anima a apretar con lesión, enfermedad o semáforo en rojo. El paso del muro separa cansancio de síntomas de alarma.

**Comprobaciones.** Tipos, jest, base de datos y funciones en verde. ABI de los módulos de Expo correcta con `expo-keep-awake`, que ya venía con `expo`.

**Pendiente.**
- David vio la previsualización y pidió la PR. Fusionar antes la PR 37.
- Probar en iPhone: globo con Dynamic Type y VoiceOver, vibración al acabar cada paso, pantalla encendida durante los cinco minutos y el aviso de la víspera.
- Sin migraciones ni funciones que desplegar.
