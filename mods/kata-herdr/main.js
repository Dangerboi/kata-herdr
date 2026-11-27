import { View, div } from 'gpui-kit';
import { h_flex, v_flex, VirtualListScrollHandle, Input, InputState } from 'gpui-base';
import { checking, closeOverlay, exec, focused, nextCommand, notify, openOverlay, panes, knownAgents, run as runCommand, props as herdrProps, readTextFile, setShared, shared, spaces, terminals, theme } from 'herdr';
import { resolveFolder, canRecover, recoveredFolder } from './lib/folder.js';
import { run, listAll, showArgs, requirePlanningDates } from './lib/kata.js';
import { visibleRows, nest, flatten, reveal } from './lib/tree.js';
import { renderList } from './view/list.js';
import { renderDetail } from './view/detail.js';
import { renderHeader, renderFooter, renderEmpty, renderConnectionWarning } from './view/chrome.js';
import { readCollection, activeProject, localDay, statusValues } from './lib/collections.js';
import { readViews, saveView, deleteView, VIEWS_KEY } from './lib/filters.js';
import { createMenu, releaseMenu, openMenu, menuKey, renderMenu, renderMenuOverlay, renderContextBar, contextChips } from './view/collections.js';
import { OpenIssueCard } from './cards/open-issue.js';
import { renderBoard, boardColumns, cursorOf, DRAG_SLOP } from './view/board.js';
import { lanesFor, moveLane, NO_LANE, DONE } from './lib/lanes.js';
import { renderAgentPicker, agentPickerKey, AGENT_PICKER_WIDTH, installedAgents, canStart, agentTabName, agentTask } from './view/agent-picker.js';
import { workerState, runningCount, renderWorkerRow, renderWorkerDetail, WORKER_ARGS, WORKER_POLL_MS, WORKER_POPUP } from './view/worker.js';
import { FilterCard, ViewCard } from './cards/collection.js';
import { actionArgs, changedFields } from './lib/actions.js';
import { CARD_WIDTH, cardProps, openCard, successTitle, failureTitle } from './cards/index.js';
import { conflictNotice, duplicateNotice, remedyLabel } from './cards/copy.js';

const uncertain = error => error.code === 'daemon_unavailable' || error.exitCode == null && error.kind !== 'missing';
const compatibleFilters = (filters, key) => statusValues(key).includes(filters.status) ? filters : {...filters, status: ''};
import { createOperatorSession } from './lib/operator-session.js';
import { createToken, safeError, uncertainWrite } from './lib/operator.js';
import { pageKey } from './pages/frame.js';
import { renderCredentials, credentialsSpec } from './pages/credentials.js';
import { renderDaemons, daemonsSpec } from './pages/daemons.js';
import { renderFederation, federationSpec } from './pages/federation.js';
import { renderConfig, configSpec } from './pages/config.js';

export default class Kata extends View {
  init(initial, cx) {
    const props = {...(initial || {}), ...(herdrProps() || {})};
    if (props.view === 'worker') { this.initWorker(props, cx); return; }
    if (props.agentPicker) { this.initAgentPicker(props, cx); return; }
    if (props.card) { this.initCard(props, cx); return; }
    const initialFocus = focused(), initialPanes = panes();
    const location = props.issue ? {folder: props.folder || spaces().find(s => s.id === props.space && (s.machine ?? null) === (props.machine ?? null))?.folder || '', machine: props.machine ?? null} : resolveFolder(props, initialFocus, initialPanes, spaces());
    this.props = props;
    this.link = props.issue;
    this.space = props.space ?? initialFocus?.space;
    this.recoverable = canRecover(props, initialFocus, initialPanes);
    this.ownPane = null;
    this.context = {...location, kata_home: props.kata_home, ...(props.daemon ? {daemon: props.daemon} : {})};
    this.explicitLocation = Object.hasOwn(props, 'folder') || Object.hasOwn(props, 'machine');
    this.layoutBoard = props.view === 'board';
    this.board = {enabled: this.layoutBoard, empty: null, drag: null, pending: new Set(), notice: null};
    this.page = {limit: 0};
    this.minute = Math.floor(Date.now() / 60000);
    this.state = {size: {width: 0, height: 0}, wide: false, project: '', issues: [], rows: [], selected: null,
      folded: new Set(), detail: null, foreign: null, detailError: null, tab: 'comments', focus: 'list',
      loading: false, error: null, lastOk: null, commentIndex: 0, collection: props.view === 'inbox' ? {view: 'inbox'} : {view: 'folder'}, projects: [], folderProject: null, views: [], viewsError: null, filters: {status: '', owner: '', labels: []}, text: '', counts: {shown: 0, total: 0}, activeView: null};
    this.instance = `${Date.now()}-${Math.random()}`;
    this.state.menu = createMenu(cx);
    this.search = InputState.new({placeholder: 'Search'});
    this.searching = false;
    this.generation = 0;
    this.detailVersion = 0;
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
      openMenu: cx => openMenu(this.state, cx),
      openPage: (name, cx) => this.openPage(name, cx),
      openCollection: (key, cx) => this.openCollection(key, cx),
      openView: (view, cx) => { this.state.filters = view.filters; this.state.text = view.text; this.openCollection(view.base, cx, view.name); },
      closeMenu: cx => { this.state.menu.open = false; this.handle.focus(); cx.notify(); },
      newView: cx => this.openCollectionCard('view', cx),
      editView: (view, cx) => this.openCollectionCard('view', cx, view),
      clearFilters: cx => { this.state.filters = {status: '', owner: '', labels: []}; this.state.text = ''; this.invalidate(cx); },
      removeFilter: (item, cx) => { if (item.kind === 'text') this.state.text = ''; else if (item.kind === 'label') this.state.filters = {...this.state.filters, labels: this.state.filters.labels.filter(x => x !== item.value)}; else this.state.filters = {...this.state.filters, [item.kind]: ''}; this.invalidate(cx); },
    };
    this.operator = this.makeOperator(cx);
    this.operatorPage = null; this.operatorPages = [];
    if (checking()) return;
    this.changed = shared('kata-herdr.changed');
    if (!this.layoutBoard || this.context.folder) this.reloadList(cx);
    cx.timer.every(this.layoutBoard ? 15000 : 5000, cx => this.tick(cx));
    cx.spawn(async cx => { for (;;) this.paletteCommand(await nextCommand(), cx); });
  }
  paletteCommand(command, cx) {
    if (command === 'focus') { this.handle.focus(); this.recoverContext(cx, true); return; }
    if (command === 'refresh') { this.refresh(cx); return; }
    const focus = focused(), all = panes();
    const copies = all.filter(p => p.mod === 'kata-herdr');
    const focusedCopy = copies.find(p => p.pane === focus?.pane && p.tab === focus?.tab);
    // The host broadcasts commands and does not expose a proven per-copy ID.
    // A remembered focus command can carry another pane's current host focus.
    const recipient = focusedCopy && copies.length === 1;
    if (!recipient) {
      if (command === 'agent' || command === 'open-issue') {
        this.state.paletteNotice = command === 'agent'
          ? 'Use W in the Kata pane with the selected Issue.'
          : copies.length > 1 ? 'Close other Kata panes, focus the remaining pane, then try Open Issue again.' : 'Focus the Kata pane, then try Open Issue again.';
        cx.notify();
      }
      return;
    }
    this.state.paletteNotice = null;
    if (command === 'agent') this.openAgentPicker(cx);
    else if (command === 'open-issue') this.openIssueCard(focusedCopy.pane, focus.space);
  }
  initWorker(props, cx) {
    this.workerProps = props; this.workerContext = null; this.workerRuns = null; this.workerVersion = 0;
    this.syncWorkerContext(cx);
    if (checking()) return;
    this.refreshWorker(cx);
    cx.timer.every(WORKER_POLL_MS, cx => { this.syncWorkerContext(cx); this.refreshWorker(cx); });
  }
  syncWorkerContext(cx) {
    const next = {...resolveFolder(this.workerProps, focused(), panes(), spaces()), kata_home:this.workerProps.kata_home};
    if (JSON.stringify(next) === JSON.stringify(this.workerContext)) return false;
    this.workerContext = next; this.workerRuns = null; this.workerVersion++; return true;
  }
  refreshWorker(cx) {
    if (this.workerBusy) { this.workerQueued = true; return; }
    this.workerBusy = true;
    const context = {...this.workerContext}, version = this.workerVersion;
    cx.spawn(async cx => {
      try { const runs = runningCount(await run(exec, WORKER_ARGS, context)); if (version === this.workerVersion) this.workerRuns = runs; }
      catch (error) { if (version === this.workerVersion) this.workerRuns = {error}; }
      finally { this.workerBusy = false; cx.notify(); if (this.workerQueued) { this.workerQueued = false; this.refreshWorker(cx); } }
    });
  }
  renderWorker(cx) {
    if (!checking()) {
      const next = {...resolveFolder(this.workerProps, focused(), panes(), spaces()), kata_home:this.workerProps.kata_home};
      if (JSON.stringify(next) !== JSON.stringify(this.workerContext) && !this.workerContextPending) {
        this.workerContextPending = true;
        cx.timer.after(0, cx => { this.workerContextPending = false; if (this.syncWorkerContext(cx)) this.refreshWorker(cx); });
      }
    }
    let worker; try { worker = workerState(terminals(), this.workerContext.machine); } catch { worker = workerState(null); }
    const state = {worker, runs:this.workerRuns, machine:this.workerContext.machine};
    if (this.workerProps.detail) return renderWorkerDetail(state, theme(), {close:() => closeOverlay(this.workerProps.overlay)});
    return renderWorkerRow(state, theme(), {open:() => openOverlay({mod:'kata-herdr', kind:'popup', ...WORKER_POPUP, props:{view:'worker', detail:true, ...this.workerContext}})});
  }
  makeOperator(cx) {
    return createOperatorSession({exec, run, readTextFile,
      readViews: async () => { const value = shared(VIEWS_KEY); if (value == null) return null; const views = readViews(value).views; if (views.length !== value.views.length) throw new Error('Invalid saved view records'); return views; },
      onChange: () => cx.notify(), onCredentialRead: () => { this.lastCredentialRead = Date.now(); }, onMutation: () => setShared('kata-herdr.changed', `${Date.now()}-${Math.random()}`)}, this.context);
  }
  openPage(name, cx) {
    if (this.operatorPage === name) return;
    if (this.operatorPage) this.operatorPages.push({name: this.operatorPage, cursor: this.operator.input().cursor});
    this.operatorPage = name;
    const pending = this.operator.open(name); cx.spawn(async () => pending); cx.notify();
  }
  closePage(cx) {
    const previous = this.operatorPages.pop();
    if (previous) { this.operatorPage = previous.name; const pending = this.operator.open(previous.name, previous.cursor); cx.spawn(async () => pending); }
    else { this.operator.leave(); this.operatorPage = null; this.handle.focus(); }
    cx.notify();
  }
  pageIntent(intent, cx) {
    const input = this.operator.input();
    if (intent.type === 'back') this.closePage(cx);
    else if (intent.type === 'refresh') cx.spawn(async () => this.operator.refresh());
    else if (intent.type === 'move') { this.operator.select(input.cursor + intent.delta); cx.notify(); }
    else if (intent.type === 'action') this.pageAction(intent.name, input.rows[input.cursor], cx);
    else if (intent.type === 'cancel') this.operator.cancel();
    else if (intent.type === 'confirm') cx.spawn(async () => this.operator.confirm());
  }
  pageAction(name, row, cx) {
    if (name === 'create') { const issue = this.state.foreign || this.state.issues.find(i => i.uid === this.state.selected); this.openCard('token', {issue}); }
    else if (name === 'revoke') this.operator.ask(row);
    else if (name === 'switch' && row) cx.spawn(async cx => {
      const base = this.context, generation = this.generation;
      const result = await this.operator.stageSwitch(row.name, context => this.readSwitchInitial(context));
      if (this.context !== base || this.generation !== generation || !result.ok) return;
      this.resetContext(result.context); this.switchSeed = result.initial ? {...result.initial, generation: this.generation} : null; this.operator.refresh(); this.reloadList(cx, true); cx.notify();
    });
  }
  async readSwitchInitial(context) {
    const catalog = await run(exec, ['projects', 'list'], context);
    if (!Array.isArray(catalog.projects)) throw new Error('Invalid project list response');
    const projects = catalog.projects.filter(p => p.active !== false);
    const filters = {status:'', owner:'', labels:[]};
    let folderRows, diagnosis, unbound = false;
    const rowsByQuery = {};
    const read = collection => readCollection({readAll: async query => { const rows = await listAll(exec, context, query); rowsByQuery[JSON.stringify(query)] = rows; if (collection.view === 'folder') folderRows = rows; return rows; }, projects, collection, filters, text:'', today:localDay(new Date())});
    try {
      await read({view:'folder'});
      if (!folderRows.length) diagnosis = await run(exec, ['daemon', 'diagnose'], context);
    } catch (error) {
      if (error.kind !== 'unbound') throw error;
      unbound = true; await read({view:'all-open'});
    }
    return {catalog, rowsByQuery, diagnosis, unbound};
  }
  initAgentPicker(props, cx) {
    this.pickerProps = props;
    this.picker = {issue: props.issue, folder: props.folder, agents: null, selected: null, busy: false, loadError: null, error: null};
    this.handle = cx.focus_handle();
    this.pickerHandlers = {
      select: (key, cx) => { this.picker.selected = key; cx.notify(); },
      cancel: () => closeOverlay(props.overlay),
      start: (key, cx) => this.startAgent(key, cx),
      retry: cx => this.loadAgents(cx),
    };
    if (!checking()) { this.handle.focus(); this.loadAgents(cx); }
  }
  loadAgents(cx) {
    this.picker.agents = null; this.picker.loadError = null; cx.notify();
    cx.spawn(async cx => {
      try { this.picker.agents = await knownAgents({on: this.pickerProps.machine}); }
      catch (error) { this.picker.agents = null; this.picker.loadError = error.message || String(error); }
      cx.notify();
    });
  }
  selectedIssue() {
    const s = this.state;
    if (this.boardVisible() && s.focus === 'list') return this.boardCursor().issue;
    return s.foreign ? (s.detail?.issue && {...s.detail.issue, qualified_id:s.foreign.qualified_id}) : s.issues.find(i => i.uid === s.selected);
  }
  openAgentPicker(cx) {
    this.state.paletteNotice = null;
    const issue = this.selectedIssue();
    openOverlay({mod: 'kata-herdr', kind: 'popup', width: AGENT_PICKER_WIDTH, height: 360,
      props: {agentPicker: true, issue, folder: this.context.folder, machine: this.context.machine, kata_home: this.context.kata_home, daemon: this.context.daemon, space: this.space}});
  }
  startAgent(key, cx) {
    const s = this.picker, issue = s.issue;
    const agent = installedAgents(s).find(a => a.key === key);
    if (!canStart(s) || !agent) return;
    s.busy = true; s.error = null; cx.notify();
    cx.spawn(async cx => {
      try {
        const latest = (await run(exec, showArgs(issue.qualified_id), {folder: this.pickerProps.folder, machine: this.pickerProps.machine, kata_home: this.pickerProps.kata_home, daemon: this.pickerProps.daemon})).issue;
        if (!latest || latest.uid !== issue.uid || latest.status !== 'open') { if (latest?.uid === issue.uid) s.issue = {...latest, qualified_id: issue.qualified_id}; throw new Error(latest?.status === 'closed' && latest.uid === issue.uid ? 'This Issue is closed.' : 'Issue is no longer available.'); }
        const resolved = {...latest, qualified_id: issue.qualified_id};
        runCommand('tab.new', {name: agentTabName(resolved), ...(this.pickerProps.space ? {space: this.pickerProps.space} : {}), ...(this.pickerProps.folder ? {folder: this.pickerProps.folder} : {}), argv: agent.run, task: agentTask(resolved, this.pickerProps.daemon)});
        closeOverlay(this.pickerProps.overlay);
      } catch (error) { s.error = error.message || String(error); }
      finally { s.busy = false; cx.notify(); }
    });
  }
  recoverContext(cx, addressed = false) {
    const focus = focused();
    if (addressed && focus?.pane) this.ownPane = focus.pane;
    if (!this.recoverable) return;
    if (!focus?.pane || !(addressed || this.handle.is_focused() || this.ownPane === focus.pane)) return;
    const location = recoveredFolder(this.props, focus, panes(), spaces());
    if (!location || location.folder === this.context.folder && location.machine === this.context.machine) return;
    const collection = this.state.collection, filters = this.state.filters, text = this.state.text;
    this.resetContext({...location, kata_home: this.context.kata_home});
    if (!this.unboundContext) Object.assign(this.state, {collection, filters, text});
    if (this.operatorPage) this.operator?.refresh();
    if (this.unboundContext) { this.state.collection = {view: 'folder'}; this.unboundContext = false; }
    this.recoverable = false;
    Object.assign(this.state, {project: '', folderProject: null, issues: [], rows: [], selected: null, folded: new Set(), detail: null, detailError: null, error: null, lastOk: null});
    cx.notify();
    this.reloadList(cx, true);
    return true;
  }
  refresh(cx) { if (!this.recoverContext(cx)) this.reloadList(cx, true); }
  tick(cx) {
    // The host does not expose pane visibility; an open Credentials page polls even when hidden.
    if (this.operatorPage === 'credentials' && Date.now() - (this.lastCredentialRead || 0) >= 30000) { this.lastCredentialRead = Date.now(); cx.spawn(async () => this.operator.refresh()); }
    if (this.layoutBoard) { this.syncBoardContext(cx); this.reloadList(cx, true); return; }
    const minute = Math.floor(Date.now() / 60000);
    if (minute !== this.minute) { this.minute = minute; cx.notify(); }
    if (this.unboundContext || ['folder', 'project'].includes(this.state.collection?.view) || Date.now() - (this.lastAggregateRead || 0) >= 30000) this.reloadList(cx);
  }
  initCard(props, cx) {
    this.card = props.card === 'open-issue' ? new OpenIssueCard(props, cx) : props.card === 'filter' ? new FilterCard(props, cx) : props.card === 'view' ? new ViewCard(props, cx) : openCard(props, cx);
    this.cardProps = props;
    this.context = {folder: props.folder, machine: props.machine, kata_home: props.kata_home, daemon: props.daemon};
    this.cardStatus = {busy: false, error: null, notice: null, remedy: null};
  }
  async close() { this.operator?.leave(); this.card?.release(); releaseMenu(this.state?.menu); this.search?.release(); }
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
    if (status.busy || status.completed || card.kind === 'token' && status.outcomeUnknown) return;
    status.error = null;
    const invalid = card.invalid();
    if (invalid) { status.error = invalid; cx.notify(); return; }
    const data = card.values();
    if (card.kind === 'token' && this.completedTokenDrafts?.has(JSON.stringify(data))) {
      status.notice = 'This token was already created. Change the draft before creating another token.'; cx.notify(); return;
    }
    if (card.kind === 'filter' || card.kind === 'view') {
      try {
        if (card.kind === 'view') setShared(VIEWS_KEY, saveView(shared(VIEWS_KEY), data.view, data.previousName));
        setShared('kata-herdr.collection-result', {target: this.cardProps.target, nonce: Math.random(), kind: card.kind, data});
        closeOverlay(this.cardProps.overlay);
      } catch (error) { status.error = error.message || String(error); cx.notify(); }
      return;
    }
    if (card.kind === 'open-issue') {
      const typed = card.value?.('ref') ?? data.ref;
      const changed = () => (card.value?.('ref') ?? card.values().ref) !== typed;
      status.notice = null; status.busy = true; cx.notify();
      cx.spawn(async cx => {
        try {
          await run(exec, showArgs(data.ref), this.context);
          runCommand('pane.split', {pane: this.cardProps.pane, direction: 'right', mod: 'kata-herdr', props: {...(this.context.folder ? {folder: this.context.folder} : {}), machine: this.context.machine, ...(this.context.daemon ? {daemon: this.context.daemon} : {}), space: this.cardProps.space, issue: data.ref}});
          if (changed()) status.notice = 'Issue opened. Your changed reference is ready to open.';
          else closeOverlay(this.cardProps.overlay);
        } catch (error) {
          if (changed()) status.notice = `Could not open ${data.ref}: ${error.message || String(error)}. Your changed reference is still here.`;
          else status.error = error.message || String(error);
        }
        finally { status.busy = false; cx.notify(); }
      });
      return;
    }
    if (card.kind === 'token') {
      const draft = card.draftSignature?.() ?? JSON.stringify(data);
      status.busy = true; status.error = null; cx.notify();
      cx.spawn(async cx => {
        try {
          await createToken((args, context) => run(exec, args, context), this.context, data);
          setShared('kata-herdr.changed', `${Date.now()}-${Math.random()}`);
          const signature = JSON.stringify(data);
          (this.completedTokenDrafts ||= new Set()).add(signature);
          if ((card.draftSignature?.() ?? JSON.stringify(card.values())) === draft) closeOverlay(this.cardProps.overlay);
          else { status.busy = false; status.notice = 'Token created. Your changed draft has been kept; review it before creating another token.'; cx.notify(); }
        } catch (error) {
          if (uncertainWrite(error)) { status.outcomeUnknown = true; setShared('kata-herdr.changed', `${Date.now()}-${Math.random()}`); }
          status.error = safeError(error, 'create').message; status.busy = false; cx.notify();
        }
      }); return;
    }
    const signature = JSON.stringify(data);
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
          if (card.kind === 'create' && (data.parent || this.cardProps.projectUid)) {
            const parent = data.parent ? (await run(exec, showArgs(data.parent), this.context)).issue : null;
            if (data.parent && !parent?.project_uid) throw new Error('Cannot resolve parent project');
            const catalog = await run(exec, ['projects', 'list'], this.context);
            const project = activeProject(catalog.projects || [], parent?.project_uid || this.cardProps.projectUid);
            if (!project) throw new Error('Project is no longer active');
            data.project = project.name;
          }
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
  openIssueCard(pane, space) {
    openOverlay({mod: 'kata-herdr', kind: 'dialog', modal: true, width: CARD_WIDTH, height: 0.8, props: {card: 'open-issue', project: this.state.project, ...this.context, space, pane}});
  }
  openCard(kind, target = {}) {
    const props = cardProps(kind, target);
    openOverlay({mod: 'kata-herdr', kind: 'dialog', modal: true, width: CARD_WIDTH, height: 0.8,
      props: {...props, ...this.context, ...(kind === 'create' && this.state.collection?.view === 'project' ? {projectUid: this.state.collection.projectUid} : {})}});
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
    const s = this.state, selected = this.selectedIssue(), detail = s.detail?.issue;
    const issue = selected && (s.foreign || fromDetail) && detail?.uid === selected.uid ? {...selected, ...detail, qualified_id: selected.qualified_id || detail.qualified_id} : selected;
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
  rebuild() {
    const s = this.state;
    s.rows = (s.groups || []).flatMap(group => {
      const single = s.groups.length === 1 && (group.id === 'inbox' || group.id === 'project' || group.id === 'folder');
      return [...(single ? [] : [{kind: 'group', id: `group:${group.id}`, title: group.title, count: group.issues.length}]), ...flatten(nest(group.issues, true), s.folded)];
    });
  }
  invalidate(cx) {
    const s = this.state, saved = s.views?.find(v => v.name === s.activeView);
    if (saved && (JSON.stringify(saved.filters) !== JSON.stringify(s.filters) || saved.text !== s.text)) s.activeView = null;
    this.generation++; this.reloadList(cx, true);
  }
  openCollection(key, cx, activeView = null) {
    this.link = null;
    this.detailVersion++;
    this.unboundContext = false;
    if (this.board) { this.board.empty = null; this.board.drag = null; }
    const s = this.state; s.collection = {...key};
    if (s.activeView && !activeView) { s.filters = {status: '', owner: '', labels: []}; s.text = ''; }
    if (!activeView) s.filters = compatibleFilters(s.filters, key);
    s.activeView = activeView; s.selected = null; s.foreign = null; s.detail = null; s.detailError = null; s.issues = []; s.rows = []; s.groups = []; s.counts = {shown: 0, total: 0};
    this.invalidate(cx); cx.notify();
  }
  readSharedViews() {
    try { this.state.views = readViews(shared(VIEWS_KEY)).views; this.state.viewsError = null; }
    catch (error) { this.state.views = []; this.state.viewsError = error.message || String(error); }
    const s = this.state, saved = s.views.find(view => view.name === s.activeView);
    if (s.activeView && (!saved || saved.base.view !== s.collection.view || saved.base.projectUid !== s.collection.projectUid || JSON.stringify(saved.filters) !== JSON.stringify(s.filters) || saved.text !== s.text)) s.activeView = null;
  }
  openCollectionCard(kind, cx, previous = null) {
    this.readSharedViews();
    if (kind === 'view' && !previous && this.state.collection?.view === 'folder' && (!this.state.folderProject || this.state.error || this.state.loading)) {
      notify({title: 'Cannot save view', body: 'The folder project could not be resolved. Refresh and try again.', level: 'error'}); return;
    }
    openOverlay({mod: 'kata-herdr', kind: 'dialog', modal: true, width: CARD_WIDTH, height: 0.8,
      props: {card: kind, target: this.instance, base: this.state.collection?.view === 'folder' && this.state.folderProject ? {view: 'project', projectUid: this.state.folderProject.uid} : this.state.collection, folderProject: this.state.folderProject, filters: this.state.filters, text: this.state.text, previous, names: this.state.views.map(v => v.name), projects: this.state.projects, ...this.context}});
  }
  select(issue, cx) {
    if (issue && this.board) this.board.empty = null;
    if (!issue || (this.state.selected === issue.uid && !this.state.foreign)) return;
    this.detailVersion++;
    this.state.foreign = null; this.state.selected = issue.uid; this.state.detail = null; this.state.detailError = null;
    this.state.commentIndex = 0;
    this.reloadDetail(cx);
    this.scrollToIssue(issue);
    cx.notify();
  }
  scrollToIssue(issue) {
    const index = this.state.rows.findIndex(row => row.issue?.uid === issue.uid);
    if (index >= 0) this.state.listScroll.scroll_to_item(index);
  }
  toggle(issue, cx) {
    const folded = this.state.folded;
    if (folded.has(issue.uid)) folded.delete(issue.uid); else folded.add(issue.uid);
    this.rebuild();
    const visible = this.state.rows.filter(row => row.issue).map(row => row.issue.uid);
    if (!visible.includes(this.state.selected)) { const next = visibleRows(this.state.issues, this.state.rows, this.state.selected).selected; this.select(this.state.issues.find(i => i.uid === next), cx); }
    cx.notify();
  }
  reveal(issue) {
    reveal(this.state.issues, issue, this.state.folded);
    this.rebuild();
  }
  back(cx) {
    if (this.state.foreign) {
      this.detailVersion++;
      this.state.foreign = null; this.state.detail = null; this.state.detailError = null;
      this.reloadDetail(cx);
    }
    this.state.focus = 'list'; cx.notify();
  }
  follow(ref, cx) {
    const qualified = ref?.qualified_id || (typeof ref === 'string' ? ref : null);
    const issue = this.state.issues.find(i => (ref?.uid && i.uid === ref.uid) || (qualified && i.qualified_id === qualified) || (typeof ref === 'string' && !ref.includes('#') && i.short_id === ref));
    if (issue) { this.reveal(issue); this.select(issue, cx); this.state.focus = 'detail'; cx.notify(); return; }
    if (qualified) {
      this.detailVersion++;
      this.state.foreign = {qualified_id: qualified, short_id: ref?.short_id || qualified.split('#').pop()};
      this.state.detail = null; this.state.detailError = null; this.state.focus = 'detail';
      this.reloadDetail(cx); cx.notify();
    }
  }
  syncBoardContext(cx) {
    if (this.explicitLocation) return false;
    const next = {...resolveFolder({}, focused(), panes(), spaces()), kata_home:this.context.kata_home};
    if (next.folder === this.context.folder && next.machine === this.context.machine) next.daemon = this.context.daemon;
    if (JSON.stringify(next) === JSON.stringify(this.context)) return false;
    this.resetContext(next); if (this.operatorPage) this.operator?.refresh();
    cx.notify(); return true;
  }
  resetContext(next) {
    this.context = next; this.operator?.setContext(next); this.generation++; this.detailVersion++; this.navigationVersion = (this.navigationVersion || 0) + 1;
    this.pages = {}; this.returnState = null; this.switchSeed = null;
    Object.assign(this.state, {collection: null, activeView: null, views: [], viewsError: null, projects: [], folderProject: null, projectRow: null, filters: {status:'', owner:'', labels:[]}, text:'', issues: [], groups: [], rows: [], selected: null, folded: new Set(), detail: null, detailError: null, foreign: null, lastOk: null, error: null, project: ''});
    if (this.board) Object.assign(this.board, {empty: null, drag: null, notice: null});
  }
  reloadList(cx, manual = false) {
    if (this.listBusy) { if (manual) this.listQueued = true; return; }
    this.listBusy = true; if (!this.state.lastOk || manual) { this.state.loading = true; cx.notify(); }
    const generation = this.generation, context = {...this.context};
    const seed = this.switchSeed?.generation === generation ? this.switchSeed : null; this.switchSeed = null;
    const current = () => generation === this.generation && JSON.stringify(context) === JSON.stringify(this.context);
    cx.spawn(async cx => {
      let resolvedLinkVersion = null;
      try {
        const link = this.link;
        const [catalogRead, linked] = link
          ? await Promise.all([seed ? Promise.resolve({value: seed.catalog}) : run(exec, ['projects', 'list'], context).then(value => ({value}), error => ({error})), run(exec, showArgs(link), context).then(value => ({value}), error => ({error}))])
          : [{value: seed?.catalog ?? await run(exec, ['projects', 'list'], context)}, null];
        if (!current()) return;
        let linkedSelected = false;
        if (link && this.link === link && linked?.value?.issue?.short_id && linked.value.issue.project_uid) {
          const issue = linked.value.issue;
          this.link = null; this.detailVersion++; resolvedLinkVersion = this.detailVersion;
          this.state.foreign = {qualified_id: link, short_id: issue.short_id, linkedUid: issue.uid, projectUid: issue.project_uid};
          this.state.detail = linked.value; this.state.detailError = null; this.state.commentIndex = 0; this.state.focus = 'detail';
          this.state.collection = {view: 'project', projectUid: issue.project_uid};
          linkedSelected = true;
        }
        if (catalogRead.error) throw catalogRead.error;
        const catalog = catalogRead.value;
        const projects = (catalog.projects || []).filter(p => p.active !== false);
        const linkedProject = linked?.value && projects.find(p => p.uid === linked.value.issue?.project_uid);
        let collection = linkedProject ? {view: 'project', projectUid: linkedProject.uid} : this.unboundContext ? {view:'folder'} : this.state.collection || {view: 'folder'};
        if (['today', 'upcoming', 'deadlines'].includes(collection.view)) {
          await requirePlanningDates(exec, context);
          if (!current()) return;
        }
        const filters = this.state.filters, text = this.state.text;
        let actor = '';
        if (filters.owner === '@me') { const identity = await run(exec, ['whoami'], context); actor = identity.actor; }
        this.pages ||= {};
        let folderRows;
        const read = (key, cached) => readCollection({readAll: async query => {
          const rows = cached ?? seed?.rowsByQuery[JSON.stringify(query)] ?? await listAll(exec, context, query, this.pages[JSON.stringify(query)] ||= {limit: 0});
          if (key.view === 'folder') folderRows = rows;
          return rows;
        }, projects, collection: key, filters, text, actor, today: localDay(new Date())});
        let result;
        let folderProject = null;
        try {
          if (seed?.unbound && collection.view === 'folder') throw {kind:'unbound'};
          result = await read(collection);
        }
        catch (error) {
          if (!current()) return;
          if (collection.view !== 'folder' || error.kind !== 'unbound') throw error;
          this.unboundContext = true; collection = {view: 'all-open'}; result = await read(collection);
        }
        if (!current()) return;
        if (collection.view === 'folder') {
          const uid = folderRows.length
            ? (folderRows.every(row => row.project_uid && row.project_uid === folderRows[0].project_uid) ? folderRows[0].project_uid : null)
            : (seed?.diagnosis ?? await run(exec, ['daemon', 'diagnose'], context)).project_uid;
          folderProject = activeProject(projects, uid);
          if (folderProject && this.layoutBoard && this.board.enabled) {
            collection = {view:'project', projectUid:folderProject.uid};
            const totalUnknown = result.total === null;
            result = await read(collection, folderRows);
            if (totalUnknown) result.total = null;
          }
        }
        if (!current()) return;
        const previousLane = this.boardVisible() ? this.boardCursor().lane : null;
        const s = this.state; s.projects = projects; s.collection = collection;
        if (folderProject) s.folderProject = folderProject;
        s.projectRow = collection.view === 'project' ? projects.find(p => p.uid === collection.projectUid) : null;
        if (collection.view === 'folder') { s.folderProject = folderProject; this.unboundContext = false; }
        if (!['folder', 'project'].includes(collection.view)) this.lastAggregateRead = Date.now();
        const changed = JSON.stringify(s.groups) !== JSON.stringify(result.groups);
        s.issues = result.issues; s.groups = result.groups; s.counts = {shown: result.issues.length, total: result.total};
        if (changed) this.rebuild();
        const retained = s.foreign;
        if (retained?.linkedUid && collection.view === 'project' && collection.projectUid === retained.projectUid) {
          const row = s.issues.find(i => i.uid === retained.linkedUid && i.project_uid === retained.projectUid);
          if (row) { this.detailVersion++; s.foreign = null; s.selected = row.uid; this.reveal(row); this.scrollToIssue(row); }
        }
        if (!linkedSelected && link && this.link === link) {
          this.link = null;
          notify({title: 'Could not open Issue', body: linked?.error?.message || 'Issue project is unavailable.', level: 'error'});
        }
        if (linkedSelected) { /* the resolving show already supplied detail */ }
        else if (s.foreign) { if (!s.issues.some(i => i.uid === s.selected)) s.selected = null; this.reloadDetail(cx); }
        else if (!s.issues.some(i => i.uid === s.selected)) {
          s.selected = null; s.detail = null;
          const column = this.boardVisible() && previousLane != null ? this.boardColumns().find(c => c.key === previousLane) : null;
          if (column) { if (column.issues.length) this.select(column.issues[0], cx); else this.board.empty = column.key; }
          else if (s.issues.length && this.board?.empty == null) this.select(s.rows.find(row => row.issue)?.issue, cx);
        } else { if (changed && !s.rows.some(row => row.issue?.uid === s.selected)) this.reveal(s.issues.find(i => i.uid === s.selected)); this.reloadDetail(cx); }
        s.project = result.project?.name || (collection.view === 'folder' ? s.folderProject?.name : '') || ''; s.lastOk = Date.now(); s.error = null;
      } catch (error) {
        if (current()) {
          this.state.error = error?.kind ? error : {kind: 'other', message: error.message || String(error)};
          if (error?.code === 'daemon_api_too_old' && ['today','upcoming','deadlines'].includes(this.state.collection?.view)) {
            Object.assign(this.state, {issues:[], groups:[], rows:[], selected:null, detail:null, lastOk:null});
          } else if (resolvedLinkVersion === null || resolvedLinkVersion !== this.detailVersion) this.reloadDetail(cx);
        }
      }
      finally {
        this.listBusy = false; this.state.loading = false; cx.notify();
        if (this.listQueued) { this.listQueued = false; this.reloadList(cx); }
      }
    });
  }
  reloadDetail(cx) {
    if (this.detailBusy) { this.detailQueued = true; return; }
    const issue = this.state.foreign || this.state.issues.find(i => i.uid === this.state.selected); if (!issue) return;
    const target = issue.qualified_id || issue.short_id, generation = this.generation, detailVersion = this.detailVersion, context = {...this.context};
    this.detailBusy = true;
    cx.spawn(async cx => {
      let changed = false;
      try {
        const detail = await run(exec, showArgs(target), context);
        if (generation === this.generation && detailVersion === this.detailVersion && JSON.stringify(context) === JSON.stringify(this.context) && (this.state.foreign || this.state.issues.find(i => i.uid === this.state.selected))?.qualified_id === target) {
          changed = JSON.stringify(this.state.detail) !== JSON.stringify(detail) || Boolean(this.state.detailError);
          const selectedComment = this.state.detail?.comments?.[this.state.commentIndex]?.uid;
          const index = selectedComment ? detail.comments?.findIndex(comment => comment.uid === selectedComment) : -1;
          this.state.detail = detail; this.state.detailError = null;
          this.state.commentIndex = index >= 0 ? index : Math.max(0, Math.min(this.state.commentIndex, (detail.comments?.length || 1) - 1));
        }
      } catch (error) {
        if (generation === this.generation && detailVersion === this.detailVersion && JSON.stringify(context) === JSON.stringify(this.context) && (this.state.foreign || this.state.issues.find(i => i.uid === this.state.selected))?.qualified_id === target) { const message = error.message || String(error); changed = this.state.detailError !== message; this.state.detailError = message; }
      } finally {
        this.detailBusy = false; if (changed) cx.notify();
        if (this.detailQueued) { this.detailQueued = false; this.reloadDetail(cx); }
      }
    });
  }
  clearSelection() {
    this.detailVersion++; Object.assign(this.state, {selected:null, foreign:null, detail:null, detailError:null});
  }
  boardVisible() { return this.board?.enabled && this.state.collection?.view === 'project' && !!this.state.projectRow && this.state.projectRow.uid === this.state.collection.projectUid; }
  boardColumns() { return boardColumns(this.state.issues, lanesFor(this.state.projectRow), localDay(new Date())); }
  boardCursor() { return cursorOf(this.boardColumns(), this.state.selected, this.board.empty); }
  boardMove(issue, from, to, cx) {
    if (!this.boardVisible() || !issue || from === to || from === DONE || this.board.pending.has(issue.uid)) return;
    const config = lanesFor(this.state.projectRow);
    if (config.error) { this.board.notice = `Lane configuration: ${config.error}`; cx.notify(); return; }
    if (to === DONE) { this.openCard('close', {issue}); return; }
    const ref = issue.qualified_id || (this.state.project && issue.short_id ? `${this.state.project}#${issue.short_id}` : null);
    if (!ref) { this.board.notice = 'Cannot move: Issue reference unavailable'; cx.notify(); return; }
    const context = {...this.context}, generation = this.generation, uid = issue.uid, projectUid = this.state.projectRow.uid;
    this.board.pending.add(uid); this.board.notice = null; cx.notify();
    cx.spawn(async cx => {
      const result = await moveLane(run, exec, context, ref, from, to, [...config.labels], projectUid);
      this.board.pending.delete(uid);
      setShared('kata-herdr.changed', `${Date.now()}-${Math.random()}`);
      if (generation !== this.generation || projectUid !== this.state.collection?.projectUid || JSON.stringify(context) !== JSON.stringify(this.context)) { cx.notify(); return; }
      if (result.issue?.uid === uid && result.issue.project_uid === projectUid) this.state.issues = this.state.issues.map(i => i.uid === uid ? {...i, ...result.issue} : i);
      if (result.error || result.refreshError) this.board.notice = [result.error && `Move failed: ${result.error.message || result.error}`, result.refreshError && `Refresh failed: ${result.refreshError.message || result.refreshError}`, result.refreshError ? 'Labels: unknown' : result.issue && `Labels: ${(result.issue.labels || []).join(', ') || '(none)'}`].filter(Boolean).join(' · ');
      this.generation++; this.reloadList(cx); cx.notify();
    });
  }
  boardIntents() {
    return {
      drag: (e, cx) => { this.handle.focus(); this.board.drag = {uid:e.uid, from:e.lane, start:e.position, at:e.local, active:false, over:e.lane}; cx.notify(); },
      move: (e, cx) => { const d = this.board.drag; if (!d) return; if (e.position && d.start) { d.active ||= Math.hypot(e.position.x-d.start.x, e.position.y-d.start.y) > DRAG_SLOP; d.at = e.local; } cx.notify(); },
      hover: (e, cx) => { const d = this.board.drag; if (d) { if (e.hovered) d.over = e.lane; else if (d.over === e.lane) d.over = null; cx.notify(); } },
      drop: (_e, cx) => { const d = this.board.drag; this.board.drag = null; if (d?.active && d.over != null) this.boardMove(this.state.issues.find(i => i.uid === d.uid), d.from, d.over, cx); cx.notify(); },
      cancel: (_e, cx) => { this.board.drag = null; cx.notify(); },
      select: (issue, cx) => { this.handle.focus(); this.state.focus = 'list'; this.select(issue, cx); cx.notify(); },
      open: (issue, cx) => { this.select(issue, cx); this.state.focus = 'detail'; cx.notify(); },
      choose: (lane, cx) => { this.handle.focus(); this.state.focus = 'list'; const col = this.boardColumns().find(c => c.key === lane); if (col?.issues.length) this.select(col.issues[0], cx); else { this.clearSelection(); this.board.empty = lane; } cx.notify(); },
    };
  }
  boardKey(key, event, cx) {
    key = ({h:'left', j:'down', k:'up', l:'right'})[key] ?? key;
    const columns = this.boardColumns(), b = this.board, cursor = this.boardCursor(), index = Math.max(0, columns.findIndex(c => c.key === cursor.lane)), col = columns[index];
    const issue = cursor.issue;
    if (key === 'escape') { b.drag = null; cx.notify(); return true; }
    if (key === 'left' || key === 'right') { const next = columns[Math.max(0, Math.min(columns.length-1, index + (key === 'left' ? -1 : 1)))]; if (next.issues.length) this.select(next.issues[0], cx); else { this.clearSelection(); b.empty = next.key; } cx.notify(); return true; }
    if (key === 'up' || key === 'down') { const n = col.issues.findIndex(i => i.uid === issue?.uid); this.select(col.issues[Math.max(0, Math.min(col.issues.length-1, n + (key === 'up' ? -1 : 1)))], cx); return true; }
    if (['shift-,', 'shift-.', '<', '>'].includes(key) && !event.is_held) { const source = columns.findIndex(c => c.issues.some(i => i.uid === issue?.uid)); const dest = columns[source + (key === 'shift-,' || key === '<' ? -1 : 1)]; if (source >= 0 && dest) this.boardMove(issue, columns[source].key, dest.key, cx); return true; }
    if (key === 'enter') { if (issue) { this.state.focus = 'detail'; cx.notify(); } return true; }
    return false;
  }
  key(event, cx) {
    const key = event.keystroke, s = this.state;
    const issue = this.boardVisible() && s.focus === 'list' ? this.boardCursor().issue : s.foreign ? s.detail?.issue : s.issues.find(i => i.uid === s.selected);
    if (this.searching) {
      if (key === 'enter') { s.text = this.search.value().trim(); this.searching = false; this.handle.focus(); this.invalidate(cx); cx.stop_propagation(); }
      else if (key === 'escape') { this.searching = false; this.handle.focus(); cx.notify(); cx.stop_propagation(); }
      return;
    }
    if (this.operatorPage) {
      const input = this.operator.input();
      const spec = {credentials: credentialsSpec, daemons: daemonsSpec(input.status_display), federation: federationSpec, config: configSpec}[this.operatorPage];
      const intent = pageKey(key, input, spec);
      if (intent) { if (!event.is_held || intent.type === 'move') this.pageIntent(intent, cx); cx.stop_propagation?.(); }
      else if (!input.confirm && !event.is_held) { const page = {'shift-c':'credentials', 'shift-d':'daemons', 'shift-f':'federation', 'shift-k':'config'}[key]; if (page) { this.openPage(page, cx); cx.stop_propagation?.(); } }
      return;
    }
    if (s.menu?.open) { menuKey(event, s, this.handlers, cx); return; }
    const page = {'shift-c':'credentials', 'shift-d':'daemons', 'shift-f':'federation', 'shift-k':'config'}[key];
    if (page && !event.is_held) { this.openPage(page, cx); return; }
    if ((key === 'b' || key === '5') && !event.is_held) { this.board.enabled = !this.boardVisible(); if (this.board.enabled && s.collection?.view !== 'project' && s.folderProject) this.openCollection({view:'project', projectUid:s.folderProject.uid}, cx); else this.reloadList(cx, true); s.focus = 'list'; cx.notify(); return; }
    if (this.boardVisible() && s.focus === 'list' && this.boardKey(key, event, cx)) return;
    if ((key === 'w' || key === 'shift-w') && !event.is_held) { this.openAgentPicker(cx); return; }
    if (key === '/' ) { this.searching = true; this.search.set_value(s.text); this.search.focus(); cx.notify(); return; }
    if (key === 'shift-s') { const values = statusValues(s.collection); s.filters = {...s.filters, status: values[(values.indexOf(s.filters.status) + 1) % values.length]}; this.invalidate(cx); return; }
    if (key === 'shift-g') { this.openCollectionCard('filter', cx); return; }
    if (key === 'shift-x') { this.handlers.clearFilters(cx); return; }
    if (key === 'shift-p') { openMenu(s, cx, 'projects'); return; }
    if (key === 'shift-i') { this.openCollection({view: 'inbox'}, cx); return; }
    if (key === 'escape' && s.focus === 'list') { openMenu(s, cx); return; }
    if (event.is_held && ['n', 'shift-n', 'e', 'x', 'c', 't', 'r', 'shift-r'].includes(key)) return;
    const actions = {n:'create', 'shift-n':'child', e:'edit', x:'close', c:'comment', t:'claim', r:'reopen'};
    if (actions[key]) { this.act(actions[key], cx, null, s.focus === 'detail'); return; }
    if (key === 'shift-r' && s.focus === 'detail' && s.tab === 'comments') { this.act('reply', cx, s.detail?.comments?.[s.commentIndex], true); return; }
    if (key === 'ctrl-r') { this.refresh(cx); return; }
    if (key === 'tab' && this.boardVisible() && s.focus === 'list' && !issue) return;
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
    const index = s.rows.findIndex(row => row.issue?.uid === s.selected), row = s.rows[index];
    if (key === 'up' || key === 'k' || key === 'down' || key === 'j') {
      const step = key === 'up' || key === 'k' ? -1 : 1;
      let next = index + step; while (next >= 0 && next < s.rows.length && !s.rows[next].issue) next += step;
      this.select(s.rows[next]?.issue, cx);
    } else if (key === 'enter' && row) { s.focus = 'detail'; cx.notify(); }
    else if (row && (key === 'left' || key === 'h')) {
      if (row.hasChildren && !s.folded.has(row.issue.uid)) this.toggle(row.issue, cx);
      else this.follow(row.issue.parent, cx), s.focus = 'list';
    } else if (row && (key === 'right' || key === 'l') && s.folded.has(row.issue.uid)) this.toggle(row.issue, cx);
  }
  render(cx) {
    if (this.workerProps) return this.renderWorker(cx);
    if (this.picker) return div().track_focus(this.handle).on_key_down((event, cx) => agentPickerKey(event, this.picker, this.pickerHandlers, cx)).child(renderAgentPicker(this.picker, theme(), this.pickerHandlers));
    if (this.card) {
      if (this.noticeSignature && JSON.stringify(this.card.values()) !== this.noticeSignature) {
        this.noticeSignature = null; this.duplicate = null; this.retryConfirmation = null;
        this.cardStatus.notice = null; this.cardStatus.remedy = null;
      }
      const status = this.cardStatus;
      return this.card.render(status, theme(), {save: cx => this.saveCard(cx), delete: cx => { try { setShared(VIEWS_KEY, deleteView(shared(VIEWS_KEY), this.card.previous.name)); closeOverlay(this.cardProps.overlay); } catch (error) { this.cardStatus.error = error.message || String(error); cx.notify(); } }, cancel: () => { if (!this.cardStatus.busy) closeOverlay(this.cardProps.overlay); }});
    }
    if (this.layoutBoard && !this.explicitLocation && !checking()) {
      const next = {...resolveFolder({}, focused(), panes(), spaces()), kata_home:this.context.kata_home};
      if ((next.folder !== this.context.folder || next.machine !== this.context.machine) && !this.boardContextPending) {
        this.boardContextPending = true;
        cx.timer.after(0, cx => { this.boardContextPending = false; if (this.syncBoardContext(cx)) this.reloadList(cx, true); });
      }
    }
    const changed = shared('kata-herdr.changed');
    if (!checking() && changed !== this.changed) {
      this.changed = changed;
      if (!this.sharedRefreshPending) {
        this.sharedRefreshPending = true;
        cx.timer.after(0, cx => { this.sharedRefreshPending = false; this.reloadList(cx, true); if (this.operatorPage === 'credentials') cx.spawn(async () => this.operator.refresh()); });
      }
    }
    this.readSharedViews();
    const result = shared('kata-herdr.collection-result');
    if (result?.target === this.instance && result.nonce !== this.resultNonce) {
      this.resultNonce = result.nonce;
      if (result.kind === 'filter') { this.state.filters = compatibleFilters(result.data.filters, this.state.collection); this.state.text = result.data.text; this.invalidate(cx); }
      else if (result.kind === 'view') { const view = result.data.view; this.state.filters = view.filters; this.state.text = view.text; this.openCollection(view.base, cx, view.name); }
    }
    const s = this.state, t = theme(), h = this.handlers;
    if (s.activeView && !s.views.some(view => view.name === s.activeView)) s.activeView = null;
    if (this.operatorPage) {
      const input = {...this.operator.input(), wide: s.wide};
      const handlers = {back: cx => this.closePage(cx), refresh: cx => cx.spawn(async () => this.operator.refresh()), select: (i, cx) => { this.operator.select(i); cx.notify(); }, action: (name, row, cx) => this.pageAction(name, row, cx), confirm: cx => this.pageIntent({type:'confirm'}, cx), cancel: cx => this.pageIntent({type:'cancel'}, cx)};
      const render = {credentials: renderCredentials, daemons: renderDaemons, federation: renderFederation, config: renderConfig}[this.operatorPage];
      return div().id('kata').size_full().track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx)).on_size_change((size, cx) => { s.size = size; s.wide = size.width >= 900; cx.notify(); }).child(render(input, t, handlers));
    }
    let body = h_flex().h_full().flex_1().min_h(0).min_w(0);
    if (this.boardVisible() && (s.focus === 'list' || s.wide)) {
      const columns = this.boardColumns();
      const config = lanesFor(s.projectRow);
      body = body.child(renderBoard({...this.board, lane: this.boardCursor().lane, notice: config.error ? `Lane configuration: ${config.error}` : this.board.notice, filtered: contextChips(s).length > 0, width: s.size.width, columns, selected: s.selected}, t, this.boardIntents()));
      if (s.wide && s.focus === 'detail') body = body.child(renderDetail(s, t, h));
    } else if ((!s.lastOk && (s.loading || s.error) || s.lastOk && !s.issues.length) && !s.foreign) body = body.child(renderEmpty(s, t, h));
    else {
      if (s.wide || s.focus === 'list') body = body.child(!s.lastOk && (s.loading || s.error) ? renderEmpty(s, t, h) : renderList(s, t, h));
      if (s.wide || s.focus === 'detail') body = body.child(renderDetail(s, t, h));
    }
    const warning = renderConnectionWarning(s, t, h);
    const content = h_flex().flex_1().min_h(0).min_w(0).relative().when(Boolean(renderMenu(s, t, h)), el => el.child(renderMenu(s, t, h))).child(body).when(Boolean(renderMenuOverlay(s, t, h)), el => el.child(renderMenuOverlay(s, t, h)));
    return v_flex().id('kata').size_full().min_h(0).bg(t.background).text_color(t.foreground).text_size(13)
      .track_focus(this.handle).on_key_down((event, cx) => this.key(event, cx))
      .on_size_change((size, cx) => { if (size.width !== s.size.width || size.height !== s.size.height) { s.size = size; s.wide = size.width >= 900; cx.notify(); } })
      .child(renderHeader(s, t, h)).child(renderContextBar(s, t, h)).when(Boolean(s.paletteNotice), el => el.child(h_flex().px(14).py(4).gap(8).text_size(12).text_color(t.ansi3)
        .child(div().flex_1().child(s.paletteNotice))
        .child(div().id('kata-dismiss-palette-notice').cursor_pointer().on_click((_e, cx) => { s.paletteNotice = null; cx.notify(); }).child('×'))))
      .when(this.searching, el => el.child(div().px(14).child(Input.new(this.search).h(28).w_full()))).when(Boolean(warning), el => el.child(warning)).child(content).child(renderFooter(s, t, h));
  }
}
