# 2026-12-22 · El dato clave sobre los bloques del entreno

- **Autor:** David, con Claude Code.
- **Rama de partida:** `main` (18de5f5). Rama `feat/dato-clave-bloques`.
- **Objetivo:** ver de un golpe a qué ritmo va la parte importante de la sesión, sin llenar la gráfica de números.
- **Cambio:** `keyTarget` (`src/features/workouts/targets.ts`) elige como mucho una cifra, la del bloque principal que ya calcula `mainSet`; `StepGraph` la pinta en pequeño encima de ese bloque o serie. Sale en Hoy, en el detalle del entreno y tras el check-in, y VoiceOver la lee.

| Sesión | Qué se ve |
| --- | --- |
| Carrera en Z3, Z4, Z5 o ritmo de carrera | ritmo, «5:07 /km» |
| Bici en esas zonas | vatios, «195 W» |
| Natación en esas zonas | «1:41 /100 m» |
| Z1-Z2, cuestas (van por esfuerzo), fuerza, o sin umbral en el perfil | nada |

- **Decisión:** se muestra el centro del rango (una cifra se lee antes que «4:27–4:44»); el rango completo sigue en el detalle. Un objetivo explícito solo de esfuerzo o pulso no enseña ritmo.
- **Comprobaciones:** tipado, Jest, base de datos y funciones en verde; pruebas nuevas en `targets.test.ts` y `SessionPieces.test.tsx`; vista en la demo web a 375 px.
- **Pendiente:** verlo en iPhone, también con Dynamic Type grande.
