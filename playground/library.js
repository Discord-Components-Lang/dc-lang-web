import {
  list,
  current,
  owner,
  make,
  changed,
  status,
  sync,
  resolve,
} from "./files";
export function library(t, open, home) {
  const $ = (id) => document.getElementById(id);
  const select = $("projects"),
    root = $("library");
  function title(p) {
    return (p.owner ? "☁ " : "") + (p.document || p.conflict.document)?.name;
  }
  function button(parent, label, click) {
    const node = document.createElement("button");
    node.textContent = t(label);
    node.onclick = click;
    parent.append(node);
    return node;
  }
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
      changed(p);
      open(p);
    }
  }).className = "newProject";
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
        " .dc";
      row.append(count);
      if (owner && !p.owner)
        button(row, "Copy to account|В аккаунт", () => {
          const copy = make(p.document.name);
          copy.document = structuredClone(p.document);
          changed(copy);
          open(copy);
        });
      button(row, "Rename|Переименовать", () => {
        const name = prompt(
          t("Project name|Название проекта"),
          p.document.name,
        )?.trim();
        if (name) {
          p.document.name = name;
          changed(p);
          library(t, open, home);
        }
      });
      button(row, "Delete|Удалить", () => {
        if (
          !confirm(t("Delete project?|Удалить проект?") + " " + p.document.name)
        )
          return;
        p.document = null;
        changed(p);
        if (current === p)
          open(
            list().find((x) => x.document) || make(t("My project|Мой проект")),
            true,
          );
        else library(t, open, home);
      });
    }
    if (p.conflict) {
      row.append(t("Conflict · keep both|Конфликт · сохранить обе версии"));
      button(row, "Use local|Выбрать локальную", () => resolve(p, true));
      button(row, "Use cloud|Выбрать облачную", () => resolve(p, false));
    }
  }
}
