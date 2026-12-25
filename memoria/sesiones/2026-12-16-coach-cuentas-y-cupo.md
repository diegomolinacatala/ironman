# Coach: las cuentas de la semana y el cupo de IA agotado

**Autor:** Claude Code, para Diego · 16-12-2026 · rama `fix/coach-cuanto-llevo` (sale de `main` en `8a11bbf`).

**Objetivo.** Pasar el banco completo del coach v6, que Diego decidió dejar para después de publicar, y corregir lo que fallara.

## Qué pasó

- El banco debía lanzarse a la 01:04, al renovarse el cupo. El ordenador se suspendió a las 22:46, así que arrancó al despertarlo, a las 08:14.
- No midió nada: Cloudflare respondió 4006 (cupo agotado) a todo. **El coach, el informe con IA y la voz natural estaban sin cupo para todos.**
- El 15-12 se gastaron unas 10.700 neuronas, casi todas en pruebas del banco (unas 6.900 por la tarde y unas 2.000 de noche). Es la primera vez que se pasa de 10.000 desde que hay registro (17-11).
- La documentación de Cloudflare dice que el cupo se renueva a las 00:00 UTC. A las 07:18 UTC seguía agotado, sin ningún gasto registrado ese día. Causa sin confirmar.

## Cambios

- **«¿Cuánto llevo entrenado esta semana?»** respondía a veces 2 h 30 en vez de 40 minutos, porque la ficha decía «tope de carrera 3 h 01 · ya hay 2 h 30». El texto dice ahora que son minutos hechos y planificados, y las dos sumas las hace el código (`coach/week-figures.ts`). Si el modelo no las dice, la respuesta la escribe el código.
- **El banco no puede volver a dejar la app sin cupo.** Se niega a pasar de 4.000 neuronas en 24 horas y se para en cuanto ve el cupo agotado.
- Esa frase pasa al banco normal y entra una reservada nueva (`reunion-viernes-ocho`). Son 55 situaciones.

## Pendiente

- **Banco completo con el modelo real.** Sigue sin pasarse entero. En cuanto vuelva el cupo, por partes y dentro del límite.
- **La voz gasta más que el chat.** La voz natural cuesta 2.727 neuronas por cada 1.000 caracteres: 1.089 caracteres son unas 2.970 neuronas, lo mismo que 35 preguntas al coach. Con su tope de 2.500 caracteres al día puede llevarse unas 6.800 de las 10.000. Hay que decidir cómo se reparte.
- **La voz de reserva está retirada.** Cloudflare retiró `@cf/myshell-ai/melotts` el 20-11-2026 (error 5028). Cuando se acaba la voz natural, la app usa la del iPhone.
