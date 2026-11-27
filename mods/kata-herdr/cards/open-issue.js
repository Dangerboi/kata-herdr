// "Open Kata issue…": one field for an Issue reference. On Open the runtime reads the Issue
// once with `kata show`, then splits a new Kata pane beside the pane the palette ran in, with
// that Issue showing. This pane is never switched. The card only reads text.
//   props    {card: 'open-issue', project?, ref?}   project: the pane's current Project name
//   values() {ref}   `#ab12` and `ab12` → `ab12` (or `project#ab12` when props.project is set);
//                    `project#ab12` stays whole; a pasted kata.invalid link becomes `project#ab12`.
//   invalid()        null, or why there is nothing to open.
//   render(status, t, h)   status as in cards/form.js; a refusal keeps what was typed.
import { Form, field } from './form.js';
import { refValue } from './copy.js';
import { parseLink } from '../lib/link-routing.js';

const LINK = /^(?:https:\/\/kata\.invalid\/|kata:\/\/)/;

export class OpenIssueCard extends Form {
  constructor(props, cx) {
    super(props, cx);
    this.kind = 'open-issue';
    this.project = typeof this.props.project === 'string' ? this.props.project : '';
    this.text('ref', {placeholder: this.project ? '#ab12 or project#ab12' : 'project#ab12', value: this.props.ref || '', submits: true}, cx);
    this.focusFirst(cx, 'ref');
  }
  values() { return {ref: openRef(this.value('ref'), this.project)}; }
  invalid() {
    const text = this.value('ref').trim();
    if (openRef(text, this.project)) return null;
    return LINK.test(text) ? 'That link names no Kata Issue. Copy it again, or type project#ab12.'
      : this.project ? 'Enter an Issue, such as #ab12 or project#ab12.' : 'Enter an Issue with its Project, such as project#ab12.';
  }
  render(status, t, h) {
    const hint = this.project
      ? `A bare id is looked up in ${this.project}, or paste a Kata link. It opens in a new pane.`
      : 'Include the Project, as in project#ab12, or paste a Kata link. It opens in a new pane.';
    return this.frame({t, h, status, title: 'Open Issue', ref: this.project, primary: 'Open',
      hint: 'Enter opens · Esc cancels', busyLabel: 'Opening…', word: message => openRefusal(message, this.values().ref),
      fields: [field(t, 'Issue', this.input('ref', t).accessibility_label('Issue reference'), hint)]});
  }
}

/** The ref Kata should resolve, or '' when nothing usable was typed. */
export function openRef(text, project = '') {
  const raw = String(text || '').trim();
  if (LINK.test(raw)) return parseLink({kind: 'url', url: raw}) || '';
  const ref = refValue(raw);
  if (!ref || ref.endsWith('#')) return '';
  return ref.includes('#') || !project ? ref : `${project}#${ref}`;
}

/** Kata's refusal as one line: `kata: error: issue not found` → `Cannot open web#ab12: issue not found.` */
export function openRefusal(message, ref = '') {
  const raw = String(message || '').split('\n')[0].trim();
  const text = raw.replace(/^(kata:\s*)?error:\s*/i, '').replace(/[.\s]+$/, '');
  if (!text) return ref ? `Cannot open ${ref}.` : 'Cannot open that Issue.';
  // The runtime's own sentences (e.g. "Split a pane in this tab, then try again.") read as written.
  if (/^[A-Z].*\.$/.test(raw) && !/^(kata:\s*)?error:/i.test(raw)) return raw;
  return `Cannot open ${ref || 'that Issue'}: ${text}.`;
}
