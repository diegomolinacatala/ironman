# Una sola propuesta pendiente

**Autor:** Nico con Claude Code · 20-12-2026 · rama `feat/una-sola-propuesta` desde `main` (`1ff8230`).

**Problema.** Las propuestas se acumulaban. Cada vez que Claude, el coach o la app proponían cambios, las anteriores seguían pendientes (solo se descartaban las de reglas de una ventana solapada). Aceptar una vieja después de una nueva mezclaba dos planes. Petición de Nico: que la nueva sustituya a las anteriores y que solo se pueda aceptar la última.

**Cambios.**
- Migración `20261220000100_one_pending_proposal.sql`:
  - `private.on_plan_proposal_insert`: una propuesta nueva pendiente descarta todas las demás pendientes del atleta, de cualquier origen y semana. Una guardada ya aplicada (`apply_now` de Claude) no toca la pendiente.
  - `public.apply_plan_changes` rechaza aplicar una propuesta descartada, con el mensaje «Esta propuesta ya no está vigente: hay una más reciente», por ejemplo desde una notificación vieja.
  - Limpieza única: de cada atleta solo queda pendiente su propuesta más reciente.
- App:
  - El aviso del tiempo (`mayPropose`) ya no crea su propuesta si hay una de Claude o del coach esperando: es automática y no debe sustituir un plan del entrenador.
  - Una propuesta descartada se muestra como «Descartada o sustituida por una propuesta más reciente: solo cuenta la última».
  - La demo replica la regla.
- Conector de Claude (instrucciones y `propose_plan_changes`): solo hay una pendiente a la vez, así que todos los cambios van en una sola propuesta y, para corregir una, se reenvía completa.

**Comprobaciones.** Pruebas de base de datos (una sola pendiente y rechazo al aplicar una sustituida), del aviso del tiempo y de la demo. `npm run test:all`.

**Pendiente.** Diego despliega: `supabase db push` (la migración) y `supabase functions deploy mcp coach` (instrucciones nuevas para Claude). Sin la migración, la app funciona igual que antes.
