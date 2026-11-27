// A missing exit code means the command may have committed before its reply was lost.
export const uncertainWrite = error => error?.kind === 'ambiguous' || (error?.exitCode == null && error?.kind !== 'missing') || error?.code === 'daemon_unavailable' || /outcome is ambiguous|could not be revoked|connection reset|broken pipe|timed? ?out/i.test(String(error?.message ?? ''));

// Project known refusals onto fixed messages. Never surface CLI text or fields.
export const safeError = (error, operation) => {
  const text = String(error?.message ?? '').toLowerCase();
  if (operation === 'create') {
    if (uncertainWrite(error)) return {kind:'ambiguous', message:'The token may have been created. Close this card, check the credentials list and token file, and revoke it if necessary before creating another.'};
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

// The caller supplies run(args, context), which appends --json and selects the
// execution machine and workspace. These builders never invoke a shell.
const required = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is required`);
  return value.trim();
};

export const tokenListArgs = () => ['tokens', 'list'];
export const federationStatusArgs = () => ['federation', 'status'];
export const daemonStatusArgs = () => ['daemon', 'diagnose'];
export const revokeTokenArgs = id => {
  const value = String(id ?? '');
  if (!/^[1-9]\d*$/.test(value)) throw new Error('token id must be a positive integer');
  return ['tokens', 'revoke', value];
};
export function createTokenArgs({actor, name, issue, expiresIn, tokenFile}) {
  const args = ['tokens', 'create', `--actor=${required(actor, 'actor')}`];
  if (typeof name === 'string' && name.trim()) args.push(`--name=${name.trim()}`);
  args.push(`--issue=${required(issue, 'issue')}`, `--expires-in=${required(expiresIn, 'expires-in')}`, `--token-file=${required(tokenFile, 'token-file')}`);
  return args;
}

// Explicit allowlists keep plaintext and unknown future fields out of page state.
const pick = (source, keys) => Object.fromEntries(keys.filter(k => source?.[k] !== undefined).map(k => [k, source[k]]));
const tokenFields = ['id', 'actor', 'name', 'created_at', 'expires_at', 'last_used_at', 'revoked_at'];
export function tokenDisplay(token) {
  const result = pick(token, tokenFields);
  if (token?.scope) result.scope = pick(token.scope, ['kind', 'project_uid', 'root_issue_uid']);
  return result;
}
export const tokenListDisplay = response => (response.tokens ?? []).map(tokenDisplay);

const federationFields = ['project_uid', 'project_name', 'role', 'enabled', 'push_enabled', 'bound_actor', 'hub_project_id', 'hub_project_uid', 'capabilities', 'credential_status', 'provider_status', 'credential_expires_at', 'pending_push_count', 'enrollment_count', 'live_claim_count', 'pending_claim_count', 'active_quarantine_count', 'unresolved_violation_count', 'recent_violation_count', 'last_sync_at', 'last_successful_sync_at', 'last_pull_started_at', 'last_pull_success_at', 'last_push_started_at', 'last_push_success_at', 'last_error_at', 'last_reset_at'];
export const federationDisplay = response => (response.statuses ?? []).map(row => pick(row, federationFields));

// Accept parsed TOML from the runtime's config reader. This is a catalog, not
// effective selection: KATA_SERVER, workspace overrides and --daemon can win.
export function daemonCatalogDisplay(config) {
  return (config?.daemon ?? []).map(entry => {
    let endpoint = '';
    if (entry.local === true) endpoint = 'local';
    else if (typeof entry.url === 'string') {
      try { endpoint = new URL(entry.url).host; } catch { /* invalid URL */ }
    }
    return {name: entry.name, endpoint, local: entry.local === true,
      hasToken: Boolean(entry.token || entry.token_file || entry.token_env),
      active: entry.name === config.active_daemon};
  });
}

// CLI diagnosis is the authority for the effective selected target. Omit
// endpoint, error text and arbitrary config sources, which may carry secrets.
export function daemonStatusDisplay(response) {
  return {selected: response.selected ? pick(response.selected, ['state', 'source', 'kind', 'profile', 'project', 'writable', 'binary_version', 'runtime_version']) : null};
}

export async function listTokens(run, context) {
  return tokenListDisplay(await run(tokenListArgs(), context));
}
export async function createToken(run, context, input) {
  const response = await run(createTokenArgs(input), context);
  if (!response?.token || !/^[1-9]\d*$/.test(String(response.token.id ?? ''))) throw {kind:'ambiguous'};
  return tokenDisplay(response.token);
}
export async function revokeToken(run, context, id) {
  const response = await run(revokeTokenArgs(id), context);
  if (!response?.token || !/^[1-9]\d*$/.test(String(response.token.id ?? ''))) throw {kind:'ambiguous'};
  return tokenDisplay(response.token);
}
export async function readFederation(run, context) {
  return federationDisplay(await run(federationStatusArgs(), context));
}
export async function readDaemonStatus(run, context) {
  return daemonStatusDisplay({selected: await run(daemonStatusArgs(), context)});
}
