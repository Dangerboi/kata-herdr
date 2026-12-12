// A link is data, never a command. Qualified short IDs follow Kata's
// internal/shortid rules; project names may contain printable Unicode.
import { unservable } from './serve.js';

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

/**
 * The model pane to split beside for a terminal: the terminal's own pane, or for a layout terminal block (no model pane)
 * a model pane in its tab, never the global focus. null when the tab has none.
 */
export function anchorPane(source, panes) {
  if (!source?.tab) return null;
  return (source.pane
    ? panes.find(p => p.pane === source.pane && p.tab === source.tab)
    : source.terminal && panes.find(p => p.tab === source.tab)) || null;
}

/**
 * pane.split's arguments for a Kata pane beside anchor (the focused pane when null), in location's folder and space, with
 * more props (issue: project#id, view). The location goes into the pane's props, so the pane keeps it when Herdr restores it.
 */
export function kataSplit(anchor, {folder, machine, space}, more) {
  return {...(anchor ? {pane: anchor.pane} : {}), direction: 'right', mod: 'kata-herdr',
    props: {...(folder ? {folder} : {}), machine: machine ?? null, space: space ?? null, ...more}};
}

export function routeLink(click, api) {
  const ref = parseLink(click?.link);
  const source = click?.source;
  const recognized = click?.link?.kind === 'url' && KATA_LINK.test(click.link.url || '');
  if (!recognized) return 'pass';
  if (!ref) { api.notify({title: 'Invalid Kata link', level: 'error'}); return 'handled'; }
  const refused = unservable(ref);
  if (refused) { api.notify({title: refused, level: 'error'}); return 'handled'; }
  const anchor = anchorPane(source, api.panes());
  if (!anchor) { api.notify({title: 'Split a pane in this tab, then click again.', level: 'error'}); return 'handled'; }
  // Herdr 0.1.18 does not expose a reliable address for an existing copy.
  api.run('pane.split', kataSplit(anchor, {folder: source.cwd, machine: source.machine, space: source.space}, {issue: ref}));
  return 'handled';
}
