const prefix = address => typeof address === 'string' && address.includes('/') ? address.split('/')[0] : null;

export function resolveFolder(props, focused, panes, spaces) {
  if (Object.hasOwn(props, 'folder') || Object.hasOwn(props, 'machine')) return {folder: props.folder || '', machine: props.machine ?? null};
  const space = spaces.find(s => s.id === focused?.space) || spaces.find(s => s.active);
  const terminal = panes.find(p => p.pane === focused?.pane && p.terminal) || panes.find(p => p.tab === focused?.tab && p.terminal && p.cwd);
  const source = focused?.cwd ? focused : terminal;
  return {folder: props.folder || source?.cwd || space?.folder || '',
    machine: Object.hasOwn(props, 'machine') ? props.machine : prefix(source?.terminal || source?.pane) ?? source?.machine ?? space?.machine ?? null};
}

export function canRecover(props, focused, panes) {
  return !Object.hasOwn(props, 'folder') && !Object.hasOwn(props, 'machine') && !focused?.cwd && !panes.some(p => p.terminal && p.cwd && (p.pane === focused?.pane || (focused?.tab && p.tab === focused.tab)));
}

export function recoveredFolder(props, focus, allPanes, allSpaces) {
  if (!focus?.pane || !focus?.tab) return null;
  const sibling = allPanes.find(p => p.tab === focus.tab && p.terminal && p.cwd);
  return sibling ? resolveFolder(props, {...focus, cwd: null}, [sibling], allSpaces) : null;
}
