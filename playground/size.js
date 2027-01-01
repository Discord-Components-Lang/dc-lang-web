export const limit = 4194304;
export const tooLarge =
  "Over 4 MiB · download project JSON|Больше 4 МиБ · скачайте JSON проекта";

// jsonb::text inserts one space after separators and expands exponents.
// Count only structural separators, never punctuation in strings.
export function jsonbBytes(doc) {
  const json = JSON.stringify(doc);
  let bytes = new TextEncoder().encode(json).length;
  for (const [token] of json.matchAll(
    /"[^"\\]*(?:\\.[^"\\]*)*"|[:,]|-?\d+(?:\.\d+)?e[+-]?\d+/g,
  )) {
    if (token[0] === '"') continue;
    if (token.length === 1) bytes++;
    else {
      const [m, e] = token.split("e");
      const digits = m.replace(/[-.]/g, "").length;
      const expanded = Number(e) < 0 ? 1 - Number(e) + digits : Number(e) + 1;
      bytes += expanded + (m.startsWith("-") ? 1 : 0) - token.length;
    }
  }
  return bytes;
}
