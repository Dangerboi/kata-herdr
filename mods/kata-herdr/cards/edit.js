// Edit an Issue's title, body, owner and priority, prefilled from the list row it was opened on.
// Kata's edit has no revision guard, so a fresh Save has the runtime read the Issue once and
// compare `shown` on the keys of this patch; on a difference it moves only those keys of `shown`
// and shows a notice, and the next Save applies the kept text. A write landing between that read
// and the edit still wins silently: a small window, accepted until Kata offers a guard.
import { Form, field } from './form.js';
import { PRIORITIES } from './copy.js';

const norm = p => p === null || p === undefined || p === '' ? null : Number(p);
const FIELDS = ['title', 'body', 'owner', 'priority'];

export class EditCard extends Form {
  constructor(props, cx) {
    super(props, cx);
    this.kind = 'edit';
    const i = this.issue;
    // What the person was shown when the card opened. Fixed: values() is the patch against it,
    // so acknowledging a conflict never turns a field they did not touch into one they send.
    this.original = Object.freeze({title: i.title || '', body: i.body || '', owner: i.owner || '', priority: norm(i.priority)});
    // The guard's view of the Issue; the runtime moves a key to the latest value after a conflict.
    this.shown = Object.fromEntries(FIELDS.map(k => [k, i[k] ?? null]));
    this.priority = this.original.priority;
    this.text('title', {placeholder: 'Title', value: this.original.title, submits: true, tab: 1}, cx);
    this.text('body', {placeholder: 'Details, steps, links (Markdown)', value: this.original.body, rows: 8, tab: 2}, cx);
    this.text('owner', {placeholder: 'Unassigned', value: this.original.owner, submits: true, tab: 3}, cx);
    this.choice('priority', 'kata-edit-priority', PRIORITIES, 4, cx);
    this.focusFirst(cx, 'title');
  }
  /** Only the fields that changed, so an untouched field cannot undo someone else's edit. */
  values() {
    const o = this.original, out = {ref: this.issue.qualified_id || this.issue.short_id};
    const title = this.value('title').trim(), body = this.value('body'), owner = this.value('owner').trim();
    if (title !== o.title) out.title = title;
    if (body !== o.body) out.body = body;
    if (owner !== o.owner) out.owner = owner;
    if (this.priority !== o.priority) out.priority = this.priority === null ? '-' : this.priority;
    return out;
  }
  /** The fields this Save would write; only a change to one of them is a conflict. */
  guard() { return FIELDS.filter(k => Object.hasOwn(this.values(), k)); }
  invalid() {
    if (!this.value('title').trim()) return 'The title cannot be empty.';
    return Object.keys(this.values()).length > 1 ? null : 'Nothing changed.';
  }
  render(status, t, h) {
    const ref = this.issue.short_id ? `#${this.issue.short_id}` : '';
    return this.frame({t, h, status, title: 'Edit', ref: [ref, this.issue.title].filter(Boolean).join('  '), primary: 'Save',
      fields: [
        field(t, 'Title', this.input('title', t)),
        field(t, 'Body', this.input('body', t).h(168), 'Markdown.'),
        field(t, 'Owner', this.input('owner', t), 'Who is working on it.'),
        field(t, 'Priority', this.segmented('priority', this.priority, t, p => { this.priority = p; }),
          '0 is most urgent. — clears it.'),
      ]});
  }
}
