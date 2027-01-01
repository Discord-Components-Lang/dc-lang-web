export const fileKey = (name) => name.normalize().toLowerCase();
export const stem = (value) =>
  value.trim().replace(/\.dc$/i, "").trim().normalize();
export const leaf = (name) => name.split("/").at(-1);

const forbidden = /[\\:$*?"<>|\x00-\x1f]/;
export function validPath(name) {
  return (
    name.isWellFormed() &&
    !forbidden.test(name) &&
    name
      .split("/")
      .every((part) => part.trim() === part && part && !/^\.+$/.test(part))
  );
}

export function suggest(filename, title, taken) {
  const clean = (s) => {
    const name = s
      .slice(0, 96)
      .toWellFormed()
      .normalize()
      .replace(/[\\/:$*?"<>|\x00-\x1f]+/g, " ")
      .trim();
    return validPath(name) ? name : "";
  };
  const base =
    clean(filename.replace(/\.json$/i, "")) || clean(title) || "Imported";
  let name = base;
  for (let i = 2; taken.has(fileKey(name)); i++)
    name = base + (base === "Imported" ? i : " (" + i + ")");
  return name;
}

export function heading(text) {
  for (const line of text.split(/\r?\n/)) {
    const plain = line
      .trim()
      .slice(0, 512)
      .toWellFormed()
      .replace(/^(?:(?:>{1,3}|#{1,6}|-#|[-*+]|\d+\.)\s+)+/, "")
      .replace(/!?\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/(?:\*+|~~|\|\||`+)/g, "")
      .replace(/(^|\s)_+([^_]+)_+(?=\s|$)/g, "$1$2")
      .replace(/\s+#+$/, "")
      .trim();
    if (plain && !/^[#>_~|\s-]+$/.test(plain)) return plain;
  }
  return "";
}

export function cardTitle(path, title) {
  const number = leaf(path).match(/^\d+/)?.[0];
  return number && title.match(/^\d+/)?.[0] !== number
    ? number + " · " + title
    : title;
}
