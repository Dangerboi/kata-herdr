// Nonvisual controller for pages/frame.js. The caller owns navigation, rendering,
// confirmation, scheduling and applying a successful staged daemon switch.
import {parse} from './toml.js';
import {listTokens, createToken, revokeToken, readFederation, readDaemonStatus, daemonCatalogDisplay} from './operator.js';

const actions = {credentials: ['create', 'revoke'], daemons: ['switch'], federation: [], config: []};
const fresh = page => ({status: 'loading', rows: [], cursor: 0, asOf: null, refreshing: false,
  error: null, actions: actions[page], confirm: null, notice: null});
// Project known refusals onto fixed messages. Never surface CLI text or fields.
const safeError = (error, operation) => {
  const text = String(error?.message ?? '').toLowerCase();
  if (operation === 'create') {
    if (/outcome is ambiguous|creation outcome is ambiguous|could not be revoked/.test(text)) return {kind:'ambiguous', message:'The token may have been created. Check the credentials list and revoke it if necessary before retrying.'};
    if (text === 'an absolute token file path is required') return {kind:'refused', message:'Enter an absolute path for a new token file.'};
    if (error?.code === 'invalid_token_expiration') return {kind:'refused', message:'Enter a positive lifetime in whole seconds, such as 1h.'};
    if (error?.code === 'issue_subtree_tokens_unsupported') return {kind:'unsupported', message:'The selected daemon does not support issue-scoped tokens.'};
    if (/file exists|^token file .* already exists$/.test(text)) return {kind:'refused', message:'The token file already exists. Choose a new path.'};
    if (/not a valid issue ref|issue.*not found|project.*not found/.test(text)) return {kind:'refused', message:'Check that the Issue reference exists on the selected daemon.'};
    if (/permission denied|read-only file system|no such file or directory/.test(text)) return {kind:'refused', message:'Check that the token file destination exists and is writable.'};
  }
  const kind = error?.kind === 'unreachable' || /unreachable|connection refused|connection reset/.test(text) ? 'unreachable'
    : /permission denied|forbidden|unauthorized/.test(text) ? 'denied'
    : /unknown command|unknown flag|not supported|unsupported/.test(text) ? 'unsupported'
    : /enoent|not found|no such file/.test(text) ? 'missing' : 'other';
  return {kind, message: kind === 'unreachable' ? 'The selected daemon could not be reached.' : 'The operation could not be completed.'};
};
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
 * create(input), revoke(id), stageSwitch(name). All asynchronous results are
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
  async function mutate(fn, success, operation) {
    if (page !== 'credentials') return {ok: false, error: {kind: 'refused', message: 'Credentials are not open.'}};
    const e = epoch, ctx = {...context};
    try {
      await fn(ctx);
      onMutation();
      if (e !== epoch) return {ok: false, stale: true};
      state = {...state, notice: {tone: 'ok', text: success}}; emit();
      await refresh();
      return e === epoch ? {ok: true} : {ok: false, stale: true};
    } catch (error) {
      if (e !== epoch) return {ok: false, stale: true};
      return {ok: false, error: safeError(error, operation)};
    }
  }
  return {
    open(name) { if (!actions[name]) throw new Error('Unknown operator page'); ++epoch; ++request; page = name; state = fresh(name); emit(); return refresh(); },
    leave() { ++epoch; ++request; page = null; state = null; emit(); },
    setContext(next) { ++epoch; ++request; context = {...next}; if (page) { state = fresh(page); emit(); } },
    input: snapshot,
    select(index) { if (state) { state = {...state, cursor: Math.max(0, Math.min(Number(index) || 0, state.rows.length - 1))}; emit(); } },
    refresh,
    create(input) { return mutate(async ctx => {
      if (!input?.tokenFile?.startsWith('/') || input.tokenFile.endsWith('/')) throw new Error('An absolute token file path is required');
      await createToken(runner, ctx, input);
    }, 'Token created.', 'create'); },
    revoke(id) { return mutate(ctx => revokeToken(runner, ctx, id), 'Token revoked.'); },
    async stageSwitch(name) {
      if (page !== 'daemons' || !state.rows.some(row => row.name === name)) return {ok: false, error: {kind: 'refused', message: 'Select a configured daemon.'}};
      const e = epoch, r = ++switchRequest, next = {...context, daemon: name};
      const current = () => e === epoch && r === switchRequest && page === 'daemons';
      try {
        const status = await readDaemonStatus(runner, next);
        if (!current()) return {ok: false, stale: true};
        const selected = status.selected;
        const matches = selected?.profile ? selected.profile === name : selected?.source === 'daemon_flag';
        if (selected?.state !== 'ready' || !matches) return {ok: false, error: {kind: 'unreachable', message: 'The selected daemon is not ready.'}};
        return {ok: true, context: next, status_display: status};
      } catch (error) { return current() ? {ok: false, error: safeError(error)} : {ok: false, stale: true}; }
    },
  };
}
