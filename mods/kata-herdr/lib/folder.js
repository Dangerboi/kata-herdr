// Where a Kata Pane or the Worker block works: the folder and machine its props name (a link, a layout block, the
// Open Kata issue… dialog), else the focused terminal's, else a terminal's in the focused tab, else the space's.
const prefix = address => typeof address === 'string' && address.includes('/') ? address.split('/')[0] : null;

export function resolveFolder(props, focused, panes, spaces) {
  if (Object.hasOwn(props, 'folder') || Object.hasOwn(props, 'machine')) return {folder: props.folder || '', machine: props.machine ?? null};
  const space = spaces.find(s => s.id === focused?.space) || spaces.find(s => s.active);
  const terminal = panes.find(p => p.pane === focused?.pane && p.terminal) || panes.find(p => p.tab === focused?.tab && p.terminal && p.cwd);
  const source = focused?.cwd ? focused : terminal;
  return {folder: props.folder || source?.cwd || space?.folder || '',
    machine: Object.hasOwn(props, 'machine') ? props.machine : prefix(source?.terminal || source?.pane) ?? source?.machine ?? space?.machine ?? null};
}
