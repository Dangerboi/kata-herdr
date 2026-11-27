// Close an Issue as done, won't fix, or duplicate. A fresh Save has the runtime read the Issue
// once and compare `shown` (revision and content_revision, from the list row); on a difference
// it moves `shown` and shows a notice, and the next Save closes with --if-match on the revision
// it just read. Kata checks the message's length itself, after normalizing it.
import { Form, field } from './form.js';
import { REASONS, reason, refValue, evidenceLines } from './copy.js';

export class CloseCard extends Form {
  constructor(props, cx) {
    super(props, cx);
    this.kind = 'close';
    this.reason = 'done';
    this.shown = {revision: this.issue.revision ?? null, content_revision: this.issue.content_revision ?? null};
    this.text('message', {placeholder: 'Scope and verification', rows: 4, tab: 5}, cx);
    this.text('evidence', {placeholder: 'commit:abc1234', rows: 2, tab: 6}, cx);
    this.text('duplicate', {placeholder: '#ab12', submits: true, tab: 4}, cx);
    this.choice('reason', 'kata-close-reason', REASONS, 1, cx);
    this.focusFirst(cx, 'message');
  }
  values() {
    const out = {ref: this.issue.qualified_id || this.issue.short_id, reason: this.reason, message: this.value('message').trim()};
    if (this.reason === 'duplicate') out.duplicateOf = refValue(this.value('duplicate'));
    if (this.reason === 'done') out.evidence = evidenceLines(this.value('evidence'));
    return out;
  }
  guard() { return ['revision', 'content_revision']; }
  invalid() {
    if (this.reason === 'duplicate' && !refValue(this.value('duplicate'))) return 'Name the Issue this duplicates.';
    if (this.reason === 'done' && !evidenceLines(this.value('evidence')).length) return 'Add at least one line of evidence.';
    return null;
  }
  render(status, t, h) {
    const r = reason(this.reason), ref = this.issue.short_id ? `#${this.issue.short_id}` : '';
    const fields = [field(t, 'Reason', this.segmented('reason', this.reason, t, v => { this.reason = v; }))];
    if (this.reason === 'duplicate') fields.push(field(t, 'Duplicate of', this.input('duplicate', t), 'The Issue that stays open, such as #ab12.'));
    fields.push(field(t, 'Message', this.input('message', t).h(96), r.hint));
    if (this.reason === 'done') fields.push(field(t, 'Evidence', this.input('evidence', t).h(60),
      'One per line: commit:<sha>, pr:<url> or test:<command>.'));
    return this.frame({t, h, status, title: 'Close', ref: [ref, this.issue.title].filter(Boolean).join('  '),
      primary: ref ? `Close ${ref}` : 'Close', fields});
  }
}
