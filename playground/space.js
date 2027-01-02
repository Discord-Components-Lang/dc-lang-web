import { editOutcomes } from "./outcome-editor";
import { BACK, backLabel } from "./back.js";
import { organize } from "./organize";
import { cardTitle } from "./names.js";
import { files, current, changed } from "./files";
import { finder } from "./finder";
import {
  renderedControls,
  portEvent,
  portKey,
  portLabel,
  matches,
  eventFor,
  gridPosition,
  reconcile,
} from "./cards";
import { createPreview } from "./preview";

function add(parent, tag, text = "", click) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (click) node.onclick = click;
  parent.append(node);
  return node;
}
export function space(host, sim, t, open, catalog) {
  let revision = 0,
    focus,
    dispose,
    linking = false;
  function clear() {
    revision++;
    dispose?.();
    dispose = focus = host.onkeydown = null;
    host.replaceChildren();
  }
  async function show() {
    clear();
    const token = revision,
      doc = current.document;
    const bar = add(host, "div"),
      viewport = add(host, "div"),
      world = add(viewport, "div");
    viewport.className = "viewport";
    viewport.tabIndex = 0;
    world.className = "world";
    bar.className = "tools";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    viewport.append(svg);
    const v = (doc.view ??= {
      x: 16,
      y: 16,
      z: Math.min(0.87, (innerWidth - 32) / 500),
    });
    const cards = new Map();
    const button = (label, fn) => add(bar, "button", t(label), fn);
    const search = finder(
      host,
      cards,
      doc,
      t,
      (key) => {
        begin();
        focus(key);
      },
      begin,
    );
    button("Find a card|Найти карточку", () => search.open(false));
    let start, drag, point;
    const choose = add(bar, "select");
    const origin = add(bar, "select");
    origin.hidden = true;
    origin.onchange = () => {
      if (!start || !origin.value) return;
      const next = JSON.parse(origin.value);
      if (doc.links.some((e) => matches(e, next))) {
        origin.value = "";
        alert(
          t(
            "Action already linked. Edit its outcomes.|Действие уже связано. Измените его исходы.",
          ),
        );
        return;
      }
      if (
        (start.to !== BACK && !valid(cards.get(start.to))) ||
        (next.event === "submit" && cards.get(start.to)?.kind === "modal")
      )
        return;
      const index = doc.links.indexOf(start);
      if (index < 0) return;
      doc.links[index] = {
        ...next,
        to: start.to,
        ...(start.outcome ? { outcome: start.outcome } : {}),
      };
      changed(undefined, "link");
      begin();
    };
    const link = button("Connect|Связать", () => {
      linking = !linking;
      show();
    });
    link.setAttribute("aria-pressed", linking);
    button("Fit all|Показать всё", () => fit());
    button("−", () => zoom(0.8));
    button("+", () => zoom(1.25));
    button("←", () => sim.back.click());
    const edges = button("Links|Связи", () => search.open(true));
    const manager = organize({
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
      valid,
      connect,
      begin: (c, id) => begin(c ? portEvent(c.key, id) : undefined),
      save: saveLayout,
    });
    function saveLayout() {
      manager.undo.hidden = true;
      changed(undefined, "layout");
    }
    const group = () => doc.links.filter((e) => matches(e, start));
    function outcomes(target) {
      const edges = group();
      const event = portEvent(start.from, portKey(start));
      editOutcomes(
        host,
        t,
        add,
        choose,
        edges,
        event,
        (results) => {
          // Replace only this action, keeping other actions in their existing order.
          const first = edges.length
            ? doc.links.indexOf(edges[0])
            : doc.links.length;
          doc.links = doc.links.filter((e) => !matches(e, event));
          doc.links.splice(first, 0, ...results);
          changed(undefined, "link");
          begin();
        },
        target,
      );
    }
    const variants = button("Outcomes|Исходы", () => outcomes());
    const remove = button("Unlink|Удалить связь", () => {
      const selected = start.to ? start : group()[0];
      if (!start.to && group().length > 1) return outcomes();
      if (selected) {
        doc.links.splice(doc.links.indexOf(selected), 1);
        changed(undefined, "link");
      }
      begin();
    });
    button("Cancel|Отмена", () => begin());
    host.onkeydown = (e) => {
      if (e.key === "Escape") begin();
    };
    choose.onchange = () =>
      connect(choose.value === BACK ? BACK : cards.get(choose.value));
    function valid(c) {
      return (
        c &&
        c.kind !== "error" &&
        (start?.event !== "submit" || c.kind !== "modal")
      );
    }
    function begin(event) {
      start = event;
      variants.hidden = !start;
      point = null;
      choose.replaceChildren(new Option(t("Target…|Цель…"), ""));
      for (const c of cards.values()) {
        c.node.classList.toggle("eligible", !!start && valid(c));
        if (start && valid(c))
          choose.add(new Option(c.title.textContent, c.key));
      }
      if (start) choose.add(new Option(t(backLabel), BACK));
      origin.hidden = !start?.to;
      if (!origin.hidden) {
        origin.replaceChildren(
          new Option(t("Change source…|Сменить источник…"), ""),
        );
        for (const c of cards.values())
          for (const id of c.ports.keys()) {
            if (id === undefined && cards.get(start.to)?.kind === "modal")
              continue;
            origin.add(
              new Option(
                c.title.textContent +
                  " · " +
                  (id === undefined ? t("Submit|Отправка") : portLabel(id)),
                JSON.stringify(portEvent(c.key, id)),
              ),
            );
          }
      }
      choose.hidden = remove.hidden = !start;
      edges.textContent = t("Links|Связи") + " · " + doc.links.length;
      lines();
    }
    function connect(c) {
      if (!start || (c !== BACK && !valid(c))) return;
      const to = c === BACK ? BACK : c.key;
      const edges = group();
      if (!start.to && edges.length > 1) return outcomes(to);
      const selected = start.to ? start : edges[0];
      if (selected) selected.to = to;
      else doc.links.push({ ...start, to });
      changed(undefined, "link");
      begin();
    }
    let scale = v.z;
    function lines() {
      svg.replaceChildren();
      const base = viewport.getBoundingClientRect();
      function line(edge, target) {
        const a = cards.get(edge.from);
        if (!a || !target) return;
        const b = (
          a.node.hidden ? a.group.node : a.ports.get(portKey(edge)) || a.title
        ).getBoundingClientRect();
        const x = b.right - base.left,
          y = b.top + b.height / 2 - base.top;
        // Return edges enter on the right so they stay outside the target.
        const reverse = target.right != null && target.x <= b.right;
        const X = (reverse ? target.right : target.x) - base.left,
          Y = target.y - base.top;
        const path = document.createElementNS(svg.namespaceURI, "path");
        const dx = Math.max(50, Math.abs(X - x) * 0.45);
        const end = reverse ? X + dx : Math.max(X - dx, Math.min(0, X - 12));
        const wing = reverse ? 8 : -8;
        path.setAttribute(
          "d",
          `M${x} ${y} C${x + dx} ${y},${end} ${Y},${X} ${Y} m${wing} -5 l${-wing} 5 ${wing} 5`,
        );
        svg.append(path);
      }
      for (const edge of doc.links) {
        const dest = cards.get(edge.to);
        if (dest?.node.hidden && dest.group === cards.get(edge.from)?.group)
          continue;
        const b = (
          dest?.node.hidden ? dest.group.node : dest?.node
        )?.getBoundingClientRect();
        if (b) line(edge, { x: b.left, right: b.right, y: b.top + 22 * scale });
      }
      if (start) line(start, point);
    }
    const resize = new ResizeObserver(lines);
    resize.observe(viewport);
    dispose = () => {
      resize.disconnect();
      search.dispose();
    };
    function paint(view = v) {
      scale = view.z;
      manager.position();
      world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
      viewport.style.backgroundPosition = view.x + "px " + view.y + "px";
      lines();
    }
    function zoom(
      factor,
      x = viewport.clientWidth / 2,
      y = viewport.clientHeight / 2,
    ) {
      const z = Math.max(0.02, Math.min(3, v.z * factor));
      v.x = x - ((x - v.x) * z) / v.z;
      v.y = y - ((y - v.y) * z) / v.z;
      v.z = z;
      paint();
      changed(undefined, "layout");
    }
    function fit(view = v, reserved = 0) {
      if (!cards.size) return;
      const coords = [...cards.values()].map((c) => c.pos);
      const xs = coords.map((p) => p.x),
        ys = coords.map((p) => p.y);
      const left = Math.min(...xs),
        top = Math.min(...ys) - 60;
      view.z = Math.max(
        0.001,
        Math.min(
          1,
          (viewport.clientWidth - 40) / (Math.max(...xs) - left + 510),
          (viewport.clientHeight - 40 - reserved) /
            (Math.max(...ys) - top + 480),
        ),
      );
      view.x = 20 - left * view.z;
      view.y = 20 - top * view.z;
      paint(view);
      if (view === v) changed(undefined, "layout");
    }
    focus = (key) => {
      const c = cards.get(key);
      if (!c) return;
      if (c.node.hidden) manager.collapse(c.group);
      v.z = Math.min(1, (viewport.clientWidth - 24) / 500);
      v.x = viewport.clientWidth / 2 - (c.pos.x + 250) * v.z;
      v.y = 32 - c.pos.y * v.z;
      paint();
      changed(undefined, "layout");
      c.title.focus({ preventScroll: true });
    };
    viewport.onwheel = (e) => {
      if (
        !e.ctrlKey &&
        e
          .composedPath()
          .some(
            (n) =>
              n.classList?.contains("frame") && n.scrollHeight > n.clientHeight,
          )
      )
        return;
      e.preventDefault();
      const r = viewport.getBoundingClientRect();
      zoom(Math.exp(-e.deltaY * 0.001), e.clientX - r.left, e.clientY - r.top);
    };
    viewport.onkeydown = (e) => {
      if (e.key === "Escape") return begin();
      if (e.key === "+" || e.key === "-")
        return zoom(e.key === "+" ? 1.2 : 0.8);
      if (
        !e.key.startsWith("Arrow") ||
        (e.target !== viewport && !e.target.matches(".handle"))
      )
        return;
      e.preventDefault();
      const p = cards.get(e.target.parentNode.dataset.key)?.pos || v;
      p.x += (e.key === "ArrowRight") * 30 - (e.key === "ArrowLeft") * 30;
      p.y += (e.key === "ArrowDown") * 30 - (e.key === "ArrowUp") * 30;
      for (const c of cards.values()) place(c);
      paint();
      saveLayout();
    };
    function track(e, c, event) {
      if (e.button) return;
      drag = { x: e.clientX, y: e.clientY, c, event };
      e.currentTarget.setPointerCapture(e.pointerId);
      if (event) begin(event);
    }
    viewport.onpointerdown = (e) => {
      if (e.target === viewport || e.target === world) track(e);
    };
    viewport.onpointermove = (e) => {
      if (!drag) return;
      const { x, y, c, event } = drag;
      if (event) {
        point = { x: e.clientX, y: e.clientY };
        lines();
        return;
      }
      if (c?.members) {
        manager.shift(c, (e.clientX - x) / v.z, (e.clientY - y) / v.z);
        drag.x = e.clientX;
        drag.y = e.clientY;
        paint();
        return;
      }
      const p = c?.pos || v;
      p.x += (e.clientX - x) / (c ? v.z : 1);
      p.y += (e.clientY - y) / (c ? v.z : 1);
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (c) place(c);
      paint();
    };
    viewport.onpointercancel = () => {
      drag = null;
      begin();
    };
    viewport.onpointerup = (e) => {
      if (!drag) return;
      if (drag.event) {
        const target = document
          .elementFromPoint(e.clientX, e.clientY)
          ?.closest("[data-key]");
        if (target && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4)
          connect(cards.get(target.dataset.key));
        point = null;
        lines();
      } else if (drag.c) saveLayout();
      else changed(undefined, "layout");
      drag = null;
    };
    function place(c) {
      c.node.style.transform = `translate(${c.pos.x}px,${c.pos.y}px)`;
    }
    const items = [];
    const queue = [...files.values()];
    async function scan() {
      while (queue.length && token === revision) {
        const file = queue.shift(),
          entries = await sim.scan(file);
        items.push(...entries);
        if (!entries.length && file.source.trim())
          items.push({ file, key: file.id + ":?", name: "?", kind: "error" });
      }
    }
    await Promise.all([scan(), scan(), scan()]);
    if (token !== revision) return;
    items.sort(
      (a, b) =>
        a.file.name.localeCompare(b.file.name) || a.name.localeCompare(b.name),
    );
    let modified = reconcile(
      doc,
      items.filter((c) => c.kind !== "error"),
    );
    const pending = [];
    let workers = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const c = cards.get(entry.target.dataset.key);
          if (c) c.visible = entry.isIntersecting;
        }
        pump();
      },
      { root: viewport },
    );
    dispose = () => {
      resize.disconnect();
      observer.disconnect();
      search.dispose();
      for (const c of cards.values()) c.preview.error("");
    };
    function pump() {
      if (token !== revision) return;
      while (workers < 3 && pending.length) {
        const index = pending.findIndex((c) => c.visible);
        const c = pending.splice(Math.max(0, index), 1)[0];
        workers++;
        render(c).finally(() => {
          workers--;
          pump();
          if (!workers && !pending.length) manager.action.disabled = false;
        });
      }
    }
    async function render(c) {
      const result = await sim.draw(c);
      if (token !== revision) return;
      c.failed = !result.output || !!result.error;
      c.actions = new Map();
      search.refresh();
      c.ports.clear();
      if (!result.output && !result.partial) {
        c.preview.error(
          result.error || t("Preview unavailable|Превью недоступно"),
        );
        lines();
        return;
      }
      c.preview.catalog(catalog(), c.file.imported);
      const payload = JSON.parse(result.output || result.partial);
      const controls = renderedControls(payload);
      c.preview.render(payload, t);
      for (const control of controls) {
        if (!control.custom_id) continue;
        const select = control.type === 3;
        const node =
          select &&
          [...c.body.shadowRoot.querySelectorAll("[data-select]")].find(
            (n) => n.dataset.select === control.custom_id,
          );
        if (node && linking) {
          node.dataset.connect = "";
          node.addEventListener("dc-select", (e) => {
            const event = {
              from: c.key,
              event: "select",
              custom_id: control.custom_id,
              value: e.detail.options[0].value,
            };
            if (!c.ports.has(portKey(event))) return;
            begin(event);
            choose.focus();
          });
        }
        for (const b of select ? control.options || [] : [control]) {
          const key = portKey(
            select
              ? {
                  event: "select",
                  custom_id: control.custom_id,
                  value: b.value,
                }
              : eventFor(c.key, control.custom_id),
          );
          if (
            node &&
            !node.disabled &&
            controls.filter(
              (x) => x.type === 3 && x.custom_id === control.custom_id,
            ).length === 1 &&
            control.options.filter((x) => x.value === b.value).length === 1
          )
            c.ports.set(key, node);
          const emoji = b.emoji;
          const icon = emoji?.id
            ? `<${emoji.animated ? "a" : ""}:${emoji.name}:${emoji.id}>`
            : emoji?.name;
          const label = b.label?.trim() || t("Unlabelled|Без подписи");
          c.actions.set(key, [icon, label].filter(Boolean).join(" "));
        }
      }
      c.body.shadowRoot.addEventListener(
        "dc-cancel",
        (e) => {
          e.preventDefault();
          render(c);
        },
        { once: true },
      );
      const buttons = [
        ...c.body.shadowRoot.querySelectorAll("[data-action],.end .primary"),
      ];
      for (const b of buttons) {
        const id = b.dataset.action;
        if (buttons.filter((n) => n.dataset.action === id).length > 1) {
          c.title.title =
            t("Ambiguous custom_id|Неоднозначный custom_id") + " " + id;
          c.title.firstElementChild.textContent += " ⚠ " + id;
          continue;
        }
        if (b.disabled) continue;
        c.ports.set(portKey(eventFor(c.key, id)), b);
        if (linking) {
          const event = eventFor(c.key, id);
          b.append(" ●");
          b.style.touchAction = "none";
          b.style.cursor = "crosshair";
          b.onpointerdown = (e) => track(e, null, event);
          b.onclick = (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!e.detail) {
              begin(event);
              choose.focus();
            }
          };
        }
      }
      lines();
    }
    for (const c of items) {
      c.node = add(world, "section");
      c.node.dataset.key = c.key;
      c.node.className = "tile";
      c.node.dataset.discordTheme =
        document.querySelector("#discord").dataset.discordTheme;
      if (!doc.layout[c.key]) {
        doc.layout[c.key] = gridPosition(doc.layout, cards.size, items.length);
        modified = true;
      }
      c.pos = doc.layout[c.key];
      place(c);
      c.ports = new Map();
      cards.set(c.key, c);
      const handle = add(c.node, "button", "⠿");
      handle.className = "handle";
      handle.onpointerdown = (e) => track(e, c);
      handle.title = t("Move card · arrow keys|Переместить карточку · стрелки");
      c.title = add(c.node, "button", "", () => (start ? connect(c) : open(c)));
      const label = add(c.title, "strong");
      add(c.title, "small", " " + c.file.name + ".dc · " + c.name);
      function updateTitle() {
        const manual = doc.settings[c.key]?.caption;
        label.textContent = c.caption = cardTitle(
          c.file.name,
          (typeof manual === "string" && manual.trim()) ||
            c.automatic ||
            c.name,
        );
        c.title.title = c.title.textContent;
      }
      updateTitle();
      const edit = add(c.node, "button", "✎", () => {
        const value = prompt(
          t(
            "Card title (empty for automatic)|Подпись карточки (пусто для автоматической)",
          ),
          doc.settings[c.key]?.caption || "",
        );
        if (
          value === null ||
          value.trim() === (doc.settings[c.key]?.caption || "")
        )
          return;
        const settings = (doc.settings[c.key] ??= {});
        if (value.trim()) settings.caption = value.trim();
        else delete settings.caption;
        changed(undefined, "settings");
        updateTitle();
        begin(start);
      });
      edit.title = t("Edit card title|Изменить подпись карточки");
      edit.setAttribute("aria-label", edit.title);
      edit.hidden = c.kind === "error";
      if (c.kind === "component") {
        const context = add(c.node, "select");
        for (const name of [
          "auto",
          "message",
          "action_row",
          "container",
          "modal",
          "label",
        ])
          context.add(new Option(name));
        context.value = doc.settings[c.key]?.context || "auto";
        context.onchange = () => {
          (doc.settings[c.key] ??= {}).context =
            context.value === "auto" ? undefined : context.value;
          changed(undefined, "settings");
          show();
        };
      }
      add(c.node, "button", "{ }", () => sim.params(c.key)).title = t(
        "Preview data|Данные превью",
      );
      c.body = add(c.node, "div");
      c.body.onclick = (e) => {
        if (
          e
            .composedPath()
            .some((n) =>
              ["BUTTON", "INPUT", "TEXTAREA", "SELECT", "A"].includes(
                n.tagName,
              ),
            )
        )
          return;
        if (start) connect(c);
        else if (!linking) open(c);
      };
      c.preview = createPreview(c.body);
      sim.bind(
        c.body,
        () => c.key,
        () => linking || start,
      );
      c.body.shadowRoot.addEventListener("scroll", lines, true);
      pending.push(c);
      observer.observe(c.node);
    }
    if (!items.length)
      add(
        viewport,
        "p",
        t("Create a file in Editor|Создайте файл в редакторе"),
      );
    manager.update();
    manager.layout.disabled = !cards.size;
    search.refresh();
    if (modified) changed(undefined, "layout");
    paint();
    begin();
  }
  return { show, clear, focus: (key) => focus?.(key) };
}
