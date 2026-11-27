// Words and small parsers the cards share. No Herdr imports, so node --test can load it.

/** `#ab12` typed or pasted, as the CLI wants it: `ab12`; `project#ab12` stays whole. */
export const refValue = text => String(text || '').trim().replace(/^#/, '');

/** `bug, ui ,, bug` → `['bug', 'ui']`. */
export const splitLabels = text => [...new Set(String(text || '').split(',').map(s => s.trim()).filter(Boolean))];

/** Evidence lines: `commit:abc123`, `pr:https://…`, `test:go test ./...`; blanks dropped. */
export const evidenceLines = text => String(text || '').split('\n').map(s => s.trim()).filter(Boolean);

export const excerpt = (text, max = 140) => {
  const line = String(text || '').replace(/\s+/g, ' ').trim();
  return [...line].length > max ? [...line].slice(0, max - 1).join('') + '…' : line;
};

export const PRIORITIES = [{value: null, label: '—'}, ...[0, 1, 2, 3, 4].map(p => ({value: p, label: String(p)}))];

/** The close reasons, each with the hint under Message. Kata checks the message's length. */
export const REASONS = [
  {value: 'done', label: 'Done', hint: 'What was done and how it was checked.'},
  {value: 'wontfix', label: "Won't fix", hint: 'Why it will not be done.'},
  {value: 'duplicate', label: 'Duplicate', hint: 'Anything the other Issue does not already say.'},
];
export const reason = value => REASONS.find(r => r.value === value) || REASONS[0];

/** Kata's refusal, or a write that failed on the way, as one sentence above the card's buttons. */
export function sentence(message) {
  const text = String(message || '').split('\n')[0].trim().replace(/^(kata:\s*)?error:\s*/i, '').replace(/[.\s]+$/, '');
  return text ? `Cannot save: ${text}.` : 'Cannot save.';
}

const list = words => words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;

/** The primary button once Kata has given a reason to look again: a second press applies the kept text. */
export function remedyLabel(kind, issue) {
  if (kind === 'create') return 'Create anyway';
  if (kind === 'close') return issue?.short_id ? `Close #${issue.short_id} anyway` : 'Close anyway';
  return 'Save anyway';
}

/**
 * Edit and close, when a fresh Save finds the Issue moved since the card showed it. `changed`
 * are the guard keys that differ: edit's own fields, or close's `content_revision` (a title or
 * body edit) and `revision` (anything else, such as a claim or a reopen).
 */
export function conflictNotice(kind, changed, issue) {
  const keys = changed || [], fields = keys.filter(k => k !== 'revision' && k !== 'content_revision');
  const parts = [];
  if (fields.length) parts.push(`changed the ${list(fields)}`);
  if (keys.includes('content_revision')) parts.push('changed the title or body');
  if (keys.includes('revision')) parts.push('updated this Issue');
  const what = parts.length ? list(parts) : 'changed this Issue';
  const apply = kind === 'close' ? `${remedyLabel(kind, issue)} closes it` : `${remedyLabel(kind, issue)} applies it`;
  return `Someone ${what} after you opened it. Your text is kept; ${apply}.`;
}

/** Create, when Kata finds open Issues with the same title. `refs` are their qualified IDs. */
export function duplicateNotice(refs) {
  const r = refs || [];
  const head = !r.length ? 'An existing Issue has this title'
    : r.length === 1 ? `1 existing Issue matches: ${r[0]}` : `${r.length} existing Issues match: ${r.join(', ')}`;
  return `${head}. Create anyway adds yours too.`;
}

/** The toast when a second claim or reopen is pressed before the first returns. */
export const BUSY_TITLE = 'Another Issue action is still running';

const ref = item => item?.short_id ? `#${item.short_id}` : 'the Issue';

/** The success toast's title, from the action and the Issue it touched. */
export function successTitle(kind, issue) {
  const r = ref(issue);
  return {create: `Created ${r}`, edit: `Saved ${r}`, close: `Closed ${r}`, reopen: `Reopened ${r}`,
    claim: `Claimed ${r}`, comment: `Commented on ${r}`, reply: `Replied on ${r}`}[kind] || `Updated ${r}`;
}

/** A refusal from a write that has no card (claim, reopen), for an error toast. */
export function failureTitle(kind, issue) {
  const r = ref(issue);
  return {claim: `Cannot claim ${r}`, reopen: `Cannot reopen ${r}`}[kind] || `Cannot update ${r}`;
}

/** The pane's footer line while a cardless write is out. */
export function pendingLabel(kind, issue) {
  const r = ref(issue);
  return {claim: `Claiming ${r}…`, reopen: `Reopening ${r}…`}[kind] || `Saving ${r}…`;
}
