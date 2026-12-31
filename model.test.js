import assert from "node:assert/strict";
import { test } from "node:test";
globalThis.location = { pathname: "/dc-lang-web/" };
globalThis.localStorage = {
  getItem(k) {
    return this[k];
  },
  setItem(k, v) {
    this[k] = v;
  },
};
globalThis.addEventListener = () => {};
Object.defineProperty(navigator, "onLine", { value: true, writable: true });
const store = await import("./playground/files.js");
test("version acknowledgements preserve newer edits and stale writes retain both versions", () => {
  const p = {
    version: 1,
    pending: true,
    mutation: "next",
    document: { name: "local" },
  };
  store.merge(p, { version: 2, mutation: "first" }, { mutation: "first" });
  assert(p.pending);
  assert.equal(p.version, 2);
  store.merge(p, { version: 3, mutation: "next" });
  assert(!p.pending);
  p.pending = true;
  store.merge(p, { version: 4, mutation: "remote", document: null });
  assert.equal(p.document.name, "local");
  assert.equal(p.conflict.document, null);
});
test("offline queue, logout during request, owner isolation, retries and conflict copies", async () => {
  const realInterval = globalThis.setInterval;
  globalThis.setInterval = () => {};
  store.init(
    (s) => s,
    [],
    () => {},
  );
  globalThis.setInterval = realInterval;
  const rows = new Map();
  let requests = 0,
    lost = true;
  const rpc = async (actor, changes) => {
    requests++;
    for (const c of changes) {
      assert.equal(actor, "one");
      if ((rows.get(c.id)?.version || 0) === c.version)
        rows.set(c.id, { ...c, version: c.version + 1 });
    }
    if (lost) {
      lost = false;
      throw Error("network");
    }
    return [...rows.values()];
  };
  store.account("one", rpc);
  const p = store.make("local");
  store.select(p);
  navigator.onLine = false;
  store.saveFile("Demo", "content", "A");
  await store.sync();
  assert.equal(requests, 0);
  navigator.onLine = true;
  await store.sync();
  assert(p.pending);
  await store.sync();
  assert.equal(p.version, 1);
  assert(!p.pending);
  const remote = rows.get(p.id);
  rows.set(p.id, {
    ...remote,
    mutation: "other",
    version: 2,
    document: { ...remote.document, name: "remote" },
  });
  store.saveFile("Demo", "new", "A");
  await store.sync();
  assert(p.conflict);
  store.resolve(p, false);
  await store.sync();
  assert.equal(rows.size, 2);
  assert.equal(p.document.name, "remote");
  assert.equal(
    Object.values([...rows.values()][1].document.files)[0].source,
    "new",
  );
  rows.set(p.id, {
    ...remote,
    mutation: "deleted",
    version: 3,
    document: null,
  });
  await store.sync();
  assert.equal(p.document, null);
  store.account("", null);
  let finish;
  store.account("one", () => new Promise((r) => (finish = r)));
  const loading = store.sync();
  store.account("two", async (_, changes) => {
    assert.deepEqual(changes, []);
    return [];
  });
  finish([...rows.values()]);
  await loading;
  await store.sync();
  assert(!store.list().some((x) => x.owner === "one"));
  store.account("", null);
});
test("expired sessions keep the local operation for the same owner", async () => {
  store.account("expired", async () => {
    throw Error("session");
  });
  const p = store.make("pending");
  store.changed(p);
  await store.sync();
  assert.match(store.status, /Sign in again/);
  assert(p.pending);
  store.account("", null);
  assert(!store.list().includes(p));
});
