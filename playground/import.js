export function setupImport(ask, create, download, t) {
  const dialog = document.getElementById("import-dialog");
  const raw = dialog.querySelector("textarea");
  const file = dialog.querySelector("input");
  const preview = dialog.querySelector("pre");
  const error = dialog.querySelector("[role=alert]");
  const actions = dialog.querySelector("footer");
  let version = 0,
    timer,
    controller;
  function reset() {
    version++;
    clearTimeout(timer);
    controller?.abort();
    actions.hidden = true;
    preview.textContent = error.textContent = "";
  }
  async function convert(id) {
    if (!raw.value.trim()) return;
    if (new Blob([raw.value]).size > 1048576) {
      error.textContent = t("JSON exceeds 1 MiB|JSON превышает 1 МиБ");
      return;
    }
    controller = new AbortController();
    const result = await ask(raw.value, "import", undefined, controller.signal);
    if (id !== version) return;
    if (!result?.source) {
      error.textContent =
        result?.error ||
        t("WASM unavailable. Retry.|WASM недоступен. Повторите попытку.");
      return;
    }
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
    raw.value = "";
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
    download(
      new Blob([preview.textContent], { type: "text/plain;charset=utf-8" }),
      "Imported.dc",
    );
  dialog.querySelector(".create").onclick = () => {
    if (create(preview.textContent)) dialog.close();
    else
      error.textContent = t(
        "Cannot save the current file.|Не удалось сохранить текущий файл.",
      );
  };
  dialog.onclose = () => {
    reset();
    raw.value = file.value = "";
  };
  return () => dialog.showModal();
}
