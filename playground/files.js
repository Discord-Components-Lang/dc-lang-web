// One entry per file, scoped to this Pages project. Synchronous writes also
// work during pagehide when the browser may not finish an async transaction.
const prefix =
  "dc-lang-web:v1:" + location.pathname.replace(/index\.html$/, "") + ":";
export const files = new Map();
const pending = new Set();
export function refreshFiles(active) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const name = key.slice(prefix.length);
      if (name === active || pending.has(name)) continue;
      try {
        const file = JSON.parse(localStorage.getItem(key));
        if (
          typeof file?.source === "string" &&
          (file.target == null || typeof file.target === "string") &&
          Number.isFinite(file.time)
        )
          files.set(name, { ...file, target: file.target ?? "" });
      } catch {
        /* Skip a malformed record without losing other files. */
      }
    }
  } catch {
    /* Writes will report blocked storage when a file opens. */
  }
}
refreshFiles();
export function saveFile(
  name,
  source,
  target,
  imported = files.get(name)?.imported,
) {
  files.set(name, { source, target: target ?? "", imported, time: Date.now() });
  pending.add(name);
  for (const key of pending) {
    try {
      localStorage.setItem(prefix + key, JSON.stringify(files.get(key)));
      pending.delete(key);
    } catch {
      /* Keep the in-memory file available for export and retry. */
    }
  }
  return !pending.size;
}

let requested = false;
export async function requestPersistence() {
  if (requested || !navigator.storage?.persist) return;
  requested = true;
  try {
    if (!(await navigator.storage.persisted?.()))
      await navigator.storage.persist();
  } catch {
    /* Ordinary storage may still work. */
  }
}

// Keep preferences separate from the file index and scope them to this Pages project.
const preferences =
  "dc-lang-web:preferences:" +
  location.pathname.replace(/index\.html$/, "") +
  ":";
const memory = new Map();
export function remember(key, value) {
  memory.set(key, value);
  try {
    localStorage.setItem(preferences + key, JSON.stringify(value));
  } catch {}
}
export function recall(key) {
  if (memory.has(key)) return memory.get(key);
  try {
    return JSON.parse(localStorage.getItem(preferences + key));
  } catch {
    return null;
  }
}
