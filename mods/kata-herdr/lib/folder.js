const prefix = address => typeof address === 'string' && address.includes('/') ? address.split('/')[0] : null;

export function resolveFolder(props, focused, panes, spaces) {
  const space = spaces.find(s => s.id === focused?.space) || spaces.find(s => s.active);
  const terminal = panes.find(p => p.pane === focused?.pane && p.terminal) || panes.find(p => p.tab === focused?.tab && p.terminal && p.cwd);
  const source = focused?.cwd ? focused : terminal;
  return {folder: props.folder || source?.cwd || space?.folder || '',
    machine: Object.hasOwn(props, 'machine') ? props.machine : prefix(source?.terminal || source?.pane) ?? space?.machine ?? null};
}
