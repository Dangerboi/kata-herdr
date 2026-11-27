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

// Kata 0.24 offers neither a label-set CAS nor an atomic lane swap. Even a
// single add/rm can race with another lane edit after the snapshot was read.
// Refuse mutations until Kata supplies a guarded atomic operation.
export function moveArgs(issue, from, to, lanes = DEFAULT_LANES) {
  if (laneOf(issue, lanes) !== from) throw new Error('stale source lane');
  if (from === to) return [];
  throw new Error('atomic lane move unsupported by Kata CLI');
}
