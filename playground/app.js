import { transfer } from "./transfer";
import * as store from "./files";
import { library } from "./library";
import { space } from "./space";
import { simulation } from "./simulation";
import "./projects.css";
import { leaf } from "./names.js";
import { setupImport } from "./import";
import { draftHint, mountVisual } from "./visual.jsx";
import { assistant } from "./assist";
import { splitter } from "./split";
import { toCanvas } from "html-to-image";
import welcome from "./Welcome.dc";
import rewards from "./Rewards.dc";
import { remember, recall, files, saveFile, requestPersistence } from "./files";
import { mountActions, mountFiles } from "./ui.jsx";
import "./style.css";
import {
  createElement,
  Blocks,
  CodeXml,
  Undo2,
  Redo2,
  Monitor,
  Smartphone,
  CircleCheck,
  TriangleAlert,
} from "lucide";
import { editor } from "./editor";
import { createPreview } from "./preview";
import { guide } from "../docs/guide";
import level from "./LevelUp.dc";
const icons = {
  Blocks,
  CodeXml,
  Undo2,
  Redo2,
  Monitor,
  Smartphone,
  CircleCheck,
  TriangleAlert,
};
const icon = (name) =>
  createElement(icons[name], { width: 17, height: 17, "aria-hidden": true });
const $ = (id) => document.getElementById(id);
let ru = navigator.language.startsWith("ru");
if (typeof recall("ru") === "boolean") ru = recall("ru");
const t = (s) => s.split("|")[Number(ru)] || s.split("|")[0];
const samples = [
  { name: "LevelUp", source: level.trim() },
  { name: "Welcome", source: welcome.trim() },
  SHARED.find((s) => s.name === "Feedback"),
  { name: "Rewards", source: rewards.trim() },
];
splitter($("workspace"), $("split"));
let active, answer, timer, timeout, worker, module, toastTimer;
let dirty = false,
  selected = "";
const script = URL.createObjectURL(
  new Blob([WORKER], { type: "text/javascript" }),
);
const preview = createPreview($("preview"));
function project() {
  return {
    entry: active + ".dc",
    files: Object.fromEntries(
      [...files].map(([name, file]) => [name + ".dc", file.source]),
    ),
  };
}
const ask = assistant(script, () => module, project);
ask.open = (path) => load(path.slice(0, -3));
const openImport = setupImport(
  ask,
  () => [...files.keys(), ...samples.map((s) => s.name)],
  (text, name, caption) => {
    save();
    if (dirty) return false;
    if (files.has(name) || !saveFile(name, text, "Imported", true, caption))
      return false;
    load(name);
    mode(true);
    return true;
  },
  download,
  t,
  () => {
    save();
    return !dirty;
  },
  () => {
    fileUI(t, active);
    updateCatalog();
    if (!$("space").hidden) board.show();
  },
);
const fileUI = mountFiles(
  $("start"),
  $("files"),
  samples,
  (name) => {
    load(name);
    location.hash = "play";
  },
  openImport,
);
const source = editor("source", schedule, $("cursor"), ask);
const visual = mountVisual(
  $("visual"),
  source,
  (text) => module && ask(text, "outline"),
  t,
  (from, to) => {
    mode(false);
    if (from != null) source.reveal(from, to);
  },
  (name) => {
    if (selected === name) return;
    selected = name;
    component = null;
    dirty = true;
    render();
  },
);
function updateHistory() {
  $("undo").disabled = !source.canUndo;
  $("redo").disabled = !source.canRedo;
}
function historyStep(back) {
  if (source.history(back)) visual();
}
$("undo").onclick = () => historyStep(true);
$("redo").onclick = () => historyStep(false);
$("editor").addEventListener("keydown", (e) => {
  // Native input undo keeps the field selection and calls the usual change handler.
  if (
    $("visual").hidden ||
    e.target.matches("input,textarea") ||
    !(e.ctrlKey || e.metaKey) ||
    e.altKey ||
    e.defaultPrevented
  )
    return;
  const key = e.key.toLowerCase();
  if (key === "z" || key === "y") {
    e.preventDefault();
    historyStep(key === "z" && !e.shiftKey);
  }
});
function mode(design) {
  $("design").setAttribute("aria-pressed", design);
  $("code").setAttribute("aria-pressed", !design);
  $("source").hidden = $("cursor").hidden = design;
  $("visual").hidden = $("history").hidden = !design;
  if (design) updateHistory();
  visual();
  if (answer?.error) display(answer);
  if (!design) source.focus();
}
for (const id of ["design", "code"]) {
  $(id).onclick = () => {
    const design = id === "design";
    remember("visual", design);
    if (design === !$("visual").hidden) return;
    mode(design);
  };
}
document
  .querySelectorAll("[data-i]")
  .forEach((n) => n.replaceWith(icon(n.dataset.i)));
function tip(b) {
  b.title = t(b.dataset.tip);
  b.setAttribute("aria-label", b.title);
}
let catalog = [];
function updateCatalog() {
  const local = files.get(active)?.imported;
  source.catalog(local ? [] : catalog);
  visual.catalog(catalog);
  preview.catalog(catalog, local);
}
const actions = mountActions(
  $("actions"),
  $("export"),
  $("themes"),
  $("emoji"),
  source,
  () =>
    JSON.stringify([
      active,
      selected,
      store.current?.id,
      files.get(active)?.id,
    ]),
  () => {
    ru = !ru;
    remember("ru", ru);
    locale();
  },

  notice,
  exportFile,
  (key) => {
    if (
      key &&
      (key !==
        JSON.stringify([
          active,
          selected,
          store.current?.id,
          files.get(active)?.id,
        ]) ||
        answer?.name !== selected)
    )
      return null;
    if (!answer?.output) return null;
    const p = JSON.parse(answer.output);
    return p.flags === 32768 ? p : null;
  },
  (rows) => {
    catalog = rows;
    updateCatalog();
    if (answer?.output || answer?.partial)
      preview.render(JSON.parse(answer.output ?? answer.partial), t);
  },
);
const key = () => files.get(active)?.id + ":" + selected;
let component,
  renderVersion = 0;
function navigate(c) {
  if (active !== c.file.name) load(c.file.name);
  selected = c.name;
  component = c.kind === "component" ? c : null;
  dirty = true;
  save();
  render();
  if (!$("space").hidden) board.focus(c.key);
}
const sim = simulation({
  ask,
  t,
  notice,
  navigate,
  refresh: () => {
    render();
    if (!$("space").hidden) board.show();
  },
});
sim.bind($("preview"), key);
$("params").onclick = () => sim.params(key());
const board = space(
  $("space"),
  sim,
  t,
  (c) => {
    navigate(c);
    location.hash = "play";
  },
  () => catalog,
);
function home() {
  save();
  if (dirty) return;
  active = undefined;
  component = null;
  cancelRender();
  sim.reset();
  preview.error("");
  history.replaceState(null, "", location.pathname + location.search);
  locale();
}
function positionOf(p) {
  return recall("position:" + p.owner + ":" + p.id) ?? p.document.current;
}
function switchTo(p, skip = false) {
  if (!skip) {
    save();
    if (dirty) return;
  }
  active = undefined;
  component = null;
  dirty = false;
  cancelRender();
  sim.reset();
  preview.error("");
  source.text = "";
  $("target").replaceChildren();
  openImport.cancel();
  $("import-dialog").querySelector("textarea").value = "";
  $("import-dialog").querySelector("pre").textContent = "";
  store.select(p);
  history.replaceState(null, "", location.pathname + location.search + "#play");
  locale();
  const last = positionOf(p);
  if (files.has(last?.name)) load(last.name, last);
  else if (files.size) load(files.keys().next().value);
}
function updateProjects(reload) {
  if (reload) {
    const p = store.current;
    const resume = store
      .list()
      .find(
        (x) =>
          store.owner &&
          x.owner === store.owner &&
          x.document &&
          x.id === recall(store.owner),
      );
    if (reload === "login" && dirty && !p.owner) return updateProjects(false);
    if (reload === "login" && resume && !location.hash.startsWith("#docs"))
      return switchTo(resume, true);
    if (!p.document || (p.owner && p.owner !== store.owner)) {
      switchTo(
        store.list().find((x) => x.document && x.owner === store.owner) ||
          store.list().find((x) => x.document) ||
          store.make(t("My project|Мой проект")),
        true,
      );
    } else if (active || p.owner) switchTo(p, true);
  }
  library(t, switchTo, home, download, sim);
}
function locale() {
  updateProjects(false);
  $("params").title = t("Preview data|Данные превью");
  $("previous").title = t("Back|Назад");
  visual();
  fileUI(t, active);
  actions(t, !!answer?.output);
  $("split").setAttribute("aria-label", t("Resize panels|Размер панелей"));
  $("toast").hidden = true;
  document.documentElement.lang = ru ? "ru" : "en";

  $("target").setAttribute(
    "aria-label",
    t("Preview component|Компонент превью"),
  );
  document
    .querySelectorAll("[data-t]")
    .forEach((n) => (n.textContent = t(n.dataset.t)));
  document.querySelectorAll("[data-tip]").forEach(tip);
  route();
  if (!$("space").hidden && module) board.show();
  if (answer) display(answer);
}
function route() {
  const docs = location.hash.split("/")[0] === "#docs";
  if (docs)
    guide(
      $("docs"),
      t,
      SHARED,
      (name) => {
        load(name);
        location.hash = "play";
      },
      ask,
      notice,
    );
  const canvas = location.hash === "#space";
  if (canvas && $("space").hidden && module) board.show();
  if (!canvas) board.clear();
  $("space").hidden = !canvas;
  $("board").classList.toggle("active", canvas);
  $("home").hidden = docs || canvas || !!active;
  $("workspace").hidden = docs || canvas || !active;
  $("docs").hidden = !docs;

  $("guide").classList.toggle("active", docs);
  $("play").classList.toggle("active", !docs && !canvas);
  document.title =
    "DC Lang · " + $(docs ? "guide" : canvas ? "board" : "play").textContent;
  window.scrollTo(0, 0);
}
window.onhashchange = () => {
  save();
  route();
  if (!active) updateProjects(false);
};
$("brand").onclick = (event) => {
  event.preventDefault();
  home();
};
function notice(s) {
  clearTimeout(toastTimer);
  $("toast").textContent = t(s);
  $("toast").hidden = false;
  toastTimer = setTimeout(() => ($("toast").hidden = true), 2000);
}
document.addEventListener(
  "keydown",
  (e) => {
    if (
      e.key === "Enter" &&
      (e.ctrlKey || e.metaKey) &&
      !$("workspace").hidden
    ) {
      e.preventDefault();
      e.stopPropagation();
      render();
    }
  },
  true,
);
function save() {
  if (!active) return;
  const doc = store.current.document;
  if (!doc) return;
  const position = { name: active, ...source.position };
  if (JSON.stringify(positionOf(store.current)) !== JSON.stringify(position))
    remember(
      "position:" + store.current.owner + ":" + store.current.id,
      position,
    );
  if (!dirty) return;
  dirty = !saveFile(active, source.text, selected);
  if (dirty && $("save-error").hidden)
    notice(
      "Storage unavailable. Download your file.|Не удалось сохранить файл. Скачайте его.",
    );
  $("save-error").hidden = !dirty;
}
$("save-error").onclick = () => {
  save();
  transfer(store.current, t, download, sim, true);
};
setInterval(save, 10000);
window.addEventListener("pagehide", save);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) save();
});
function load(name, position) {
  requestPersistence();
  save();
  if (dirty || active === name) return;
  active = name;
  component = null;
  const sample = samples.find((s) => s.name === name);
  const draft = files.get(name);
  selected = draft?.target ?? sample?.name ?? "Main";
  $("target").replaceChildren(new Option(selected));
  $("target").disabled = true;

  fileUI(t, active);
  route();
  source.text =
    draft?.source ??
    sample?.source ??
    ($("visual").hidden
      ? 'message Main() {\n    text("Hello!")\n}'
      : "message Main() {\n}");
  updateCatalog();
  source.restore(position);
  $("visual").scrollTop = 0;
  updateHistory();
  visual();
  dirty = !draft;
  save();
  render();
}

$("target").onchange = () => {
  selected = $("target").value;
  component = null;
  dirty = true;
  render();
};
for (const id of ["desktop", "mobile"])
  $(id).onclick = () => {
    $("preview").classList.toggle("narrow", id === "mobile");
    if (answer?.output || answer?.partial)
      preview.render(JSON.parse(answer.output ?? answer.partial), t);
    for (const b of ["desktop", "mobile"])
      $(b).setAttribute("aria-pressed", id === b);
  };
$("desktop").click();
// PNG export needs readable pixels. Use the image policy for external hosts,
// leaving connect-src limited to the application's API endpoints.
async function exportImage({ kind, url }) {
  if (kind !== "image" || !url.startsWith("https://")) return;
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.referrerPolicy = "no-referrer";
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  const scale = Math.min(
    1,
    1200 / Math.max(img.naturalWidth, img.naturalHeight),
  );
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(Error("PNG")))),
  );
}
async function capture(node) {
  const image = await toCanvas(node, {
    pixelRatio: 2,
    resources: { resolve: exportImage },
    includeQueryParams: true,
    style: { margin: "0" },
    // SVG foreignObject can drop @font-face size-adjust. Apply it in pixels
    // while preserving the original computed line heights and box dimensions.
    onCloneNode(original, copy) {
      if (!(original instanceof HTMLElement)) return;
      const style = getComputedStyle(original);
      if (!style.fontFamily.includes("DCFallback")) return;
      const scale =
        style.fontStyle === "italic"
          ? 0.97
          : Number(style.fontWeight) >= 500
            ? 0.88
            : 0.9;
      copy.style.fontSize = parseFloat(style.fontSize) * scale + "px";
    },
    fontEmbedCSS: Array.from(document.styleSheets[0].cssRules)
      .filter(
        (rule) =>
          rule.type === CSSRule.FONT_FACE_RULE &&
          rule.cssText.includes("DCFallback"),
      )
      .map((rule) => rule.cssText.replace(/size-adjust:[^;]+;/g, ""))
      .join("\n"),
  });
  const canvas = document.createElement("canvas");
  canvas.width = image.width + 80;
  canvas.height = image.height + 80;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = getComputedStyle($("preview")).backgroundColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 40, 40);
  const png = await new Promise((resolve) => canvas.toBlob(resolve));
  if (!png) throw Error("PNG");
  return png;
}
function download(blob, filename) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

async function exportFile(format, action) {
  if (format !== "dc" && !answer?.output) return;
  const filename =
    format === "dc" ? leaf(active) + ".dc" : answer.name + "." + format;
  const content = format === "dc" ? source.text : answer?.output;
  try {
    if (action === "download") {
      const blob =
        format === "png"
          ? await capture(preview.captureTarget())
          : new Blob([content], {
              type:
                format === "dc"
                  ? "text/plain;charset=utf-8"
                  : "application/json",
            });
      download(blob, filename);
      return;
    }
    if (format === "png") {
      if (!window.ClipboardItem || !navigator.clipboard?.write)
        throw Error("Clipboard unavailable");
      await navigator.clipboard.write([
        new ClipboardItem({
          "image/png": capture(preview.captureTarget()),
        }),
      ]);
    } else await navigator.clipboard.writeText(content);
    notice("Copied ." + format + "|Скопировано ." + format);
  } catch {
    if (
      format === "png" &&
      preview.captureTarget()?.querySelector("img[src^='https:']")
    )
      return notice(
        "Could not export PNG. Check whether the image host allows cross-origin access.|Не удалось сохранить PNG. Проверьте, разрешает ли сервер изображения доступ через CORS.",
      );
    notice(
      action === "download"
        ? "Download failed. Try again.|Не удалось скачать файл. Попробуйте ещё раз."
        : "Copy failed. Try downloading the file.|Не удалось скопировать. Попробуйте скачать файл.",
    );
  }
}
function cancelRender() {
  renderVersion++;
  clearTimeout(timer);
  clearTimeout(timeout);
  worker?.terminate();
  worker = null;
  answer = null;
  actions(t, false);
  $("check").textContent = module ? "…" : t("Loading…|Загрузка…");
  $("check").classList.remove("bad");
  $("check").onclick = null;
  $("check").title = "";
}
function schedule() {
  if (!$("visual").hidden) updateHistory();
  dirty = true;
  save();
  cancelRender();
  timer = setTimeout(render, 180);
}
function render() {
  cancelRender();
  if (!module || !active) return;
  save();
  const version = renderVersion;
  const file = files.get(active);
  if (component || store.current.document.reusable?.includes(key())) {
    sim.scan(file).then(async (cards) => {
      if (version !== renderVersion) return;
      component = cards.find((c) => c.key === key() && c.kind === "component");
      if (!component) {
        selected = "";
        render();
        return;
      }
      const r = await sim.draw(component);
      if (version !== renderVersion) return;
      display({
        ...r,
        name: selected,
        names: cards.map((c) => c.name),
        partial: r.output,
        output: null,
      });
    });
    return;
  }
  const request = {
    input: store.current.document.settings[key()]?.input,
    ...project(),
    source: source.text,
    name: selected,
  };
  const current = (worker = new Worker(script));
  const finish = (r) => {
    if (worker !== current) return;
    clearTimeout(timeout);
    worker.terminate();
    worker = null;
    display(r);
  };
  worker.onmessage = (e) => finish(e.data);
  worker.onerror = (e) => finish({ error: e.message || "Worker error" });
  timeout = setTimeout(
    () => finish({ error: t("Render timed out|Превышено время рендера") }),
    4000,
  );
  worker.postMessage({ module, request });
}
function display(r) {
  answer = r;
  visual.report(r.issues);
  if (r.names) {
    $("target").replaceChildren(...r.names.map((n) => new Option(n)));
    $("target").value = r.name;
    selected = r.name;
  } else
    $("target").replaceChildren(
      new Option(t("Discord preview|Превью Discord")),
    );
  $("target").disabled = !r.names?.length;
  const code = r.diagnostic;
  const focusSource = source.mark(r.error ? r : null, r.tokens);
  const check = $("check");
  check.classList.toggle("bad", !!r.error);
  check.onclick = r.error
    ? () => {
        mode(false);
        focusSource();
      }
    : null;
  const diagnostic = code
    ? code.code +
      " · " +
      (code.start.line + 1) +
      ":" +
      (code.start.column + 1) +
      " " +
      r.error
    : r.error;
  const msg = (!$("visual").hidden && draftHint(r.error, t)) || diagnostic;
  check.replaceChildren(
    icon(r.error ? "TriangleAlert" : "CircleCheck"),
    msg || t("No issues|Ошибок нет"),
  );
  check.title = msg || "";
  actions(t, !!r.output);
  if (r.output || r.partial)
    preview.render(JSON.parse(r.output ?? r.partial), t);
  else if (!$("visual").hidden && r.previewError)
    preview.error(
      draftHint(r.previewError, t) || r.previewError,
      check.onclick,
    );
  else if (r.names?.length === 0)
    preview.error(
      t(
        "Add a message or modal to preview.|Добавьте message или modal для превью.",
      ),
    );
  else preview.error(msg, check.onclick);
}
store.init(t, samples, updateProjects);
locale();
if (recall("visual") === true) mode(true);
const last = positionOf(store.current);
if (files.has(last?.name)) load(last.name, last);

fetch("core.wasm")
  .then((r) => r.arrayBuffer())
  .then((buf) => WebAssembly.compile(buf))
  .then((m) => {
    module = m;
    if (!$("space").hidden) board.show();
    visual();
    if (!$("docs").hidden) route();
    if (active) render();
  })
  .catch((e) => {
    module = null;
    visual();
    display({ error: "WASM: " + e.message });
  });
