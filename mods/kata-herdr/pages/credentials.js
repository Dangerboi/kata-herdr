// Credentials: API tokens from tokenListDisplay (lib/operator.js). Token contents are never part of
// the input and never shown; only the safe promoted fields below. Create and revoke are runtime actions.
import { div } from 'gpui-kit';
import { h_flex } from 'gpui-base';
import { renderPage, stamp, plain, tone, EMPTY } from './frame.js';

/** 'revoked' | 'expired' | 'active', from timestamps only. */
export function tokenState(token, now = Date.now()) {
  if (token.revoked_at) return 'revoked';
  const expires = Date.parse(token.expires_at ?? '');
  if (Number.isFinite(expires) && expires <= now) return 'expired';
  return 'active';
}
const STATE_TONE = {active: 'ok', expired: 'warn', revoked: 'muted'};

export function scopeText(scope) {
  if (!scope?.kind) return 'account';
  if (scope.kind === 'issue_subtree') return 'Issue subtree';
  return plain(scope.kind);
}

export const credentialsSpec = {
  id: 'kata-credentials', title: 'Credentials', noun: 'Tokens',
  empty: 'No tokens', emptyDetail: 'Create an Issue-scoped token with N.',
  keys: {n: 'create', x: 'revoke'},
  buttons: [
    {action: 'create', label: 'New Issue token'},
    {action: 'revoke', label: 'Revoke…', needsRow: true, when: token => tokenState(token) !== 'revoked'},
  ],
  hints: [{action: 'create', text: 'N new'}, {action: 'revoke', text: 'X revoke'}],
  footnote: 'Account tokens print their secret, so this Page does not create them: run kata tokens create in a terminal.',
  heading: token => token.name || `Token ${plain(token.id)}`,
  row(token, t) {
    const state = tokenState(token);
    return h_flex().flex_1().min_w(0).gap(8).items_center()
      .child(div().w(56).flex_none().text_size(11).text_color(tone(t, STATE_TONE[state])).child(state))
      .child(div().flex_1().min_w(0).truncate().text_color(state === 'revoked' ? t.muted : t.foreground).child(token.name || `#${plain(token.id)}`))
      .child(div().flex_none().max_w(140).truncate().text_size(12).text_color(t.muted).child(plain(token.actor)));
  },
  details(token, t) {
    const state = tokenState(token);
    const scope = token.scope || {};
    const pairs = [
      ['State', state, tone(t, STATE_TONE[state])],
      ['ID', plain(token.id)],
      ['Name', plain(token.name)],
      ['Actor', plain(token.actor)],
      ['Scope', scopeText(token.scope)],
    ];
    if (scope.project_uid) pairs.push(['Project', plain(scope.project_uid)]);
    if (scope.root_issue_uid) pairs.push(['Root Issue', plain(scope.root_issue_uid)]);
    pairs.push(['Created', stamp(token.created_at)], ['Expires', stamp(token.expires_at)],
      ['Last used', stamp(token.last_used_at)], ['Revoked', stamp(token.revoked_at)]);
    return pairs.map(([label, value, color]) => [label, value ?? EMPTY, color]);
  },
};

/** input as documented in frame.js; rows = tokenListDisplay(...). */
export const renderCredentials = (input, t, handlers) => renderPage(credentialsSpec, input, t, handlers);
