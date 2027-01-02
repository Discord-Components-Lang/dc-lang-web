import { ambiguous } from "./outcomes.js";

export function editOutcomes(
  host,
  t,
  add,
  choices,
  edges,
  event,
  save,
  target,
) {
  const dialog = add(host, "dialog");
  dialog.className = "outcome-editor";
  dialog.ariaLabel = add(dialog, "strong", t("Outcomes|Исходы")).textContent;
  add(
    dialog,
    "p",
    [event.button ?? event.custom_id ?? t("Submit|Отправка"), event.value]
      .filter(Boolean)
      .join(" · "),
  );
  const list = add(dialog, "section");
  const problem = add(dialog, "output");
  problem.setAttribute("role", "alert");
  const footer = add(dialog, "footer");
  function row(to, outcome) {
    const item = add(list, "article");
    const name = add(item, "input");
    name.placeholder = name.ariaLabel = t("Outcome name|Название исхода");
    name.value = outcome?.name ?? "";
    const select = choices.cloneNode(true);
    select.removeAttribute("id");
    select.hidden = false;
    select.ariaLabel = t("Target|Цель");
    item.append(select);
    if (to && !Array.from(select.options).some((o) => o.value === to))
      select.add(new Option(to, to));
    select.value = to ?? "";
    const id = outcome?.id ?? crypto.randomUUID();
    item.read = () => ({
      ...event,
      to: select.value,
      outcome: { id, name: name.value.trim() },
    });
    const actions = add(item, "div");
    function move(direction) {
      const other =
        direction < 0 ? item.previousElementSibling : item.nextElementSibling;
      if (!other) return;
      if (direction < 0) other.before(item);
      else other.after(item);
      name.focus();
    }
    add(actions, "button", "↑", () => move(-1)).ariaLabel = t("Move up|Выше");
    add(actions, "button", "↓", () => move(1)).ariaLabel = t("Move down|Ниже");
    add(actions, "button", t("Delete|Удалить"), () => {
      const next = item.nextElementSibling ?? item.previousElementSibling;
      item.remove();
      (next?.querySelector("input") ?? append).focus();
    });
    return name;
  }
  for (const e of edges) row(e.to, e.outcome);
  if (!edges.length || target) row(target);
  const append = add(footer, "button", t("Add outcome|Добавить исход"), () =>
    row().focus(),
  );
  add(footer, "button", t("Cancel|Отмена"), () => dialog.close());
  add(footer, "button", t("Save|Сохранить"), () => {
    const results = Array.from(list.children, (item) => item.read());
    if (
      results.some(
        (e) => !e.to || !e.outcome.name || e.outcome.name.includes("\0"),
      ) ||
      ambiguous(results)
    ) {
      problem.textContent = t(
        "Choose a target and a unique name for each outcome.|Укажите цель и уникальное название каждого исхода.",
      );
      return;
    }
    save(results);
    dialog.close();
  });
  dialog.onclose = () => dialog.remove();
  dialog.onkeydown = (e) => e.stopPropagation();
  dialog.showModal();
}
