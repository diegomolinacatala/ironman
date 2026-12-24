/**
 * Takes back one instant action without touching what came after it.
 *
 * Restoring the whole old list would also undo other actions made meanwhile, so only what this
 * edit wrote is put back, field by field, and only where nobody has written since. Pure.
 */

type Row = Readonly<Record<string, unknown>>;

function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Friends have no id of their own: the friendship is the row. */
function rowKey(row: Row): unknown {
  return row.id ?? row.friendshipId;
}

function undoRow(before: Row, after: Row, current: Row): Row {
  const touched = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((key) => before[key] !== after[key]);
  const mine = touched.filter((key) => current[key] === after[key]);
  return mine.length === 0 ? current : { ...current, ...Object.fromEntries(mine.map((key) => [key, before[key]])) };
}

function undoList(before: readonly Row[], after: readonly Row[], current: readonly Row[]): readonly Row[] {
  const byKey = (list: readonly Row[]) => new Map(list.map((row) => [rowKey(row), row]));
  const [old, written, now] = [byKey(before), byKey(after), byKey(current)];
  const kept = current
    // What the edit added and the server never stored.
    .filter((row) => old.has(rowKey(row)) || !written.has(rowKey(row)))
    .map((row) => {
      const [was, wrote] = [old.get(rowKey(row)), written.get(rowKey(row))];
      return was && wrote && was !== wrote ? undoRow(was, wrote, row) : row;
    });
  // What the edit removed goes back to its place.
  return before.reduce<readonly Row[]>((list, row, index) => {
    if (written.has(rowKey(row)) || now.has(rowKey(row))) return list;
    return [...list.slice(0, index), row, ...list.slice(index)];
  }, kept);
}

/** `current` without the change that turned `before` into `after`. */
export function undoEdit(before: unknown, after: unknown, current: unknown): unknown {
  if (current === after) return before;
  if (Array.isArray(before) && Array.isArray(after) && Array.isArray(current)) return undoList(before, after, current);
  if (isRow(before) && isRow(after) && isRow(current)) return undoRow(before, after, current);
  return current;
}
