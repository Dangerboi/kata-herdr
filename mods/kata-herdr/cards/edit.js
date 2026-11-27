// Edit an Issue's title, body, owner and priority. Kata's edit has no revision guard, so the
// runtime re-reads the Issue before saving and, when its revision moved, sets status.conflict
// instead of saving; a second Save then applies this text over it. A write landing between that
// re-read and the edit still wins silently: a small window, accepted.
import { Form, field } from './form.js';
import { PRIORITIES } from './copy.js';

const norm = p => p === null || p === undefined || p === '' ? null : Number(p);

export class EditCard extends Form {
  constructor(props, cx) {
    super(props, cx);
    this.kind = 'edit';
    this.issue = this.props.issue || {};
    this.opened = null;      // {title, body, owner, priority} as first read
    this.revision = null;    // the revision those values came from; the runtime may move it on a confirmed conflict
    this.priority = null;
    this.text('title', {placeholder: 'Title', submits: true}, cx);
    this.text('body', {placeholder: 'Details, steps, links (Markdown)', rows: 8}, cx);
    this.text('owner', {placeholder: 'Unassigned', submits: true}, cx);
    this.focusFirst(cx, 'title');
  }
  /** Fill from `kata show` once; later reads never overwrite what was typed. */
  seed(issue, {force = false} = {}) {
    if (!issue || this.opened && !force) return;
    this.opened = {title: issue.title || '', body: issue.body || '', owner: issue.owner || '', priority: norm(issue.priority)};
    this.revision = issue.revision ?? null;
    this.set('title', this.opened.title); this.set('body', this.opened.body); this.set('owner', this.opened.owner);
    this.priority = this.opened.priority;
  }
  /** Only the fields that changed, so an untouched field cannot undo someone else's edit. */
  values() {
    const o = this.opened || {}, out = {ref: this.issue.qualified_id || this.issue.short_id};
    const title = this.value('title').trim(), body = this.value('body'), owner = this.value('owner').trim();
    if (title !== o.title) out.title = title;
    if (body !== o.body) out.body = body;
    if (owner !== o.owner) out.owner = owner;
    if (this.priority !== o.priority) out.priority = this.priority === null ? '-' : this.priority;
    return out;
  }
  /** Nothing to edit until the first read fills the fields. */
  waiting() { return !this.opened; }
  invalid() {
    if (!this.opened) return 'Still reading the Issue.';
    if (!this.value('title').trim()) return 'The title cannot be empty.';
    return Object.keys(this.values()).length > 1 ? null : 'Nothing changed.';
  }
  render(status, t, h) {
    this.lock(status);
    const ref = this.issue.short_id ? `#${this.issue.short_id}` : '';
    return this.frame({t, h, status, title: 'Edit', ref: [ref, this.issue.title].filter(Boolean).join('  '), primary: 'Save',
      fields: [
        field(t, 'Title', this.input('title', t)),
        field(t, 'Body', this.input('body', t).h(168), 'Markdown.'),
        field(t, 'Owner', this.input('owner', t), 'Who is working on it.'),
        field(t, 'Priority', this.choice('kata-edit-priority', PRIORITIES, this.priority, t, 4, p => { this.priority = p; }),
          '0 is most urgent. — clears it.'),
      ]});
  }
}
