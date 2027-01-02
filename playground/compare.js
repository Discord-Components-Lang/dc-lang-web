import { numbered } from "./outcomes.js";
import { diffLines } from "diff";

// JSONB reorders object properties. Links form a multiset (including duplicates).
const canonical = (value) =>
  JSON.stringify(value, (_, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(
          Object.keys(x)
            .sort()
            .map((k) => [k, x[k]]),
        )
      : x,
  );
function subtract(left, right) {
  const count = new Map();
  for (const item of right) {
    const key = canonical(item);
    count.set(key, (count.get(key) || 0) + 1);
  }
  return left.filter((item) => {
    const key = canonical(item);
    if (!count.get(key)) return true;
    count.set(key, count.get(key) - 1);
    return false;
  });
}
function entries(left = {}, right = {}) {
  return [...new Set([...Object.keys(left), ...Object.keys(right)])].map(
    (key) => ({ key, a: left[key], b: right[key] }),
  );
}
export function compare(left, right) {
  const a = left || {},
    b = right || {};
  const before = numbered(a.links),
    after = numbered(b.links);
  return {
    files: entries(a.files, b.files).filter(
      ({ a, b }) =>
        a?.name !== b?.name ||
        a?.source !== b?.source ||
        a?.target !== b?.target ||
        !!a?.imported !== !!b?.imported,
    ),
    removed: subtract(before, after),
    added: subtract(after, before),
    settings: entries(a.settings, b.settings).filter(
      (x) => canonical(x.a) !== canonical(x.b),
    ),
    layout: entries(a.layout, b.layout).filter(
      (x) => canonical(x.a) !== canonical(x.b),
    ),
    view: canonical(a.view) !== canonical(b.view),
  };
}
export function lines(a = "", b = "") {
  const chunks = diffLines(a, b, { timeout: 150, maxEditLength: 1500 }) || [
    { removed: true, value: a },
    { added: true, value: b },
  ];
  return chunks.map((part) => ({
    sign: part.added ? "+" : part.removed ? "−" : " ",
    text: part.value.replace(/\n$/, ""),
  }));
}
