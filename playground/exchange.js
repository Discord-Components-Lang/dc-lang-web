import { actionKey, ambiguous } from "./outcomes.js";
import { BACK } from "./back.js";
import { fileKey, validPath } from "./names.js";
import project from "../exchange/project.schema.json" with { type: "json" };
import graph from "../exchange/graph.schema.json" with { type: "json" };
import { compare } from "./compare.js";

export const maxBytes = 16 * 1024 * 1024;
const map = (values, f) =>
  Object.fromEntries(Object.entries(values ?? {}).map(([k, v]) => [k, f(v)]));
const position = ({ x, y }) => ({ x, y });
export function pack({ id, document: d }, onlyGraph = false) {
  const ref = (key) => {
    if (key === BACK) return BACK;
    const [id, declaration] = key.split(":");
    return { id, path: (d.files[id]?.name ?? id) + ".dc", declaration };
  };
  const links = d.links.map(
    ({ from, event, button, custom_id, value, to, outcome }) =>
      event === "select"
        ? {
            from: onlyGraph ? ref(from) : from,
            event,
            outcome,
            custom_id,
            value,
            to: onlyGraph ? ref(to) : to,
          }
        : onlyGraph
          ? { from: ref(from), event, outcome, custom_id: button, to: ref(to) }
          : { from, event, outcome, button, to },
  );
  if (onlyGraph) return { format: "dc-graph", version: 1, name: d.name, links };
  return {
    format: "dc-project",
    version: 1,
    id,
    name: d.name,
    files: map(d.files, ({ name, source, target, time, imported }) => ({
      name,
      source,
      target,
      time,
      imported,
    })),
    settings: map(
      d.settings,
      ({ input, context, caption, zone, pinned, collapsed }) => ({
        input,
        context,
        caption,
        zone,
        pinned,
        collapsed,
      }),
    ),
    layout: map(d.layout, position),
    view: d.view ? { ...position(d.view), z: d.view.z } : undefined,
    links,
  };
}

// Interpret the keywords used in the two bundled schemas without eval (CSP).
function valid(s, x) {
  if (s.oneOf) return s.oneOf.filter((a) => valid(a, x)).length === 1;
  if (s.enum) return s.enum.includes(x);
  if ("const" in s) return x === s.const;
  switch (s.type) {
    case "array":
      return Array.isArray(x) && x.every((v) => valid(s.items, v));
    case "object":
      return (
        !!x &&
        typeof x === "object" &&
        !Array.isArray(x) &&
        (s.required ?? []).every((k) => Object.hasOwn(x, k)) &&
        Object.keys(x).every((k) =>
          s.properties
            ? Object.hasOwn(s.properties, k) && valid(s.properties[k], x[k])
            : valid(s.propertyNames, k) && valid(s.additionalProperties, x[k]),
        )
      );
    case "string":
      return (
        typeof x === "string" &&
        x.isWellFormed() &&
        !x.includes("\0") &&
        x.length >= (s.minLength ?? 0) &&
        (!s.pattern || new RegExp(s.pattern).test(x))
      );
    case "number":
      return Number.isFinite(x) && x > (s.exclusiveMinimum ?? -Infinity);
    case "boolean":
      return typeof x === "boolean";
    default:
      return false;
  }
}
export function unpack(text, onlyGraph, t) {
  if (new TextEncoder().encode(text).length > maxBytes)
    throw Error(t("File exceeds 16 MiB|Файл больше 16 МиБ"));
  let value;
  try {
    value = JSON.parse(text);
    if (
      !onlyGraph &&
      value &&
      !Object.hasOwn(value, "format") &&
      Number.isInteger(value.version) &&
      value.document &&
      Object.keys(value).every((k) =>
        ["id", "mutation", "version", "document"].includes(k),
      )
    )
      value = JSON.parse(JSON.stringify(pack(value)));
  } catch {
    throw Error(t("Invalid JSON|Некорректный JSON"));
  }
  if (value?.version !== 1)
    throw Error(t("Unsupported version|Версия не поддерживается"));
  if (!valid(onlyGraph ? graph : project, value))
    throw Error(t("Invalid format or link|Неверный формат или связь"));
  const { format, version, id, ...data } = value;
  if (!onlyGraph) {
    const names = new Set();
    for (const { name } of Object.values(data.files)) {
      if (!validPath(name) || names.has(fileKey(name)))
        throw Error(
          t("Invalid or duplicate file|Некорректный или повторный файл") +
            " " +
            name,
        );
      names.add(fileKey(name));
    }
  }
  return data;
}
const slot = (e) => JSON.stringify([actionKey(e), e.outcome?.id]);
export function planLinks(doc, refs, cards, merge, t) {
  const ids = new Map(),
    paths = new Map(),
    issues = [];
  for (const c of cards) {
    for (const [index, key] of [
      [ids, c.key],
      [paths, c.file.name + ".dc:" + c.name],
    ]) {
      if (!index.has(key)) index.set(key, []);
      index.get(key).push(c);
    }
  }
  function lookup(ref) {
    const exact = typeof ref === "string";
    const key = exact ? ref : ref.id + ":" + ref.declaration;
    const path = exact ? key : ref.path + ":" + ref.declaration;
    const found = ids.get(key) ?? (exact ? undefined : paths.get(path));
    if (found?.length === 1) return found[0];
    issues.push(
      t(found ? "Ambiguous|Неоднозначно" : "Missing|Не найдено") + " · " + path,
    );
  }
  // Old card positions and preview inputs survive a rename or a syntax error.
  // Keep them for recovery, but never treat them as transition endpoints.
  const warnings = [];
  if (!refs)
    for (const key of new Set([
      ...Object.keys(doc.settings),
      ...Object.keys(doc.layout),
    ])) {
      if (!Object.hasOwn(doc.files, key.split(":")[0])) lookup(key);
      else if (!ids.has(key))
        warnings.push(
          t("Inactive card settings|Настройки неактивной карточки") +
            " · " +
            key,
        );
    }
  const incoming = new Map();
  for (const edge of refs ?? doc.links) {
    const from = lookup(edge.from),
      to = edge.to === BACK ? { key: BACK } : lookup(edge.to);
    if (!from || !to) continue;
    const e = { from: from.key, event: edge.event, to: to.key };
    if (edge.outcome) e.outcome = edge.outcome;
    if (e.event === "select")
      Object.assign(e, { custom_id: edge.custom_id, value: edge.value });
    if (e.event === "click") e.button = refs ? edge.custom_id : edge.button;
    if (e.event === "submit" && (from.kind !== "modal" || to.kind === "modal"))
      issues.push(t("Invalid submit|Неверная отправка формы") + " · " + e.from);
    if (incoming.has(slot(e)))
      issues.push(t("Duplicate|Дубль") + " · " + slot(e));
    incoming.set(slot(e), e);
  }
  const links = merge ? [...doc.links] : [];
  const existing = new Map(links.map((e) => [slot(e), e]));
  if (existing.size !== links.length)
    issues.push(t("Duplicate in project|Дубль в проекте"));
  for (const [k, e] of incoming) {
    const old = existing.get(k);
    if (!old) links.push(e);
    else if (old.outcome?.name !== e.outcome?.name)
      issues.push(t("Different outcome|Другой исход") + " · " + k);
    else if (old.to !== e.to)
      issues.push(t("Different target|Другая цель") + " · " + k);
  }
  const groups = new Map(),
    seen = new Set();
  for (const e of links) {
    const key = actionKey(e);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
    if (e.outcome) {
      if (seen.has(e.outcome.id))
        issues.push(t("Duplicate outcome ID|Дубль ID исхода"));
      seen.add(e.outcome.id);
    }
  }
  for (const [key, group] of groups)
    if (ambiguous(group))
      issues.push(
        t("Duplicate action or outcome|Дубль действия или исхода") +
          " · " +
          key,
      );
  const delta = compare({ links: refs ? doc.links : [] }, { links });
  return { links, issues, warnings, ...delta };
}
