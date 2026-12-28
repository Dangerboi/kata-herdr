// Pure decisions over the TSP node tree, kept apart from GPUI and the view's state.

// How far line-up and line-down scroll, in px: two text lines, as an arrow key scrolls a web page.
const SCROLL_LINE_PX = 40;

/**
 * Where a scroll op (by: "line-down", "page-up", "start"…) takes a scroll area that is at `at`, with content and viewport
 * its content's and its visible part's heights, all in px. An unknown `by` stays put.
 */
export function scrollTarget(by, at, content, viewport) {
  const page = Math.max(SCROLL_LINE_PX, viewport - SCROLL_LINE_PX);
  const end = Math.max(0, content - viewport);
  const to = { "line-up": at - SCROLL_LINE_PX, "line-down": at + SCROLL_LINE_PX, "page-up": at - page, "page-down": at + page, start: 0, end }[by] ?? at;
  return Math.max(0, Math.min(end, to));
}

/** A text node's first span, or its text; "" for another node. */
function firstSpan(node) {
  if (node.k !== "text") return "";
  const first = node.p?.spans?.[0];
  return String((typeof first === "string" ? first : first?.t) ?? node.p?.text ?? "");
}

/** The text nodes under node with something in them, in order. */
function* texts(node) {
  if (firstSpan(node)) yield node;
  for (const c of node.c ?? []) yield* texts(c);
}

/**
 * What tern-kata's detail list shows, "" for nothing yet. An Issue's detail opens with its ref (#ab12, or project#ab12 beside
 * other Projects' Issues). A job's and a run's open with the job's name, whose hovercard lists ids as a label and a value
 * each, its own first.
 */
export function detailSubject(list) {
  const [title] = texts(list);
  if (!title) return "";
  const [, id] = title.p.hovercard ? texts(title.p.hovercard) : [];
  return id ? firstSpan(id) : firstSpan(title).replace(/^.*#/, "#");
}

/** The list a scroll op's node scrolls in: the node itself or the nearest one around it, or null. */
export function scrollerOf(node) {
  while (node && node.k !== "list") node = node.parent;
  return node ?? null;
}

/**
 * The action event a drag release sends, or null for none. drag names the dragged node (id) and its drag container (list);
 * over names the node under the pointer (id) and whether the pointer was on its lower half (after). Within the container the
 * release reorders: act is the container's drag, value the new 0-based index. Elsewhere it lands on the innermost node with
 * drop, from the target up: act is that drop, value "before" or "after" (tern-sdk ui.Common Drag and Drop).
 */
export function dropEvent(findNode, drag, over) {
  if (!drag || !over || over.id === drag.id) return null;
  const list = findNode(drag.list);
  const target = findNode(over.id);
  if (!list || !target) return null;
  if (target.parent?.id === list.id && list.p.drag) {
    const ids = list.c.map((c) => c.id);
    const from = ids.indexOf(drag.id);
    let to = ids.indexOf(target.id) + (over.after ? 1 : 0);
    if (to > from) to--;
    if (from < 0 || to === from) return null;
    return { ev: "action", id: list.id, act: list.p.drag, item: drag.id, value: to };
  }
  for (let n = target; n; n = n.parent) {
    if (n.p.drop) return { ev: "action", id: n.id, act: n.p.drop, item: drag.id, value: over.after ? "after" : "before" };
  }
  return null;
}
