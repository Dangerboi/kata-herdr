// Config: one row per file this mod and kata read. A summary only — never the file's text, and never a
// parser message (it can quote the offending line). lib/operator-session.js reads each source on its own
// and projects it to {label, status: 'ok'|'broken'|'not created', summary, detail}, so one broken file
// shows as its own broken row while the others keep their summaries.
import { div } from 'gpui-kit';
import { h_flex } from 'gpui-base';
import { renderPage, plain, tone } from './frame.js';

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

/** input as documented in frame.js; rows as above. Config has no actions. */
export const renderConfig = (input, t, handlers) => renderPage(configSpec, {...input, actions: []}, t, handlers);
