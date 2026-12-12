// Where a Kata Pane or the Worker block works: the folder and machine its props name (a link, Open Kata, the Open Kata issue…
// dialog, the Worker popup), else the focused terminal's, else a terminal's in the focused tab, else the space's.
const prefix = address => typeof address === 'string' && address.includes('/') ? address.split('/')[0] : null;
const tail = id => typeof id === 'string' ? id.slice(id.lastIndexOf('/') + 1) : '';

/**
 * The space id names, as this Herdr client lists it. Another client of the same core names a space with its own machine
 * prefix (`ubuntu-coder/sp1` there is `sp1` on ubuntu-coder itself), so the id after the prefix is compared too. Should two
 * cores hold a space of the same id, only an id that names its machine says which: otherwise there is no answer (null).
 */
export function spaceOf(spaces, id) {
  if (!id) return null;
  const same = spaces.filter(s => s.id === id || tail(s.id) === tail(id));
  if (same.length === 1) return same[0];
  return id.includes('/') ? same.find(s => s.id === id) ?? null : null;
}

/**
 * Props keep the names of the client that opened the pane. A machine this client lists is the one it names (a terminal on
 * that machine can sit in a space of another). Otherwise, null or a name this client doesn't know (this computer, as
 * another client of its core names it), the pane's space, as this client names it, says where it is; without one, this
 * computer.
 */
export function resolveFolder(props, focused, panes, spaces, machines = null) {
  if (Object.hasOwn(props, 'folder') || Object.hasOwn(props, 'machine') || Object.hasOwn(props, 'space')) {
    const space = spaceOf(spaces, props.space);
    const named = props.machine ?? null;
    const known = named && (!machines || machines.some(m => m.name === named));
    return {folder: props.folder || space?.folder || '', machine: known ? named : space?.machine ?? null};
  }
  const space = spaces.find(s => s.id === focused?.space) || spaces.find(s => s.active);
  const terminal = panes.find(p => p.pane === focused?.pane && p.terminal) || panes.find(p => p.tab === focused?.tab && p.terminal && p.cwd);
  const source = focused?.cwd ? focused : terminal;
  return {folder: source?.cwd || space?.folder || '',
    machine: prefix(source?.terminal || source?.pane) ?? source?.machine ?? space?.machine ?? null};
}
