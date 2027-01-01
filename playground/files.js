const path = location.pathname.replace(/index\.html$/, "");
const prefix = "dc-lang-web:v2:" + path + ":";
const legacy = "dc-lang-web:v1:" + path + ":";
const uuid = () => crypto.randomUUID();
export const files = new Map();
export let current,
  owner = "",
  status = "";
const guest = [],
  cloud = [];
let rpc,
  notify = () => {},
  timer,
  busy,
  epoch = 0;
export const list = () =>
  [...cloud, ...guest].filter((p) => p.document || p.conflict);
export function make(name, initial = [], account = owner) {
  const document = { name, files: {}, links: [], layout: {}, settings: {} };
  for (const f of initial)
    document.files[uuid()] = { time: Date.now(), target: "", ...f };
  const p = { id: uuid(), owner: account, version: 0, document };
  (account ? cloud : guest).push(p);
  return p;
}
const key = (p) => prefix + p.owner + ":" + p.id;
// Remember the exact snapshot read by this tab. An offline peer may have
// unsent changes that cannot be recovered by reloading the server version.
const seen = new WeakMap();
function write(p) {
  try {
    const stored = localStorage.getItem(key(p));
    if (stored && stored !== seen.get(p)) {
      const peer = JSON.parse(stored);
      if (
        peer.document &&
        (!p.owner || (peer.pending && peer.mutation !== p.mutation))
      ) {
        const copy = make(peer.document.name, [], p.owner);
        copy.document = peer.document;
        copy.document.name += " (2)";
        if (!changed(copy)) return false;
        notify(false);
      }
    }
    const json = JSON.stringify(p);
    localStorage.setItem(key(p), json);
    if (localStorage.getItem(key(p)) === json) {
      seen.set(p, json);
      return true;
    }
  } catch {}
  state("Storage unavailable|Хранилище недоступно");
  return false;
}
function state(s) {
  if (status === s) return;
  status = s;
  notify(false);
}
export function changed(p = current, operation = "project") {
  p.editedAt = Date.now();
  if (p.owner) {
    p.mutation = uuid();
    if (p.document)
      p.document.revisionInfo = {
        editedAt: p.editedAt,
        operation,
        mutation: p.mutation,
      };
    p.pending = true;
    if (!cloud.some((r) => r.conflict))
      state(navigator.onLine ? "Saving…|Сохранение…" : "Offline|Нет сети");
    schedule();
  }
  return write(p);
}
function read(account) {
  const records = account ? cloud : guest;
  records.length = 0;
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith(prefix + account + ":")) {
        try {
          const p = JSON.parse(localStorage[k]);
          if (p.owner === account && key(p) === k) {
            seen.set(p, localStorage[k]);
            records.push(p);
          }
        } catch {}
      }
  } catch {}
}
export function init(t, samples, update) {
  notify = update;
  read("");
  if (!guest.length) {
    const old = [];
    try {
      for (const k of Object.keys(localStorage))
        if (k.startsWith(legacy)) {
          try {
            const { source, target, time, imported } = JSON.parse(
              localStorage[k],
            );
            if (typeof source === "string")
              old.push({
                name: k.slice(legacy.length),
                source,
                target: target ?? "",
                time: time || 0,
                imported: !!imported,
              });
          } catch {}
        }
    } catch {}
    const p = make(
      old.length
        ? t("Local files|Локальные файлы")
        : t("My project|Мой проект"),
      old,
    );
    if (old.length) p.document.current = recall("current");
    if (write(p) && !old.length)
      write(
        make(
          t("Example|Пример"),
          samples.map(({ name, source }) => ({ name, source })),
        ),
      );
  }
  select(
    guest.find((p) => p.id === recall("guest") && p.document) ||
      guest.find((p) => p.document) ||
      make(t("My project|Мой проект")),
  );
  addEventListener("online", sync);
  addEventListener("offline", () => owner && state("Offline|Нет сети"));
  setInterval(sync, 20000);
}
export function select(p) {
  current = p;
  files.clear();
  if (!p?.document) return;
  remember(p.owner || "guest", p.id);
  for (const [id, f] of Object.entries(p.document.files))
    files.set(f.name, { ...f, id });
}
export function saveFile(
  name,
  source,
  target,
  imported = files.get(name)?.imported,
) {
  const id = files.get(name)?.id || uuid();
  const f = { name, source, target: target ?? "", imported, time: Date.now() };
  files.set(name, { ...f, id });
  current.document.files[id] = f;
  return changed(current, "file");
}
export function account(id, send) {
  if (id === owner) return;
  epoch++;
  busy = false;
  owner = id;
  rpc = send;
  cloud.length = 0;
  if (id) read(id);
  status = id ? "Loading…|Загрузка…" : "";
  notify(id ? "login" : true);
  if (id) schedule();
}
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(sync, 750);
}
export function merge(p, row, sent) {
  if (row.version <= p.version || row.version <= p.conflict?.version)
    return false;
  if (
    p.pending &&
    row.mutation !== p.mutation &&
    row.mutation !== sent?.mutation
  ) {
    p.conflict = row;
    return false;
  }
  p.version = row.version;
  p.accepted_at = row.accepted_at;
  if (!p.pending) p.mutation = row.mutation;
  if (p.pending) {
    if (row.mutation === p.mutation) p.pending = false;
    return false;
  }
  p.document = row.document;
  return true;
}
// Recovery records are local to the signed-in account and never enter sync.
const recoveryPrefix = () => prefix + "recovery:" + owner + ":";
export function recoveries() {
  const result = [];
  if (owner)
    try {
      for (const k of Object.keys(localStorage)) {
        if (!k.startsWith(recoveryPrefix())) continue;
        const item = JSON.parse(localStorage.getItem(k));
        if (item?.owner === owner && item.document) result.push(item);
      }
    } catch {}
  return result;
}
export function restore(item) {
  if (!owner || item.owner !== owner) return false;
  const copy = make(item.document.name);
  copy.document = structuredClone(item.document);
  copy.document.name += " (2)";
  if (!changed(copy, "restore")) {
    cloud.splice(cloud.indexOf(copy), 1);
    return false;
  }
  try {
    localStorage.removeItem(recoveryPrefix() + item.id);
  } catch {}
  notify(false);
  return true;
}
export function comparisonKey(p) {
  return JSON.stringify([
    p.mutation,
    p.version,
    p.conflict?.mutation,
    p.conflict?.version,
  ]);
}
export async function resolve(p, local, both, expected) {
  const session = epoch,
    row = p.conflict;
  const valid = () =>
    session === epoch &&
    cloud.includes(p) &&
    row &&
    comparisonKey(p) === expected;
  if (!valid()) return "stale";
  if (busy || !navigator.onLine) return "retry";
  busy = true;
  try {
    // Persist the exact pair before attempting a conditional server write.
    const unchanged = () => localStorage.getItem(key(p)) === seen.get(p);
    if (!unchanged()) return "peer";
    if (!write(p)) return "storage";
    const other = local ? row.document : p.document;
    let backup;
    if (other) {
      backup = {
        owner,
        id: p.id + ":" + (local ? row.mutation : p.mutation),
        version: local ? row.version : p.version,
        side: local ? "cloud" : "local",
        document: other,
      };
      const data = JSON.stringify(backup),
        k = recoveryPrefix() + backup.id;
      localStorage.setItem(k, data);
      if (localStorage.getItem(k) !== data) return "storage";
    }
    const mutation = uuid();
    const changes = local
      ? [
          {
            id: p.id,
            version: row.version,
            mutation,
            document: structuredClone(p.document),
          },
        ]
      : [];
    if (local && changes[0].document?.revisionInfo)
      changes[0].document.revisionInfo.mutation = mutation;
    let rows;
    try {
      rows = await rpc(owner, changes);
    } catch {
      return "retry";
    }
    if (!valid()) return "stale";
    if (!unchanged()) return "peer";
    const latest = rows.find((r) => r.id === p.id);
    if (!latest) return "retry";
    if (
      local
        ? latest.mutation !== mutation || latest.version !== row.version + 1
        : latest.version !== row.version || latest.mutation !== row.mutation
    ) {
      if (latest.version > row.version) {
        p.conflict = latest;
        if (!write(p)) return "storage";
      }
      return "stale";
    }
    // Keep the conflict intact until both requested local records are durable.
    if (both && backup && !restore(backup)) return "storage";
    const next = { owner, ...latest, pending: false };
    const json = JSON.stringify(next);
    localStorage.setItem(key(p), json);
    if (localStorage.getItem(key(p)) !== json) return "peer";
    delete p.conflict;
    delete p.editedAt;
    Object.assign(p, next);
    seen.set(p, json);
    if (!cloud.some((x) => x.conflict))
      status = cloud.some((x) => x.pending)
        ? "Saving…|Сохранение…"
        : "Synced|Сохранено";
    notify(current === p);
    return "ok";
  } catch {
    return "storage";
  } finally {
    if (session === epoch) {
      busy = false;
      if (cloud.some((x) => x.pending && !x.conflict)) schedule();
    }
  }
}
async function sync() {
  if (!owner || busy) return;
  if (!navigator.onLine) return state("Offline|Нет сети");
  busy = true;
  const session = epoch;
  const changes = cloud
    .filter((p) => p.pending && !p.conflict)
    .map(({ id, version, mutation, document }) => ({
      id,
      version,
      mutation,
      document: structuredClone(document),
    }));
  try {
    const rows = await rpc(owner, changes);
    if (session !== epoch) return;
    let reload = false,
      failed = false;
    for (const row of rows) {
      let p = cloud.find((p) => p.id === row.id);
      if (!p) {
        p = { owner, ...row };
        cloud.push(p);
      } else {
        if (row.version <= p.version || row.version <= p.conflict?.version)
          continue;
        if (
          merge(
            p,
            row,
            changes.find((c) => c.id === row.id),
          ) &&
          current === p
        )
          reload = true;
      }
      if (!write(p)) failed = true;
    }
    if (!failed)
      status = cloud.some((p) => p.conflict)
        ? "Conflict|Конфликт"
        : cloud.some((p) => p.pending)
          ? "Saving…|Сохранение…"
          : "Synced|Сохранено";
    notify(reload);
  } catch (e) {
    if (session === epoch)
      state(
        e.message === "session"
          ? "Sign in again|Войдите заново"
          : "Sync error · retry|Ошибка синхронизации · повторить",
      );
  } finally {
    if (session === epoch) {
      busy = false;
      if (
        cloud.some(
          (p) =>
            p.pending &&
            !p.conflict &&
            !changes.some((c) => c.mutation === p.mutation),
        )
      )
        schedule();
    }
  }
}
export { sync };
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
