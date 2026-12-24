/**
 * What a button says while it works: «Guardar» → «Guardando…» (rule 8, docs/DESIGN.md §10).
 *
 * One dictionary, so every button in the app answers the same way. A label whose first word is not
 * here keeps its own text next to the spinner.
 */
const GERUND: Readonly<Record<string, string>> = {
  aceptar: 'Aceptando',
  actualizar: 'Actualizando',
  adaptar: 'Adaptando',
  ajustar: 'Ajustando',
  analizar: 'Analizando',
  añadir: 'Añadiendo',
  aplicar: 'Aplicando',
  borrar: 'Borrando',
  buscar: 'Buscando',
  cancelar: 'Cancelando',
  conectar: 'Conectando',
  crear: 'Creando',
  desconectar: 'Desconectando',
  descartar: 'Descartando',
  eliminar: 'Eliminando',
  empezar: 'Empezando',
  entrar: 'Entrando',
  enviar: 'Enviando',
  generar: 'Generando',
  guardar: 'Guardando',
  planificar: 'Planificando',
  preparar: 'Preparando',
  proponer: 'Proponiendo',
  quitar: 'Quitando',
  recibir: 'Enviando',
  reenviar: 'Reenviando',
  reorganizar: 'Reorganizando',
  revocar: 'Revocando',
  sincronizar: 'Sincronizando',
};

/** «Crear plan» → «Creando plan…». Labels already in progress («Preparando…») stay as they are. */
export function busyLabel(label: string): string {
  const [first = '', ...rest] = label.trim().split(/\s+/);
  const gerund = GERUND[first.toLowerCase()];
  if (!gerund) return label;
  return `${[gerund, ...rest].join(' ')}…`;
}
