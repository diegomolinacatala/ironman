# Tablas de fuerza y movilidad para casa

**Autor:** David con Claude Code · 25-12-2026 · rama `feat/tablas-en-casa` desde `main` (`050cf44`).

**Petición.** Tablas de ejercicios sin material, elegibles al añadir un entreno, con su lista de ejercicios. Sirven a quien solo corre, nada, va en bici o entrena en casa.

**Qué hace.**

| Dónde | Qué |
| --- | --- |
| «+» › Fuerza o Movilidad › Plantillas | «Fuerza en casa 30'», «Fuerza sin ruido 20'» y «Movilidad en casa 15'» |
| Al abrir la sesión | Cada ejercicio con series × repeticiones o segundos y una indicación de técnica |
| «Hecho», semana, mover, borrar | Como cualquier otra sesión |
| «Mis sitios» sin gimnasio | La fuerza que pone el plan usa la tabla de casa, con los mismos minutos e intensidad |

**Decisiones y por qué.**

| Pregunta | Decisión | Motivo |
| --- | --- | --- |
| Dónde se guardan | En los `steps` del entreno, con un campo opcional nuevo: `dose` («12», «30"») | Es JSON: sin migración. `note` lleva el nombre, así que una app o un servidor sin actualizar sigue enseñándolo. |
| Dónde se eligen | En las plantillas del formulario | El mecanismo ya existía. |
| Sesión del plan sin gimnasio | Cambia título, pasos, descripción y claves; conserva el plan B | Antes pedía peso muerto y solo añadía «con gomas y peso corporal». |
| Objetivo de la sesión | RPE de la sesión, no el de un ejercicio suelto | `mainSet` salta los pasos con `dose`. |

**Servidor.** `dose` se acepta en las propuestas de Claude (antes, un campo desconocido se rechazaba) y el coach conserva los ejercicios al cambiar la duración. No cambian el prompt ni el modelo.

**Comprobaciones.** `npm run test:all` por partes y recorrido completo en la demo web: añadir, ver en la semana, abrir y marcar hecha.

**Límites conocidos.**
- Al editar se cambian las series y la nota, no las repeticiones: un editor de tablas quedó fuera.
- Al alargar una sesión ya guardada, los minutos de más van al calentamiento (regla que ya existía).
- La fuerza en lugar de nadar en un sitio sin piscina sigue siendo la genérica, con gomas y core.

**Pendiente.**
- Verlo en un iPhone.
- Diego: al fusionar, desplegar las funciones `coach`, `mcp`, `briefing`, `morning` e `ics` (usan el código compartido que cambia). Sin migración.
- Las PR 36 a 40 tocan algunos de estos archivos en otras líneas; probado, se unen sin conflictos.
- Idea, sin hacer: que el plan proponga movilidad por su cuenta; hoy solo se añade a mano.
