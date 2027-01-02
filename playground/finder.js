import { suffix } from "./outcomes.js";
import { BACK, backLabel } from "./back.js";
import { portKey, portLabel } from "./cards";
const fold = (s) => s.normalize().toLowerCase();

export function finder(host, cards, doc, t, jump, edit) {
  const dialog = document.createElement("dialog");
  dialog.className = "finder";
  host.append(dialog);
  function add(parent, tag, text = "", click) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (click) node.onclick = click;
    parent.append(node);
    return node;
  }
  const header = add(dialog, "div");
  const heading = add(header, "strong");
  const count = add(header, "output");
  add(header, "button", "×", () => dialog.close()).ariaLabel =
    t("Close|Закрыть");
  const query = add(dialog, "input");
  query.autofocus = true;
  const filters = add(dialog, "div");
  const kind = add(filters, "select");
  const kinds = {
    all: t("All cards|Все карточки"),
    message: t("Messages|Сообщения"),
    modal: t("Modals|Модалки"),
    component: t("Components|Компоненты"),
    error: t("Render errors|Ошибки рендера"),
  };
  kind.ariaLabel = t("Card type|Тип карточки");
  for (const [value, name] of Object.entries(kinds))
    kind.add(new Option(name, value));
  const from = add(filters, "input"),
    to = add(filters, "input");
  from.ariaLabel = from.placeholder = t("Source|Источник");
  to.ariaLabel = to.placeholder = t("Target|Цель");
  const list = add(dialog, "section");
  let links, selected, timer;
  const failure = t("Render error|Ошибка рендера");
  function side(key) {
    if (key === BACK) return { title: t(backLabel), detail: "" };
    const c = cards.get(key);
    if (!c) return { title: t("Missing card|Нет карточки"), detail: key };
    return {
      key,
      title: c.caption,
      detail:
        c.file.name +
        ".dc · " +
        c.name +
        (c.failed || c.kind === "error" ? " · ⚠ " + failure : ""),
    };
  }
  function matches(c, value) {
    return fold(c.title + " " + c.detail).includes(fold(value.trim()));
  }
  function action(edge) {
    const c = cards.get(edge.from);
    if (edge.event === "submit") return t("Submit|Отправка");
    if (c && !c.actions) return t("Loading…|Загрузка…");
    return (
      c?.actions.get(portKey(edge)) ||
      (c?.failed
        ? failure
        : edge.event === "select"
          ? t("Missing option|Нет пункта")
          : t("Missing button|Нет кнопки"))
    );
  }
  const rows = new Map();
  function open(mode) {
    rows.clear();
    list.replaceChildren();
    links = mode;
    dialog.ariaLabel = heading.textContent = links
      ? t("Links|Связи")
      : t("Find a card|Найти карточку");
    query.placeholder = query.ariaLabel = links
      ? t("Card, action or ID|Карточка, действие или ID")
      : t("Title, path or declaration|Заголовок, путь или объявление");
    kind.hidden = links;
    from.hidden = to.hidden = !links;
    query.value = from.value = to.value = "";
    kind.value = "all";
    dialog.showModal();
    query.focus();
    reset();
  }
  function reset() {
    highlight(null);
    selected = null;
    list.scrollTop = 0;
    draw();
  }
  function highlight(row) {
    rows.get(selected)?.removeAttribute("aria-current");
    if (!row) return;
    row.setAttribute("aria-current", "true");
    selected = row.item;
  }
  function draw() {
    let current,
      n = 0;
    list.querySelector("p")?.remove();
    const items = links && cards.size ? doc.links : [...cards.values()];
    for (const item of items) {
      const a = side(links ? item.from : item.key);
      const b = links && side(item.to);
      const label = links && action(item) + suffix(item);
      if (links) {
        if (!matches(a, from.value) || !matches(b, to.value)) continue;
        if (
          !matches(a, query.value) &&
          !matches(b, query.value) &&
          !fold(
            label + " " + (portKey(item) ? portLabel(portKey(item)) : ""),
          ).includes(fold(query.value.trim()))
        )
          continue;
      } else {
        if (
          kind.value === "error"
            ? !item.failed && item.kind !== "error"
            : kind.value !== "all" && kind.value !== item.kind
        )
          continue;
        if (!matches(a, query.value)) continue;
      }
      let row = rows.get(item);
      if (!row) {
        row = document.createElement("article");
        rows.set(item, row);
        row.item = item;
        function endpoint(c) {
          const button = add(row, "button", "", () => {
            dialog.close();
            jump(c.key);
          });
          button.disabled = !c.key;
          add(button, "strong", c.title);
          return add(button, "small", c.detail);
        }
        row.sourceDetail = endpoint(a);
        if (links) {
          add(row, "span");
          row.targetDetail = endpoint(b);
          const foot = add(row, "footer");
          if (item.button || item.custom_id) {
            const id = add(foot, "code", portLabel(portKey(item)));
            id.title = item.button ?? item.custom_id;
            add(foot, "button", t("Copy ID|Копировать ID"), async (e) => {
              const button = e.currentTarget;
              try {
                await navigator.clipboard.writeText(id.title);
                button.textContent = t("Copied|Скопировано");
              } catch {
                window.getSelection().selectAllChildren(id);
                button.textContent = t("Select and copy|Выделите и скопируйте");
              }
            });
          }
          add(foot, "button", t("Edit|Изменить"), () => {
            dialog.close();
            edit(item);
          });
        }
      }
      // Keep focused buttons and clipboard feedback intact during background renders.
      if (links) {
        const src = cards.get(item.from);
        const invalid = !src || (src.actions && !src.ports.has(portKey(item)));
        row.querySelector("span").textContent =
          "→ " + (invalid ? "⚠ " : "") + label + " →";
        row.targetDetail.textContent = b.detail;
      }
      row.sourceDetail.textContent = a.detail;
      if (selected === item) current = row;
      if (list.children[n] !== row)
        list.insertBefore(row, list.children[n] || null);
      n++;
    }
    while (list.childElementCount > n) list.lastElementChild.remove();
    count.textContent = n + " / " + items.length;
    if (!n) add(list, "p", t("No results|Ничего не найдено"));
    highlight(current || list.querySelector("article"));
  }
  dialog.oninput = reset;
  dialog.onkeydown = (e) => {
    e.stopPropagation();
    if (e.isComposing || e.target === kind) return;
    const row = list.querySelector("[aria-current]");
    if (!row) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next =
        e.key === "ArrowDown"
          ? row.nextElementSibling
          : row.previousElementSibling;
      if (!next) return;
      highlight(next);
      next.scrollIntoView({ block: "nearest" });
      if (list.contains(e.target))
        next.querySelector("button:enabled")?.focus();
    } else if (e.key === "Enter" && e.target.tagName === "INPUT") {
      e.preventDefault();
      row
        .querySelector(e.target === to ? "span + button" : "button:enabled")
        ?.click();
    }
  };
  list.onfocusin = (e) => highlight(e.target.closest("article"));
  function shortcut(e) {
    if (
      host.hidden ||
      e.altKey ||
      e.shiftKey ||
      !(e.ctrlKey || e.metaKey) ||
      e.key.toLowerCase() !== "f" ||
      (document.querySelector("dialog[open]") && !dialog.open)
    )
      return;
    e.preventDefault();
    open(false);
  }
  document.addEventListener("keydown", shortcut, true);
  return {
    open,
    refresh() {
      if (!dialog.open || timer) return;
      timer = setTimeout(() => {
        timer = null;
        if (dialog.open) draw();
      }, 100);
    },
    dispose() {
      clearTimeout(timer);
      document.removeEventListener("keydown", shortcut, true);
      dialog.close();
    },
  };
}
