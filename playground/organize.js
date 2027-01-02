import { BACK, backLabel } from "./back.js";
import { portLabel } from "./cards";
import { arrange } from "./layout";

export function organize({
  host,
  bar,
  world,
  doc,
  cards,
  t,
  add,
  place,
  paint,
  fit,
  track,
  save,
  begin,
  connect,
  valid,
}) {
  const panel = add(host, "dialog");
  panel.className = "organize";
  const controls = add(panel, "div");
  const heading = add(controls, "strong");
  const close = add(controls, "button", "×", () => {
    begin();
    panel.close();
  });
  close.ariaLabel = t("Close|Закрыть");
  const filter = add(panel, "input");
  filter.placeholder = filter.ariaLabel = t(
    "Filter cards or actions|Фильтр карточек или действий",
  );
  const list = add(panel, "section");
  const footer = add(panel, "footer");
  const options = (c) => doc.settings[c.key] ?? {};
  const edit = (c) => (doc.settings[c.key] ??= {});
  const groups = new Map();
  const values = () => [...cards.values()];
  function update() {
    for (const g of groups.values()) g.node.remove();
    groups.clear();
    for (const c of cards.values()) {
      const { zone, pinned } = options(c);
      c.node.classList.toggle("pinned", pinned === true);
      c.node.classList.toggle("zoned", !!zone);
      c.title.querySelector("small").dataset.zone = zone ? zone + " · " : "";
      c.node.hidden = false;
      c.group = null;
      if (typeof zone !== "string" || !zone) continue;
      if (!groups.has(zone))
        groups.set(zone, { members: [], node: add(world, "div") });
      const g = groups.get(zone);
      g.members.push(c);
      c.group = g;
    }
    for (const [name, g] of groups) {
      g.collapsed = g.members.every((c) => options(c).collapsed === true);
      g.node.className = "zone-head";
      const move = add(g.node, "button", "⠿");
      move.className = "handle";
      move.ariaLabel = t("Move zone|Переместить зону") + " " + name;
      move.onpointerdown = (e) => track(e, g);
      move.onkeydown = (e) => {
        if (!e.key.startsWith("Arrow")) return;
        e.preventDefault();
        e.stopPropagation();
        shift(
          g,
          30 * ((e.key === "ArrowRight") - (e.key === "ArrowLeft")),
          30 * ((e.key === "ArrowDown") - (e.key === "ArrowUp")),
        );
        paint();
        save();
      };
      const toggle = add(
        g.node,
        "button",
        (g.collapsed ? "▸ " : "▾ ") + name + " · " + g.members.length,
        () => collapse(g),
      );
      toggle.setAttribute("aria-expanded", !g.collapsed);
      for (const c of g.members) c.node.hidden = g.collapsed;
    }
    position();
  }
  function position() {
    for (const g of groups.values()) {
      const anchor = g.members.reduce((a, b) =>
        a.pos.y < b.pos.y || (a.pos.y === b.pos.y && a.pos.x < b.pos.x) ? a : b,
      );
      g.node.style.transform = `translate(${anchor.pos.x}px,${anchor.pos.y - 56}px)`;
    }
  }
  function shift(g, dx, dy) {
    for (const c of g.members) {
      c.pos.x += dx;
      c.pos.y += dy;
      place(c);
    }
  }
  function collapse(g) {
    for (const c of g.members) edit(c).collapsed = !g.collapsed;
    update();
    paint();
    save();
  }
  function open(title) {
    begin();
    heading.textContent = t(title);
    filter.value = "";
    list.replaceChildren();
    footer.replaceChildren();
    if (!panel.open) panel.showModal();
    list.scrollTop = 0;
    filter.focus();
  }
  filter.oninput = () => {
    for (const row of list.children)
      row.hidden = !row.textContent
        .toLowerCase()
        .includes(filter.value.trim().toLowerCase());
  };
  filter.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      list
        .querySelector(
          ":scope > button:not([hidden]),:scope > label:not([hidden]) input",
        )
        ?.click();
    }
  };
  const action = add(bar, "button", t("New link|Новая связь"), () => {
    open("Choose action|Выберите действие");
    for (const c of cards.values())
      for (const id of c.ports.keys()) {
        const label =
          id === undefined
            ? t("Submit|Отправка")
            : c.actions.get(id) + " · " + portLabel(id);
        add(list, "button", c.title.textContent + " → " + label, () => {
          open("Choose target|Выберите цель");
          begin(c, id);
          add(list, "button", t(backLabel), () => {
            connect(BACK);
            panel.close();
          });
          for (const target of cards.values())
            if (valid(target))
              add(list, "button", target.title.textContent, () => {
                connect(target);
                panel.close();
              });
        });
      }
    if (!list.children.length)
      add(list, "p", t("No available actions|Нет доступных действий"));
  });
  action.disabled = true;
  // A queued close event can arrive after the next link has started.
  panel.oncancel = () => begin();
  const layout = add(
    bar,
    "button",
    t("Layout & zones|Раскладка и зоны"),
    manage,
  );
  layout.disabled = true;
  const undo = add(bar, "button", t("Undo layout|Отменить раскладку"), () => {
    restore();
    save();
  });
  undo.hidden = true;
  const dock = add(host, "dialog");
  dock.className = "layout-preview";
  add(dock, "strong", t("Layout preview|Предпросмотр раскладки"));
  let restore;
  function preview(selected) {
    const rects = values().map((c) => ({
      key: c.key,
      ...c.pos,
      w: c.node.offsetWidth || 500,
      h: c.node.offsetHeight || 472,
      fixed:
        options(c).pinned === true || (selected.size > 0 && !selected.has(c)),
    }));
    const result = arrange(rects, doc.links);
    const original = new Map();
    for (const [key, pos] of result) {
      const c = cards.get(key);
      original.set(c, { ...c.pos });
      c.pos = pos;
      place(c);
    }
    const before = { ...doc.view };
    const view = { ...before };
    const revert = () => {
      for (const [c, pos] of original) {
        c.pos = doc.layout[c.key];
        Object.assign(c.pos, pos);
        place(c);
      }
      Object.assign(doc.view, before);
      paint(doc.view);
    };
    panel.close();

    dock.oncancel = revert;
    dock.replaceChildren(dock.firstChild);
    add(dock, "button", t("Apply|Применить"), () => {
      for (const c of original.keys()) {
        Object.assign(doc.layout[c.key], c.pos);
        c.pos = doc.layout[c.key];
      }
      Object.assign(doc.view, view);
      dock.close();
      save();
      restore = revert;
      undo.hidden = false;
      paint(doc.view);
    });
    add(dock, "button", t("Cancel|Отмена"), () => {
      dock.close();
      revert();
    });
    dock.showModal();
    fit(view, dock.offsetHeight + 24);
  }
  function manage() {
    open("Layout & zones|Раскладка и зоны");
    const selected = new Set();
    const rows = new Map();
    const previewButton = add(footer, "button", "", () => preview(selected));
    const pin = add(footer, "button", "", () => {
      const pinned = ![...selected].every((c) => options(c).pinned);
      for (const c of selected) edit(c).pinned = pinned;
      commit();
    });
    const assign = add(footer, "button", t("Set zone|Задать зону"), () => {
      const value = prompt(
        t("Zone name (empty to remove)|Имя зоны (пусто, чтобы убрать)"),
        options([...selected][0]).zone || "",
      );
      if (value === null) return;
      const zone = value.trim();
      for (const c of selected) {
        const s = edit(c);
        if (zone) {
          s.zone = zone;
          s.collapsed = groups.get(zone)?.collapsed ?? false;
        } else {
          delete s.zone;
          delete s.collapsed;
        }
      }
      commit();
    });
    function commit() {
      update();
      paint();
      save();
      manage();
    }
    function sync() {
      pin.disabled = assign.disabled = !selected.size;
      pin.textContent =
        selected.size && [...selected].every((c) => options(c).pinned)
          ? t("Unpin|Открепить")
          : t("Pin|Закрепить");
      previewButton.textContent = selected.size
        ? t("Preview selection|Раскладка выделения") + " · " + selected.size
        : t("Preview all|Раскладка всех");
      previewButton.disabled = !(selected.size ? [...selected] : values()).some(
        (c) => !options(c).pinned,
      );
    }
    for (const [name, g] of groups) {
      const row = add(list, "div");
      add(row, "button", name + " · " + g.members.length, () => {
        const checked = !g.members.every((c) => selected.has(c));
        for (const c of g.members) {
          rows.get(c).checked = checked;
          if (checked) selected.add(c);
          else selected.delete(c);
        }
        sync();
      });
      add(
        row,
        "button",
        g.collapsed ? t("Expand|Развернуть") : t("Collapse|Свернуть"),
        () => {
          collapse(g);
          manage();
        },
      );
    }
    for (const c of cards.values()) {
      const row = add(list, "label");
      const box = add(row, "input");
      box.type = "checkbox";
      rows.set(c, box);
      const { pinned, zone } = options(c);
      add(
        row,
        "span",
        [pinned ? t("Pinned|Закреплено") : "", zone, c.title.textContent]
          .filter(Boolean)
          .join(" · "),
      );
      box.onchange = () => {
        if (box.checked) selected.add(c);
        else selected.delete(c);
        sync();
      };
    }
    sync();
  }
  return { update, position, shift, collapse, layout, action, undo };
}
