// Words and small parsers the cards share. No Herdr imports, so node --test can load it.

/** `#ab12` typed or pasted, as the CLI wants it: `ab12`; `project#ab12` stays whole. */
export const refValue = text => String(text || '').trim().replace(/^#/, '');

/** `bug, ui ,, bug` → `['bug', 'ui']`. */
export const splitLabels = text => [...new Set(String(text || '').split(',').map(s => s.trim()).filter(Boolean))];

/** Evidence lines: `commit:abc123`, `pr:https://…`, `test:go test ./...`; blanks dropped. */
export const evidenceLines = text => String(text || '').split('\n').map(s => s.trim()).filter(Boolean);

/** Characters as a person counts them (a CJK character or an emoji is one). Advisory: kata decides. */
export const length = text => [...String(text || '').trim()].length;

export const excerpt = (text, max = 140) => {
  const line = String(text || '').replace(/\s+/g, ' ').trim();
  return [...line].length > max ? [...line].slice(0, max - 1).join('') + '…' : line;
};

export const PRIORITIES = [{value: null, label: '—'}, ...[0, 1, 2, 3, 4].map(p => ({value: p, label: String(p)}))];

/** Kata's minimum message lengths for each close reason, for the advisory counter. Kata checks the real rule. */
export const REASONS = [
  {value: 'done', label: 'Done', min: 40, hint: 'What was done and how it was checked.'},
  {value: 'wontfix', label: "Won't fix", min: 60, hint: 'Why it will not be done.'},
  {value: 'duplicate', label: 'Duplicate', min: 20, hint: 'Anything the other Issue does not already say.'},
];
export const reason = value => REASONS.find(r => r.value === value) || REASONS[0];

/** kata's reason, as one sentence the card shows above its buttons. */
export function refusalLine(message) {
  const text = String(message || '').split('\n')[0].trim().replace(/^(kata:\s*)?error:\s*/i, '').replace(/[.\s]+$/, '');
  return text ? `Cannot save: ${text}.` : 'Cannot save.';
}

/** A first read that failed; the card's primary button reads it again. */
export function readFailureLine(message) {
  const text = String(message || '').split('\n')[0].trim().replace(/^(kata:\s*)?error:\s*/i, '').replace(/[.\s]+$/, '');
  return text ? `Cannot read the Issue: ${text}. Retry reads it again.` : 'Cannot read the Issue. Retry reads it again.';
}

/** Edit and close, when the Issue changed after the card read it. Nothing typed is lost. */
export const CONFLICT_NOTICE = primary =>
  `Someone changed this Issue after you opened it. Your text is kept: check it, then ${primary} again to apply it to the newer version, or Esc to leave it.`;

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
