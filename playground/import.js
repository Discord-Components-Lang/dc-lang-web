import { declarations } from "./cards";
import { fileKey, validPath, leaf, stem, suggest, cardTitle } from "./names.js";

export function setupImport(ask, names, create, download, t) {
  const dialog = document.getElementById("import-dialog");
  const raw = dialog.querySelector("textarea");
  const file = dialog.querySelector("input[type=file]");
  const preview = dialog.querySelector("pre");
  const warnings = dialog.querySelector(".import-warnings");
  const error = dialog.querySelector("[role=alert]");
  const actions = dialog.querySelector("footer");
  const naming = dialog.querySelector(".naming");
  const path = naming.querySelector("[name=path]");
  const caption = naming.querySelector("[name=caption]");
  const taken = () => new Set(names().map(fileKey));
  function validate() {
    const name = stem(path.value);
    const title = caption.value.trim() || caption.placeholder;
    naming.querySelector("output").textContent =
      cardTitle(name, title) + " · Imported";
    preview.setAttribute("aria-label", name + ".dc");
    error.textContent = !validPath(name)
      ? t("Enter a valid relative path|Введите допустимый относительный путь")
      : taken().has(fileKey(name))
        ? t("This name is already in use|Это имя уже занято")
        : "";
    return !error.textContent && name;
  }
  path.oninput = caption.oninput = validate;
  let suggested = "";
  let version = 0,
    timer,
    controller;
  function reset() {
    version++;
    clearTimeout(timer);
    controller?.abort();
    naming.hidden = actions.hidden = true;
    warnings.textContent = preview.textContent = error.textContent = "";
  }
  async function convert(id) {
    if (!raw.value.trim()) return;
    if (new Blob([raw.value]).size > 1048576) {
      error.textContent = t("JSON exceeds 1 MiB|JSON превышает 1 МиБ");
      return;
    }
    controller = new AbortController();
    const result = await ask(
      raw.value,
      "import",
      undefined,
      controller.signal,
      { normalize: true },
    );
    if (id !== version) return;
    if (!result?.source) {
      error.textContent =
        result?.error ||
        t("WASM unavailable. Retry.|WASM недоступен. Повторите попытку.");
      return;
    }
    const ranges = await ask(
      result.source,
      "ranges",
      undefined,
      controller.signal,
    );
    if (id !== version) return;
    const card = declarations(
      { source: result.source },
      Array.isArray(ranges) ? ranges : [],
    )[0];
    const automatic = card?.automatic || "";
    const next = suggest(file.files[0]?.name || "", automatic, taken()) + ".dc";
    if (!path.value || path.value === suggested) path.value = next;
    suggested = next;
    caption.placeholder = automatic || "Imported";
    naming.hidden = false;
    validate();
    warnings.textContent = (result.warnings || [])
      .map(({ path, reason }) => {
        const message =
          reason === "Modal fields do not support disabled"
            ? t(
                "Modal fields do not support disabled|Поля формы не поддерживают disabled",
              )
            : reason;
        return t("Ignored|Пропущено") + " " + path + " — " + message;
      })
      .join("\n");
    preview.textContent = result.source;
    actions.hidden = false;
  }
  raw.oninput = () => {
    file.value = "";
    reset();
    timer = setTimeout(convert, 200, version);
  };
  file.onchange = async () => {
    const input = file.files[0];
    if (!input) return;
    reset();
    raw.value = path.value = caption.value = "";
    const id = version;
    try {
      if (input.size > 1048576)
        throw Error(t("JSON exceeds 1 MiB|JSON превышает 1 МиБ"));
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await input.arrayBuffer(),
      );
      if (id !== version) return;
      raw.value = text;
      convert(id);
    } catch (e) {
      if (id === version) error.textContent = e.message;
    }
  };
  dialog.querySelector(".cancel").onclick = () => dialog.close();
  dialog.querySelector(".download").onclick = () =>
    validate() &&
    download(
      new Blob([preview.textContent], { type: "text/plain;charset=utf-8" }),
      leaf(stem(path.value)) + ".dc",
    );
  dialog.querySelector(".create").onclick = () => {
    const name = validate();
    if (!name) return;
    if (create(preview.textContent, name, caption.value.trim())) dialog.close();
    else
      error.textContent = t(
        "Cannot save the current file.|Не удалось сохранить текущий файл.",
      );
  };
  dialog.onclose = () => {
    reset();
    raw.value = file.value = caption.value = path.value = "";
  };
  return () => dialog.showModal();
}
