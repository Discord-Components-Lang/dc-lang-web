import schema from "../../dc-lang-rust/crates/core/schema.json";

const { components, buttons, inputs } = schema;
const kind = (name) =>
  buttons.includes(name)
    ? "button"
    : inputs.includes(name)
      ? "text_input"
      : name;

// Keep token boundaries in the original document. Gaps include comments and whitespace.
export function outline(text, ranges) {
  const tokens = ranges.map(([from, to]) => ({
    from,
    to,
    value: text.slice(from, to),
  }));
  const roots = [];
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
        if (!depth && token.value === "=") eq = token;
        if (["(", "["].includes(token.value)) depth++;
        if ([")", "]"].includes(token.value)) depth--;
      } while (depth || ![",", ")"].includes(peek()));
      fields.push({ first, eq, last: tokens[i - 1] });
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
        name,
        logic,
        context: logic ? node.context : kind(name),
      };
      if (logic) {
        while (peek() !== "{") take();
        child.title = text.slice(first.from, tokens[i].from).trim();
      } else {
        if (!Object.hasOwn(components, child.context))
          throw Error("Unknown component");
        child.fields = args();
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
    if (name !== "message" && name !== "modal") continue;
    const node = {
      first,
      name,
      context: name,
      title: take().value,
      fields: args(),
    };
    block(node, 0);
    roots.push(node);
  }
  return { roots, tokens };
}

function snippet(name, text, t) {
  let n = 1;
  while (text.includes('"' + name + n + '"')) n++;
  const id = '"' + name + n + '"';
  const label = JSON.stringify(t("Button|Кнопка"));
  const body = 'text("' + t("New text|Новый текст") + '")';
  const option = 'option("' + t("Option|Вариант") + '", ' + id + ")";
  const details = JSON.stringify(t("Details|Подробнее"));
  const menu = JSON.stringify(t("Menu|Меню"));
  const url = '"https://example.com/image.png"';
  const samples = {
    text: body,
    container: 'container(color=hex("#5865F2")) {\n    ' + body + "\n}",
    action_row: "action_row {\n    primary(" + label + ", " + id + ")\n}",
    section:
      "section {\n    " + body + "\n    primary(" + label + ", " + id + ")\n}",
    link: "link(" + label + ', "https://example.com")',
    thumbnail: "thumbnail(" + url + ")",
    media_gallery: "media_gallery {\n    media(" + url + ")\n}",
    media: "media(" + url + ")",
    file: 'file("attachment://file.png")',
    label: 'label("' + t("Question|Вопрос") + '") { short(' + id + ") }",
    option,
    collapsible: "collapsible {\n    item(" + details + ") { " + body + " }\n}",
    item: "item(" + details + ") { " + body + " }",
    overflow_menu:
      "overflow_menu { group(" +
      menu +
      ") { menu_action_item(" +
      label +
      ", " +
      id +
      ") } }",
    group:
      "group(" + menu + ") { menu_action_item(" + label + ", " + id + ") }",
    menu_action_item: "menu_action_item(" + label + ", " + id + ")",
  };
  if (samples[name]) return samples[name];
  if (buttons.includes(name)) return name + "(" + label + ", " + id + ")";
  if (components[kind(name)].children.includes("option"))
    return name + "(" + id + ") { " + option + " }";
  return name + "(" + (name === "separator" ? "" : id) + ")";
}

export function childOptions({ context, children, logic }) {
  if (!children) return [];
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
    if (context === "media_gallery" && children.length >= 10) options = [];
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
export function addition(text, node, name, t) {
  const end = node.last.from;
  const line = text.lastIndexOf("\n", end - 1) + 1;
  const indent = text
    .slice(text.lastIndexOf("\n", node.first.from - 1) + 1)
    .match(/^\s*/)[0];
  const pad = indent + "    ";
  const value = snippet(name, text, t).replaceAll("\n", "\n" + pad);
  const inline = !!text.slice(line, end).trim();
  const from = inline ? end : line;
  const prefix = (inline ? "\n" : "") + pad;
  return {
    from,
    to: from,
    insert: prefix + value + "\n" + (inline ? indent : ""),
    focus: from + prefix.length,
  };
}

// Move among siblings only. Keep the gaps, including comments, in their original slots.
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
  return { from, to, insert, focus: positions.get(siblings[start]), positions };
}
