import { BACK } from "./back.js";
import { current, files, changed } from "./files";
import { eventFor, matches, declarations, wrapper } from "./cards";
import { createPreview } from "./preview";
export function simulation({ ask, t, notice, navigate, refresh }) {
  const dialog = document.querySelector("#simulation"),
    overlay = createPreview(dialog.firstElementChild);
  let history = [],
    generation = 0,
    modal;
  const back = document.querySelector("#previous");
  function reset() {
    generation++;
    history = [];
    back.hidden = true;
    dialog.close();
    overlay.error("");
  }
  async function scan(file) {
    const ranges = await ask(file.source, "ranges");
    return declarations(file, Array.isArray(ranges) ? ranges : []);
  }
  async function draw(c, doc = current.document, sources) {
    const settings = doc.settings[c.key] || {};
    const request = {
      ...(sources ? { files: sources } : {}),
      name: c.name,
      input: settings.input,
      entry: c.file.name + ".dc",
    };
    if (c.kind !== "component")
      return (await ask(c.file.source, undefined, null, null, request)) || {};
    let result;
    for (const context of settings.context
      ? [settings.context]
      : ["message", "action_row", "container", "modal", "label"]) {
      result = await ask(wrapper(c, context), undefined, null, null, {
        ...request,
        name: "WebPreview",
      });
      if (result?.output && result.name === "WebPreview") return result;
    }
    return result || {};
  }
  function params(key) {
    const settings = (current.document.settings[key] ??= {});
    const input = prompt(
      t(
        "Preview data · JSON object, empty for defaults|Данные превью · объект JSON, пусто для сброса",
      ),
      settings.input || "",
    );
    if (input === null) return;
    settings.input = input.trim() || undefined;
    changed(undefined, "settings");
    refresh();
  }
  function run(event) {
    const edge = current.document.links.find((e) => matches(e, event));
    if (!edge) return false;
    if (edge.to === BACK) {
      notice("Back link requires an update|Для возврата обновите страницу");
      return true;
    }
    jump(edge.to, dialog.open ? modal : event.from);
    return true;
  }
  async function jump(key, from) {
    const gen = ++generation;
    const file = [...files.values()].find((f) => key.startsWith(f.id + ":"));
    const c = file && (await scan(file)).find((c) => c.key === key);
    if (gen !== generation) return;
    if (!c) return notice("Broken link|Связь разорвана");
    const result = await draw(c);
    if (gen !== generation) return;
    if (!result.output)
      return notice(result.error || "Preview unavailable|Превью недоступно");
    const payload = JSON.parse(result.output);
    if (c.kind === "modal" && from) {
      modal = from;
      dialog.dataset.discordTheme =
        document.querySelector("#discord").dataset.discordTheme;
      overlay.render(payload, t);
      dialog.oncancel = () => generation++;
      dialog.showModal();
      modalKey = key;
      return;
    }
    dialog.close();
    if (from) history.push(from);
    back.hidden = !history.length;
    navigate(c);
  }
  let modalKey;
  back.onclick = () => history.length && jump(history.pop());
  function bind(host, key, link) {
    const root = host.shadowRoot;
    root.addEventListener("dc-select", (e) => {
      if (link?.() || e.target.disabled) return;
      const { select, options, choose } = e.detail;
      if (
        [...root.querySelectorAll("[data-select]")].filter(
          (n) => n.dataset.select === select.custom_id,
        ).length !== 1
      )
        return notice("Ambiguous custom_id|Неоднозначный custom_id");
      const targets = new Map();
      for (const option of options) {
        if (select.options.filter((o) => o.value === option.value).length !== 1)
          return notice("Ambiguous value|Неоднозначное значение");
        const event = {
          from: key(),
          event: "select",
          custom_id: select.custom_id,
          value: option.value,
        };
        const edge = current.document.links.find((x) => matches(x, event));
        if (edge && !targets.has(edge.to))
          targets.set(edge.to, { option, to: edge.to, go: () => run(event) });
      }
      if (targets.size === 1) targets.values().next().value.go();
      else if (targets.size > 1)
        choose(
          [...targets.values()].map(({ option, to, go }) => ({
            option,
            go,
            target:
              (current.document.files[to.split(":")[0]]?.name ?? "?") +
              ".dc · " +
              to.split(":")[1],
          })),
        );
    });
    root.addEventListener("dc-submit", (e) => {
      if (run(eventFor(key()))) e.preventDefault();
    });
    root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-action]");
      if (!b || b.disabled || link?.()) return;
      if (
        [...root.querySelectorAll("[data-action]")].filter(
          (n) => n.dataset.action === b.dataset.action,
        ).length > 1
      )
        return notice("Ambiguous custom_id|Неоднозначный custom_id");
      run(eventFor(key(), b.dataset.action));
    });
  }
  bind(dialog.firstElementChild, () => modalKey);
  dialog.firstElementChild.shadowRoot.addEventListener("dc-cancel", (e) => {
    e.preventDefault();
    generation++;
    dialog.close();
  });
  return { bind, scan, draw, reset, params, back };
}
