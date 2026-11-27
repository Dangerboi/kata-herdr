// A Markdown comment on an Issue, or a reply to one comment (Shift+R on the Comments tab).
import { div } from 'gpui-kit';
import { v_flex } from 'gpui-base';
import { Form, field } from './form.js';
import { excerpt } from './copy.js';

export class CommentCard extends Form {
  constructor(props, cx) {
    super(props, cx);
    this.kind = 'comment';
    this.issue = this.props.issue || {};
    this.reply = this.props.reply || null;
    this.text('body', {placeholder: this.reply ? 'Your reply (Markdown)' : 'Your comment (Markdown)', rows: 8}, cx);
    this.focusFirst(cx, 'body');
  }
  seed() {}
  values() {
    const out = {ref: this.issue.qualified_id || this.issue.short_id, body: this.value('body')};
    if (this.reply?.uid) out.reply = this.reply.uid;
    return out;
  }
  invalid() { return this.value('body').trim() ? null : this.reply ? 'Write a reply first.' : 'Write a comment first.'; }
  render(status, t, h) {
    this.lock(status);
    const ref = this.issue.short_id ? `#${this.issue.short_id}` : '', reply = this.reply;
    const fields = [];
    if (reply) fields.push(v_flex().flex_none().gap(2).pl(10).py(2).border_l(2).border_color(t.border)
      .child(div().text_size(11).text_color(t.dim).child(`Replying to ${reply.author || 'a comment'}`))
      .child(div().text_size(12).text_color(t.muted).child(excerpt(reply.excerpt) || '…')));
    fields.push(field(t, reply ? 'Reply' : 'Comment', this.input('body', t).h(168), 'Markdown.'));
    return this.frame({t, h, status, title: reply ? 'Reply' : 'Comment', ref: [ref, this.issue.title].filter(Boolean).join('  '),
      primary: reply ? 'Reply' : 'Comment', fields});
  }
}
