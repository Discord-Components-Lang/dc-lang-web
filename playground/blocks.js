import schema from "../../dc-lang-rust/crates/core/schema.json";

const { components, buttons, inputs } = schema;
const kind = (name) =>
  buttons.includes(name)
    ? "button"
    : inputs.includes(name)
      ? "text_input"
      : name;

// Keep token boundaries in the original document. Gaps include comments and whitespace.
export function outline(text, ranges, reusable = false) {
  const tokens = ranges.map(([from, to]) => ({
    from,
    to,
    value: text.slice(from, to),
  }));
  const roots = [];
  const structures = [];
  let i = 0;
  const peek = () => tokens[i]?.value;
  function take() {
    if (!tokens[i]) throw Error("Incomplete block");
    return tokens[i++];
  }
  function args() {
    const fields = [];
    if (peek() !== "(") return fields;
    take();
    while (peek() !== ")") {
      const first = tokens[i];
      let depth = 0,
        eq;
      do {
        const token = take();
        // In List<String>=[] the lexer combines the closing bracket and equals.
        if (!depth && token.value === ">=") {
          token.from++;
          token.value = "=";
        }
        if (!depth && token.value === "=") eq = token;
        if (["(", "["].includes(token.value)) depth++;
        if ([")", "]"].includes(token.value)) depth--;
      } while (depth || ![",", ")"].includes(peek()));
      fields.push({
        first,
        eq,
        last: tokens[i - 1],
        comma: peek() === "," ? tokens[i] : null,
      });
      if (peek() === ",") take();
    }
    take();
    return fields;
  }
  function block(node, depth) {
    if (depth > 64 || take().value !== "{") throw Error("Invalid block");
    node.children = [];
    while (peek() !== "}") {
      const first = take(),
        name = first.value;
      const logic = ["if", "for", "else"].includes(name);
      const child = {
        first,
        parent: node,
        name,
        logic,
        context: logic ? node.context : kind(name),
      };
      if (logic) {
        while (peek() !== "{") take();
        child.title = text.slice(first.from, tokens[i].from).trim();
      } else {
        if (!Object.hasOwn(components, child.context))
          child.context = "unknown";
        if (peek() === "(") child.open = tokens[i];
        child.fields = args();
        if (child.open) child.close = tokens[i - 1];
        child.fields.forEach((f, i) => (f.key = argumentKey(child, f, i)));
      }
      if (peek() === "{") block(child, depth + 1);
      child.last = tokens[i - 1];
      node.children.push(child);
    }
    node.last = take();
  }
  while (i < tokens.length) {
    const first = take(),
      name = first.value;
    if (name === "struct" && tokens[i]) structures.push(tokens[i].value);
    if (
      name !== "message" &&
      name !== "modal" &&
      !(reusable && name === "component")
    )
      continue;
    const identifier = take();
    const open = peek() === "(" ? tokens[i] : null;
    const node = {
      first,
      name,
      context: name,
      title: identifier.value,
      identifier,
      fields: args(),
    };
    if (open) node.close = tokens[i - 1];
    for (const field of node.fields) {
      field.header =
        name === "modal" &&
        ["title", "custom_id"].includes(field.first.value) &&
        field.eq &&
        !text.slice(field.first.to, field.eq.from).includes(":");
    }
    block(node, 0);
    roots.push(node);
  }
  return { roots, tokens, structures };
}

// Positional arguments depend on the alias, while named ones are unambiguous.
function argumentKey(node, f, i) {
  if (f.eq) return f.first.value;
  if (node.name === "link" && i === 1) return "url";
  if (node.name === "premium") return ["sku_id", "disabled"][i];
  if (node.context === "text_input" && i === 1) return "placeholder";
  return components[node.context]?.fields[i] ?? f.first.value;
}

// Keep live token references when an optional literal appears or disappears.
// This lets the same input keep focus, selection and IME state while typing.
export function setArgument(source, tokens, node, key, value) {
  const fields = node.fields;
  const field = fields.find((f) => f.key === key);
  const previous =
    fields[field ? fields.indexOf(field) - 1 : fields.length - 1];
  function splice(from, to, insert, added = []) {
    source.replace(from, to, insert);
    const at = tokens.findIndex((tok) => tok.from >= from);
    const end = tokens.findIndex((tok) => tok.from >= to);
    const delta = insert.length - (to - from);
    for (let i = end; i < tokens.length; i++) {
      tokens[i].from += delta;
      tokens[i].to += delta;
    }
    tokens.splice(at, end - at, ...added);
  }
  if (value == null) {
    if (!field) return;
    let from = field.first.from;
    let to = (field.comma || field.last).to;
    if (field.comma) {
      // Keep comments between arguments.
      while (source.slice(to, to + 1) === " ") to++;
    } else if (previous?.comma) {
      if (!source.slice(previous.comma.to, from).trim()) {
        from = previous.comma.from;
        previous.comma = null;
      }
    }
    // When only an emoji remains, the second positional argument would
    // otherwise become the title. Make its original role explicit.
    const next = fields[fields.indexOf(field) + 1];
    if (next && !next.eq && !field.eq) {
      const gap = source.slice(to, next.first.from);
      const start = from + gap.length;
      const end = start + next.key.length;
      const first = { from: start, to: end, value: next.key };
      next.eq = { from: end, to: end + 1, value: "=" };
      splice(from, next.first.from, gap + next.key + "=", [first, next.eq]);
      next.first = first;
    } else {
      splice(from, to, "");
    }
    fields.splice(fields.indexOf(field), 1);
    return;
  }
  if (field) {
    const { last } = field;
    // A list or call can span many tokens. Replace the entire value without
    // touching whitespace around the equals sign or the next argument.
    const start = field.eq ? tokens[tokens.indexOf(field.eq) + 1] : field.first;
    if (source.slice(start.from, last.to) === value) return;
    const next = { from: start.from, to: start.from + value.length, value };
    splice(start.from, last.to, value, [next]);
    if (!field.eq) field.first = next;
    field.last = next;
    return;
  }
  const pos = (previous?.comma || previous?.last || node.open || node.first).to;
  let insert = "";
  const added = [];
  function append(raw) {
    const from = pos + insert.length;
    const tok = { from, to: from + raw.length, value: raw };
    added.push(tok);
    insert += raw;
    return tok;
  }
  if (!node.open) node.open = append("(");
  if (previous) {
    if (!previous.comma) previous.comma = append(",");
    insert += " ";
  }
  fields.push({
    key,
    first: append(key),
    eq: append("="),
    last: append(value),
  });
  if (!node.close) node.close = append(")");
  splice(pos, pos, insert, added);
}

function freshId(name, text) {
  let n = 1;
  while (text.includes('"' + name + n + '"')) n++;
  return '"' + name + n + '"';
}
function snippet(name, text, t) {
  const id = freshId(name, text);
  const label = JSON.stringify(t("Button|Кнопка"));
  const url = '"attachment://image.png"';
  const samples = {
    text: 'text("' + t("New text|Новый текст") + '")',
    container: 'container(color=hex("#5865F2"))',
    link: "link(" + label + ', "https://example.com")',
    thumbnail: "thumbnail(" + url + ")",
    media: "media(" + url + ")",
    file: 'file("attachment://file.png")',
    label: 'label("' + t("Question|Вопрос") + '")',
    item: 'item("' + t("Details|Подробнее") + '")',
    group: 'group("' + t("Menu|Меню") + '")',
    option: 'option("' + t("Option|Вариант") + '", ' + id + ")",
    menu_action_item:
      'menu_action_item("' +
      t("Menu item|Пункт меню") +
      '", ' +
      freshId("action", text) +
      ")",
  };
  const { children, fields } = components[kind(name)];
  if (buttons.includes(name) && name !== "link")
    return name + "(" + label + ", " + id + ")";
  const head =
    samples[name] ??
    (fields.includes("custom_id") ? name + "(" + id + ")" : name);
  return head + (children.length ? " {\n}" : name === "separator" ? "()" : "");
}

export function childOptions({ context, children, logic }) {
  if (!children || context === "unknown") return [];
  let options = components[context].children.flatMap((c) =>
    c === "button"
      ? buttons.filter((b) => b !== "premium")
      : c === "text_input"
        ? inputs
        : c,
  );
  if (children?.length && !logic) {
    if (context === "label" || (context === "modal" && children.length >= 5))
      options = [];
    if (context === "action_row")
      options =
        children.length < 5 &&
        children.every((c) => ["button", "overflow_menu"].includes(c.context))
          ? options.filter((c) => !c.endsWith("_select"))
          : [];
    if (context === "section") {
      const texts = children.filter((c) => c.name === "text").length;
      if (texts < children.length) options = ["text"];
      if (texts >= 3) options = options.filter((c) => c !== "text");
    }
    if (
      [
        "media_gallery",
        "collapsible",
        "radio_group",
        "checkbox_group",
      ].includes(context) &&
      children.length >= 10
    )
      options = [];
    if (context === "string_select" && children.length >= 25) options = [];
  }
  return options;
}
export function removal(text, node) {
  const start = node.first.from,
    end = node.last.to;
  const line = text.lastIndexOf("\n", start - 1) + 1;
  const whole = !text.slice(line, start).trim() && text[end] === "\n";
  return { from: whole ? line : start, to: whole ? end + 1 : end, insert: "" };
}
function indentAt(text, at) {
  return text.slice(text.lastIndexOf("\n", at - 1) + 1, at).match(/^[ \t]*/)[0];
}

function insertion(text, parent, index) {
  const end = parent.children[index]?.first.from ?? parent.last.from;
  const line = text.lastIndexOf("\n", end - 1) + 1;
  const base = indentAt(text, parent.first.from);
  const existing = parent.children.find(
    (c) => indentAt(text, c.first.from).length > base.length,
  );
  const pad = existing
    ? indentAt(text, existing.first.from)
    : base + (base.includes("\t") ? "\t" : "    ");
  const inline = !!text.slice(line, end).trim();
  const from = inline ? end : line;
  const prefix = (inline ? "\n" : "") + pad;
  const suffix =
    "\n" + (inline ? (index < parent.children.length ? pad : base) : "");
  return { from, pad, prefix, suffix };
}
export function addition(text, node, name, t) {
  const { from, pad, prefix, suffix } = insertion(
    text,
    node,
    node.children.length,
  );
  const value = snippet(name, text, t).replaceAll("\n", "\n" + pad);
  return {
    from,
    to: from,
    insert: prefix + value + suffix,
    focus: from + prefix.length,
  };
}

// Reorder siblings. Keep the gaps, including comments, in their original slots.
export function reorder(text, siblings, start, end) {
  const first = Math.min(start, end);
  const slots = siblings.slice(first, Math.max(start, end) + 1);
  if (start === end || slots.some((node) => node.logic)) return null;
  const order = slots.slice();
  order.splice(end - first, 0, ...order.splice(start - first, 1));
  const from = slots[0].first.from;
  const to = slots.at(-1).last.to;
  let insert = "";
  const positions = new Map();
  order.forEach((node, i) => {
    if (i) insert += text.slice(slots[i - 1].last.to, slots[i].first.from);
    positions.set(node, from + insert.length);
    insert += text.slice(node.first.from, node.last.to);
  });
  function mapPosition(pos) {
    for (const [node, offset] of positions)
      if (pos >= node.first.from && pos < node.last.to)
        return offset + pos - node.first.from;
  }
  return {
    from,
    to,
    insert,
    focus: positions.get(siblings[start]),
    mapPosition,
  };
}

// A section has separate limits for text and accessories. The same rules
// apply to the Add menu, a keyboard move and a drop into a different group.
export function accepts(parent, node) {
  if (
    !parent?.children ||
    node.logic ||
    !node.parent ||
    (parent.first.from >= node.first.from && parent.first.from < node.last.to)
  )
    return false;
  if (node.parent === parent) return true;
  return childOptions(parent).includes(
    node.name === "premium" ? "primary" : node.name,
  );
}

// Move a complete source range in one undo step. Only adjust indentation at
// line starts outside literals, leaving multiline strings and escapes intact.
export function transfer(
  text,
  tokens,
  node,
  parent,
  index,
  t,
  newItem = false,
) {
  if (newItem) {
    if (
      parent.name !== "collapsible" ||
      !childOptions(parent).includes("item") ||
      !components.item.children.includes(node.context)
    )
      return;
  } else if (!accepts(parent, node)) return;
  if (parent === node.parent) {
    const start = parent.children.indexOf(node);
    return reorder(text, parent.children, start, index - Number(start < index));
  }
  if (parent.children[index]?.name === "else") return;
  const cut = removal(text, node);
  const { from: at, pad, prefix, suffix } = insertion(text, parent, index);
  const oldPad = indentAt(text, node.first.from);
  const nextPad = newItem ? pad + "    " : pad;
  const open = newItem
    ? 'item("' + t("Details|Подробнее") + '") {\n' + nextPad
    : "";
  const close = newItem ? "\n" + pad + "}" : "";
  const raw = text.slice(node.first.from, node.last.to);
  const spans = tokens.filter(
    (tok) =>
      tok.from >= node.first.from &&
      tok.to <= node.last.to &&
      tok.value.includes("\n"),
  );
  const value = raw.replace(/\n([ \t]*)/g, (line, spaces, offset) => {
    const pos = node.first.from + offset;
    if (spans.some((tok) => tok.from < pos && pos < tok.to)) return line;
    return (
      "\n" +
      nextPad +
      (spaces.startsWith(oldPad) ? spaces.slice(oldPad.length) : spaces)
    );
  });
  const put = prefix + open + value + close + suffix;
  const before = at < cut.from;
  const focus =
    at + prefix.length + open.length - (before ? 0 : cut.to - cut.from);
  const from = before ? at : cut.from;
  const to = before ? cut.to : at;
  const insert = before
    ? put + text.slice(at, cut.from)
    : text.slice(cut.to, at) + put;
  // Preserve collapsed groups in the gap between the removal and insertion.
  function mapPosition(pos) {
    if (pos === node.first.from) return focus;
    if (pos >= cut.from && pos < cut.to) return null;
    return pos + (before ? put.length : cut.from - cut.to);
  }
  return { from, to, insert, focus, mapPosition };
}

// Link buttons use a URL instead of a custom ID. Keep the existing caption,
// formatting, emoji and disabled option when changing the kind of button.
export function changeButton(text, node, next) {
  const from = node.first.from;
  const change = { from, to: node.first.to, insert: next, focus: from };
  if (node.name === "link" || next === "link") {
    const field = node.fields.find((f, i) =>
      f.eq ? ["url", "custom_id"].includes(f.first.value) : i === 1,
    );
    if (!field) return;
    const link = next === "link";
    change.to = field.last.to;
    change.insert += text.slice(node.first.to, field.first.from);
    if (field.eq) change.insert += link ? "url=" : "custom_id=";
    change.insert += link ? '"https://example.com"' : freshId(next, text);
  }
  return change;
}

// Menu actions store the style in an argument. Keep other arguments (including
// expressions and comments) in place, even when URL precedes style or vice versa.
export function changeMenuStyle(text, node, next) {
  const style = node.fields.find((f) => f.first.value === "style");
  const dest = node.fields.find((f, i) =>
    f.eq ? ["url", "custom_id"].includes(f.first.value) : i === 1,
  );
  if (!dest) return;
  const from = node.first.from,
    to = node.last.to;
  const changes = [];
  if (style) {
    changes.push([style.last.from, style.last.to, next.toUpperCase()]);
  } else {
    const end = node.fields.at(-1).last.to;
    changes.push([end, end, ", style=" + next.toUpperCase()]);
  }
  const link = next === "link";
  if (link !== !!(dest.eq && dest.first.value === "url")) {
    changes.push([
      dest.first.from,
      dest.last.to,
      link
        ? 'url="https://example.com"'
        : "custom_id=" + freshId("action", text),
    ]);
  }
  let insert = text.slice(from, to);
  for (const [a, b, value] of changes.sort((a, b) => b[0] - a[0]))
    insert = insert.slice(0, a - from) + value + insert.slice(b - from);
  return { from, to, insert, focus: from };
}
