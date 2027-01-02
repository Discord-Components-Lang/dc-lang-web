import { suffix } from "./outcomes.js";
import { BACK, backLabel } from "./back.js";
import { pack } from "./exchange";
import { tooLarge } from "./size";
import { compare, lines } from "./compare";
import { comparisonKey, resolve } from "./files";

function add(parent, tag, text) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  parent.append(el);
  return el;
}
const endpoint = (doc, key) => {
  const [id, name] = key.split(":");
  return (doc?.files[id]?.name || id) + ".dc · " + name;
};
function section(root, label, count) {
  const details = add(root, "details");
  add(details, "summary", label + " · " + count);
  return details;
}
function diff(root, a, b) {
  const pre = add(root, "pre");
  for (const { sign, text } of lines(a, b))
    add(
      pre,
      "span",
      sign + " " + text.replaceAll("\n", "\n" + sign + " ") + "\n",
    ).dataset.sign = sign;
}
export function review(p, t, download) {
  const dlg = add(document.body, "dialog");
  dlg.id = "comparison";
  dlg.dataset.owner = p.owner;
  dlg.setAttribute("aria-labelledby", "comparison-title");
  dlg.onclose = () => dlg.remove();
  function draw(message) {
    dlg.replaceChildren();
    const expected = comparisonKey(p),
      row = p.conflict;
    const local = structuredClone(p.document),
      cloud = row.document;
    const delta = compare(local, cloud);
    const unknown = t("Unknown|Неизвестно");
    const time = (value) =>
      value && Number.isFinite(new Date(value).valueOf())
        ? new Date(value).toLocaleString(t("en-GB|ru-RU"))
        : unknown;
    const sides = [
      t("Local|Локальная"),
      t(row.tab ? "Other tab|Другая вкладка" : "Cloud|Облачная"),
    ];
    add(dlg, "h2", t("Compare versions|Сравнение версий")).id =
      "comparison-title";
    const grid = add(dlg, "div");
    grid.className = "versions";
    for (const [i, doc] of [local, cloud].entries()) {
      const side = add(grid, "section"),
        record = i ? row : p;
      add(
        side,
        "strong",
        sides[i] + " · " + (doc?.name ?? t("Deleted|Удалён")),
      );
      add(
        side,
        "p",
        t("Files|Файлы") +
          " " +
          Object.keys(doc?.files || {}).length +
          "  ·  " +
          t("Links|Связи") +
          " " +
          (doc?.links.length || 0),
      );
      const info =
        doc?.revisionInfo?.mutation === record.mutation
          ? doc?.revisionInfo
          : undefined;
      const operation = doc
        ? new Map([
            ["link", "Link|Связь"],
            ["file", "File|Файл"],
            ["settings", "Card settings|Настройки карточек"],
            ["layout", "Layout|Раскладка"],
            ["project", "Project|Проект"],
            ["restore", "Restore|Восстановление"],
            ["rename", "Rename|Переименование"],
          ]).get(info?.operation)
        : "Deletion|Удаление";
      add(
        side,
        "small",
        (i ? t(row.tab ? "Tab|Вкладка" : "Server|Сервер") : t("Base|База")) +
          " v" +
          record.version +
          " · " +
          (operation ? t(operation) : unknown) +
          " · " +
          (record.mutation?.slice(0, 8) || unknown),
      );
      add(
        side,
        "small",
        t("Edited|Изменено") +
          " · " +
          time(info?.editedAt ?? (!i ? p.editedAt : null)),
      );
      if (i && !row.tab)
        add(
          side,
          "small",
          t("Accepted|Принято сервером") + " · " + time(row.accepted_at),
        );
      const downloadButton = add(
        side,
        "button",
        t("Download JSON|Скачать JSON"),
      );
      downloadButton.setAttribute(
        "aria-label",
        downloadButton.textContent + " · " + sides[i],
      );
      downloadButton.onclick = () =>
        download(
          new Blob(
            [JSON.stringify(doc ? pack({ id: p.id, document: doc }) : null)],
            { type: "application/json" },
          ),
          p.id +
            "-" +
            (i ? "cloud" : "local") +
            "-v" +
            record.version +
            ".json",
        );
    }
    const signed = (n) => (n > 0 ? "+" + n : String(n));
    add(
      dlg,
      "p",
      sides.join(" → ") +
        " · " +
        t("Files|Файлы") +
        " " +
        signed(
          Object.keys(cloud?.files || {}).length -
            Object.keys(local?.files || {}).length,
        ) +
        " · " +
        t("Links|Связи") +
        " " +
        signed((cloud?.links.length || 0) - (local?.links.length || 0)),
    );
    const list = add(dlg, "div");
    list.className = "differences";
    const files = section(
      list,
      t("File differences|Различия в файлах"),
      delta.files.length,
    );
    for (const { a, b } of delta.files) {
      const file = add(files, "details");
      const labels = [];
      if (!a) labels.push(t("Added|Добавлен"));
      else if (!b) labels.push(t("Removed|Удалён"));
      else {
        if (a.name !== b.name) labels.push(t("Renamed|Переименован"));
        if (a.source !== b.source) labels.push(t("Edited|Изменён"));
        if (a.target !== b.target || !!a.imported !== !!b.imported)
          labels.push(t("Properties|Свойства"));
      }
      add(
        file,
        "summary",
        [...new Set([a?.name, b?.name].filter(Boolean))].join(".dc → ") +
          ".dc · " +
          labels.join(", "),
      );
      file.ontoggle = () => {
        if (file.open && file.childElementCount === 1) {
          const props = (f) =>
            f
              ? JSON.stringify({ target: f.target, imported: !!f.imported })
              : "";
          if (a && b && props(a) !== props(b)) diff(file, props(a), props(b));
          diff(file, a?.source, b?.source);
        }
      };
    }
    const links = section(
      list,
      t("Link differences|Различия в связях"),
      delta.added.length + delta.removed.length,
    );
    for (const [doc, sign, edges] of [
      [local, "−", delta.removed],
      [cloud, "+", delta.added],
    ])
      for (const e of edges)
        add(
          links,
          "p",
          sign +
            " " +
            endpoint(doc, e.from) +
            " · " +
            (e.event === "select"
              ? e.custom_id + " · " + e.value
              : (e.button ?? e.event)) +
            suffix(e) +
            " → " +
            (e.to === BACK ? t(backLabel) : endpoint(doc, e.to)),
        ).dataset.sign = sign;
    if (delta.view)
      delta.layout.push({ key: "view", a: local?.view, b: cloud?.view });
    for (const [label, items] of [
      ["Card settings|Настройки карточек", delta.settings],
      ["Layout|Раскладка", delta.layout],
    ]) {
      const group = section(list, t(label), items.length);
      for (const { key, a, b } of items) {
        add(
          group,
          "p",
          key === "view"
            ? t("Viewport|Область просмотра")
            : endpoint(b ? cloud : local, key),
        );
        diff(group, JSON.stringify(a, null, 2), JSON.stringify(b, null, 2));
      }
    }
    const alert = add(dlg, "p", message);
    alert.setAttribute("role", "alert");
    const footer = add(dlg, "footer");
    const label = add(
      footer,
      "label",
      t("Original project|Исходный проект") + " ",
    );
    const choice = add(label, "select");
    for (const [i, name] of sides.entries())
      choice.add(new Option(name, String(i)));
    const keep = add(footer, "label");
    const check = add(keep, "input");
    check.type = "checkbox";
    check.checked = true;
    keep.append(t(" Keep both| Сохранить обе версии"));
    const note = add(footer, "p");
    const cancel = add(footer, "button", t("Cancel|Отмена"));
    cancel.onclick = () => dlg.close();
    const apply = add(footer, "button");
    apply.className = "apply";
    function describe() {
      const i = choice.selectedIndex,
        main = [local, cloud][i],
        other = [cloud, local][i];
      keep.hidden = !other;
      note.textContent =
        (main
          ? t("Original ID|Исходный ID") +
            " " +
            p.id.slice(0, 8) +
            " → " +
            sides[i] +
            " · " +
            main.name
          : t(
              "Original project will be deleted|Исходный проект будет удалён",
            )) +
        (other
          ? " · " +
            (check.checked
              ? t("Projects|Проекты") + " → " + other.name + " (2)"
              : t("Local recovery|Локальное восстановление") +
                " → " +
                other.name)
          : "");
      apply.textContent = i
        ? t(
            row.tab
              ? "Use other tab|Выбрать другую вкладку"
              : "Use cloud|Выбрать облачную",
          )
        : t("Use local|Выбрать локальную");
    }
    choice.onchange = check.onchange = describe;
    describe();
    apply.onclick = async () => {
      dlg.oncancel = (e) => e.preventDefault();
      apply.disabled =
        cancel.disabled =
        choice.disabled =
        check.disabled =
          true;
      const result = await resolve(
        p,
        choice.value === "0",
        check.checked,
        expected,
      );
      if (!dlg.open) return;
      dlg.oncancel = null;
      if (result === "ok") {
        dlg.close();
      } else if (result === "stale" && p.conflict) {
        draw(
          t(
            "Versions changed. Compare again.|Версии изменились. Сравните их заново.",
          ),
        );
        dlg.scrollTop = 0;
      } else {
        apply.disabled =
          cancel.disabled =
          choice.disabled =
          check.disabled =
            false;
        alert.textContent = t(
          result === "size"
            ? tooLarge
            : result === "storage"
              ? "Storage unavailable. Download both snapshots.|Хранилище недоступно. Скачайте оба снимка."
              : result === "peer"
                ? "Another tab changed the project. Download both snapshots and reopen.|Проект изменён в другой вкладке. Скачайте оба снимка и откройте проект заново."
                : "Unable to confirm the revision. Retry.|Не удалось подтвердить версию. Повторите попытку.",
        );
      }
    };
  }
  draw();
  dlg.showModal();
}
