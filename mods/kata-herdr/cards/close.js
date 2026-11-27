// Close an Issue as done, won't fix, or duplicate. The runtime sends it with --if-match on the
// revision the card was opened from, so a close over someone else's newer change is refused.
import { Form, field, segmented } from './form.js';
import { REASONS, reason, refValue, evidenceLines, length } from './copy.js';

export class CloseCard extends Form {
  constructor(props, cx) {
    super(props, cx);
    this.kind = 'close';
    this.issue = this.props.issue || {};
    this.reason = 'done';
    this.revision = this.props.issue?.revision ?? null;
    this.text('message', {placeholder: 'Scope and verification', rows: 4}, cx);
    this.text('evidence', {placeholder: 'commit:abc1234', rows: 2}, cx);
    this.text('duplicate', {placeholder: '#ab12', submits: true}, cx);
    this.focusFirst(cx, 'message');
  }
  /** Takes the revision from `kata show`; the reason and text are the person's. */
  seed(issue) { if (issue && this.revision === null) this.revision = issue.revision ?? null; }
  values() {
    const out = {ref: this.issue.qualified_id || this.issue.short_id, reason: this.reason, message: this.value('message').trim(), revision: this.revision};
    if (this.reason === 'duplicate') out.duplicateOf = refValue(this.value('duplicate'));
    if (this.reason === 'done') out.evidence = evidenceLines(this.value('evidence'));
    return out;
  }
  invalid() {
    const r = reason(this.reason), count = length(this.value('message'));
    if (this.revision === null) return 'Still reading the Issue.';
    if (this.reason === 'duplicate' && !refValue(this.value('duplicate'))) return 'Name the Issue this duplicates.';
    if (this.reason === 'done' && !evidenceLines(this.value('evidence')).length) return 'Add at least one line of evidence.';
    if (count < r.min) return `The message needs at least ${r.min} characters (${count} so far).`;
    return null;
  }
  render(status, t, h) {
    const r = reason(this.reason), ref = this.issue.short_id ? `#${this.issue.short_id}` : '';
    const count = length(this.value('message'));
    const fields = [field(t, 'Reason', segmented('kata-close-reason', REASONS, this.reason, t, 1, v => { this.reason = v; }))];
    if (this.reason === 'duplicate') fields.push(field(t, 'Duplicate of', this.input('duplicate', t), 'The Issue that stays open, such as #ab12.'));
    fields.push(field(t, 'Message', this.input('message', t).h(96), r.hint, {text: `${count} / ${r.min}`, ok: count >= r.min}));
    if (this.reason === 'done') fields.push(field(t, 'Evidence', this.input('evidence', t).h(60),
      'One per line: commit:<sha>, pr:<url> or test:<command>.'));
    return this.frame({t, h, status, title: 'Close', ref: [ref, this.issue.title].filter(Boolean).join('  '),
      primary: ref ? `Close ${ref}` : 'Close', fields,
      notice: status?.conflict ? 'Changed since you opened it. Reopen the card to see the latest version.' : ''});
  }
}
