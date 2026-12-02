# Ritual de la mañana, Hoy nuevo, un solo coach y Juntos lado a lado

**Autor:** Claude Code, para Diego · 02-12-2026 · rama `feat/manana-hoy-coach-juntos` (sale de `main` en `38a2f14`).

**Objetivo.** Diego pidió, con el skill `ui-ux-pro-max`, que la app se sintiera de más calidad. Eran cinco cosas: arreglar el salto de pantalla y el hueco blanco arriba, convertir el check-in de la mañana en una experiencia diaria con preguntas tipo pop-up, quitar la separación entre «Mi coach» e «Imprevisto», que el informe matutino se genere sin sensación de espera con un Hoy más informativo pero tranquilo, y hacer Juntos intuitivo: tocar un amigo, ver las dos agendas lado a lado y proponerle una de sus sesiones.

## Cambios

- **Bug del salto o hueco blanco.** La causa era `Screen`: el `RefreshControl` usaba `isRefetching` como `refreshing`, y ese valor se pone a true en cada recarga en segundo plano (volver a la app, sincronización de Garmin o COROS, Salud). iOS desplazaba entonces el scroll la altura del spinner. Ahora `usePullToRefresh` (`src/ui/pullToRefresh.ts`) solo muestra el spinner cuando el atleta tira hacia abajo. Se apaga cuando la recarga termina o, si nunca llega a empezar, a los 700 ms.
- **Ritual de la mañana** (`src/app/morning.tsx`, `src/features/morning/`). Es un modal a pantalla completa que se abre solo la primera vez que se ve Hoy entre las 04:00 y las 14:00, si no hay check-in de ese día. Se muestra una vez al día (`rti.morning.lastShown.v1`). Hace una pregunta por tarjeta: la enfermedad si toca, los hábitos del diario con «Sí» o «No» y después el sueño y las piernas, estas dos opcionales. Al tocar una respuesta pasa a la siguiente. Tiene puntos de progreso y los botones «Ahora no» y «Atrás». La lógica pura está en `morningModel.ts`.
- **Revelado sin espera** (`MorningReveal.tsx`). Al guardar, el día se arma por pasos: anillo de disposición con contador, «Tu noche» (sueño, VFC frente a la media de 7 noches, pulso en reposo y Body Battery), la sesión de hoy y «Tu informe de hoy». El informe se pide en ese momento. Mientras se genera, la tarjeta va diciendo qué está leyendo («Leyendo tu Garmin…») sobre un shimmer y cambia al titular cuando llega. Incluye «Escuchar el informe». Respeta el movimiento reducido.
- **Hoy.** Desaparecen las píldoras de acciones rápidas (`QuickActions`) y el pliegue «Informe». Arriba está ahora «Tu mañana» (`MorningCard`): antes del check-in invita a empezar; después muestra el anillo, el titular del informe y hasta tres datos de la noche. Debajo va la sesión con la barra del coach, luego avisos y sugerencias, «Tu semana» (`WeekGlanceCard`: 7 columnas por deporte, hecho o previsto, y progreso) y los pliegues Mañana, Comidas y Juntos hoy.
- **Un solo coach.** La barra «Habla con tu coach» lleva el subtítulo «Cómo estás, un imprevisto, un cambio…» y el saludo del chat lo deja claro. En Plan, «Imprevisto» pasa a ser «Contárselo al coach» y abre `/talk`. `/event/edit` sigue existiendo para editar imprevistos desde el calendario.
- **Juntos.** La lista «Tus amigos» va después de las invitaciones pendientes y antes de la próxima quedada (slot `afterInvites` de `JointSessionsSection`). Tocar un amigo abre `/friends/[id]`, que ahora tiene:
  - una tira de 7 días (`DayStrip`) con dos filas de puntos, tú arriba, y una barra los días en que hay hueco común;
  - el día elegido en dos columnas sobre el mismo eje horario (`DualDayTimeline`), con bloques por color de deporte, ocupado rayado, franjas discontinuas «Libres los dos» y la línea de ahora;
  - al tocar una sesión futura del amigo, la hoja «¿Lo hacéis juntos?» (`ProposeSheet`), que resume la sesión, avisa si choca con algo tuyo, explica que le llega un aviso y la envía en un toque con `useProposeJointSession`. También permite «Cambiar detalles». Tocar una sesión tuya invita al amigo a ella, enlazada con `fromWorkoutId`.
  La lógica pura está en `dualDayModel.ts`.
- Se borran los componentes que quedaron huérfanos: `TogetherPanel`, `CompactWeekCompare`, `CompareDayCard`, `CompareLegend`, `CommonSlotsList`, `LaneMini`, `LaneTrack`, `WeekVolumeCompare`, `FriendSelector` y `QuickActions`.
- `docs/DESIGN.md` documenta todo en §4b, §4d (nuevo) y §6.

## Comprobaciones

- `npm run test:all` en verde: typecheck, 240 suites y 2788 tests de jest, más las pruebas de base de datos y de funciones. Después de los últimos retoques visuales se volvieron a pasar el typecheck y jest.
- Tests nuevos: `morningModel.test.ts`, `MorningFlow.test.tsx`, `weekGlance.test.ts`, `dualDayModel.test.ts` y `pullToRefresh.test.tsx`. También se amplía `screens.test.tsx` de Juntos con el flujo completo de tocar la sesión de Álex, ver el choque y enviar la propuesta.
- Probado en web con el modo demo a 375 pt, en oscuro y en claro: el ritual completo, Hoy antes y después del check-in, Juntos y «Con Álex» con la propuesta enviada. En esa prueba se corrigieron cuatro cosas:
  - la barra del coach salía aplastada (`flex: 0` en web);
  - un botón quedaba dentro de otro en «Tu mañana»;
  - la tira de días se salía de la pantalla;
  - había dos botones primarios seguidos por la tarde.
- La barra del coach con Liquid Glass (`NativeCoachAccessory`) sigue sin montarse desde el n.º 3. La entrada al coach es la tarjeta de Hoy.

## Pendiente

- Probarlo en iPhone por TestFlight. Hay que comprobar:
  - que ya no hay salto al volver a la app ni con la sincronización del reloj;
  - que el ritual se abre solo por la mañana una vez y no se repite al cambiar de pestaña;
  - las animaciones de entrada de las tarjetas;
  - la legibilidad de las columnas de «Con Álex» con texto dinámico grande.
- Ideas: abrir el día de la tira con desplazamiento hasta la hora actual; contrapropuesta con dos horarios desde la hoja (ver [[Ideas de experiencia]]); y que el ritual pregunte por la noche solo cuando no hay reloj.
