// Runs the kata CLI with --json where the context says (folder, machine, KATA_HOME) and reads its answer. The Worker block
// reads cron runs with it, and the Open Kata issue… dialog looks an Issue up. A failure throws {message}: kata's own error
// message when it gave one.

export const showArgs = ref => ['show', '--', ref];
export const projectArgs = id => ['projects', 'show', '--', String(id)];

/** The project#id serve opens an Issue by, from `kata show` and `kata projects show` answers. */
export function issueRef(shown, project) {
  const name = project?.project?.name, id = shown?.issue?.short_id;
  if (!name || !id) throw {message: 'kata named no Project or short id for this Issue'};
  return `${name}#${id}`;
}

export async function run(exec, args, ctx) {
  let result;
  try {
    const separator = args.indexOf('--');
    const argv = separator < 0 ? [...args, '--json'] : [...args.slice(0, separator), '--json', ...args.slice(separator)];
    result = ctx.kata_home
      ? await exec('env', [`KATA_HOME=${ctx.kata_home}`, 'kata', ...argv], {cwd: ctx.folder, on: ctx.machine})
      : await exec('kata', argv, {cwd: ctx.folder, on: ctx.machine});
  } catch (error) {
    throw {message: String(error)};
  }
  return parse(result);
}

export function parse(result) {
  if (result.code !== 0) {
    let error;
    try { error = JSON.parse(result.stderr).error; } catch { /* plain stderr */ }
    const message = error?.message || result.stderr || `kata exited ${result.code}`;
    throw {message: message.split('\n')[0], code: error?.code, kind: error?.kind};
  }
  let value;
  try { value = JSON.parse(result.stdout); } catch { throw {message: 'Invalid kata JSON output'}; }
  if (value.kata_api_version !== 1) throw {message: `Unsupported kata JSON version: ${value.kata_api_version ?? 'missing'}`};
  return value;
}
