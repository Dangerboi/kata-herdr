// Daemons: the config.toml catalog (daemonCatalogDisplay) beside the CLI's diagnosis of the effective
// target (daemonStatusDisplay). The catalog is not selection: `current` comes from the diagnosis only.
import { div } from 'gpui-kit';
import { h_flex } from 'gpui-base';
import { renderPage, card, plain, tone, EMPTY } from './frame.js';

/** 'current' when the CLI reports this profile as the selected target, else 'default' or ''. */
export function daemonState(entry, status) {
  if (status?.selected?.profile && status.selected.profile === entry.name) return 'current';
  return entry.active ? 'default' : '';
}

// Auth and State hold one short word each, so they are fixed; Name and Endpoint share the rest of the list.
// Pixel and flex widths only: a percentage cell inside a row sized to its content resolves to nothing.
const W = {auth: 44, state: 56};
const cell = el => el.whitespace_nowrap().overflow_hidden();
const columns = t => h_flex().w_full().min_w(0).h(22).flex_none().px(8).gap(8).items_center().text_size(11).text_color(t.dim)
  .child(cell(div().flex_1().min_w(0).child('Name'))).child(cell(div().flex_1().min_w(0).child('Endpoint')))
  .child(cell(div().w(W.auth).flex_none().child('Auth'))).child(cell(div().w(W.state).flex_none().child('State')));

export function daemonsSpec(status) {
  return {
    id: 'kata-daemons', title: 'Daemons', noun: 'Daemons',
    empty: 'No daemons in config.toml', emptyDetail: 'kata uses its local daemon. Add entries with kata in a terminal.',
    keys: {enter: 'switch'},
    buttons: [{action: 'switch', label: 'Use in this pane', needsRow: true, when: entry => daemonState(entry, status) !== 'current'}],
    hints: [{action: 'switch', text: 'Enter use here'}],
    columns,
    heading: entry => plain(entry.name),
    row(entry, t) {
      const state = daemonState(entry, status);
      return h_flex().flex_1().min_w(0).gap(8).items_center().text_size(12)
        .child(div().flex_1().min_w(0).truncate().child(plain(entry.name)))
        .child(div().flex_1().min_w(0).truncate().text_color(entry.endpoint ? t.muted : t.dim).child(entry.endpoint || EMPTY))
        .child(cell(div().w(W.auth).flex_none().text_color(t.muted).child(entry.hasToken ? 'token' : 'none')))
        .child(div().w(W.state).flex_none().truncate().text_color(state === 'current' ? tone(t, 'ok') : t.dim).child(state));
    },
    details(entry, t) {
      const state = daemonState(entry, status);
      return [
        ['Name', plain(entry.name)],
        ['Endpoint', entry.endpoint || EMPTY],
        ['Kind', entry.local ? 'local' : 'remote'],
        ['Auth', entry.hasToken ? 'token configured' : 'none'],
        ['State', state || EMPTY, state === 'current' ? tone(t, 'ok') : undefined],
      ];
    },
  };
}

/** The effective target as kata reports it, above the catalog. */
export function selectedCard(status, t) {
  const s = status?.selected;
  if (!s) return null;
  const pairs = [['Selected', plain(s.profile ?? s.kind)], ['State', plain(s.state), s.state === 'ready' ? tone(t, 'ok') : tone(t, 'warn')],
    ['Source', plain(s.source)], ['Project', plain(s.project)], ['Writable', plain(s.writable)],
    ['Versions', [s.binary_version, s.runtime_version].filter(Boolean).map(String).join(' / ') || EMPTY]];
  return div().flex_none().px(14).py(10).border_b(1).border_color(t.border).child(card(pairs, t));
}

/** input as documented in frame.js; rows = daemonCatalogDisplay(...), input.status_display = daemonStatusDisplay(...). */
export function renderDaemons(input, t, handlers) {
  const status = input.status_display || null;
  const spec = {...daemonsSpec(status), extra: (_input, theme) => selectedCard(status, theme)};
  return renderPage(spec, input, t, handlers);
}
