# Hevy: plan de la integración (Hevy Labs)

**Estado: EN PAUSA, sin código.** Diego, 29 de diciembre de 2026: no se empieza hasta que Apple acepte la app, porque hasta entonces
no se pueden sacar compilaciones nuevas. Diego avisa cuando ocurra. Cierre del concurso: 17 de enero de 2027, 08:59 (hora española).
Límite interno para entregar: **14 de enero**. Categoría: **Niche solution**.

## 1. La idea

> Tu fuerza en Hevy, encajada con lo que nadas, ruedas y corres.

1. RoadTo decide qué fuerza toca y qué día, según la fase, la carrera y las sesiones clave.
2. El atleta pulsa **Enviar a Hevy** y le aparece la rutina, con series, repeticiones, descansos y pesos.
3. Entrena en Hevy, como siempre.
4. Al guardar, RoadTo marca la sesión como hecha, calcula los pesos de la próxima y, si la pierna ha quedado cargada
   antes de una sesión clave, **propone** un cambio. El atleta decide.

Lo que no es: una copia del historial de Hevy. Los términos avisan de que eso rara vez se aprueba.

## 2. En qué se apoya

| Pieza | Dónde está | Para qué |
| --- | --- | --- |
| Ejercicios, tablas y progresión de pesos | PR 44 de David (`src/domain/gym`, `exercise_logs`), **sin fusionar** | Es lo que se envía a Hevy y donde se guarda lo hecho |
| OAuth, tokens cifrados y vuelta a la app | COROS (`supabase/functions/_shared/coros`) | El mismo patrón para `hevy` |
| Propuestas que el atleta acepta | Motor de reglas y `propose_plan_changes` | Mover o suavizar tras una pierna dura |

Sin la PR 44, la fuerza del plan es solo texto («Sentadilla, peso muerto rumano…: 3–4×4–6») y no se puede convertir en rutina.
**La PR 44 es requisito.**

## 3. Alcance

**Entra en la entrega**
- Conectar y desconectar Hevy en Tú › Conexiones.
- Enviar a Hevy la sesión de fuerza del plan.
- Recibir lo hecho: sesión completada y pesos de la próxima vez.
- Tener en cuenta la pierna que el atleta hace en Hevy por su cuenta.

**No entra**
- Publicar entrenos de Hevy en Juntos o contarlos en la liga.
- Enseñar series y pesos de Hevy a la IA del coach o a Claude.
- Importar el historial completo, escribir entrenos en Hevy, medidas corporales y traducir la app al inglés.

## 4. Cómo funciona

### Conectar
- Función nueva `hevy` (`verify_jwt = false`, el JWT se comprueba en el código): `start`, `GET /callback`, `send`, `sync`,
  `disconnect` y `POST /webhook`.
- Permisos: `read-workout`, `modify-routine`, `read-exercise`.
- Secretos en Supabase: `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET`, `HEVY_TOKEN_SECRET`.
- El token dura 1 hora y **cada refresh token sirve una sola vez**: hay que renovar con un bloqueo por usuario. Si el aviso de
  Hevy y la app renuevan a la vez, se pierde la conexión.

### Enviar la rutina
- **Una sola rutina, «RoadTo · Próxima fuerza», que se reescribe.** Las cuentas gratuitas de Hevy admiten 4 rutinas y la API no
  permite borrarlas: crear una por sesión bloquearía al atleta en dos semanas.
- Si no le queda sitio (403), se le dice que libere una. Si la borró (404), se crea otra.
- Solo se envía cuando él pulsa.
- Tabla fija `exerciseId` → ejercicio de Hevy. Lo que no tenga equivalente se cambia por una alternativa de la tabla. No se crean
  ejercicios propios: la cuenta gratuita admite 7.
- Calentamiento y vuelta a la calma van en las notas de la rutina.
- La primera vez, el peso sale de su historial de ese ejercicio en Hevy, en vez de empezar de cero.

### Recibir lo hecho
- Aviso `workout.created`, con la firma comprobada sobre el cuerpo sin tocar. Hay que responder 200 en menos de 5 segundos. Puede
  llegar repetido: se identifica por `workoutId`.
- Hevy solo avisa de entrenos nuevos. Las ediciones y los borrados se leen de `/v1/workouts/events` al abrir la app.
- **Si viene de nuestra rutina** (`routine_id`): completa la sesión del plan y guarda las series en `exercise_logs`, con una
  columna nueva `source = 'hevy'`.
- **Si es otro entreno suyo:** no se copia. Se guarda solo fecha, minutos y series de pierna.
- RPE de Hevy: hasta 6 «fácil», 7–8 «bien», 9–10 «duro».

### Ajustar la semana
Regla fija, sin IA: pierna dura en Hevy y una sesión clave de carrera o bici al día siguiente → propuesta de moverla o suavizarla,
con el motivo a la vista. Nunca se aplica sola.

## 5. Condiciones de Hevy que obligan a cambiar código

| Condición | Qué hacemos |
| --- | --- |
| No publicar por defecto lo importado | Hoy **cualquier** sesión completada sale sola en Juntos (disparador `workouts_feed`). Las de Hevy tienen que quedar fuera |
| Puntuaciones en rankings, solo con aprobación | Fuera de la liga y de la nota que ven los amigos: ni suman ni penalizan |
| Lo demás que ven los amigos | Revisar comparación de semanas, detalle de actividad y «entrenasteis juntos» |
| Decir qué IA recibe datos y cuánto los guarda | Series y pesos no salen. El coach (Cloudflare) y el Claude del atleta solo ven «hecha» y los minutos. Se explica al conectar y en `docs/PRIVACY.md` |
| Borrar al desconectar | Se borran tokens, series, resúmenes y datos de Hevy en las sesiones. Antes se pregunta si quiere conservarlas como hechas por él. Igual si revoca desde Hevy |
| Sin aparentar ser socios | Nada del logo de Hevy en el nuestro. «Funciona con Hevy», nunca «oficial» |

**Duplicados.** El mismo entreno puede llegar por Hevy, por el reloj y por Apple Salud. Con Hevy conectado, el importador de Salud
debe saltarse lo que venga de Hevy: si no, entraría dos veces y saldría en el feed por la otra puerta.

## 6. Fases

Las fechas suponían empezar el 30 de diciembre. **Con la pausa, se recalculan el día que Apple acepte**; el cierre del 17 de enero no se mueve.
Crear la app en el portal de Hevy no depende de Apple y se puede hacer ya.

| Fase | Qué | Hecha cuando | Fecha |
| --- | --- | --- | --- |
| 0. Base | App creada en el portal, decisiones del §8 y rama `feat/hevy` | Tenemos `client_id` y rama base | 30 dic |
| 1. Conectar | Función `hevy`, migración, tarjeta en Conexiones, borrado | Una cuenta real conecta y desconecta | 2 ene |
| 2. Enviar | Tabla de ejercicios y rutina | La rutina se ve en Hevy con sus pesos | 5 ene |
| 3. Recibir | Webhook, completar, pesos, privacidad y duplicados | Entreno real guardado en Hevy → sesión hecha, y un amigo no lo ve | 8 ene |
| 4. Ajustar | Resumen de pierna y propuesta | Pierna dura la víspera de unas series → propuesta | 10 ene |
| 5. Entregar | Enlace, prueba desde cero, capturas y formulario en inglés | Alguien de fuera lo usa en menos de 3 minutos sin ayuda | 14 ene |

La revisión de Hevy se pide **al acabar la fase 3**, sin esperar al final: no publican cuánto tarda.
Si vamos tarde se recorta la fase 4 en su versión automática (se enseña el aviso, sin propuesta), nunca la privacidad.

**Pruebas.** Primero las pruebas: OAuth, firma, avisos repetidos, renovación simultánea, conversión de ejercicios y pesos. En PGlite:
que un amigo no vea nada de Hevy en feed, liga ni comparación, y que desconectar lo borra todo. `npm run test:all`, revisión de
seguridad de la función y recorrido real con dos cuentas de Hevy, una de ellas gratuita.

## 7. Riesgos

| Riesgo | Plan |
| --- | --- |
| **El jurado no puede instalar RoadTo.** La 1.0.0 (45) constaba en App Review el 23-12, y solo hay iPhone | Entregar **también la versión web**. Hoy solo se ha probado en modo demo: falta comprobarla con cuentas reales y publicarla |
| **Apple tarda y no queda tiempo** antes del 17 de enero | Decidir entonces: alcance mínimo (fases 1 a 3) con versión web, o dejar el concurso y hacer la integración sin prisa |
| Fusionar la PR 44 arrastra la 40 y 14 migraciones o más | Decidirlo ya. Alternativa: un segundo proyecto de Supabase solo para el concurso, sin tocar producción |
| La app está solo en español | Guía y capturas en inglés. Preguntar en Discord si es un problema |
| Alta larga para un jurado | Camino corto hasta la primera rutina |
| Los ids de ejercicios de Hevy cambian entre cuentas, o las mancuernas se apuntan de otra forma | Comprobarlo con dos cuentas al empezar la fase 2 |
| La conexión deja de ir sin Pro tras el concurso | Preguntarlo en Discord |

## 8. Decisiones pendientes

1. **Rama base.** Recomendado: `prueba/david-con-pastel`, que ya une la PR 44 con Pastel. Está solo en el ordenador de Diego: hay que
   subirla y pasar las pruebas. Alternativa: `feat/entrenador-personal`, sin Pastel.
2. **Servidor del concurso.** Recomendado: producción si las PR 40 y 44 están fusionadas y desplegadas el **5 de enero**. Si no, el
   segundo proyecto de Supabase (habrá que añadir su dirección en el portal, que admite 5).
3. **Quién representa al equipo** y cómo se reparte un premio.

## 9. Quién hace qué

- **Diego:** app en el portal, secretos en Supabase, decisiones, despliegue y envío del formulario.
- **David:** visto bueno a usar su módulo de fuerza y revisar la tabla de ejercicios.
- **Todos:** probar con cuentas reales de Hevy (máximo 10 antes de la aprobación).
- **Asistente:** código, pruebas, textos del formulario y guía en inglés.

El repositorio ya es público, así que el requisito del repo está cumplido.

## 10. Fuentes

[Bases](https://www.hevyapp.com/labs/rules/) · [Términos de la API](https://developers.hevy.com/terms) ·
[Autenticación y avisos](https://developers.hevy.com/authentication) · [Límites](https://developers.hevy.com/rate-limits) ·
[Referencia](https://developers.hevy.com/docs). Leídas el 28 y el 29 de diciembre de 2026.
