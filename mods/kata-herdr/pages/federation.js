// Federation: read-only. Rows are federationDisplay(`kata federation status --json`).statuses.
// The installed CLI has no `federation list` and no `leave --preflight`, so this Page offers no actions.
import { div } from 'gpui-kit';
import { h_flex } from 'gpui-base';
import { renderPage, stamp, plain, tone } from './frame.js';

/** Kata's bridge rule: failing when the last error is newer than the last success, or there is no success. */
export function syncFailing(row) {
  const error = Date.parse(row.last_error_at), success = Date.parse(row.last_successful_sync_at);
  return Number.isFinite(error) && !(success >= error);
}
/** 'error' | 'disabled' | 'pending' | 'synced' | 'never synced'. */
export function syncState(row) {
  if (syncFailing(row)) return 'error';
  if (row.enabled === false) return 'disabled';
  if (Number(row.pending_push_count) > 0) return 'pending';
  return row.last_successful_sync_at ? 'synced' : 'never synced';
}
const STATE_TONE = {error: 'error', disabled: 'muted', pending: 'warn', synced: 'ok', 'never synced': 'muted'};

const DATES = [['Last sync', 'last_sync_at'], ['Last success', 'last_successful_sync_at'], ['Pull started', 'last_pull_started_at'],
  ['Pull succeeded', 'last_pull_success_at'], ['Push started', 'last_push_started_at'], ['Push succeeded', 'last_push_success_at'],
  ['Last error at', 'last_error_at'], ['Last reset', 'last_reset_at'], ['Credential expires', 'credential_expires_at']];
const COUNTS = [['Pending pushes', 'pending_push_count'], ['Enrollments', 'enrollment_count'], ['Live claims', 'live_claim_count'],
  ['Pending claims', 'pending_claim_count'], ['Quarantines', 'active_quarantine_count'],
  ['Unresolved violations', 'unresolved_violation_count'], ['Recent violations', 'recent_violation_count']];

export const federationSpec = {
  id: 'kata-federation', title: 'Federation', noun: 'Federations',
  empty: 'No federations', emptyDetail: 'No Project here syncs with a hub.',
  heading: row => plain(row.project_name ?? row.project_uid),
  row(row, t) {
    const state = syncState(row);
    return h_flex().flex_1().min_w(0).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().child(plain(row.project_name ?? row.project_uid)))
      .child(div().flex_none().text_size(11).text_color(t.muted).child(plain(row.role)))
      .child(div().w(84).flex_none().text_right().text_size(11).text_color(tone(t, STATE_TONE[state])).child(state));
  },
  details(row, t) {
    const state = syncState(row);
    return [
      ['Sync', state, tone(t, STATE_TONE[state])],
      ['Role', plain(row.role)], ['Enabled', plain(row.enabled)], ['Push', plain(row.push_enabled)],
      ['Bound actor', plain(row.bound_actor)], ['Project', plain(row.project_uid)],
      ['Hub project', plain(row.hub_project_uid ?? row.hub_project_id)], ['Capabilities', plain(row.capabilities)],
      ['Credential', plain(row.credential_status)], ['Provider', plain(row.provider_status)],
      ...COUNTS.map(([label, key]) => [label, plain(row[key])]),
      ...DATES.map(([label, key]) => [label, stamp(row[key])]),
    ];
  },
};

/** input as documented in frame.js; rows = federationDisplay(...). input.actions is ignored. */
export const renderFederation = (input, t, handlers) => renderPage(federationSpec, {...input, actions: []}, t, handlers);
