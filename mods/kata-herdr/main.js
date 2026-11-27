import { View } from 'gpui-kit';
import { h_flex, v_flex, VirtualListScrollHandle } from 'gpui-base';
import { checking, closeOverlay, exec, focused, nextCommand, notify, openOverlay, panes, props as herdrProps, setShared, shared, spaces, theme } from 'herdr';
import { resolveFolder, canRecover, recoveredFolder } from './lib/folder.js';
import { run, listAll, showArgs } from './lib/kata.js';
import { visibleRows, reveal } from './lib/tree.js';
import { renderList } from './view/list.js';
import { renderDetail } from './view/detail.js';
import { renderHeader, renderFooter, renderEmpty, renderConnectionWarning } from './view/chrome.js';
import { actionArgs, changedFields } from './lib/actions.js';
import { CARD_WIDTH, cardProps, openCard, successTitle, failureTitle } from './cards/index.js';
import { conflictNotice, duplicateNotice, remedyLabel } from './cards/copy.js';

const uncertain = error => error.code === 'daemon_unavailable' || error.exitCode == null && error.kind !== 'missing';

export default class Kata extends View {
  init(initial, cx) {
    const props = {...(initial || {}), ...(herdrProps() || {})};
    if (props.card) { this.initCard(props, cx); return; }
    const initialFocus = focused(), initialPanes = panes();
    const location = resolveFolder(props, initialFocus, initialPanes, spaces());
    this.props = props;
    this.recoverable = canRecover(props, initialFocus, initialPanes);
    this.ownPane = null;
    this.context = {...location, kata_home: props.kata_home};
    this.page = {limit: 0};
    this.minute = Math.floor(Date.now() / 60000);
    this.state = {size: {width: 0, height: 0}, wide: false, project: '', issues: [], rows: [], selected: null,
      folded: new Set(), detail: null, detailError: null, tab: 'comments', focus: 'list',
      loading: false, error: null, lastOk: null, commentIndex: 0};
    this.handle = cx.focus_handle();
    this.state.listScroll = VirtualListScrollHandle.new();
    this.handlers = {
      select: (issue, cx) => { this.handle.focus(); this.state.focus = 'list'; this.select(issue, cx); },
      open: (issue, cx) => { this.handle.focus(); this.select(issue, cx); this.state.focus = 'detail'; cx.notify(); },
      follow: (ref, cx) => this.follow(ref, cx),
      refresh: cx => this.refresh(cx),
      showTab: (tab, cx) => { this.handle.focus(); this.state.focus = 'detail'; this.state.tab = tab; cx.notify(); },
      act: (action, cx, reply) => this.act(action, cx, reply, true),
      back: cx => this.back(cx),
    };
    if (checking()) return;
    this.changed = shared('kata-herdr.changed');
    this.reloadList(cx);
    cx.timer.every(5000, cx => this.tick(cx));
    cx.spawn(async cx => { for (;;) { const command = await nextCommand(); if (command === 'focus') { this.handle.focus(); this.recoverContext(cx, true); } } });
  }
  recoverContext(cx, addressed = false) {
    const focus = focused();
    if (addressed && focus?.pane) this.ownPane = focus.pane;
    if (!this.recoverable) return;
    if (!focus?.pane || !(addressed || this.handle.is_focused() || this.ownPane === focus.pane)) return;
    const location = recoveredFolder(this.props, focus, panes(), spaces());
    if (!location || location.folder === this.context.folder && location.machine === this.context.machine) return;
    this.context = {...this.context, ...location};
    this.page = {limit: 0};
    this.recoverable = false;
    Object.assign(this.state, {project: '', issues: [], rows: [], selected: null, folded: new Set(), detail: null, detailError: null, error: null, lastOk: null});
    cx.notify();
    this.reloadList(cx, true);
    return true;
  }
  refresh(cx) { if (!this.recoverContext(cx)) this.reloadList(cx, true); }
  tick(cx) {
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== this.minute) { this.minute = minute; cx.notify(); }
    this.reloadList(cx);
  }
  rebuild() {
    const result = visibleRows(this.state.issues, this.state.folded, this.state.selected);
    this.state.rows = result.rows; return result.selected;
  }
  initCard(props, cx) {
    this.card = openCard(props, cx);
    this.cardProps = props;
    this.context = {folder: props.folder, machine: props.machine, kata_home: props.kata_home};
    this.cardStatus = {busy: false, error: null, notice: null, remedy: null};
  }
  async close() { this.card?.release(); }
  async commit(action, args, context, issue, reply) {
    let result;
    try { result = await run(exec, args, context); }
    catch (error) {
      if (error.exitCode == null || error.code === 'daemon_unavailable') setShared('kata-herdr.changed', `${Date.now()}-${Math.random()}`);
      throw error;
    }
    setShared('kata-herdr.changed', `${Date.now()}-${Math.random()}`);
    notify({title: successTitle(reply ? 'reply' : action, result.issue || issue), level: 'success'});
    return result;
  }
  saveCard(cx) {
    const card = this.card, status = this.cardStatus;
    if (status.busy || status.completed) return;
    status.error = null;
    const invalid = card.invalid();
    if (invalid) { status.error = invalid; cx.notify(); return; }
    const data = card.values(), signature = JSON.stringify(data);
    if (this.createdIssue && this.createdIssue !== signature) {
      this.createdIssue = signature;
      status.notice = 'The earlier Issue was created. Create a new Issue with this draft?';
      status.remedy = 'Create new Issue'; this.noticeSignature = signature;
      cx.notify(); return;
    }
    this.createdIssue = null;
    if (this.sentComment && this.sentComment !== signature) {
      this.sentComment = signature;
      status.notice = 'The earlier comment was sent. Post this draft as a new comment?';
      status.remedy = 'Post as new comment'; this.noticeSignature = signature;
      cx.notify(); return;
    }
    this.sentComment = null;
    const guard = card.kind === 'edit' || card.kind === 'close' ? card.guard() : null;
    const replay = this.pendingRequest && (this.pendingRequest.signature === signature || card.kind === 'create' || card.kind === 'close' || card.kind === 'comment') ? this.pendingRequest : null;
    if (replay && replay.signature !== signature && this.retryConfirmation !== signature) {
      this.retryConfirmation = signature;
      status.notice = card.kind === 'create'
        ? 'The earlier Issue may already exist. Retry sends the earlier text; your changed draft stays here.'
        : card.kind === 'close'
          ? 'The Issue may already be closed. Retry sends the earlier close message; your changed draft stays here.'
          : 'The earlier comment may already have been sent. Retry sends the earlier text; your changed draft stays here.';
      status.remedy = 'Retry previous request'; this.noticeSignature = signature;
      cx.notify(); return;
    }
    this.retryConfirmation = null;
    const duplicate = this.duplicate?.signature === signature;
    if (!duplicate) this.duplicate = null;
    status.notice = null; status.remedy = null; status.busy = true; cx.notify();
    cx.spawn(async cx => {
      let request = replay;
      try {
        if (card.kind === 'edit' || (card.kind === 'close' && !request)) {
          const latest = (await run(exec, showArgs(data.ref), this.context)).issue;
          const changed = changedFields(card.shown, latest, guard);
          if (changed.length) {
            for (const key of changed) card.shown[key] = latest[key];
            status.notice = conflictNotice(card.kind, changed, card.issue);
            status.remedy = remedyLabel(card.kind, card.issue);
            this.noticeSignature = signature;
            return;
          }
          if (card.kind === 'close') data.revision = latest.revision;
        }
        if (!request) {
          const key = `herdr-${Date.now()}-${Math.random().toString(36).slice(2)}`;
          const args = actionArgs(card.kind, {...data, idempotencyKey: key, forceNew: duplicate});
          request = {signature, args, context: {...this.context}, issue: this.cardProps.issue, reply: Boolean(data.reply)};
        }
        const result = await this.commit(card.kind, request.args, request.context, request.issue, request.reply);
        this.pendingRequest = null; this.duplicate = null;
        if (JSON.stringify(card.values()) === request.signature) closeOverlay(this.cardProps.overlay);
        else if (card.kind === 'edit') card.accept(data, result.issue);
        else if (card.kind === 'create') {
          this.createdIssue = true;
          status.notice = `${successTitle('create', result.issue)}. Your changed draft is here; saving it makes a new Issue.`;
          this.noticeSignature = JSON.stringify(card.values());
        }
        else if (card.kind === 'close') {
          status.completed = true;
          this.noticeSignature = null;
          status.notice = `${successTitle('close', result.issue || request.issue)}. Your later text is here to copy; it was not saved.`;
        }
        else if (card.kind === 'comment') {
          this.sentComment = true;
          status.notice = 'Comment sent. Your changed draft is still here.';
          this.noticeSignature = JSON.stringify(card.values());
        }
      } catch (error) {
        status.error = error.message || String(error);
        this.pendingRequest = request && uncertain(error) ? request : null;
        if (card.kind === 'create' && error.exitCode != null && error.code === 'duplicate_candidates') {
          this.duplicate = {signature};
          status.notice = duplicateNotice(error.candidates);
          status.remedy = remedyLabel('create'); this.noticeSignature = signature;
          status.error = null;
        }
      } finally { status.busy = false; cx.notify(); }
    });
  }
  openCard(kind, target = {}) {
    const props = cardProps(kind, target);
    openOverlay({mod: 'kata-herdr', kind: 'dialog', modal: true, width: CARD_WIDTH, height: 0.8,
      props: {...props, ...this.context}});
  }
  quickWrite(action, issue, cx) {
    if (!issue) return;
    if (this.writeBusy) { notify({title: 'Another Issue action is still running', level: 'error'}); return; }
    this.writeBusy = true;
    cx.spawn(async cx => {
      try {
        await this.commit(action, actionArgs(action, {ref: issue.qualified_id || issue.short_id}), this.context, issue, false);
      } catch (error) { notify({title: failureTitle(action, issue), body: error.message || String(error), level: 'error'}); }
      finally { this.writeBusy = false; }
    });
  }
  act(action, cx, reply, fromDetail = false) {
    const s = this.state, row = s.issues.find(i => i.uid === s.selected), detail = s.detail?.issue;
    const issue = row && fromDetail && detail?.uid === row.uid ? {...row, ...detail, qualified_id: detail.qualified_id || row.qualified_id} : row;
    if (action === 'create') { this.openCard('create'); return; }
    if (!issue) return;
    if (action === 'child') { this.openCard('create', {parent: issue}); return; }
    if (action === 'claim' && (issue.owner || issue.status === 'closed') || action === 'close' && issue.status === 'closed' || action === 'reopen' && issue.status !== 'closed') return;
    if (action === 'claim' || action === 'reopen') { this.quickWrite(action, issue, cx); return; }
    if (action === 'reply') { if (reply) this.openCard('comment', {issue, reply}); return; }
    if (['edit', 'close', 'comment'].includes(action)) {
      this.openCard(action, {issue});
    }
  }
  select(issue, cx) {
    if (!issue || this.state.selected === issue.uid) return;
    this.state.selected = issue.uid; this.state.detail = null; this.state.detailError = null;
    this.state.commentIndex = 0;
    this.reloadDetail(cx);
    const index = this.state.rows.findIndex(row => row.issue.uid === issue.uid);
    if (index >= 0) this.state.listScroll.scroll_to_item(index);
    cx.notify();
  }
  toggle(issue, cx) {
    const folded = this.state.folded;
    if (folded.has(issue.uid)) folded.delete(issue.uid); else folded.add(issue.uid);
    const selected = this.rebuild();
    if (selected !== this.state.selected) this.select(this.state.issues.find(i => i.uid === selected), cx);
    cx.notify();
  }
  back(cx) { this.state.focus = 'list'; cx.notify(); }
  follow(ref, cx) {
    const issue = this.state.issues.find(i => ref?.qualified_id && i.qualified_id === ref.qualified_id || typeof ref === 'string' && i.qualified_id === ref);
    if (!issue) return;
    reveal(this.state.issues, issue, this.state.folded); this.rebuild();
    this.select(issue, cx); this.state.focus = 'detail'; cx.notify();
  }
  reloadList(cx, manual = false) {
    if (this.listBusy) { if (manual) this.listQueued = true; return; }
    this.listBusy = true;
    const context = this.context;
    if (!this.state.lastOk || manual) { this.state.loading = true; cx.notify(); }
    cx.spawn(async cx => {
      let changed = false;
      try {
        const issues = await listAll(exec, context, undefined, this.page);
        if (context !== this.context) return;
        const listChanged = JSON.stringify(issues) !== JSON.stringify(this.state.issues);
        if (listChanged) { this.state.issues = issues; changed = true; }
        const selected = listChanged ? this.rebuild() : this.state.selected;
        if (selected !== this.state.selected) {
          this.state.selected = null; this.state.detail = null; this.state.detailError = null;
          this.select(issues.find(i => i.uid === selected), cx); changed = true;
        } else if (selected) this.reloadDetail(cx);
        const project = issues[0]?.qualified_id?.split('#')[0] || '';
        if (this.state.project !== project || this.state.error || !this.state.lastOk) changed = true;
        this.state.project = project; this.state.lastOk = Date.now(); this.state.error = null;
      } catch (error) {
        if (context !== this.context) return;
        if (this.state.selected) this.reloadDetail(cx);
        const next = error?.kind ? error : {kind: 'other', message: String(error)};
        if (JSON.stringify(next) !== JSON.stringify(this.state.error)) changed = true;
        this.state.error = next;
      } finally {
        this.listBusy = false;
        if (this.state.loading) { this.state.loading = false; changed = true; }
        if (changed) cx.notify();
        if (this.listQueued) { this.listQueued = false; this.reloadList(cx, true); }
      }
    });
  }
  reloadDetail(cx) {
    if (this.detailBusy) { this.detailQueued = true; return; }
    const issue = this.state.issues.find(i => i.uid === this.state.selected); if (!issue) return;
    const target = issue.qualified_id, uid = issue.uid;
    const context = this.context;
    this.detailBusy = true;
    cx.spawn(async cx => {
      let changed = false;
      try {
        const detail = await run(exec, showArgs(target), context);
        if (context === this.context && this.state.selected === uid && this.state.issues.some(i => i.uid === uid && i.qualified_id === target)) {
          changed = JSON.stringify(this.state.detail) !== JSON.stringify(detail) || Boolean(this.state.detailError);
          const selectedComment = this.state.detail?.comments?.[this.state.commentIndex]?.uid;
          const index = selectedComment ? detail.comments?.findIndex(comment => comment.uid === selectedComment) : -1;
          this.state.detail = detail; this.state.detailError = null;
          this.state.commentIndex = index >= 0 ? index : Math.max(0, Math.min(this.state.commentIndex, (detail.comments?.length || 1) - 1));
        }
      } catch (error) {
        if (context === this.context && this.state.selected === uid) { const message = error.message || String(error); changed = this.state.detailError !== message; this.state.detailError = message; }
      } finally {
        this.detailBusy = false; if (changed) cx.notify();
        if (this.detailQueued) { this.detailQueued = false; this.reloadDetail(cx); }
      }
    });
  }
  key(event, cx) {
    const key = event.keystroke, s = this.state;
    if (event.is_held && ['n', 'shift-n', 'e', 'x', 'c', 't', 'r', 'shift-r'].includes(key)) return;
    const actions = {n:'create', 'shift-n':'child', e:'edit', x:'close', c:'comment', t:'claim', r:'reopen'};
    if (actions[key]) { this.act(actions[key], cx, null, s.focus === 'detail'); return; }
    if (key === 'shift-r' && s.focus === 'detail' && s.tab === 'comments') { this.act('reply', cx, s.detail?.comments?.[s.commentIndex], true); return; }
    if (key === 'ctrl-r') { this.refresh(cx); return; }
    if (key === 'tab') { if (s.focus === 'detail') this.back(cx); else { s.focus = 'detail'; cx.notify(); } return; }
    if (s.focus === 'detail') {
      if (key === 'escape') { this.back(cx); return; }
      else if (key === 'left' || key === 'right') s.tab = s.tab === 'comments' ? 'links' : 'comments';
      else if (s.tab === 'comments' && (key === 'up' || key === 'down')) {
        const count = s.detail?.comments?.length || 0;
        s.commentIndex = Math.max(0, Math.min(count - 1, s.commentIndex + (key === 'up' ? -1 : 1)));
      }
      cx.notify(); return;
    }
    const index = s.rows.findIndex(row => row.issue.uid === s.selected), row = s.rows[index];
    if (key === 'up' || key === 'k' || key === 'down' || key === 'j') {
      const next = Math.max(0, Math.min(s.rows.length - 1, index + (key === 'up' || key === 'k' ? -1 : 1)));
      this.select(s.rows[next]?.issue, cx);
    } else if (key === 'enter' && row) { s.focus = 'detail'; cx.notify(); }
    else if (row && (key === 'left' || key === 'h')) {
      if (row.hasChildren && !s.folded.has(row.issue.uid)) this.toggle(row.issue, cx);
      else this.follow(row.issue.parent, cx), s.focus = 'list';
    } else if (row && (key === 'right' || key === 'l') && s.folded.has(row.issue.uid)) this.toggle(row.issue, cx);
  }
  render(cx) {
    if (this.card) {
      if (this.noticeSignature && JSON.stringify(this.card.values()) !== this.noticeSignature) {
        this.noticeSignature = null; this.duplicate = null; this.retryConfirmation = null;
        this.cardStatus.notice = null; this.cardStatus.remedy = null;
      }
      const status = this.cardStatus;
      return this.card.render(status, theme(), {save: cx => this.saveCard(cx), cancel: () => { if (!this.cardStatus.busy) closeOverlay(this.cardProps.overlay); }});
    }
    const changed = shared('kata-herdr.changed');
    if (!checking() && changed !== this.changed) {
      this.changed = changed;
      if (!this.sharedRefreshPending) {
        this.sharedRefreshPending = true;
        cx.timer.after(0, cx => { this.sharedRefreshPending = false; this.reloadList(cx, true); });
      }
    }
    const s = this.state, t = theme(), h = this.handlers;
    let body = h_flex().flex_1().min_h(0).min_w(0);
    if (!s.lastOk && (s.loading || s.error) || s.lastOk && !s.issues.length) body = body.child(renderEmpty(s, t, h));
    else {
      if (s.wide || s.focus === 'list') body = body.child(renderList(s, t, h));
      if (s.wide || s.focus === 'detail') body = body.child(renderDetail(s, t, h));
    }
    const warning = renderConnectionWarning(s, t, h);
    return v_flex().id('kata').size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .track_focus(this.handle).on_key_down((event, cx) => this.key(event, cx))
      .on_size_change((size, cx) => { if (size.width !== s.size.width || size.height !== s.size.height) { s.size = size; s.wide = size.width >= 900; cx.notify(); } })
      .child(renderHeader(s, t, h)).when(Boolean(warning), el => el.child(warning)).child(body).child(renderFooter(s, t, h));
  }
}
