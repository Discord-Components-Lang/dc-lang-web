import { suffix } from "./outcomes.js";
import { BACK, backLabel } from "./back.js";
import { renderedControls } from "./cards";
import { commitImport, owner } from "./files";
import { pack, unpack, maxBytes, planLinks } from "./exchange";
import { limit, jsonbBytes, tooLarge } from "./size";

async function inspect(doc, refs, sim, t, dialog) {
  const files = Object.entries(doc.files).map(([id, f]) => ({ ...f, id }));
  const sources = Object.fromEntries(
    files.map((f) => [f.name + ".dc", f.source]),
  );
  const cards = [];
  const check = () => {
    if (!dialog.open) throw Error();
  };
  for (const f of files) {
    check();
    cards.push(...(await sim.scan(f)));
  }
  const result = planLinks(doc, refs, cards, false, t);
  const origins = new Map();
  for (const e of result.links)
    if (e.event !== "submit") {
      if (!origins.has(e.from)) origins.set(e.from, []);
      origins.get(e.from).push(e);
    }
  for (const c of cards) {
    check();
    if (!origins.has(c.key)) continue;
    const r = await sim.draw(c, doc, sources);
    const payload = JSON.parse(r.output || r.partial || "{}");
    const controls = renderedControls(payload);
    for (const edge of origins.get(c.key)) {
      const select = edge.event === "select";
      const id = select ? edge.custom_id : edge.button;
      const matches = controls.filter(
        (b) => b.type === (select ? 3 : 2) && b.custom_id === id,
      );
      const [control] = matches;
      if (
        matches.length !== 1 ||
        control.disabled ||
        (select &&
          control.options?.filter((o) => o.value === edge.value).length !== 1)
      )
        result.issues.push(
          select
            ? t(
                "Missing, disabled or ambiguous option|Пункт отсутствует, недоступен или неоднозначен",
              ) +
                " · " +
                c.file.name +
                " · " +
                id +
                " · " +
                edge.value
            : t(
                "Missing, disabled or ambiguous button|Кнопка отсутствует, недоступна или неоднозначна",
              ) +
                " · " +
                c.file.name +
                ".dc · " +
                id,
        );
    }
  }
  return { cards, result };
}
export function transfer(p, t, download, sim, exportOnly = false) {
  const account = owner,
    expected = p?.mutation,
    original = p && structuredClone(p.document);
  const add = (parent, tag, text) => {
    const el = document.createElement(tag);
    parent.append(el);
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const dialog = add(document.body, "dialog");
  dialog.id = "exchange";
  dialog.dataset.owner = account;
  dialog.onclose = () => dialog.remove();
  const title = add(
    dialog,
    "h2",
    p ? p.document.name : t("Import project JSON|Импорт проекта JSON"),
  );
  title.id = "exchange-title";
  dialog.setAttribute("aria-labelledby", title.id);
  add(
    dialog,
    "p",
    t(
      "Sources and preview data may contain secrets. Check before sharing.|В исходниках и данных превью могут быть секреты. Проверьте их перед передачей.",
    ),
  );
  const body = add(dialog, "div"),
    status = add(dialog, "p");
  status.setAttribute("role", "status");
  const button = (parent, label, fn) => {
    const b = add(parent, "button", t(label));
    b.onclick = fn;
    return b;
  };
  const close = button(dialog, "Close|Закрыть", () => dialog.close());
  dialog.showModal();
  if (p) {
    const size = jsonbBytes(original);
    add(
      body,
      "p",
      size.toLocaleString() +
        " / " +
        limit.toLocaleString() +
        " B · jsonb" +
        (size > limit ? " · " + t(tooLarge) : ""),
    );
    for (const graph of [false, true])
      button(
        body,
        graph
          ? "Download graph|Скачать граф"
          : "Download project|Скачать проект",
        () =>
          download(
            new Blob(
              [JSON.stringify(pack({ id: p.id, document: original }, graph))],
              { type: "application/json" },
            ),
            p.id + (graph ? ".graph" : ".project") + ".json",
          ),
      );
    if (p.conflict || exportOnly) return;
  }
  const label = add(body, "label");
  if (p) label.textContent = t("Import graph JSON|Импорт графа JSON");
  else
    label.textContent =
      t("New copy|Новая копия") +
      " · " +
      (account ? "Discord" : t("Local|Локально"));
  const input = add(label, "input");
  input.type = "file";
  input.accept = ".json,application/json";
  const review = add(body, "div");
  const stale = t(
    "Project changed. Reopen this dialog.|Проект изменился. Откройте окно заново.",
  );
  async function save(item, mutation, doc, undo) {
    status.textContent = "";
    close.disabled = true;
    dialog.oncancel = (e) => e.preventDefault();
    for (const b of body.querySelectorAll("button,input,select"))
      b.disabled = true;
    let saved;
    try {
      saved = await commitImport(account, item, mutation, doc);
    } catch {
      saved = "storage";
    }
    close.disabled = false;
    dialog.oncancel = null;
    if (typeof saved === "string") {
      status.textContent =
        saved === "storage"
          ? t(
              "Storage unavailable. Nothing imported.|Хранилище недоступно. Импорт отменён.",
            )
          : stale;
      return;
    }
    body.replaceChildren();
    status.textContent =
      t("Saved locally|Сохранено локально") +
      (doc && jsonbBytes(doc) > limit ? " · " + t(tooLarge) : "");
    if (!undo) {
      const next = saved.mutation;
      button(body, "Undo import|Отменить импорт", () =>
        save(saved, next, original, true),
      ).focus();
    } else close.focus();
  }
  input.onchange = async () => {
    review.replaceChildren();
    status.textContent = "";
    const file = input.files[0];
    if (!file) return;
    input.disabled = true;
    try {
      if (file.size > maxBytes)
        throw Error(t("File exceeds 16 MiB|Файл больше 16 МиБ"));
      const data = unpack(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
        !!p,
        t,
      );
      const doc = p ? original : data,
        refs = p ? data.links : null;
      status.textContent = t("Checking links…|Проверка связей…");
      const { result, cards } = await inspect(doc, refs, sim, t, dialog);
      status.textContent = "";
      add(
        review,
        "h3",
        data.name + " · " + Object.keys(doc.files).length + " .dc",
      );
      if (result.issues.length) {
        status.textContent = result.issues.join("\n");
        return;
      }
      if (!p) {
        add(review, "p", t("Links|Связи") + " · " + doc.links.length);
        status.textContent = result.warnings.join("\n");
        if (jsonbBytes(doc) > limit) status.textContent += "\n" + t(tooLarge);
        button(review, "Create copy|Создать копию", () =>
          save(null, null, doc),
        );
        return;
      }
      const mode = add(review, "select");
      mode.setAttribute("aria-label", t("Import mode|Режим импорта"));
      mode.add(new Option(t("Merge|Объединить"), "merge"));
      mode.add(new Option(t("Replace|Заменить"), "replace"));
      const delta = add(review, "div");
      mode.onchange = () => {
        delta.replaceChildren();
        const { issues, links, added, removed } =
          mode.value === "merge"
            ? planLinks(doc, refs, cards, true, t)
            : result;
        status.textContent = issues.join("\n");
        add(
          delta,
          "p",
          t("Links|Связи") + " +" + added.length + " −" + removed.length,
        );
        const name = (key) => {
          const [id, n] = key.split(":");
          return (doc.files[id]?.name ?? id) + ".dc · " + n;
        };
        const line = (e) =>
          name(e.from) +
          " · " +
          (e.event === "select"
            ? e.custom_id + " · " + e.value
            : (e.button ?? "submit")) +
          suffix(e) +
          " → " +
          (e.to === BACK ? t(backLabel) : name(e.to));
        add(
          delta,
          "pre",
          [
            ...removed.map((e) => "− " + line(e)),
            ...added.map((e) => "+ " + line(e)),
          ].join("\n"),
        );
        if (!issues.length && (added.length || removed.length))
          button(delta, "Apply|Применить", () =>
            save(p, expected, { ...doc, links }),
          );
      };
      mode.onchange();
    } catch (e) {
      status.textContent = e.message || t("Invalid file|Неверный файл");
    } finally {
      input.disabled = false;
    }
  };
}
