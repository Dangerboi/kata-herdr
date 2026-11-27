const defaultQuery = ['list', '--status', 'all'];
export const listArgs = (cursor, limit = 1, query = defaultQuery) => [...query, '--sort', 'created', '--limit', String(limit), ...(cursor ? ['--cursor', cursor] : [])];
export const showArgs = ref => ['show', '--', ref];

export async function run(exec, args, ctx) {
  let result;
  try {
    const separator = args.indexOf('--');
    const argv = separator < 0 ? [...args, '--json'] : [...args.slice(0, separator), '--json', ...args.slice(separator)];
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
    throw {kind: classify(error || {exitCode: result.code}), code: error?.code, exitCode: result.code, message: message.split('\n')[0]};
  }
  let value;
  try { value = JSON.parse(result.stdout); } catch (error) {
    throw {kind: 'other', message: 'Invalid kata JSON output'};
  }
  if (value.kata_api_version !== 1) throw {kind: 'other', message: `Unsupported kata JSON version: ${value.kata_api_version ?? 'missing'}`};
  return value;
}
export function classify(error, launch = false) {
  if (launch) return /cannot start .+: program not found/i.test(String(error)) ? 'missing' : 'other';
  if (error?.code === 'project_not_initialized') return 'unbound';
  if (error?.code === 'daemon_unavailable') return 'unreachable';
  return 'other';
}
export async function listAll(exec, ctx, query = defaultQuery) {
  const issues = [];
  let cursor;
  for (;;) {
    const page = await run(exec, listArgs(cursor, 1, query), ctx);
    if (!Array.isArray(page.issues)) throw {kind: 'other', message: 'Invalid kata list response'};
    if (typeof page.complete !== 'boolean') throw {kind: 'other', message: 'Cannot verify kata list completeness'};
    issues.push(...page.issues);
    if (page.complete) return issues;
    if (!page.next_cursor) throw {kind: 'other', message: 'Incomplete kata list: cursor pagination unavailable'};
    cursor = page.next_cursor;
  }
}
