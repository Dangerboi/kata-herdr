// A link is data, never a command. Qualified short IDs follow Kata's
// internal/shortid rules; project names may contain printable Unicode.
export const KATA_LINK = /^(?:https:\/\/kata\.invalid\/|kata:\/\/)/;
export const SHORT_ID = /^[0-9a-hjkmnp-tv-z]{4,26}$/;
export function parseLink(link) {
  if (link?.kind !== 'url' || typeof link.url !== 'string') return null;
  if (!KATA_LINK.test(link.url)) return null;
  const match = /^([^/?#]+)\/([^/?#]+)$/.exec(link.url.replace(KATA_LINK, ''));
  if (!match) return null;
  let project, id;
  try {
    project = decodeURIComponent(match[1]);
    id = decodeURIComponent(match[2]);
  } catch { return null; }
  // Go's unicode.IsPrint excludes controls, format characters and separators
  // other than ASCII space. Encoded separators stay inside the project name.
  if (!project.trim() || /[\p{C}\p{Zl}\p{Zp}\p{Zs}]/u.test(project.replaceAll(' ', '')) ||
      !SHORT_ID.test(id)) return null;
  return `${project}#${id}`;
}

export function routeLink(click, api) {
  const ref = parseLink(click?.link);
  const source = click?.source;
  const recognized = click?.link?.kind === 'url' && KATA_LINK.test(click.link.url || '');
  if (!recognized) return 'pass';
  if (!ref) { api.notify({title: 'Invalid Kata link', level: 'error'}); return 'handled'; }
  if (!source?.tab) { api.notify({title: 'Split a pane in this tab, then click again.', level: 'error'}); return 'handled'; }
  const all = api.panes();
  // Layout terminals have no model pane; their tab is the window context.
  // Explicitly target a model pane in that tab, never global focus.
  const anchor = source.pane
    ? all.find(p => p.pane === source.pane && p.tab === source.tab)
    : source.terminal && all.find(p => p.tab === source.tab);
  if (!anchor) { api.notify({title: 'Split a pane in this tab, then click again.', level: 'error'}); return 'handled'; }
  const folder = source.cwd || ''; 
  // Herdr 0.1.18 does not expose a reliable address for an existing copy.
  api.run('pane.split', {pane: anchor.pane, direction: 'right', mod: 'kata-herdr',
    props: {...(folder ? {folder} : {}), machine: source.machine ?? null, space: source.space, issue: ref}});
  return 'handled';
}
