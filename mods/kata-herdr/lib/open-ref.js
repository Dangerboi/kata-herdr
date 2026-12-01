// What Open Kata issue… hands to `kata show`, and kata's refusal as one sentence. Kept apart from GPUI so node tests run it.
import { KATA_LINK, parseLink } from './link-routing.js';

/** The ref kata should resolve, or '' when nothing usable was typed: a pasted kata link becomes project#ab12; anything else
 *  (project#ab12, #ab12, ab12, a ULID) goes as typed without a leading #, and kata resolves it in the terminal's folder. */
export function openRef(text) {
  const raw = String(text || '').trim();
  if (KATA_LINK.test(raw)) return parseLink({kind: 'url', url: raw}) || '';
  return raw.replace(/^#/, '');
}

/** Why there is nothing to open, or null. */
export function openInvalid(text) {
  const raw = String(text || '').trim();
  if (openRef(raw)) return null;
  if (KATA_LINK.test(raw)) return 'That link names no Kata Issue. Copy it again, or type project#ab12.';
  return 'Enter an Issue, such as #ab12 or project#ab12, or paste a Kata link.';
}

/** Kata's refusal as one line: `kata: error: issue not found` → `Cannot open web#ab12: issue not found.` */
export function openRefusal(message, ref = '') {
  const raw = String(message || '').split('\n')[0].trim();
  let text = raw.replace(/^(kata:\s*)?error:\s*/i, '').replace(/:\s*shortid:\s*invalid ref$/i, '').replace(/[.\s]+$/, '');
  // Kata quotes the ref it refused (`"web#x" is not a valid issue ref`); the sentence names it already.
  if (ref && text.startsWith(`${JSON.stringify(ref)} `)) text = text.slice(JSON.stringify(ref).length + 1).replace(/^is\s+/, '');
  if (!text) return ref ? `Cannot open ${ref}.` : 'Cannot open that Issue.';
  return `Cannot open ${ref || 'that Issue'}: ${text}.`;
}
