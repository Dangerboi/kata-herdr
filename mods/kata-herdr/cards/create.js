// New Issue: title, Markdown body, priority, labels and parent (prefilled by Shift+N).
import { Form, field } from './form.js';
import { PRIORITIES, refValue, splitLabels } from './copy.js';

export class CreateCard extends Form {
  constructor(props, cx) {
    super(props, cx);
    this.kind = 'create';
    this.priority = null;
    const parent = this.props.parent;
    this.text('title', {placeholder: 'What needs doing', submits: true, tab: 1}, cx);
    this.text('body', {placeholder: 'Details, steps, links (Markdown)', rows: 6, tab: 2}, cx);
    this.choice('priority', 'kata-create-priority', PRIORITIES, 3, cx);
    this.text('labels', {placeholder: 'bug, ui', submits: true, tab: 10}, cx);
    // Qualified, so a child of an Issue in another project is created there, under the right parent.
    this.text('parent', {placeholder: '#ab12', value: parent?.qualified_id || (parent?.short_id ? `#${parent.short_id}` : ''), submits: true, tab: 11}, cx);
    this.focusFirst(cx, 'title');
  }
  values() {
    const body = this.value('body'), parent = refValue(this.value('parent'));
    const out = {title: this.value('title').trim(), labels: splitLabels(this.value('labels'))};
    if (body.trim()) out.body = body;
    if (this.priority !== null) out.priority = this.priority;
    if (parent) out.parent = parent;
    return out;
  }
  invalid() { return this.value('title').trim() ? null : 'Give the Issue a title.'; }
  render(status, t, h) {
    const parent = this.props.parent;
    return this.frame({t, h, status, title: parent ? 'New child Issue' : 'New Issue', ref: parent?.short_id ? `under #${parent.short_id}` : '',
      primary: 'Create', fields: [
        field(t, 'Title', this.input('title', t), 'Required. Enter creates it.'),
        field(t, 'Body', this.input('body', t).h(132), 'Markdown. Optional.'),
        field(t, 'Priority', this.segmented('priority', this.priority, t, p => { this.priority = p; }),
          '0 is most urgent. — uses the project default.'),
        field(t, 'Labels', this.input('labels', t), 'Comma-separated.'),
        field(t, 'Parent', this.input('parent', t), parent ? 'Clear it to make a top-level Issue.' : 'An Issue ID such as #ab12. Optional.'),
      ]});
  }
}
