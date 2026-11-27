// Config: one status card per file this mod and kata read. A summary only — never the file's text,
// and never a parser message (it can quote the offending line). Rows come from configStatus().
import { div } from 'gpui-kit';
import { h_flex } from 'gpui-base';
import { renderPage, plain, tone } from './frame.js';

/**
 * The runtime reads and parses; it passes only what this needs:
 *   {label, missing?: boolean, error?: unknown, count?: number, noun?: string}
 * Returns {label, status: 'ok'|'broken'|'not created', summary, detail}.
 */
export function configStatus({label, missing, error, count, noun = 'entries'}) {
  if (missing) return {label, status: 'not created', summary: 'not created', detail: 'The file does not exist yet.'};
  if (error) {
    const line = String(error?.line ?? String(error?.message ?? error).match(/\bline\s+(\d+)/i)?.[1] ?? '');
    return {label, status: 'broken', summary: 'cannot be read', detail: /^\d+$/.test(line) ? `Parse error at line ${line}.` : 'Parse error.'};
  }
  const n = Number(count) || 0;
  const word = n === 1 ? noun.replace(/ies$/, 'y').replace(/s$/, '') : noun;
  return {label, status: 'ok', summary: `${n} ${word}`, detail: ''};
}
const STATE_TONE = {ok: 'ok', broken: 'error', 'not created': 'muted'};

export const configSpec = {
  id: 'kata-config', title: 'Config', noun: 'Files',
  empty: 'Nothing to report',
  heading: row => plain(row.label),
  row(row, t) {
    return h_flex().flex_1().min_w(0).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().child(plain(row.label)))
      .child(div().flex_none().text_size(12).text_color(t.muted).child(plain(row.summary)))
      .child(div().w(76).flex_none().text_right().text_size(11).text_color(tone(t, STATE_TONE[row.status])).child(plain(row.status)));
  },
  details(row, t) {
    const pairs = [['Status', plain(row.status), tone(t, STATE_TONE[row.status])], ['Summary', plain(row.summary)]];
    if (row.detail) pairs.push(['Detail', plain(row.detail)]);
    return pairs;
  },
};

/** input as documented in frame.js; rows = configStatus(...)[]. Config has no actions. */
export const renderConfig = (input, t, handlers) => renderPage(configSpec, {...input, actions: []}, t, handlers);
