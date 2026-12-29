import { assistance } from "./assist";
import schema from "../../dc-lang-rust/crates/core/schema.json";
import { basicSetup } from "codemirror";
import { EditorView, keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { indentUnit } from "@codemirror/language";
import { EditorState, StateEffect, StateField } from "@codemirror/state";
import { Decoration } from "@codemirror/view";
import { setDiagnostics } from "@codemirror/lint";

const updateTokens = StateEffect.define();
const semantic = StateField.define({
  create: () => Decoration.none,
  update(marks, tr) {
    for (const effect of tr.effects)
      if (effect.is(updateTokens)) return effect.value;
    return marks.map(tr.changes);
  },
  provide: (field) => EditorView.decorations.from(field),
});

// The server identifies calls. Refine just that token type for display.
const groups = {
  layout: [
    "container",
    "section",
    "separator",
    "action_row",
    "collapsible",
    "item",
  ],
  content: ["text"],
  media: ["thumbnail", "media_gallery", "media", "file"],
  button: schema.buttons,
  select: [
    "string_select",
    "user_select",
    "role_select",
    "mentionable_select",
    "channel_select",
    "option",
  ],
  form: [
    "label",
    ...schema.inputs,
    "file_upload",
    "radio_group",
    "checkbox_group",
    "checkbox",
    "color_picker",
  ],
  menu: ["overflow_menu", "group", "menu_action_item"],
  builtin: ["hex", "rgb"],
};
const groupFor = new Map(
  Object.entries(groups).flatMap(([group, names]) =>
    names.map((name) => [name, group]),
  ),
);

const pairs = new Map([
  ["(", ")"],
  ["{", "}"],
  ["[", "]"],
  ["<", ">"],
]);
function bracketClass(stack, token, afterList) {
  // '<' and '>' can also be comparisons. Only List opens a type argument.
  if (pairs.has(token) && (token !== "<" || afterList)) {
    stack.push(pairs.get(token));
    return "bracket-" + ((stack.length - 1) % 4);
  }
  if (stack.at(-1) === token) {
    stack.pop();
    return "bracket-" + (stack.length % 4);
  }
  return null;
}

// LSP full semantic tokens use line and UTF-16 column deltas.
export function highlights(doc, { data = [], legend = [] } = {}) {
  const marks = [],
    stack = [];
  let afterList = false;
  let line = 1,
    column = 0;
  for (let i = 0; i < data.length; i += 5) {
    line += data[i];
    column = (data[i] ? 0 : column) + data[i + 1];
    const from = doc.line(line).from + column;
    const to = from + data[i + 2];
    const kind = legend[data[i + 3]];
    let style = kind;
    if (kind.startsWith("dc"))
      style = kind.slice(2).toLowerCase().replace("bracket", "bracket-");
    if (kind === "function")
      style = groupFor.get(doc.sliceString(from, to)) ?? kind;
    // LSP may also label the closing ">" before "=" as a property.
    if ((kind === "operator" || kind === "property") && to === from + 1)
      style = bracketClass(stack, doc.sliceString(from, to), afterList) ?? kind;
    if (kind !== "comment")
      afterList = kind === "type" && doc.sliceString(from, to) === "List";
    marks.push(Decoration.mark({ class: "dc-" + style }).range(from, to));
  }
  return Decoration.set(marks);
}
export function editor(id, change, cursor, ask) {
  const extensions = [
    basicSetup,
    assistance(ask),
    semantic,
    indentUnit.of("    "),
    EditorView.theme({}, { dark: true }),
    EditorView.lineWrapping,
    EditorView.contentAttributes.of({
      "aria-label": id,
      spellcheck: "false",
      autocapitalize: "off",
    }),
    keymap.of([indentWithTab]),
    EditorView.updateListener.of((u) => {
      if (u.docChanged) change?.();
      if (cursor && (u.selectionSet || u.docChanged)) {
        const pos = u.state.selection.main.head,
          line = u.state.doc.lineAt(pos);
        cursor.textContent = `Ln ${line.number}, Col ${pos - line.from + 1}`;
      }
    }),
  ];
  const view = new EditorView({
    parent: document.getElementById(id),
    extensions,
  });
  return {
    get position() {
      return {
        offset: view.state.selection.main.head,
        top: view.scrollDOM.scrollTop,
      };
    },
    restore(pos) {
      if (!Number.isInteger(pos?.offset)) return;
      view.dispatch({
        selection: {
          anchor: Math.max(0, Math.min(pos.offset, view.state.doc.length)),
        },
      });
      if (Number.isFinite(pos.top))
        requestAnimationFrame(() => {
          view.scrollDOM.scrollTop = pos.top;
        });
    },
    get text() {
      return view.state.doc.toString();
    },
    set text(value) {
      // Undo must never bring back the previous file's contents.
      view.setState(EditorState.create({ doc: value, extensions }));
      view.scrollDOM.scrollTop = 0;
      cursor.textContent = "Ln 1, Col 1";
    },
    mark(error, tokens) {
      const doc = view.state.doc;
      let ranges = [];
      if (error) {
        const at = (p) => {
          const line = doc.line(Math.min(doc.lines, p.line + 1));
          return Math.min(line.to, line.from + p.character);
        };
        let from, to;
        if (error.diagnostic) {
          from = at(error.diagnostic.start);
          to = at(error.diagnostic.end);
        } else {
          const line = doc.line(
            Math.max(1, Math.min(doc.lines, error.line || 1)),
          );
          from = line.from;
          to = line.to;
        }
        ranges = [{ from, to, severity: "error", message: error.error }];
      }
      view.dispatch(setDiagnostics(view.state, ranges), {
        effects: updateTokens.of(highlights(doc, tokens)),
      });
      return () => {
        view.focus();
        view.dispatch({
          selection: { anchor: ranges[0]?.from || 0 },
          scrollIntoView: true,
        });
      };
    },
  };
}
