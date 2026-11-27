// Pure board rules. Lane keys match tern-kata; neither sentinel is a Kata label.
export const NO_LANE = '';
export const DONE = ' done';
export const DEFAULT_LANES = Object.freeze(['needs-triage', 'needs-info', 'ready-for-agent', 'ready-for-human', 'waiting']);

function labelFor(text) {
  return text.toLowerCase().trim().split(/\s+/u).join('-').replace(/[^a-z0-9._:-]/g, '');
}

// Accept the project object from `kata projects show --json` (or its envelope).
// An invalid shared value is ignored as a whole, with an error for the caller.
export function lanesFor(value) {
  const project = value?.project ?? value;
  const shared = project?.metadata?.['tern.lanes'];
  const fallback = error => ({labels: [...DEFAULT_LANES], done_days: 14, done_cards: 20, shared: false, error});
  if (shared === undefined) return fallback(null);
  if (!shared || typeof shared !== 'object' || Array.isArray(shared)) return fallback('tern.lanes is not an object');
  const raw = shared.labels;
  if (raw != null && !Array.isArray(raw)) return fallback('labels is not a list');
  const labels = [];
  for (const entry of raw ?? []) {
    if (typeof entry !== 'string') return fallback('label is not text');
    const label = labelFor(entry);
    if (!label || label.length > 64 || labels.includes(label)) return fallback('invalid or duplicate label');
    labels.push(label);
  }
  for (const [key, max] of [['done_days', 3650], ['done_cards', 500]]) {
    const n = shared[key];
    if (n != null && (!Number.isInteger(n) || n < 1 || n > max)) return fallback(`invalid ${key}`);
  }
  return {labels: labels.length ? labels : [...DEFAULT_LANES], done_days: shared.done_days ?? 14, done_cards: shared.done_cards ?? 20, shared: true, error: null};
}

export function laneOf(issue, lanes = DEFAULT_LANES) {
  if (issue.status === 'closed') return DONE;
  return lanes.find(lane => (issue.labels ?? []).includes(lane)) ?? NO_LANE;
}

// `today` is a YYYY-MM-DD calendar date; closed_at is interpreted in the
// caller's local time zone, matching the pane calendar's day boundaries.
export function done(issues, today, days = 14, max = 20) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today)) return [];
  const date = new Date(`${today}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== today) return [];
  date.setUTCDate(date.getUTCDate() - days);
  const cutoff = date.toISOString().slice(0, 10);
  return issues.filter(issue => {
    if (issue.status !== 'closed' || !issue.closed_at) return false;
    const closed = new Date(issue.closed_at);
    if (!Number.isFinite(closed.getTime())) return false;
    const day = `${closed.getFullYear()}-${String(closed.getMonth() + 1).padStart(2, '0')}-${String(closed.getDate()).padStart(2, '0')}`;
    return day >= cutoff;
  }).slice().sort((a, b) => Date.parse(b.closed_at) - Date.parse(a.closed_at)).slice(0, max);
}

// These are individual Kata operations, not an atomic lane move.
export function labelArgs(action, ref, label) {
  if (!['add', 'rm'].includes(action) || typeof ref !== 'string' || !ref || typeof label !== 'string' || !/^[a-z0-9._:-]{1,64}$/.test(label)) throw new TypeError('invalid label operation');
  return ['label', action, ref, label];
}

export function moveArgs(issue, from, to, lanes = DEFAULT_LANES) {
  if (from === DONE || to === DONE) throw new Error('Done requires Close');
  if (![NO_LANE, ...lanes].includes(from) || ![NO_LANE, ...lanes].includes(to)) throw new Error('invalid lane');
  if (laneOf(issue, lanes) !== from) throw new Error('stale source lane');
  const ref = issue.qualified_id || issue.short_id;
  const labels = issue.labels ?? [];
  const commands = [];
  if (to !== NO_LANE && !labels.includes(to)) commands.push(labelArgs('add', ref, to));
  for (const lane of lanes) {
    if (lane !== to && labels.includes(lane)) commands.push(labelArgs('rm', ref, lane));
  }
  return commands;
}

// Serialize within this runtime. Kata has no atomic label swap or CAS; another
// writer can still change labels between the read and individual writes.
const pendingMoves = new Map();

// run is the shared run(exec, args, context) boundary. Always return the
// latest readable issue and retain both write and refresh errors for the UI.
export function moveLane(run, exec, context, ref, from, to, lanes = DEFAULT_LANES) {
  const key = JSON.stringify([context.machine ?? null, context.kata_home ?? null, context.folder ?? null, ref]);
  const previous = pendingMoves.get(key) ?? Promise.resolve();
  const current = previous.then(async () => {
    let issue = null;
    let error = null;
    let refreshError = null;
    try {
      issue = (await run(exec, ['show', ref], context)).issue;
      if (!issue || !Array.isArray(issue.labels)) throw new Error('invalid issue snapshot');
      const commands = moveArgs({...issue, qualified_id: ref}, from, to, lanes);
      for (const args of commands) await run(exec, args, context);
    } catch (failure) {
      error = failure;
    }
    try {
      const refreshed = (await run(exec, ['show', ref], context)).issue;
      if (!refreshed || !Array.isArray(refreshed.labels)) throw new Error('invalid issue snapshot');
      issue = refreshed;
    } catch (failure) {
      refreshError = failure;
    }
    return {issue, error, refreshError};
  });
  pendingMoves.set(key, current);
  current.finally(() => { if (pendingMoves.get(key) === current) pendingMoves.delete(key); });
  return current;
}
