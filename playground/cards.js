import { outline } from "./blocks";
import { heading } from "./names.js";

// Read literal arguments from the parsed declaration, including nested containers.
function automaticTitle(root, source) {
  function literal(field) {
    if (!field) return "";
    const raw = source
      .slice(field.eq?.to ?? field.first.from, field.last.to)
      .trim();
    if (!raw.startsWith('"')) return "";
    try {
      return JSON.parse(raw.replace(/\\\$/g, "$").replace(/\n/g, "\\n"));
    } catch {
      return "";
    }
  }
  if (root.name === "modal") {
    const title = literal(
      root.fields?.find((f) => f.header && f.first.value === "title"),
    ).trim();
    if (title) return title;
  }
  function visit(node) {
    if (node.name === "text") {
      const title = heading(
        literal(node.fields.find((f) => f.key === "content")),
      );
      if (title) return title;
    }
    for (const child of node.children ?? []) {
      const title = visit(child);
      if (title) return title;
    }
    return "";
  }
  return visit(root);
}

export function declarations(file, ranges) {
  const { source, id } = file;
  let roots;
  try {
    roots = outline(source, ranges, true).roots;
  } catch {
    roots = ranges.flatMap(([a, b], i) => {
      const name = source.slice(a, b),
        next = ranges[i + 1];
      if (!next || !["component", "message", "modal"].includes(name)) return [];
      const title = source.slice(...next);
      return /^\w+$/.test(title) ? [{ name, title }] : [];
    });
  }
  return roots.map((root) => ({
    key: id + ":" + root.title,
    name: root.title,
    automatic: automaticTitle(root, source),
    kind: root.name,
    file,
    root,
  }));
}
export function wrapper({ root, file, name }, context) {
  const params = root.close
    ? file.source.slice(root.identifier.to, root.close.to)
    : "()";
  const body =
    name + "(" + (root.fields || []).map((f) => f.first.value).join(", ") + ")";
  const nested =
    context === "message"
      ? body
      : context === "label"
        ? 'label("Preview") { ' + body + " }"
        : context + " { " + body + " }";
  const header = ["modal", "label"].includes(context)
    ? "modal WebPreview(" +
      params.trim().slice(1, -1) +
      (root.fields?.length ? ", " : "") +
      'title="Preview", custom_id="preview")'
    : "message WebPreview" + params;
  return (
    file.source +
    "\n" +
    header +
    " { " +
    (context === "modal" ? body : nested) +
    " }"
  );
}
export function gridPosition(layout, i, count) {
  const columns = Math.max(2, Math.ceil(Math.sqrt(count)));
  let pos;
  do {
    pos = { x: (i % columns) * 580, y: Math.floor(i / columns) * 510 };
    i++;
  } while (Object.values(layout).some((p) => p.x === pos.x && p.y === pos.y));
  return pos;
}

export function fingerprint({ file, root }) {
  if (!root.last) return;
  const text = root.name + file.source.slice(root.identifier.to, root.last.to);
  let hash = 0;
  for (let i = 0; i < text.length; i++)
    hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0;
  return hash;
}

export function reconcile(doc, items) {
  const names = items.map((c) => c.key);
  const fingerprints = {};
  // Only carry edges across a rename when the declaration body still matches.
  for (const item of items) {
    const hash = fingerprint(item);
    if (hash !== undefined) fingerprints[item.key] = hash;
  }
  const previous = doc.names || [];
  for (const c of items) {
    if (previous.includes(c.key)) continue;
    const prefix = c.file.id + ":";
    const lost = previous.filter(
      (k) => k.startsWith(prefix) && !names.includes(k),
    );
    if (
      lost.length !== 1 ||
      names.filter((k) => k.startsWith(prefix) && !previous.includes(k))
        .length !== 1
    )
      continue;
    const old = lost[0];
    if (
      fingerprints[c.key] === undefined ||
      doc.fingerprints?.[old] !== fingerprints[c.key]
    )
      continue;
    for (const edge of doc.links)
      for (const side of ["from", "to"])
        if (edge[side] === old) edge[side] = c.key;
    for (const map of [doc.layout, doc.settings])
      if (map[old]) {
        map[c.key] = map[old];
        delete map[old];
      }
  }
  doc.reusable = items.filter((c) => c.kind === "component").map((c) => c.key);
  const changed =
    JSON.stringify(previous) !== JSON.stringify(names) ||
    Object.keys(fingerprints).some(
      (key) => doc.fingerprints?.[key] !== fingerprints[key],
    );
  doc.names = names;
  doc.fingerprints = fingerprints;
  return changed;
}
export function eventFor(from, button) {
  return button == null
    ? { from, event: "submit" }
    : { from, event: "click", button };
}
export const matches = (a, b) =>
  a.from === b.from &&
  a.event === b.event &&
  (a.event === "select"
    ? a.custom_id === b.custom_id && a.value === b.value
    : a.button === b.button);

export function portKey(e) {
  return e.event === "submit"
    ? undefined
    : JSON.stringify(
        e.event === "select" ? [e.custom_id, e.value] : [e.button],
      );
}
export function portEvent(from, key) {
  if (key === undefined) return eventFor(from);
  const [custom_id, value] = JSON.parse(key);
  return value === undefined
    ? eventFor(from, custom_id)
    : { from, event: "select", custom_id, value };
}
export function portLabel(key) {
  return JSON.parse(key).join(" · ");
}

export function renderedControls(payload) {
  const controls = [];
  function visit(x) {
    if (!x || typeof x !== "object") return;
    if (x.type === 2 || x.type === 3) controls.push(x);
    for (const child of x.components ?? []) visit(child);
    visit(x.accessory);
    visit(x.component);
  }
  visit(payload.data ?? payload);
  return controls;
}
