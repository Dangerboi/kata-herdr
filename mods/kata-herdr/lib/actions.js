// The only write-argument boundary. Values are separate argv entries, never shell text.
const option = (name, value) => `--${name}=${value}`;
const supplied = value => value !== undefined && value !== null;
const add = (args, name, value) => { if (supplied(value)) args.push(option(name, value)); };
const required = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is required`);
  return value;
};

// run() must insert its --json option before the -- separator.
export function actionArgs(action, data) {
  const d = data || {}, args = [action];
  switch (action) {
    case 'create':
      required(d.title, 'Title');
      add(args, 'body', d.body); add(args, 'owner', d.owner);
      add(args, 'priority', d.priority); add(args, 'parent', d.parent || undefined);
      for (const label of d.labels || []) add(args, 'label', label);
      add(args, 'idempotency-key', required(d.idempotencyKey, 'Idempotency key'));
      return [...args, '--', d.title];
    case 'edit':
      required(d.ref, 'Issue');
      for (const field of ['title', 'body', 'owner', 'priority']) add(args, field, d[field]);
      return [...args, '--', d.ref];
    case 'claim':
      return [...args, '--if-unowned', '--', required(d.ref, 'Issue')];
    case 'reopen':
      return [...args, '--', required(d.ref, 'Issue')];
    case 'comment':
      required(d.body, 'Comment');
      add(args, 'body', d.body); add(args, 'reply', d.reply || undefined);
      add(args, 'idempotency-key', required(d.idempotencyKey, 'Idempotency key'));
      return [...args, '--', required(d.ref, 'Issue')];
    case 'close':
      if (!['done', 'wontfix', 'duplicate'].includes(d.reason)) throw new Error('Invalid close reason');
      required(d.message, 'Message');
      if (d.reason === 'duplicate') add(args, 'duplicate-of', required(d.duplicateOf, 'Duplicate issue'));
      else add(args, 'reason', d.reason);
      add(args, 'message', d.message);
      for (const evidence of d.evidence || []) add(args, 'evidence', evidence);
      if (!supplied(d.revision) || String(d.revision) === '') throw new Error('Revision is required');
      add(args, 'if-match', d.revision);
      add(args, 'idempotency-key', required(d.idempotencyKey, 'Idempotency key'));
      return [...args, '--', required(d.ref, 'Issue')];
    default: throw new Error(`Unknown action: ${action}`);
  }
}

// Edit has no atomic CLI revision guard. A second save may accept the newly
// observed revision, but another writer can still race between show and edit.
export function editConflict(openedRevision, currentRevision) {
  if (typeof openedRevision === 'object' && openedRevision && typeof currentRevision === 'object' && currentRevision) {
    return editConflict(openedRevision.revision, currentRevision.revision) ||
      editConflict(openedRevision.content_revision, currentRevision.content_revision);
  }
  if (!supplied(openedRevision) || !supplied(currentRevision)) throw new Error('Revision is required');
  return String(openedRevision) !== String(currentRevision);
}
