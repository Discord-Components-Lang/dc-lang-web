import { transfer } from "./transfer";
import { review } from "./conflict";
import {
  list,
  current,
  owner,
  make,
  changed,
  status,
  progress,
  sync,
  recoveries,
  restore,
} from "./files";
export function library(t, open, home, download, sim) {
  const $ = (id) => document.getElementById(id);
  const select = $("projects"),
    root = $("library");
  function title(p) {
    return (
      (p.owner ? "☁ " : "") +
      (p.document?.name ??
        p.deletedName ??
        p.conflict?.document?.name ??
        p.id.slice(0, 8))
    );
  }
  function button(parent, label, click) {
    const node = document.createElement("button");
    node.textContent = t(label);
    node.onclick = click;
    parent.append(node);
    return node;
  }
  const dialog = $("comparison");
  if (dialog && dialog.dataset.owner && dialog.dataset.owner !== owner)
    dialog.close();
  const exchange = $("exchange");
  if (exchange && exchange.dataset.owner !== owner) exchange.close();
  const items = list();
  select.setAttribute("aria-label", t("Projects|Проекты"));
  select.replaceChildren(
    new Option(t("All projects|Все проекты"), ""),
    ...items.filter((p) => p.document).map((p) => new Option(title(p), p.id)),
  );
  select.value = current.id;
  select.onchange = () =>
    select.value ? open(items.find((p) => p.id === select.value)) : home();
  $("sync").hidden = !status;
  $("sync").textContent = t(status);
  const detail = (p) => {
    const operation = p.document
      ? {
          file: "File|Файл",
          link: "Link|Связь",
          layout: "Layout|Раскладка",
          settings: "Preview|Превью",
          rename: "Rename|Переименование",
          restore: "Restore|Восстановление",
        }[p.document.revisionInfo?.operation] || "Project|Проект"
      : "Deletion|Удаление";
    return [t(operation), "v" + p.version, t(progress(p))].join(" · ");
  };
  $("sync").title = items
    .filter((p) => p.owner || p.conflict)
    .map((p) => title(p) + " · " + detail(p))
    .join("\n");
  $("sync").onclick = () => (items.some((p) => p.conflict) ? home() : sync());
  root.replaceChildren();
  const bar = document.createElement("div"),
    h = document.createElement("h1");
  h.textContent = t("Projects|Проекты");
  bar.append(h);
  root.append(bar);
  button(bar, "+ New project|+ Новый проект", () => {
    const name = prompt(t("Project name|Название проекта"))?.trim();
    if (name) {
      const p = make(name);
      if (changed(p)) open(p);
    }
  }).className = "newProject";
  button(bar, "Import project JSON|Импорт проекта JSON", () =>
    transfer(null, t, download, sim),
  );
  for (const p of items) {
    const row = document.createElement("div");
    root.append(row);
    if (p.document) {
      const b = button(row, "", () => open(p));
      b.textContent = title(p);
      b.setAttribute("aria-current", String(p === current));
      const count = document.createElement("small");
      count.textContent =
        (p.owner ? "Discord" : t("Local|Локально")) +
        " · " +
        Object.keys(p.document.files).length +
        " .dc" +
        (p.owner || p.conflict ? " · " + detail(p) : "");
      row.append(count);
      button(row, "JSON", () => transfer(p, t, download, sim));
      if (owner && !p.owner)
        button(row, "Copy to account|В аккаунт", () => {
          const copy = make(p.document.name);
          copy.document = structuredClone(p.document);
          if (changed(copy)) open(copy);
        });
      if (!p.conflict) {
        button(row, "Rename|Переименовать", () => {
          const name = prompt(
            t("Project name|Название проекта"),
            p.document.name,
          )?.trim();
          if (name) {
            p.document.name = name;
            changed(p, "rename");
            library(t, open, home, download, sim);
          }
        });
        button(row, "Delete|Удалить", () => {
          if (
            !confirm(
              t("Delete project?|Удалить проект?") + " " + p.document.name,
            )
          )
            return;
          const original = p.document;
          p.deletedName = original.name;
          p.document = null;
          if (!changed(p)) {
            p.document = original;
            return;
          }
          if (current === p)
            open(
              list().find((x) => x.document) ||
                make(t("My project|Мой проект")),
              true,
            );
          else library(t, open, home, download, sim);
        });
      }
    }
    if (!p.document) row.append(title(p) + " · " + detail(p));
    if (p.conflict) {
      button(
        row,
        "Conflict · compare versions|Конфликт · сравнить версии",
        () => review(p, t, download),
      ).className = "compare";
    }
  }
  const backups = recoveries();
  if (backups.length) addRecovery();
  function addRecovery() {
    const heading = document.createElement("h2");
    heading.textContent = t("Local recovery|Локальное восстановление");
    root.append(heading);
    for (const entry of backups) {
      const row = document.createElement("div");
      row.append(
        entry.document.name +
          " · " +
          Object.keys(entry.document.files).length +
          " .dc · " +
          t("Links|Связи") +
          " " +
          entry.document.links.length +
          " · " +
          (entry.side === "cloud"
            ? t("Cloud|Облачная")
            : t("Local|Локальная")) +
          " v" +
          entry.version +
          " · " +
          entry.id.split(":").at(-1).slice(0, 8),
      );
      button(row, "Restore as copy|Восстановить копию", () => {
        if (!restore(entry))
          alert(t("Storage unavailable|Хранилище недоступно"));
        else library(t, open, home, download, sim);
      });
      root.append(row);
    }
  }
}
