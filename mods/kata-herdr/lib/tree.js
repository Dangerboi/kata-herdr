export function nest(issues, preserveOrder = false) {
  const nodes = new Map(issues.map(issue => [issue.qualified_id, {issue, children: []}]));
  const roots = [];
  for (const node of nodes.values()) {
    const parent = nodes.get(node.issue.parent?.qualified_id);
    if (parent && parent !== node) parent.children.push(node); else roots.push(node);
  }
  const sort = list => {
    list.sort((a, b) => String(b.issue.updated_at || '').localeCompare(String(a.issue.updated_at || '')));
    for (const node of list) sort(node.children);
  };
  if (!preserveOrder) sort(roots);
  return roots;
}
export function flatten(roots, folded) {
  const rows = [];
  const visit = (nodes, depth) => { for (const node of nodes) {
    rows.push({issue: node.issue, depth, hasChildren: node.children.length > 0});
    if (!folded.has(node.issue.uid)) visit(node.children, depth + 1);
  } };
  visit(roots, 0); return rows;
}

export function visibleRows(issues, folded, selected) {
  const rows = flatten(nest(issues), folded), visible = new Set(rows.map(r => r.issue.uid));
  const byUid = new Map(issues.map(i => [i.uid, i])), byRef = new Map(issues.map(i => [i.qualified_id, i]));
  let issue = byUid.get(selected), seen = new Set();
  while (issue && !visible.has(issue.uid) && !seen.has(issue.uid)) {
    seen.add(issue.uid); issue = byRef.get(issue.parent?.qualified_id);
  }
  return {rows, selected: issue && visible.has(issue.uid) ? issue.uid : rows[0]?.issue.uid ?? null};
}

export function reveal(issues, issue, folded) {
  const byRef = new Map(issues.map(i => [i.qualified_id, i])), seen = new Set();
  let parent = issue?.parent?.qualified_id;
  while (parent && !seen.has(parent)) {
    seen.add(parent); const ancestor = byRef.get(parent); if (!ancestor) break;
    folded.delete(ancestor.uid); parent = ancestor.parent?.qualified_id;
  }
}
