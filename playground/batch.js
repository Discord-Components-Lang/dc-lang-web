import { gridPosition } from "./cards";
import * as store from "./files";
import { fileKey, validPath, suggest } from "./names.js";
import { jsonbBytes, limit } from "./size.js";

const MiB = 1024 ** 2;
const size = (n) => (n / MiB).toFixed(3);
const pathOf = (file) => file.webkitRelativePath || file.name;

// Chromium returns directory entries in chunks, sometimes only 100 at once.
async function walk(entry, prefix, rows, signal) {
  if (signal.aborted) return;
  const path = prefix + entry.name;
  if (entry.isFile) {
    if (/\.json$/i.test(path))
      rows.push({
        path,
        file: await new Promise((ok, fail) => entry.file(ok, fail)),
      });
    return;
  }
  const reader = entry.createReader();
  while (!signal.aborted) {
    const chunk = await new Promise((ok, fail) => reader.readEntries(ok, fail));
    if (!chunk.length) break;
    for (const child of chunk) await walk(child, path + "/", rows, signal);
  }
}

function destination(path, taken) {
  const parts = path.split("/");
  const last = parts.pop().replace(/\.json$/i, "");
  const base = [...parts, last]
    .map((part) =>
      validPath(part)
        ? part.normalize()
        : suggest(part + ".json", "", new Set()),
    )
    .join("/");
  let name = base;
  for (let i = 2; taken.has(fileKey(name)); i++) name = base + " (" + i + ")";
  taken.add(fileKey(name));
  return { name, collision: name !== base };
}

export function setupBatch({
  dialog,
  ask,
  taken,
  t,
  save,
  refresh,
  formatWarnings,
  reset,
}) {
  const find = (selector) => dialog.querySelector(selector);
  const panel = find(".batch"),
    report = find(".report"),
    progress = find("progress"),
    summary = find(".summary"),
    apply = find(".apply"),
    retry = find(".retry"),
    resume = document.getElementById("resume-batch"),
    error = find("[role=alert]");
  const folder = document.createElement("input");
  folder.type = "file";
  find(".folder").hidden = !("webkitdirectory" in folder);
  folder.webkitdirectory = true;
  find(".folder").onclick = () => {
    folder.value = "";
    folder.click();
  };
  folder.onchange = () =>
    start([...folder.files].filter((f) => /\.json$/i.test(f.name)));
  dialog.ondragover = (e) => e.preventDefault();
  dialog.ondrop = (e) => {
    e.preventDefault();
    const entries = [...e.dataTransfer.items].map((i) =>
      i.webkitGetAsEntry?.(),
    );
    start(
      [...e.dataTransfer.files],
      entries.some((x) => x?.isDirectory) ? entries : null,
    );
  };
  let job;
  function cancel() {
    job?.controller.abort();
    job = null;
    panel.hidden = resume.hidden = true;
    report.replaceChildren();
    find("textarea").parentElement.hidden = false;
  }
  function open() {
    resume.hidden = true;
    if (job?.ready) review(job);
    dialog.showModal();
  }
  resume.onclick = open;
  find(".background").onclick = () => {
    resume.hidden = false;
    dialog.close();
  };
  function status(text) {
    summary.textContent = text;
    resume.textContent =
      t("JSON import|Импорт JSON") + " · " + text.split("\n")[0];
  }
  async function start(files, entries) {
    cancel();
    reset();
    find("textarea").parentElement.hidden = true;
    find("input[type=file]").value = "";
    panel.hidden = false;
    apply.hidden = retry.hidden = true;
    progress.removeAttribute("value");
    status(t("Reading…|Чтение…"));
    const j = (job = {
      controller: new AbortController(),
      project: store.current,
      account: store.owner,
      rows: [],
    });
    if (entries) {
      try {
        for (const entry of entries)
          await walk(entry, "", j.rows, j.controller.signal);
      } catch {
        if (job === j)
          status(
            t(
              "Cannot read folder. Select JSON files instead.|Не удалось прочитать папку. Выберите файлы JSON.",
            ),
          );
        return;
      }
    } else j.rows = files.map((file) => ({ file, path: pathOf(file) }));
    if (job !== j) return;
    if (!j.rows.length)
      return status(t("Select JSON files|Выберите файлы JSON"));
    j.bytes = j.rows.reduce((sum, r) => sum + r.file.size, 0);
    if (j.bytes > 16 * MiB)
      return status(
        size(j.bytes) +
          t(" MiB · exceeds 16 MiB total| МиБ · превышен общий лимит 16 МиБ"),
      );
    await run(j, j.rows);
  }
  async function run(j, queue) {
    j.ready = false;
    report.replaceChildren();
    retry.hidden = apply.hidden = false;
    retry.disabled = apply.disabled = true;
    apply.textContent = t("Import|Импортировать");
    error.textContent = "";
    progress.max = queue.length;
    progress.value = 0;
    let index = 0;
    function tick() {
      status(
        t("Checking|Проверка") + " " + progress.value + "/" + queue.length,
      );
    }
    tick();
    async function next() {
      while (j === job && index < queue.length) {
        const r = queue[index++];
        let result;
        if (r.file.size > MiB)
          result = { error: t("JSON exceeds 1 MiB|JSON превышает 1 МиБ") };
        else {
          try {
            result = await ask("", "import", undefined, j.controller.signal, {
              normalize: true,
              file: r.file,
            });
          } catch (e) {
            result = { error: e.message };
          }
        }
        if (job !== j) return;
        r.source = result?.source;
        r.hash = result?.hash;
        r.problem = r.source
          ? ""
          : result?.error || t("Conversion failed|Ошибка преобразования");
        r.warnings = formatWarnings(result?.warnings);
        r.selected = !!r.source;
        progress.value++;
        tick();
      }
    }
    await Promise.all([next(), next(), next()]);
    if (j !== job) return;
    j.ready = true;
    review(j);
  }
  retry.onclick = () =>
    run(
      job,
      job.rows.filter((r) => r.problem),
    );
  function review(j) {
    const names = taken();
    report.replaceChildren();
    for (const r of j.rows) {
      const row = document.createElement("label");
      if (r.source) {
        Object.assign(r, destination(r.path, names));
        r.id ??= crypto.randomUUID();
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = r.selected;
        check.onchange = () => {
          r.selected = check.checked;
          measure(j);
        };
        row.append(check);
      } else row.className = "problem";
      row.append(
        r.path +
          " · " +
          r.file.size +
          t(" B| Б") +
          (r.problem
            ? " — " + r.problem
            : " → " +
              r.name +
              ".dc" +
              (r.collision ? t(" (name taken)| (имя занято)") : "") +
              (r.warnings ? "\n" + r.warnings : "")),
      );
      report.append(row);
    }
    j.expected = j.project.mutation;
    retry.disabled = !j.rows.some((r) => r.problem);
    measure(j);
  }
  function measure(j) {
    const chosen = j.rows.filter((r) => r.selected);
    const doc = j.project.document;
    const time = Date.now();
    // Include the imported cards in the same revision, so opening the canvas
    // doesn't need a second save just to build their layout and index.
    j.doc = {
      ...doc,
      files: { ...doc.files },
      layout: { ...doc.layout },
      names: [...(doc.names || [])],
      fingerprints: { ...doc.fingerprints },
    };
    const count = j.doc.names.length + chosen.length;
    chosen.forEach(({ id, name, source, hash }, i) => {
      const key = id + ":Imported";
      j.doc.layout[key] = gridPosition(j.doc.layout, j.doc.names.length, count);
      j.doc.names.push(key);
      j.doc.fingerprints[key] = hash;
      j.doc.files[id] = {
        name,
        source,
        target: "Imported",
        imported: true,
        time: time - i,
      };
    });
    const filename = (key) => j.doc.files[key.split(":")[0]]?.name || "";
    j.doc.names.sort(
      (a, b) => filename(a).localeCompare(filename(b)) || a.localeCompare(b),
    );
    const bytes = jsonbBytes({
      ...j.doc,
      revisionInfo: {
        editedAt: time,
        operation: "file",
        mutation: j.project.id,
      },
    });
    let local;
    try {
      let used = 0;
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        used += key.length + localStorage.getItem(key).length;
      }
      local = size(Math.max(0, 5 * MiB - used * 2));
    } catch {
      local = "?";
    }
    status(
      t("Selected|Выбрано") +
        " " +
        chosen.length +
        "/" +
        j.rows.length +
        t(" · Errors| · Ошибок") +
        " " +
        j.rows.filter((r) => r.problem).length +
        "\n" +
        t("Input|Вход") +
        " " +
        size(j.bytes) +
        t(" MiB · Project| МиБ · Проект") +
        " " +
        size(bytes) +
        t(" MiB · Cloud free| МиБ · Свободно в облаке") +
        " " +
        size(Math.max(0, limit - bytes)) +
        t(" MiB · Local estimate| МиБ · Локально примерно") +
        " " +
        local +
        t(" MiB| МиБ"),
    );
    apply.textContent = t("Import|Импортировать") + " (" + chosen.length + ")";
    apply.disabled = !chosen.length || bytes > limit;
    error.textContent =
      bytes > limit
        ? t(
            "Project exceeds 4 MiB. Select fewer files.|Проект больше 4 МиБ. Выберите меньше файлов.",
          )
        : "";
  }
  apply.onclick = async () => {
    const j = job;
    if (!save()) {
      error.textContent = t("Save failed|Ошибка сохранения");
      return;
    }
    if (j.project.mutation !== j.expected) {
      review(j);
      error.textContent = t(
        "Project changed. Review again.|Проект изменён. Проверьте ещё раз.",
      );
      return;
    }
    apply.disabled = retry.disabled = true;
    report.inert = true;
    let saved;
    try {
      saved = await store.commitImport(
        j.account,
        j.project,
        j.expected,
        j.doc,
        { signal: j.controller.signal, operation: "file" },
      );
    } catch {
      saved = "storage";
    } finally {
      report.inert = false;
    }
    if (job !== j) return;
    if (typeof saved === "string") {
      review(j);
      error.textContent =
        saved === "storage"
          ? t(
              "Cannot save. Check local storage.|Ошибка записи. Проверьте место в браузере.",
            )
          : t(
              "Project or session changed. Review again.|Проект или сессия изменились. Проверьте ещё раз.",
            );
      return;
    }
    store.select(saved);
    refresh();
    cancel();
    dialog.close();
  };
  return { start, cancel, open, background: () => !resume.hidden };
}
