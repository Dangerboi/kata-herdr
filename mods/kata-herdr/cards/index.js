// The cards the pane opens as dialogs, and the words around a write.
//
// Contract with the runtime (main.js, lib/actions.js):
//   open:    openOverlay({mod: 'kata-herdr', kind: 'dialog', modal: true, width: CARD_WIDTH, props: {...cardProps(kind, target), folder, machine, kata_home}})
//            cardProps copies the selected list row, so a card is built at once with no read.
//   init:    this.card = openCard(props(), cx)    // creates retained text states; never in render
//   card:    kind; issue (the row's identity); values() → a fresh serializable object with a
//            qualified `ref` (edit: only fields changed from its `original`; close: no revision);
//            invalid() → string | null; guard() → the keys to compare; edit and close expose a
//            mutable `shown` the runtime moves to the latest values on the keys that conflicted.
//            accept(sent, saved): after a successful write that leaves the card open (its draft
//            changed while the save was out), with the values() sent and Kata's saved Issue or null.
//   render:  this.card.render(status, theme(), {save(cx), cancel(cx)})
//            status = {busy, error, notice, remedy, completed}: busy disables the buttons, never the fields;
//            completed (a close done while its draft changed) keeps the fields, disables Save for good,
//            makes Ctrl+S and Enter save nothing, and turns Cancel into Done;
//            error is Kata's raw message (the card words it with sentence()) or invalid()'s text;
//            notice is shown as given; remedy, when set, is the whole primary-button label.
//   words:   conflictNotice(kind, changed, issue), duplicateNotice(refs), remedyLabel(kind, issue),
//            successTitle, failureTitle.
//   close:   this.card.release()
// The draft survives every refusal.
import { CARD_WIDTH } from './form.js';
import { TokenCard } from './token.js';
import { CreateCard } from './create.js';
import { EditCard } from './edit.js';
import { CloseCard } from './close.js';
import { CommentCard } from './comment.js';

export { CARD_WIDTH };
export const CARDS = {create: CreateCard, edit: EditCard, close: CloseCard, comment: CommentCard, token: TokenCard};

const peer = issue => issue && {qualified_id: issue.qualified_id, short_id: issue.short_id, title: issue.title || '',
  body: issue.body ?? '', owner: issue.owner ?? null, priority: issue.priority ?? null,
  revision: issue.revision ?? null, content_revision: issue.content_revision ?? null};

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

export { sentence, conflictNotice, duplicateNotice, remedyLabel, successTitle, failureTitle } from './copy.js';
