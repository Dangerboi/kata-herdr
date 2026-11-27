// Nonvisual controller for pages/frame.js. The caller owns navigation, rendering,
// scheduling and applying a successful staged daemon switch.
import {parse} from './toml.js';
import {listTokens, revokeToken, readFederation, readDaemonStatus, daemonCatalogDisplay, safeError} from './operator.js';

const actions = {credentials: ['create', 'revoke'], daemons: ['switch'], federation: [], config: []};
const fresh = page => ({status: 'loading', rows: [], cursor: 0, asOf: null, refreshing: false,
  error: null, actions: actions[page], confirm: null, notice: null});
const join = (base, leaf) => `${base.replace(/\/+$/, '')}/${leaf}`;

// Kata resolves KATA_HOME first, then HOME/.kata. The environment belongs to
// the execution machine, not necessarily the machine hosting the Herdr UI.
export async function kataConfigPath(exec, context = {}) {
  const options = {cwd: context.folder, on: context.machine};
  const env = context.kata_home ? null : await exec('printenv', ['KATA_HOME'], options);
  if (env && env.code !== 0 && env.code !== 1) throw new Error('Cannot resolve Kata home');
  let dir = context.kata_home || (env?.code === 0 ? env.stdout.replace(/\n$/, '') : '');
  if (!dir) {
    const home = await exec('printenv', ['HOME'], options);
    if (home.code !== 0 || !home.stdout.trim()) throw new Error('Cannot resolve Kata home');
    dir = join(home.stdout.replace(/\n$/, ''), '.kata');
  }
  if (!dir.startsWith('/')) {
    if (!context.folder?.startsWith('/')) throw new Error('Cannot resolve relative Kata home');
    dir = join(context.folder, dir);
  }
  return join(dir, 'config.toml');
}

const summary = (label, count, noun) => ({label, status: 'ok', summary: `${count} ${count === 1 ? noun : noun + 's'}`, detail: ''});
const broken = label => ({label, status: 'broken', summary: 'cannot be read', detail: 'The file could not be read or parsed.'});
const missing = label => ({label, status: 'not created', summary: 'not created', detail: 'The file does not exist yet.'});

/**
 * createOperatorSession({exec, run, readTextFile, readViews, now, onChange}, context)
 * run(exec, args, context) is the common JSON CLI boundary. readViews(context)
 * returns the saved views array, or null when absent.
 * open(page), leave(), setContext(context), refresh(), select(index), input(),
 * ask(row), cancel(), confirm(), stageSwitch(name). All asynchronous results are
 * discarded when the page/context changes or a newer refresh starts.
 */
export function createOperatorSession(deps, initialContext = {}) {
  const {exec, run, readTextFile, readViews, now = Date.now, onChange = () => {}, onMutation = () => {}} = deps;
  let context = {...initialContext}, page = null, state = null, epoch = 0, request = 0, switchRequest = 0;
  const emit = () => onChange();
  const valid = (e, r) => e === epoch && r === request && page !== null;
  const runner = (args, ctx) => run(exec, args, ctx);
  const snapshot = () => state && {...state, rows: state.rows.slice(), actions: state.actions.slice()};
  const readCatalog = async ctx => {
    const path = await kataConfigPath(exec, ctx);
    const text = await readTextFile(path, {on: ctx.machine});
    if (text === null) return {rows: [], missing: true};
    const config = parse(text);
    if (config.daemon !== undefined && !Array.isArray(config.daemon)) throw new Error('Invalid daemon catalog');
    return {rows: daemonCatalogDisplay(config), missing: false};
  };
  async function refresh() {
    if (!page) return null;
    const e = epoch, r = ++request, selected = page, ctx = {...context};
    state = {...state, refreshing: true, status: state.asOf === null ? 'loading' : 'ready', error: null}; emit();
    try {
      let rows, extra = {};
      if (selected === 'credentials') rows = await listTokens(runner, ctx);
      else if (selected === 'federation') rows = await readFederation(runner, ctx);
      else if (selected === 'daemons') {
        const [catalog, status] = await Promise.all([readCatalog(ctx), readDaemonStatus(runner, ctx).catch(() => null)]);
        rows = catalog.rows;
        if (ctx.daemon && status?.selected?.source === 'daemon_flag' && !status.selected.profile && rows.some(row => row.name === ctx.daemon)) status.selected.profile = ctx.daemon;
        extra.status_display = status;
      } else {
        const results = await Promise.allSettled([readCatalog(ctx), readViews(ctx)]);
        const [catalog, views] = results;
        rows = [catalog.status === 'rejected' ? broken('Kata config') : catalog.value.missing ? missing('Kata config') : summary('Kata config', catalog.value.rows.length, 'daemon'),
          views.status === 'rejected' ? broken('Saved views') : views.value === null ? missing('Saved views') : Array.isArray(views.value) ? summary('Saved views', views.value.length, 'view') : broken('Saved views')];
      }
      if (!valid(e, r)) return null;
      state = {...state, ...extra, rows, cursor: Math.max(0, Math.min(state.cursor, rows.length - 1)), status: 'ready', refreshing: false, asOf: now(), error: null}; emit();
    } catch (error) {
      if (!valid(e, r)) return null;
      state = {...state, status: 'error', refreshing: false, error: safeError(error)}; emit();
    }
    return snapshot();
  }
  return {
    open(name, cursor = 0) { if (!actions[name]) throw new Error('Unknown operator page'); ++epoch; ++request; page = name; state = {...fresh(name), cursor}; emit(); return refresh(); },
    leave() { ++epoch; ++request; page = null; state = null; emit(); },
    setContext(next) { ++epoch; ++request; context = {...next}; if (page) { state = fresh(page); emit(); } },
    input: snapshot,
    select(index) { if (state) { state = {...state, cursor: Math.max(0, Math.min(Number(index) || 0, state.rows.length - 1))}; emit(); } },
    refresh,
    ask(row) { if (page === 'credentials' && row && !row.revoked_at && state.rows.includes(row)) { state = {...state, notice: null, confirm: {id: row.id, text: `Revoke token ${row.name || row.id}?`}}; emit(); } },
    cancel() { if (state) { state = {...state, confirm: null}; emit(); } },
    async confirm() {
      if (page !== 'credentials' || !state.confirm) return {ok: false};
      const id = state.confirm.id, e = epoch, ctx = {...context};
      state = {...state, confirm: null}; emit();
      try {
        await revokeToken(runner, ctx, id); onMutation();
        if (e !== epoch) return {ok: false, stale: true};
        state = {...state, notice: {tone: 'ok', text: 'Token revoked.'}}; emit();
        await refresh(); return e === epoch ? {ok: true} : {ok: false, stale: true};
      } catch (error) {
        if (e !== epoch) return {ok: false, stale: true};
        state = {...state, notice: {tone: 'error', text: safeError(error).message}}; emit();
        return {ok: false};
      }
    },
    async stageSwitch(name) {
      if (page !== 'daemons' || !state.rows.some(row => row.name === name)) return {ok: false, error: {kind: 'refused', message: 'Select a configured daemon.'}};
      const e = epoch, r = ++switchRequest, next = {...context, daemon: name};
      const current = () => e === epoch && r === switchRequest && page === 'daemons';
      try {
        const status = await readDaemonStatus(runner, next);
        if (!current()) return {ok: false, stale: true};
        const selected = status.selected;
        const matches = selected?.profile ? selected.profile === name : selected?.source === 'daemon_flag';
        if (selected?.state !== 'ready' || !matches) { state = {...state, notice: {tone: 'error', text: 'The selected daemon is not ready.'}}; emit(); return {ok: false}; }
        return {ok: true, context: next, status_display: status};
      } catch (error) { if (!current()) return {ok: false, stale: true}; state = {...state, notice: {tone: 'error', text: safeError(error).message}}; emit(); return {ok: false}; }
    },
  };
}
