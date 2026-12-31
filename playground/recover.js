import { outline } from "./blocks";

// Blank only the preview copy. Preserve line and UTF-16 offsets for subsequent diagnostics.
function omit(text, node) {
  let end = node.last.to;
  if (node.logic && node.name !== "else") {
    const siblings = node.parent.children;
    const next = siblings[siblings.indexOf(node) + 1];
    if (next?.name === "else") end = next.last.to;
  }
  return (
    text.slice(0, node.first.from) +
    text.slice(node.first.from, end).replace(/[^\n]/g, " ") +
    text.slice(end)
  );
}
function flatten(nodes, list = []) {
  for (const n of nodes) {
    if (n.children) flatten(n.children, list);
    list.push(n);
  }
  return list;
}

// Runtime checks run after the children and lack source spans. Find the first
// failing prefix, keeping ancestor scopes, loop bindings and earlier siblings.
function runtimeBlock(root, text, error, render) {
  const kind = error.split(": ")[1];
  const all = flatten(root.children).filter(
    (n) => text[n.first.from] !== " " && !n.logic,
  );
  let candidates = all.filter((n) => n.name === kind);
  if (!candidates.length) {
    if (error.endsWith("duplicate custom_id"))
      candidates = all.filter((n) => n.fields.length);
    else if (
      /component limit|text exceeds|invalid root component count/.test(error)
    )
      candidates = all;
    else return root;
  }
  let lo = 0,
    hi = candidates.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    let prefix = text;
    for (let n = candidates[mid]; n.parent; n = n.parent) {
      const siblings = n.parent.children;
      for (const later of siblings.slice(siblings.indexOf(n) + 1))
        prefix = omit(prefix, later);
    }
    if (render(prefix).error === error) hi = mid;
    else lo = mid + 1;
  }
  return candidates[lo] || root;
}

function diagnosticBlock(nodes, text, { start }) {
  let pos = 0;
  for (let j = 0; j < start.line; j++) pos = text.indexOf("\n", pos) + 1;
  pos += start.character;
  return nodes.find(
    (n) => n.first.from <= pos && pos < n.last.to && text[n.first.from] !== " ",
  );
}

// Do not count an ancestor a second time when its only child just failed.
function cascade(bad, text, error) {
  return (
    bad.children?.some((n) => text[n.first.from] === " ") &&
    /missing children|empty template|empty block|invalid section|missing accessory|invalid root component count|invalid options|expected one input|expected 1\.\.10/.test(
      error,
    )
  );
}

export function recoverPreview(request, result, call) {
  let text = request.source;
  const { roots } = outline(text, call({ feature: "ranges", source: text }));
  if (!roots.length) return;
  const nodes = flatten(roots);
  const names = roots.map((n) => n.title).sort();
  const name = names.includes(request.name) ? request.name : names[0];
  const selected = roots.find((n) => n.title === name);
  const issues = {};
  let budget = 96;
  const render = (source, target = name) => {
    if (--budget < 0) throw Error("Preview retry limit");
    return call({ ...request, source, name: target, retry: true });
  };

  // Compile errors affect every template, including ones outside the selection.
  let response = result;
  while (response.diagnostic) {
    const bad = diagnosticBlock(nodes, text, response.diagnostic);
    if (!bad) break;
    if (!cascade(bad, text, response.error))
      issues[bad.first.from] = response.error;
    text = omit(text, bad);
    response = render(text);
  }
  if (Object.keys(issues).length) {
    result.names = names;
    result.name = name;
  }
  result.issues = issues;
  if (response.diagnostic) return;

  // A runtime error belongs to one template. Keep its markers when the user
  // focuses another template, always prioritising the selected preview.
  for (const root of [selected, ...roots.filter((r) => r !== selected)]) {
    if (text[root.first.from] === " " || budget <= 0) continue;
    const attempt = (source) => render(source, root.title);
    let current = response.name === root.title ? response : attempt(text);
    let copy = text;
    while (current.error && budget > 0) {
      const bad = current.diagnostic
        ? diagnosticBlock(nodes, copy, current.diagnostic)
        : runtimeBlock(root, copy, current.error, attempt);
      if (!bad || copy[bad.first.from] === " ") break;
      if (!cascade(bad, copy, current.error))
        issues[bad.first.from] = current.error;
      if (bad === root) break;
      copy = omit(copy, bad);
      current = attempt(copy);
    }
    // Never expose a partial payload as an exportable or sendable output.
    if (
      root === selected &&
      !result.output &&
      current.output &&
      current.name === name
    )
      result.partial = current.output;
  }
  if (!result.output && !result.partial)
    result.previewError =
      issues[selected.first.from] ||
      Object.entries(issues).find(
        ([offset]) => offset > selected.first.from && offset < selected.last.to,
      )?.[1];
}
