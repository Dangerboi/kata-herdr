// Where a Kata Pane or the Worker block works: the folder and machine its props name (a link, the Open Kata issue… dialog, the
// Worker popup), else the focused terminal's, else a terminal's in the focused tab, else the space's.
const prefix = address => typeof address === 'string' && address.includes('/') ? address.split('/')[0] : null;
const tail = id => typeof id === 'string' ? id.slice(id.lastIndexOf('/') + 1) : '';

/**
 * The space id names, as this Herdr client lists it. Another client of the same core names a space with its own machine
 * prefix (`ubuntu-coder/sp1` there is `sp1` on ubuntu-coder itself), so the id after the prefix is compared too.
 */
export function spaceOf(spaces, id) {
  if (!id) return null;
  return spaces.find(s => s.id === id) || spaces.find(s => tail(s.id) === tail(id)) || null;
}

/**
 * Props keep the names of the client that opened the pane, so its space, as this client names it, says which machine it is
 * on. Without a space, a machine this client doesn't list is this computer as another client named it.
 */
export function resolveFolder(props, focused, panes, spaces, machines = null) {
  if (Object.hasOwn(props, 'folder') || Object.hasOwn(props, 'machine') || Object.hasOwn(props, 'space')) {
    const space = spaceOf(spaces, props.space);
    const named = props.machine ?? null;
    const machine = space ? space.machine ?? null
      : named && machines && !machines.some(m => m.name === named) ? null : named;
    return {folder: props.folder || space?.folder || '', machine};
  }
  const space = spaces.find(s => s.id === focused?.space) || spaces.find(s => s.active);
  const terminal = panes.find(p => p.pane === focused?.pane && p.terminal) || panes.find(p => p.tab === focused?.tab && p.terminal && p.cwd);
  const source = focused?.cwd ? focused : terminal;
  return {folder: source?.cwd || space?.folder || '',
    machine: prefix(source?.terminal || source?.pane) ?? source?.machine ?? space?.machine ?? null};
}
