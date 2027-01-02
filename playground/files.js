import { jsonbBytes, limit, tooLarge } from "./size.js";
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
  epoch = 0;
export const list = () =>
  [...cloud, ...guest].filter((p) => p.document || p.conflict || p.pending);
export function make(name, initial = [], account = owner) {
  const document = { name, files: {}, links: [], layout: {}, settings: {} };
  for (const f of initial)
    document.files[uuid()] = { time: Date.now(), target: "", ...f };
  const p = { id: uuid(), owner: account, version: 0, document };
  (account ? cloud : guest).push(p);
  return p;
}
const key = (p) => prefix + p.owner + ":" + p.id;
const seen = new WeakMap(),
  failed = new Set(),
  writing = new WeakSet();
const tab = uuid();
const journal = "dc-lang-web:draft:" + path + ":";
const storageError = "Storage unavailable|Хранилище недоступно";
const locked = (name, fn) =>
  typeof window === "undefined" ? fn() : navigator.locks.request(name, fn);
function put(k, json) {
  localStorage.setItem(k, json);
  if (localStorage.getItem(k) !== json) throw Error("storage");
}
// Do not store the same large document twice until a subsequent edit
// actually diverges from the packet on the wire.
function encode(p) {
  return JSON.stringify(
    p.sent && p.sent.mutation === p.mutation
      ? { ...p, document: p.sent.document, sent: true }
      : p,
  );
}
function decode(data) {
  const p = JSON.parse(data);
  if (p.sent === true) {
    const { id, version, mutation, document } = p;
    p.sent = { id, version, mutation, document: structuredClone(document) };
  }
  // Older clients could queue a packet the SQL trigger cannot accept.
  if (p.sent?.document && jsonbBytes(p.sent.document) > limit) delete p.sent;
  return p;
}
function persist(p, next = p) {
  const json = encode(next);
  put(key(p), json);
  seen.set(p, json);
  failed.delete(p);
}
function replace(p, next) {
  for (const field of Object.keys(p)) delete p[field];
  Object.assign(p, next);
}
function failure(p) {
  failed.add(p);
  state(storageError);
  return false;
}
// A tab can close before its lock is granted. Journal the last local edit
// synchronously under a private key, then promote it under the project lock.
function promote(k) {
  const data = localStorage.getItem(k);
  if (!data) return;
  const { base, next } = JSON.parse(data);
  if (!k.startsWith(journal + next.owner + ":" + next.id + ":"))
    throw Error("draft");
  const stored = localStorage.getItem(key(next));
  const peer = stored && decode(stored);
  if (peer && peer.mutation !== next.mutation) {
    // An acknowledgement can advance the base while this tab is typing.
    next.version = peer.version;
    next.accepted_at = peer.accepted_at;
    next.sent = peer.sent;
    next.conflict =
      peer.mutation === base ? peer.conflict : { ...peer, tab: true };
  }
  if (peer?.mutation !== next.mutation) put(key(next), encode(next));
  if (localStorage.getItem(k) === data) localStorage.removeItem(k);
}
function refresh(p) {
  if (writing.has(p) || failed.has(p)) return;
  const data = localStorage.getItem(key(p));
  if (!data || data === seen.get(p)) return;
  const next = decode(data);
  const reload = current === p && next.mutation !== p.mutation;
  if (next.mutation === p.mutation) next.document = p.document;
  if (!next.pending || next.mutation !== p.mutation) errors.delete(p);
  replace(p, next);
  seen.set(p, data);
  if (p.pending && !p.conflict) schedule(p);
  updateStatus();
  notify(reload);
}
function flush(p, k) {
  if (writing.has(p)) return;
  writing.add(p);
  locked(key(p), () => {
    try {
      promote(k);
      writing.delete(p);
      if ((p.owner ? cloud : guest).includes(p)) refresh(p);
    } catch {
      writing.delete(p);
      failure(p);
    }
  });
}
function write(p) {
  try {
    if (typeof window !== "undefined" && !navigator.locks) return failure(p);
    if (!seen.has(p) && !localStorage.getItem(key(p))) {
      // A new random project ID has no other writers yet.
      persist(p);
    } else {
      const k = journal + p.owner + ":" + p.id + ":" + tab;
      const base = JSON.parse(seen.get(p) || "{}").mutation;
      // The locked canonical record supplies the acknowledged base, any
      // in-flight packet and the peer conflict when the draft is promoted.
      put(
        k,
        JSON.stringify({
          base,
          next: { ...p, sent: undefined, conflict: undefined },
        }),
      );
      failed.delete(p);
      flush(p, k);
    }
    return true;
  } catch {
    return failure(p);
  }
}
function state(s) {
  if (status === s) return;
  status = s;
  notify(false);
}
function mark(p, operation) {
  delete p.choice;
  p.editedAt = Date.now();
  p.mutation = uuid();
  if (p.owner) {
    if (p.document)
      p.document.revisionInfo = {
        editedAt: p.editedAt,
        operation,
        mutation: p.mutation,
      };
    p.pending = true;
    p.since ??= p.editedAt;
    p.due = Math.min(p.since + 4000, p.editedAt + 750);
  }
}
export function changed(p = current, operation = "project") {
  mark(p, operation);
  const ok = write(p);
  if (ok && p.owner) schedule(p);
  updateStatus();
  return ok;
}
// Imports have a review step. Commit one complete record only if that
// exact revision is still current, including after a cross-tab update.
export async function commitImport(
  account,
  p,
  expected,
  document,
  { signal, operation = "restore" } = {},
) {
  const session = epoch;
  const id = p?.id ?? uuid();
  const nextKey = key({ id, owner: p?.owner ?? account });
  return locked(nextKey, () => {
    if (
      signal?.aborted ||
      session !== epoch ||
      account !== owner ||
      (p &&
        (!list().includes(p) ||
          p.conflict ||
          writing.has(p) ||
          failed.has(p) ||
          p.mutation !== expected ||
          localStorage.getItem(nextKey) !== seen.get(p)))
    )
      return "stale";
    const next = p
      ? { ...p, document }
      : { id, owner: account, version: 0, document };
    if (!document) next.deletedName = p.document.name;
    mark(next, operation);
    const item = p ?? next;
    try {
      persist(item, next);
    } catch {
      return "storage";
    }
    if (p) replace(p, next);
    else (account ? cloud : guest).push(item);
    errors.delete(item);
    schedule(item);
    updateStatus();
    notify(current === item && !document);
    return item;
  });
}
function observe(k) {
  for (const account of new Set(["", owner])) {
    if (!k.startsWith(prefix + account + ":")) continue;
    const records = account ? cloud : guest;
    const p = records.find((x) => key(x) === k);
    if (p) return refresh(p);
    const data = localStorage.getItem(k);
    if (!data) return;
    const next = decode(data);
    if (next.owner !== account || key(next) !== k) return;
    records.push(next);
    seen.set(next, data);
    if (next.pending) schedule(next);
    updateStatus();
    notify(false);
  }
}
function wake() {
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith(prefix)) observe(k);
  } catch {
    state(storageError);
  }
}
function read(account) {
  const records = account ? cloud : guest;
  records.length = 0;
  try {
    for (const k of Object.keys(localStorage))
      if (k.startsWith(prefix + account + ":")) {
        try {
          const data = localStorage[k];
          const p = decode(data);
          if (p.owner === account && key(p) === k) {
            seen.set(p, data);
            records.push(p);
          }
        } catch {}
      }
    if (typeof window !== "undefined" && navigator.locks) {
      for (const k of Object.keys(localStorage))
        if (k.startsWith(journal + account + ":")) {
          const { next } = JSON.parse(localStorage[k]);
          locked(key(next), () => {
            try {
              promote(k);
              observe(key(next));
            } catch {
              state(storageError);
            }
          });
        }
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
  addEventListener("storage", ({ key: k }) => {
    if (k?.startsWith(prefix)) observe(k);
  });
  addEventListener("beforeunload", (event) => {
    if (failed.size) {
      event.preventDefault();
      event.returnValue = true;
    }
  });
  addEventListener("pageshow", wake);
  addEventListener("focus", wake);
  addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      wake();
      sync(false);
    }
  });
  addEventListener("online", () => {
    wake();
    sync();
  });
  addEventListener("offline", () => owner && state("Offline|Нет сети"));
  setInterval(() => poll(), 20000);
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
  caption,
) {
  const id = files.get(name)?.id || uuid();
  const f = { name, source, target: target ?? "", imported, time: Date.now() };
  files.set(name, { ...f, id });
  current.document.files[id] = f;
  if (caption)
    (current.document.settings[id + ":" + target] ??= {}).caption = caption;
  return changed(current, "file");
}
const timers = new Map(),
  active = new Set(),
  errors = new Map();
let polling = false;
const waiting = "Waiting|Ожидание",
  saving = "Saving…|Сохранение…",
  synced = "Synced|Сохранено",
  offline = "Offline|Нет сети",
  conflict = "Conflict|Конфликт",
  retry = "Sync error · retry|Ошибка синхронизации · повторить";
const sizes = new WeakMap();
function oversized(p) {
  if (!p.pending || !p.document) return false;
  if (sizes.get(p)?.mutation !== p.mutation)
    sizes.set(p, {
      mutation: p.mutation,
      over: jsonbBytes(p.document) > limit,
    });
  return sizes.get(p)?.over;
}
export function progress(p) {
  if (oversized(p)) return tooLarge;
  if (failed.has(p)) return storageError;
  if (p.conflict) return conflict;
  if (!p.owner) return "";
  if (!navigator.onLine) return offline;
  if (errors.has(p)) return errors.get(p);
  if (active.has(p)) return saving;
  return p.pending ? waiting : synced;
}
function updateStatus() {
  const items = [...cloud, ...guest];
  const states = items.map(progress);
  state(
    [
      tooLarge,
      storageError,
      conflict,
      offline,
      "Sign in again|Войдите заново",
      retry,
      saving,
      waiting,
    ].find((s) => states.includes(s)) ||
      errors.get(null) ||
      (owner ? synced : ""),
  );
}
export function account(id, send) {
  if (id === owner) return;
  epoch++;
  for (const timer of timers.values()) clearTimeout(timer);
  timers.clear();
  errors.clear();
  active.clear();
  polling = false;

  owner = id;
  rpc = send;
  cloud.length = 0;
  if (id) {
    read(id);
    // Keep an unsaved draft in memory across a session change, isolated
    // from every other account. Retry only after its owner returns.
    for (const draft of failed)
      if (draft.owner === id) {
        const index = cloud.findIndex((p) => p.id === draft.id);
        if (index < 0) cloud.push(draft);
        else cloud[index] = draft;
      }
  }
  status = id ? "Loading…|Загрузка…" : "";
  if ([...guest, ...cloud].some((p) => failed.has(p) || p.conflict))
    updateStatus();
  notify(id ? "login" : true);
  if (id) {
    const session = epoch;
    timers.set(
      null,
      setTimeout(() => {
        if (session === epoch) sync(false);
      }, 750),
    );
  }
}
function schedule(p, delay) {
  clearTimeout(timers.get(p));
  if (
    !cloud.includes(p) ||
    (!p.sent && oversized(p)) ||
    !p.pending ||
    p.conflict ||
    !navigator.onLine ||
    active.has(p)
  )
    return;
  timers.set(
    p,
    setTimeout(
      () => sendProject(p, false),
      delay ?? Math.max(0, (p.due || 0) - Date.now()),
    ),
  );
}
function errorText(e) {
  return e.message === "session" ? "Sign in again|Войдите заново" : retry;
}
// A write RPC returns the whole account. Only consume its own project:
// rows for other projects may predate concurrent acknowledgements.
async function applyRow(row, session) {
  if (session !== epoch) return;
  let p = cloud.find((x) => x.id === row.id);
  if (!p) {
    p = { owner, ...row };
    cloud.push(p);
  }
  return locked(key(p), () => {
    if (session !== epoch) return;
    refresh(p);
    if (writing.has(p) || failed.has(p) || p.conflict?.tab) return;
    if (
      seen.has(p) &&
      (row.version <= p.version || row.version <= p.conflict?.version)
    )
      return;
    const next = { ...p };
    const reload = merge(next, row, p.sent);
    delete next.sent;
    try {
      persist(p, next);
    } catch {
      return failure(p);
    }
    replace(p, next);
    notify(reload && current === p);
  });
}
async function sendProject(p, force) {
  if (
    !cloud.includes(p) ||
    (!p.sent && oversized(p)) ||
    active.has(p) ||
    !navigator.onLine ||
    p.conflict ||
    !p.pending ||
    failed.has(p)
  )
    return;
  const session = epoch;
  clearTimeout(timers.get(p));
  active.add(p);
  errors.delete(p);
  updateStatus();
  try {
    await locked("rpc:" + key(p), async () => {
      if (session !== epoch) return;
      const packet = await locked(key(p), () => {
        if (session !== epoch) return;
        refresh(p);
        if (
          !p.pending ||
          p.conflict ||
          writing.has(p) ||
          failed.has(p) ||
          (!force && p.due > Date.now())
        )
          return;
        if (!p.sent && oversized(p)) return;
        if (!p.sent) {
          const { id, version, mutation, document } = JSON.parse(seen.get(p));
          const sent = {
            id,
            version,
            mutation,
            document: structuredClone(document),
          };
          const next = { ...p, sent };
          delete next.since;
          delete next.due;
          try {
            persist(p, next);
          } catch {
            return failure(p);
          }
          replace(p, next);
        }
        return structuredClone(p.sent);
      });
      if (!packet || session !== epoch) return;
      const rows = await rpc(owner, [packet]);
      const row = rows.find((r) => r.id === p.id);
      if (!row || row.version <= packet.version) throw Error("missing");
      await applyRow(row, session);
    });
  } catch (e) {
    if (session === epoch) errors.set(p, errorText(e));
  } finally {
    if (session === epoch) {
      active.delete(p);
      if (!failed.has(p)) schedule(p, errors.has(p) ? 5000 : undefined);
      updateStatus();
      notify(false);
    }
  }
}
export async function sync(force = true) {
  if (force) {
    for (const p of [...guest, ...cloud]) if (failed.has(p)) write(p);
  }
  if (!owner || !navigator.onLine) return updateStatus();
  clearTimeout(timers.get(null));
  const queue = cloud.filter((p) => p.pending && !p.conflict && !failed.has(p));
  if (queue.length) {
    updateStatus();
    return Promise.all(queue.map((p) => sendProject(p, force)));
  }
  return poll();
}
async function poll() {
  if (!owner || !navigator.onLine || polling) return;
  polling = true;
  const session = epoch;
  errors.delete(null);
  try {
    const rows = await rpc(owner, []);
    for (const row of rows) await applyRow(row, session);
  } catch (e) {
    if (session === epoch) errors.set(null, errorText(e));
  } finally {
    if (session === epoch) {
      polling = false;
      updateStatus();
      notify(false);
    }
  }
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
const recoveryPrefix = (account = owner) =>
  prefix + "recovery:" + account + ":";
export function recoveries() {
  const result = [];
  try {
    for (const k of Object.keys(localStorage)) {
      if (!k.startsWith(recoveryPrefix()) && !k.startsWith(recoveryPrefix("")))
        continue;
      const item = JSON.parse(localStorage.getItem(k));
      if ((item?.owner === owner || item?.owner === "") && item.document)
        result.push(item);
    }
  } catch {}
  return result;
}
export function restore(item) {
  if (item.owner !== owner && item.owner !== "") return false;
  const copy = make(item.document.name, [], item.owner);
  copy.document = structuredClone(item.document);
  copy.document.name += " (2)";
  if (!changed(copy, "restore")) {
    const records = item.owner ? cloud : guest;
    records.splice(records.indexOf(copy), 1);
    failed.delete(copy);
    return false;
  }
  try {
    localStorage.removeItem(recoveryPrefix(item.owner) + item.id);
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
    (p.owner ? cloud : guest).includes(p) &&
    row &&
    comparisonKey(p) === expected;
  if (!valid()) return "stale";
  if (local && !row.tab && p.document && jsonbBytes(p.document) > limit)
    return "size";
  if (active.has(p) || (!row.tab && !navigator.onLine)) return "retry";
  active.add(p);
  return locked("rpc:" + key(p), async () => {
    try {
      if (!valid()) return "stale";
      // Persist the exact pair before attempting a conditional server write.
      const unchanged = () => localStorage.getItem(key(p)) === seen.get(p);
      if (!unchanged()) return "peer";
      if (writing.has(p) || failed.has(p)) return "storage";
      const other = local ? row.document : p.document;
      let backup;
      if (other) {
        backup = {
          owner: p.owner,
          id: p.id + ":" + (local ? row.mutation : p.mutation),
          version: local ? row.version : p.version,
          side: local ? "cloud" : "local",
          document: other,
        };
        const data = JSON.stringify(backup),
          k = recoveryPrefix(p.owner) + backup.id;
        localStorage.setItem(k, data);
        if (localStorage.getItem(k) !== data) return "storage";
      }
      if (row.tab)
        return await locked(key(p), () => {
          if (!valid() || !unchanged() || writing.has(p)) return "peer";
          if (both && backup && !restore(backup)) return "storage";
          const next = local ? { ...p, conflict: row.conflict } : { ...row };
          delete next.tab;
          persist(p, next);
          replace(p, next);
          notify(current === p);
          return "ok";
        });
      // Retrying an unconfirmed choice must not create another operation.
      const mutation =
        p.choice?.expected === expected ? p.choice.mutation : uuid();
      if (local && p.choice?.expected !== expected) {
        const saved = await locked(key(p), () => {
          if (!valid() || !unchanged() || writing.has(p)) return false;
          const choice = { expected, mutation };
          persist(p, { ...p, choice });
          p.choice = choice;
          return true;
        });
        if (!saved || !valid()) return "stale";
      }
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
      return await locked(key(p), () => {
        if (!valid()) return "stale";
        if (!unchanged() || writing.has(p)) return "peer";
        const latest = rows.find((r) => r.id === p.id);
        if (!latest) return "retry";
        if (
          local
            ? latest.mutation !== mutation || latest.version !== row.version + 1
            : latest.version !== row.version || latest.mutation !== row.mutation
        ) {
          if (latest.version > row.version) {
            persist(p, { ...p, conflict: latest });
            p.conflict = latest;
          }
          return "stale";
        }
        // Keep the conflict intact until both requested local records are durable.
        if (both && backup && !restore(backup)) return "storage";
        const next = { owner, ...latest, pending: false };
        persist(p, next);
        replace(p, next);
        notify(current === p);
        return "ok";
      });
    } catch {
      return "storage";
    } finally {
      if (session === epoch) {
        active.delete(p);
        schedule(p);
        updateStatus();
      }
    }
  });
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
