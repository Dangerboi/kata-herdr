const defaultQuery = ['list', '--status', 'all'];
export const listArgs = (cursor, limit = 0, query = defaultQuery) => [...query, '--sort', 'created', '--limit', String(limit), ...(cursor ? ['--cursor', cursor] : [])];
export const showArgs = ref => ['show', '--', ref];

export async function requirePlanningDates(exec, ctx) {
  const health = await run(exec, ['health'], ctx);
  const version = health.api_schema_version;
  const parts = typeof version === 'string' && /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (parts && (Number(parts[1]) > 0 || Number(parts[2]) >= 36)) return;
  const detail = parts ? `this daemon reports ${version}` : 'this daemon does not report projected dates';
  throw {kind:'other', code:'daemon_api_too_old', message:`Today, Upcoming and Deadlines need Kata daemon API 0.36.0 or newer; ${detail}. Update kata and restart its daemon, or open All Open.`};
}

// QuickJS need not provide TextEncoder. Count UTF-8 bytes, including the
// replacement used when the transport cuts a multibyte sequence short.
function utf8Bytes(text) {
  const encoded = encodeURIComponent(text);
  let escapes = 0;
  // Bound temporary arrays when most of the output is non-ASCII.
  for (let i = 0; i < encoded.length; i += 65536) escapes += encoded.slice(i, i + 65536).split('%').length - 1;
  return encoded.length - 2 * escapes;
}
const outputCap = 8 * 1024 * 1024;

export async function run(exec, args, ctx) {
  let result;
  try {
    const separator = args.indexOf('--');
    const command = separator < 0 ? [...args, '--json'] : [...args.slice(0, separator), '--json', ...args.slice(separator)];
    const argv = ctx.daemon ? [`--daemon=${ctx.daemon}`, ...command] : command;
    result = ctx.kata_home
      ? await exec('env', [`KATA_HOME=${ctx.kata_home}`, 'kata', ...argv], {cwd: ctx.folder, on: ctx.machine})
      : await exec('kata', argv, {cwd: ctx.folder, on: ctx.machine});
  } catch (error) {
    const message = String(error);
    throw {kind: classify(error, true), message};
  }
  return parse(result);
}
export function parse(result) {
  if (result.code !== 0) {
    let error;
    try { error = JSON.parse(result.stderr).error; } catch { /* plain stderr */ }
    const message = error?.message || result.stderr || `kata exited ${result.code}`;
    const candidates = (Array.isArray(error?.data?.candidates) ? error.data.candidates : [])
      .map(c => c?.qualified_id).filter(ref => typeof ref === 'string' && ref.trim() && !/[\x00-\x1f\x7f-\x9f]/.test(ref));
    throw {kind: classify(error || {exitCode: result.code}), code: error?.code, exitCode: result.code, message: message.split('\n')[0], candidates};
  }
  let value;
  try { value = JSON.parse(result.stdout); } catch (error) {
    const bytes = utf8Bytes(result.stdout || '');
    const capped = bytes >= outputCap && bytes <= outputCap + 2;
    throw {kind: 'other', message: 'Invalid kata JSON output', capped};
  }
  if (value.kata_api_version !== 1) throw {kind: 'other', message: `Unsupported kata JSON version: ${value.kata_api_version ?? 'missing'}`};
  return value;
}
export function classify(error, launch = false) {
  if (launch) return /cannot start .+: program not found|`herdr\.exec`: cannot run .+: No such file or directory \(os error 2\)/i.test(String(error)) ? 'missing' : 'other';
  if (error?.code === 'project_not_initialized') return 'unbound';
  if (error?.code === 'daemon_unavailable') return 'unreachable';
  return 'other';
}
export async function listAll(exec, ctx, query = defaultQuery, page = {limit: 0}) {
  const issues = [];
  let cursor, limit = page.limit ?? 0;
  for (;;) {
    let result;
    try { result = await run(exec, listArgs(cursor, limit, query), ctx); }
    catch (error) {
      if (!error?.capped) throw error;
      if (limit === 1) throw {kind: 'other', message: 'Kata list output exceeds the 8 MiB transport limit for a single issue', limit: true};
      page.limit = limit = limit === 0 ? 64 : Math.max(1, Math.floor(limit / 2));
      continue;
    }
    if (!Array.isArray(result.issues)) throw {kind: 'other', message: 'Invalid kata list response'};
    if (typeof result.complete !== 'boolean') throw {kind: 'other', message: 'Cannot verify kata list completeness'};
    issues.push(...result.issues);
    if (result.complete) return issues;
    if (!result.next_cursor) throw {kind: 'other', message: 'Incomplete kata list: cursor pagination unavailable'};
    cursor = result.next_cursor;
  }
}
