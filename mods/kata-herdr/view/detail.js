// The selected Issue: heading, facts, Markdown body, children, and the Comments and Links tabs.
import { div } from 'gpui-kit';
import { v_flex, h_flex, TextView } from 'gpui-base';
import { age, when, priorityTone } from '../lib/format.js';
import { chip, shortRef } from './chrome.js';

const INVERSE = {blocks: 'blocked by', related: 'related'};

function centered(text, t) {
  return v_flex().flex_1().min_w(0).min_h(0).items_center().justify_center().p(24)
    .child(div().text_size(12).text_color(t.dim).text_center().child(text));
}

/** The loaded list row a Parent, Child or Link peer names, matched by `qualified_id`; null when it is outside the list. */
function loaded(peer, state) {
  if (!peer) return null;
  return (state.issues || []).find(i => peer.qualified_id ? i.qualified_id === peer.qualified_id : (peer.uid && i.uid === peer.uid)) || null;
}

/** A peer in the loaded list is a clickable `#ab12`; any other peer is dim, inert `other#ab12` text. */
function peerRef(id, peer, state, t, handlers) {
  const local = loaded(peer, state);
  if (local) return div().id(id).flex_none().text_color(t.accent).cursor_pointer().hover(s => s.underline())
    .on_click((_e, cx) => handlers.follow(local, cx)).child(shortRef(local) || shortRef(peer));
  return div().flex_none().max_w(200).truncate().text_color(t.dim).child(peer?.qualified_id || shortRef(peer) || 'unknown');
}

function fact(label, value, t) {
  return h_flex().min_w(0).gap(8).items_start()
    .child(div().w(72).flex_none().text_size(12).text_color(t.dim).child(label))
    .child(typeof value === 'string' ? div().flex_1().min_w(0).text_size(12).child(value) : value.flex_1().min_w(0));
}

function facts(detail, state, t, handlers, width) {
  const issue = detail.issue, children = detail.children || [];
  const tone = c => div().text_size(12).text_color(c);
  const out = [];
  out.push(fact('Status', issue.status === 'closed'
    ? tone(t.muted).child(issue.closed_reason ? `closed · ${issue.closed_reason}` : 'closed')
    : tone(t.foreground).child(issue.status || 'open'), t));
  out.push(fact('Priority', issue.priority === null || issue.priority === undefined
    ? tone(t.dim).child('none') : tone(t[priorityTone(issue.priority)]).child(`P${issue.priority}`), t));
  out.push(fact('Owner', issue.owner ? tone(t.foreground).child(issue.owner) : tone(t.muted).child('unassigned'), t));
  // `kata show --json` sends labels at the top level as {label, author, created_at} rows, on 0.24 and older daemons.
  const labels = (detail.labels || []).map(row => row?.label).filter(Boolean);
  out.push(fact('Labels', labels.length
    ? h_flex().flex_wrap().gap(4).children(labels.map(label => chip(label, t)))
    : tone(t.dim).child('none'), t));
  if (detail.parent) out.push(fact('Parent', h_flex().gap(6).min_w(0)
    .child(peerRef('kata-parent', detail.parent, state, t, handlers))
    .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(detail.parent.title || '')), t));
  if (children.length) out.push(fact('Children', `${children.filter(c => c.status !== 'closed').length} of ${children.length} open`, t));
  if (issue.scheduled_on_date) out.push(fact('Scheduled', issue.scheduled_on_date, t));
  if (issue.deadline_on_date) out.push(fact('Deadline', issue.deadline_on_date, t));
  if (issue.created_at) out.push(fact('Created', when(issue.created_at), t));
  if (issue.updated_at) out.push(fact('Updated', when(issue.updated_at), t));
  const panel = h_flex().flex_none().gap(16).items_start().p(12).rounded(8).bg(t.surface).border_1().border_color(t.border);
  if (width < 560) return panel.child(v_flex().flex_1().min_w(0).gap(6).children(out));
  const half = Math.ceil(out.length / 2);
  return panel.child(v_flex().flex_1().min_w(0).gap(6).children(out.slice(0, half)))
    .child(v_flex().flex_1().min_w(0).gap(6).children(out.slice(half)));
}

function childrenTable(children, state, t, handlers) {
  const head = (w, text, right) => div().w(w).flex_none().when(Boolean(right), el => el.text_right()).child(text);
  return v_flex().flex_none().gap(2)
    .child(h_flex().gap(6).items_center().pb(4)
      .child(div().font_semibold().child('Children')).child(div().text_size(12).text_color(t.dim).child(String(children.length))))
    .child(h_flex().h(22).px(6).gap(8).items_center().text_size(11).text_color(t.dim).border_b(1).border_color(t.border)
      .child(head(56, 'ID')).child(head(56, 'Status')).child(div().flex_1().min_w(0).child('Title'))
      .child(head(96, 'Owner')).child(head(64, 'Updated', true)))
    .children(children.map(child => {
      const closed = child.status === 'closed', local = loaded(child, state);
      const row = h_flex().id(`kata-child-${child.uid}`).h(26).px(6).gap(8).items_center().rounded(6).text_size(12);
      return (local ? row.cursor_pointer().hover(s => s.bg(t.hover)).on_click((_e, cx) => handlers.follow(local, cx)) : row)
        .child(local
          ? div().w(56).flex_none().text_size(11).text_color(t.dim).child(shortRef(child))
          : div().min_w(56).max_w(160).flex_none().truncate().text_size(11).text_color(t.dim).child(child.qualified_id || shortRef(child)))
        .child(div().w(56).flex_none().text_color(closed ? t.muted : t.foreground).child(child.status || ''))
        .child(div().flex_1().min_w(0).truncate().text_color(closed ? t.muted : t.foreground).child(child.title || ''))
        .child(div().w(96).flex_none().truncate().text_color(child.owner ? t.muted : t.dim).child(child.owner || '—'))
        .child(div().w(64).flex_none().text_right().text_color(t.dim).child(age(child.updated_at)));
    }));
}

/** Links other than parent edges (the Parent fact and Children table show those), seen from this Issue. */
export function otherLinks(detail) {
  const uid = detail.issue.uid;
  return (detail.links || []).filter(link => link.type !== 'parent').map(link => {
    const outgoing = link.from?.uid === uid;
    return {id: link.id, type: outgoing ? link.type : (INVERSE[link.type] || link.type), peer: outgoing ? link.to : link.from};
  });
}

function tabs(state, comments, links, t, handlers) {
  const tab = (name, label, count) => {
    const active = state.tab === name;
    return h_flex().id(`kata-tab-${name}`).h_full().gap(6).items_center().cursor_pointer()
      .when(active, el => el.border_b(2).border_color(t.accent))
      .on_click((_e, cx) => handlers.showTab(name, cx))
      .child(div().text_color(active ? t.accent : t.muted).when(active, el => el.font_medium()).child(label))
      .when(count > 0, el => el.child(div().text_size(11).text_color(t.dim).child(String(count))));
  };
  return h_flex().h(30).flex_none().gap(16).items_center().border_b(1).border_color(t.border)
    .child(tab('comments', 'Comments', comments)).child(tab('links', 'Links', links));
}

/** A small text action; the key in the tooltip is the same one the pane answers to. */
function action(id, label, key, t, run) {
  return div().id(id).flex_none().h(22).px(8).flex().items_center().rounded(5).text_size(12).text_color(t.muted).cursor_pointer()
    .hover(s => s.bg(t.hover).text_color(t.foreground)).tooltip(`${label} (${key})`).on_click((_e, cx) => run(cx)).child(label);
}

/** Edit, Claim, Close or Reopen, Comment: the writes on this Issue, under its title. */
function actions(issue, t, handlers) {
  const closed = issue.status === 'closed';
  return h_flex().flex_none().gap(2).items_center().ml(-8)
    .child(action('kata-act-edit', 'Edit', 'E', t, cx => handlers.act?.('edit', cx)))
    .when(!issue.owner && !closed, el => el.child(action('kata-act-claim', 'Claim', 'T', t, cx => handlers.act?.('claim', cx))))
    .child(closed ? action('kata-act-reopen', 'Reopen', 'R', t, cx => handlers.act?.('reopen', cx))
      : action('kata-act-close', 'Close', 'X', t, cx => handlers.act?.('close', cx)))
    .child(action('kata-act-comment', 'Comment', 'C', t, cx => handlers.act?.('comment', cx)));
}

function commentList(detail, state, t, handlers) {
  const comments = detail.comments || [];
  if (!comments.length) return div().text_size(12).text_color(t.dim).child('No comments yet. C adds one.');
  // The comment Shift+R replies to is marked only while the detail has the keyboard.
  const cursor = state.focus === 'detail' ? state.commentIndex : -1;
  return v_flex().flex_none().gap(12)
    .children(comments.map((comment, index) => v_flex().flex_none().gap(4).pl(10).border_l(2).border_color(index === cursor ? t.accent : t.border)
      .child(h_flex().id(`kata-comment-head-${comment.uid}`).gap(8).items_center().cursor_pointer()
        .on_click((_e, cx) => handlers.selectComment?.(index, cx))
        .child(div().flex_1().min_w(0).truncate().text_size(11).text_color(t.dim).child(`${comment.author || 'unknown'} · ${when(comment.created_at)}${comment.edited_at ? ' · edited' : ''}`))
        .child(div().id(`kata-reply-${comment.uid}`).flex_none().text_size(11).text_color(index === cursor ? t.accent : t.dim).cursor_pointer()
          .hover(s => s.text_color(t.accent)).on_click((_e, cx) => { cx.stop_propagation(); handlers.act?.('reply', cx, comment); }).child('Reply')))
      .child(TextView.markdown(`kata-comment-${comment.uid}`, comment.body || '').selectable(true))))
    .when(Boolean(detail.comments_truncated), el => el.child(div().text_size(11).text_color(t.dim).child('Older comments are not shown.')));
}

function linkList(links, state, t, handlers) {
  if (!links.length) return div().text_size(12).text_color(t.dim).child('No links.');
  return v_flex().flex_none().gap(2).children(links.map(link => {
    const known = loaded(link.peer, state);
    return h_flex().h(26).gap(8).items_center().text_size(12)
      .child(div().w(80).flex_none().text_color(t.dim).child(link.type))
      .child(peerRef(`kata-link-${link.id}`, link.peer, state, t, handlers))
      .child(div().flex_1().min_w(0).truncate().text_color(link.peer?.status === 'closed' ? t.muted : t.foreground)
        .child(known?.title || link.peer?.title || ''))
      .when(link.peer?.status === 'closed', el => el.child(div().flex_none().text_size(11).text_color(t.dim).child('closed')));
  }));
}

export function renderDetail(state, t, handlers) {
  const width = state.wide ? Math.floor(state.size.width * 0.54) : state.size.width;
  const column = v_flex().id('kata-detail').flex_1().h_full().min_w(0).min_h(0);
  if (!state.selected) return column.child(centered('Select an Issue.', t));
  const listed = (state.issues || []).find(i => i.uid === state.selected);
  const ref = shortRef(listed) || 'Issue';
  const detail = state.detail?.issue?.uid === state.selected ? state.detail : null;
  if (!detail) {
    if (state.detailError) return column.child(centered(`Cannot read ${ref}: ${String(state.detailError).split('\n')[0]}.`, t));
    return column.child(centered(`Loading ${ref}…`, t));
  }
  const issue = detail.issue, children = detail.children || [], links = otherLinks(detail);
  const body = (issue.body || '').trim();
  return column.child(v_flex().id('kata-detail-scroll').flex_1().w_full().min_h(0).overflow_y_scrollbar().p(16).gap(12)
    .child(h_flex().flex_none().gap(8).items_center()
      .child(div().flex_none().text_size(13).text_color(t.dim).child(shortRef(issue)))
      .child(div().flex_1().min_w(0).text_size(16).font_semibold().text_color(issue.status === 'closed' ? t.muted : t.foreground).child(issue.title || '(untitled)')))
    .child(actions(issue, t, handlers))
    .when(Boolean(state.detailError), el => el.child(div().text_size(11).text_color(t.blocked).child(`Cannot refresh ${ref}: ${String(state.detailError).split('\n')[0]}.`)))
    .child(facts(detail, state, t, handlers, width))
    .child(body
      ? TextView.markdown(`kata-body-${issue.uid}`, body).selectable(true)
      : div().text_size(12).text_color(t.dim).child('No body yet.'))
    .when(children.length > 0, el => el.child(childrenTable(children, state, t, handlers)))
    .child(tabs(state, (detail.comments || []).length, links.length, t, handlers))
    .child(state.tab === 'links' ? linkList(links, state, t, handlers) : commentList(detail, state, t, handlers)));
}
