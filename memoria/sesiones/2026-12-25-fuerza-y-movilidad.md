# Fuerza y movilidad con el coach

**Autor:** David con Claude Code · 25-12-2026 · rama `feat/entrenador-personal`, desde `feat/super-mejora` (PR 40) con `feat/tablas-en-casa` (PR 41) dentro. PR 44.

**Petición.** Muchos ejercicios animados y explicados; tablas según objetivo, material y sitio; entrenar con otra persona; lista o «coach personal» que explica, anima y cuenta; cuerpo con los músculos trabajados; pesos fáciles de apuntar y con recomendación; movilidad relajante con meditación. Con el mínimo gasto de IA y revisado por un consejo hasta que todos lo aprobaran.

**Qué hace.** Contrato: [`docs/GYM.md`](../../docs/GYM.md). Resumen técnico: `docs/ARCHITECTURE.md` §47.

| Parte | Qué |
| --- | --- |
| Ejercicios | 202, dibujados en bucle por el coach de cada uno, con «i»: pasos, fallos y músculos |
| Tablas | Por objetivo, nivel, sitio, material y minutos; se cambia un ejercicio por otro parecido |
| Sesión | Coach en pantalla, solo escuchar o lista; cuenta atrás, descanso, «hecha» con un toque o la voz |
| Pesos | Se apuntan en el descanso; la próxima vez propone el mismo, más o menos, y dice por qué |
| Con alguien | Un móvil para varios, o un móvil cada uno conectados; lo común a la vez y lo distinto en paralelo |
| Prevención | Objetivo «Prevenir lesiones» para nadar, bici y correr: 17 ejercicios nuevos y 33 que ya había; cada tabla cubre los tres deportes, la «i» dice qué cuida cada uno y la biblioteca los filtra |
| Relajante | Agua, lluvia o música, voz más lenta y baja, y meditación de 3 o 5 minutos si se quiere |
| Cuerpo | Hombre o mujer, con los músculos de la sesión y de los últimos 7 días |

**Decisiones y por qué** (las grandes están en [[Decisiones]]).

| Decisión | Motivo |
| --- | --- |
| Dibujos por código y voz del móvil, sin IA | Ocupan casi nada, no cuestan y salen con el coach de cada uno |
| Una sesión a solas es una conjunta de uno | Un solo motor que probar |
| Salud primero: con fiebre, dolor en el pecho o lesión fuerte no hay tabla; a la vuelta, tabla suave | Nunca se empuja a quien está mal |
| «Hecha» por voz solo si el móvil reconoce sin enviar el audio | Privacidad |
| Las lesiones nunca viajan a los amigos | Privacidad |

**Consejo de revisores.** Ocho, cada uno con su mirada (motor, entrenador, sincronización, base de datos y privacidad, iPhone y sonido, código, diseño y textos, y uno en el papel de quien lo pidió). En la primera vuelta encontraron fallos serios, sobre todo al guardar sin red entre varios móviles y al volver de una enfermedad; están arreglados con su prueba.

**Comprobaciones.** Sobre el código final: 5.343 pruebas de la app, 316 de base de datos, 879 de funciones y 38 del worker; tipos y lint limpios. Recorridos en la demo web (vertical, horizontal, claro y oscuro) por los revisores. Los ocho votaron «aprobado». Al añadir la prevención, otros dos (entrenador y código) pidieron cambios, ya hechos.

**Sin comprobar.** iPhone real (micrófono, voz, giro, llamadas, VoiceOver, letra grande), dos móviles de verdad y Supabase real.

**Límites conocidos.**
- Quien entra en la sesión de otro recibe las versiones de ejercicio de su nivel, no las que se ha ganado.
- Sin mancuernas, la sentadilla y la zancada no tienen versión más difícil para un principiante; en mantenerse en forma y resistencia no cambian.
- En tablas cortas, un ejercicio que ya resulta fácil puede repetirse si su versión más difícil no cabe en los minutos.
- Si iOS cierra la app en modo lista, se pierde el tiempo desde la última serie marcada.
- 165 ejercicios se dibujan entre dos posturas clave.

**Pendiente.**
- Fusionar la PR 44 después de la 40 y la 41. `main` no está unido aquí: los conflictos de COROS los resuelve la PR 43.
- Diego, al fusionar y en este orden: migraciones `20261227000100_gym.sql` y `20261227000110_gym_platform.sql`, funciones y app.
- Probarlo en un iPhone y con dos móviles antes de publicarlo.
