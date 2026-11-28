// New Issue token: an Issue-scoped API token that Kata writes straight to a file.
// The secret never passes through this card: there is no value field, and values() returns only
// {actor, name?, issue, expiresIn, tokenFile} for the runtime to hand to `kata tokens create`.
// The card checks only that the lifetime is present and that the path is absolute and names a file.
// Kata validates the lifetime and refuses a token file that already exists; the runtime words both refusals. Prefilled with props.issue when the
// Credentials Page was opened from a selected Issue.
import { Form, field } from './form.js';
import { refValue } from './copy.js';

const issueRef = issue => issue?.qualified_id || (issue?.short_id ? `#${issue.short_id}` : '');

export class TokenCard extends Form {
  constructor(props, cx) {
    super(props, cx);
    this.kind = 'token';
    const issue = this.props.issue;
    this.text('actor', {placeholder: 'worker-1', value: this.props.actor || '', submits: true}, cx);
    this.text('name', {placeholder: 'ci-runner', submits: true}, cx);
    this.text('issue', {placeholder: '#ab12', value: issueRef(issue), submits: true}, cx);
    this.text('expiresIn', {placeholder: '24h', value: '24h', submits: true}, cx);
    this.text('tokenFile', {placeholder: '/home/me/.config/worker/kata-token', submits: true}, cx);
    this.focusFirst(cx, 'actor');
  }
  seed() {}
  draftSignature() { return JSON.stringify(['actor', 'name', 'issue', 'expiresIn', 'tokenFile'].map(name => this.value(name))); }
  /** A fresh object on every call; nothing here outlives the card. */
  values() {
    const out = {actor: this.value('actor').trim()};
    const name = this.value('name').trim();
    if (name) out.name = name;
    out.issue = refValue(this.value('issue'));
    out.expiresIn = this.value('expiresIn').trim();
    out.tokenFile = this.value('tokenFile').trim();
    return out;
  }
  invalid() {
    const {actor, issue, expiresIn, tokenFile} = this.values();
    if (!actor) return 'Name the actor the token acts as.';
    if (!issue) return 'Give the Issue the token is limited to.';
    if (!expiresIn) return 'Give a lifetime such as 24h, 90m or 1h30m.';
    if (!tokenFile) return 'Give a path for Kata to write the token to.';
    if (!tokenFile.startsWith('/')) return 'The token path must be absolute, starting with /.';
    if (tokenFile.endsWith('/')) return 'The token path must name a file, not a folder.';
    return null;
  }
  render(status, t, h) {
    const issue = this.props.issue, ref = issueRef(issue);
    return this.frame({t, h, status, primaryDisabled: Boolean(status?.outcomeUnknown), title: 'New Issue token', ref: ref ? `for ${ref}` : '', primary: 'Create token',
      notice: status?.notice || '',
      fields: [
        field(t, 'Actor', this.input('actor', t), 'Required. Who the token acts as.'),
        field(t, 'Name', this.input('name', t), 'Optional. Shown in the token list.'),
        field(t, 'Issue', this.input('issue', t), 'Required. The token reaches this Issue and its children only.'),
        field(t, 'Expires in', this.input('expiresIn', t), 'Required. Such as 24h, 90m or 1h30m.'),
        field(t, 'Token file', this.input('tokenFile', t),
          'Required. Kata creates this owner-only file and writes the token there; it must not exist yet. The token is never shown here.'),
      ]});
  }
}
