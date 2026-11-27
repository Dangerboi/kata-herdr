// The cards the pane opens as dialogs, and the words around a write.
//
// Contract with the runtime (main.js, lib/actions.js):
//   openOverlay({mod: 'kata-herdr', kind: 'dialog', modal: true, width: CARD_WIDTH, props: {...cardProps(kind, target), folder, machine, kata_home}})
//   init:    this.card = openCard(props(), cx)        // creates retained text states; never in render
//   read:    this.card.seed(showResult.issue)          // edit fills once, never over typed text; close takes
//                                                      // the revision from every call and nothing else
//   save:    this.card.invalid() → string | null; then actionArgs(card.kind, {...card.values(), idempotencyKey})
//   render:  this.card.render(status, theme(), {save(cx), cancel(cx)})
//            status = {busy, loading, error, conflict, retryRead}, one object the runtime mutates in place:
//            busy or loading holds every field and option; conflict shows the shared notice (edit, close);
//            retryRead turns the primary button into Retry, and h.save must read again while it is true
//   close:   this.card.release()
// error is kata's message; the card words it ("Cannot save: …." or, with retryRead, "Cannot read the Issue: …").
// The draft survives every refusal. Close's character count is advisory: kata checks the length.
import { CARD_WIDTH } from './form.js';
import { CreateCard } from './create.js';
import { EditCard } from './edit.js';
import { CloseCard } from './close.js';
import { CommentCard } from './comment.js';

export { CARD_WIDTH };
export const CARDS = {create: CreateCard, edit: EditCard, close: CloseCard, comment: CommentCard};

const peer = issue => issue && {qualified_id: issue.qualified_id, short_id: issue.short_id, title: issue.title || '', revision: issue.revision};

/** The card-specific props: which card, and the Issue, parent or comment it is about. */
export function cardProps(kind, {issue = null, parent = null, reply = null} = {}) {
  const props = {card: kind};
  if (issue) props.issue = peer(issue);
  if (parent) props.parent = peer(parent);
  if (reply) props.reply = {uid: reply.uid, author: reply.author || '', excerpt: String(reply.body || reply.excerpt || '').slice(0, 400)};
  return props;
}

export function openCard(props, cx) {
  const Card = CARDS[props?.card];
  if (!Card) throw new Error(`Unknown card: ${props?.card}`);
  return new Card(props, cx);
}

export { refusalLine, successTitle, failureTitle, pendingLabel } from './copy.js';
