import {
  autocompletion,
  completionKeymap,
  acceptCompletion,
} from "@codemirror/autocomplete";
import { hoverTooltip, keymap } from "@codemirror/view";
import { Prec } from "@codemirror/state";

// Every request has its own WASM instance. Stale completions cannot replace a render.
export function assistant(script, moduleFor, project) {
  return (source, feature, position, signal, options) =>
    new Promise((resolve) => {
      const module = moduleFor();
      if (!module || signal?.aborted) return resolve(null);
      const worker = new Worker(script);
      const finish = (value) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", cancel);
        worker.terminate();
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), 4000);
      const cancel = () => finish(null);
      signal?.addEventListener("abort", cancel, { once: true });
      worker.onmessage = (e) => finish(e.data);
      worker.onerror = () => finish(null);
      worker.postMessage({
        module,
        request: {
          ...(feature === "import" ? {} : project()),
          source,
          feature,
          position,
          ...options,
        },
      });
    });
}
function position(doc, pos) {
  const line = doc.lineAt(pos);
  return { line: line.number - 1, character: pos - line.from };
}
export function assistance(ask) {
  async function complete(ctx) {
    const word = ctx.matchBefore(/[a-zA-Z_0-9]*/);
    if (!ctx.explicit && !word.text && !ctx.matchBefore(/[."\/(,=$:{<]\s*$/))
      return null;
    const ctrl = new AbortController();
    ctx.addEventListener("abort", () => ctrl.abort(), { onDocChange: true });
    const doc = ctx.state.doc;
    const items = await ask(
      doc.toString(),
      "completion",
      position(doc, ctx.pos),
      ctrl.signal,
    );
    if (!Array.isArray(items) || !items.length || ctx.aborted) return null;
    if (items[0].textEdit) {
      const offset = (p) => doc.line(p.line + 1).from + p.character;
      return {
        from: offset(items[0].textEdit.range.start),
        to: offset(items[0].textEdit.range.end),
        options: items.map(({ label, textEdit }) => ({
          label,
          type: "text",
          apply: textEdit.newText,
        })),
      };
    }
    const eq = /^\s*=/.test(doc.sliceString(ctx.pos, ctx.pos + 20));
    return {
      from: word.from,
      options: items.map(({ label, kind, detail }) => {
        const argument = detail === "argument";
        return {
          label,
          detail,
          type: {
            3: "function",
            5: "property",
            6: "variable",
            7: "type",
            14: "keyword",
            20: "enum",
            22: "class",
          }[kind],
          boost: argument ? 50 : 0,
          apply: argument && !eq ? label + "=" : label,
        };
      }),
    };
  }
  const hover = hoverTooltip(
    async (view, pos) => {
      const doc = view.state.doc;
      const item = await ask(doc.toString(), "hover", position(doc, pos));
      if (!item?.contents || doc !== view.state.doc) return null;
      const offset = (p) => doc.line(p.line + 1).from + p.character;
      const start = offset(item.range.start),
        end = offset(item.range.end);
      const name = doc.sliceString(start, end);
      const caption = item.contents.value;
      const help =
        Object.hasOwn(REFERENCE, name) &&
        (caption.startsWith(name + "(") ||
          name === "message" ||
          name === "modal")
          ? REFERENCE[name]
          : null;
      return {
        pos: start,
        end,
        above: true,
        create() {
          const dom = document.createElement("div");
          dom.className = "dc-help";
          const add = (tag, text) => {
            const n = document.createElement(tag);
            n.textContent = text;
            dom.append(n);
            return n;
          };
          add("strong", caption);
          if (help) {
            const ru = document.documentElement.lang === "ru";
            add("p", ru ? help.ru : help.en);
            const image = add("img", "");
            image.src = help.image;
            image.alt = name;
            for (const [key, desc] of help.params) {
              if (!caption.split(/[(), ]+/).includes(key) && name !== "modal")
                continue;
              const row = add("div", "");
              const code = document.createElement("code");
              code.textContent = key;
              row.append(code, "  ", ru ? desc : desc.split(" · ")[0]);
            }
          }
          return { dom };
        },
      };
    },
    { hoverTime: 340 },
  );
  function definition(view) {
    const { doc, selection } = view.state;
    const pos = position(doc, selection.main.head);
    ask(doc.toString(), "definition", pos).then((target) => {
      if (!target?.range || doc !== view.state.doc) return;
      if (target.uri) ask.open(target.uri);
      const at = (p) => view.state.doc.line(p.line + 1).from + p.character;
      view.dispatch({
        selection: {
          anchor: at(target.range.start),
          head: at(target.range.end),
        },
        scrollIntoView: true,
      });
    });
    return true;
  }
  return [
    keymap.of([{ key: "F12", run: definition }]),
    autocompletion({
      override: [complete],
      activateOnTypingDelay: 90,
      defaultKeymap: false,
    }),
    Prec.highest(
      keymap.of([...completionKeymap, { key: "Tab", run: acceptCompletion }]),
    ),
    hover,
  ];
}
