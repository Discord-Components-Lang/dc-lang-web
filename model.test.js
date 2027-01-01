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
  assert.equal(
    await store.resolve(p, false, true, store.comparisonKey(p)),
    "ok",
  );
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

import { largeProject } from "./project-fixture.js";
import { compare, lines } from "./playground/compare.js";
localStorage.removeItem = function (k) {
  delete this[k];
};
test("compare 133/210 with 44/86 by identity, not order or duplicate declaration names", () => {
  const { full, small } = largeProject();
  assert.equal(Object.keys(full.files).length, 133);
  assert.equal(full.links.length, 210);
  assert.equal(small.links.length, 86);
  const delta = compare(small, full);
  assert.equal(delta.files.filter((f) => !f.a).length, 89);
  assert.equal(delta.files.length, 90);
  assert.equal(delta.added.length, 124);
  assert.equal(delta.removed.length, 0);
  assert.equal(delta.layout.length, 89);
  assert.equal(delta.settings.length, 1);
  assert.deepEqual(
    lines("first\nold", "first\nnew").map((c) => c.sign),
    [" ", "−", "+"],
  );
  small.links.reverse();
  small.links.push({ ...small.links[0] });
  assert.equal(compare(small, full).removed.length, 1);
  assert.equal(compare(null, full).added.length, 210);
});
function fixtureAccount(owner, local, remote) {
  const rows = new Map();
  const rpc = async (_, changes) => {
    for (const c of changes)
      if ((rows.get(c.id)?.version || 0) === c.version)
        rows.set(c.id, { ...c, version: c.version + 1 });
    return structuredClone([...rows.values()]);
  };
  store.account(owner, rpc);
  const p = store.make("local");
  p.document = local;
  store.changed(p);
  rows.set(p.id, { id: p.id, version: 2, mutation: "other", document: remote });
  return { p, rows, rpc };
}
for (const local of [false, true])
  for (const both of [false, true])
    test(
      "reload and recover 133/44 snapshots local=" + local + " both=" + both,
      async () => {
        const { full, small } = largeProject();
        const owner = "case" + local + both;
        const { p, rows, rpc } = fixtureAccount(owner, full, small);
        await store.sync();
        const id = p.id;
        assert.equal(
          await store.resolve(p, local, both, store.comparisonKey(p)),
          "ok",
        );
        await store.sync();
        store.account("", null);
        assert.equal(store.recoveries().length, 0);
        store.account(owner, rpc);
        assert.equal(store.recoveries().length, both ? 0 : 1);
        if (!both) assert(store.restore(store.recoveries()[0]));
        await store.sync();
        assert.equal(rows.size, 2);
        store.account("", null);
        store.account(owner, rpc);
        const items = store.list().filter((x) => x.owner === owner);
        assert.equal(items.length, 2);
        for (const item of items) {
          const original = item.id === id;
          const expected = original === local ? full : small;
          assert.deepEqual(item.document.files, expected.files);
          assert.deepEqual(item.document.links, expected.links);
          assert.deepEqual(rows.get(item.id).document, item.document);
        }
        store.account("", null);
      },
    );
test("quota failure and stale choice preserve the conflict, including remote deletion", async () => {
  const { p, rows } = fixtureAccount("quota", largeProject().full, null);
  await store.sync();
  const token = store.comparisonKey(p);
  const write = localStorage.setItem;
  try {
    localStorage.setItem = (k, v) => {
      if (k.includes(":recovery:")) throw Error("quota");
      write.call(localStorage, k, v);
    };
    assert.equal(await store.resolve(p, false, true, token), "storage");
    assert(p.conflict);
    assert.equal(rows.get(p.id).version, 2);
  } finally {
    localStorage.setItem = write;
  }
  rows.get(p.id).version++;
  assert.equal(await store.resolve(p, true, true, token), "stale");
  assert.equal(p.conflict.version, 3);
  assert.equal(
    await store.resolve(p, false, false, store.comparisonKey(p)),
    "ok",
  );
  assert.equal(p.document, null);
  assert.equal(store.recoveries()[0].document.links.length, 210);
  store.account("", null);
});
test("measure a burst of 36 link edits with the normal save timer", async () => {
  const { full } = largeProject();
  const batch = full.links.splice(-36);
  const writes = localStorage.setItem;
  let count = 0,
    calls = 0,
    sent = 0;
  let done;
  const ack = new Promise((r) => (done = r));
  store.account("metrics", async (_, changes) => {
    calls++;
    sent += changes.length;
    done();
    return changes.map((c) => ({ ...c, version: 1 }));
  });
  const p = store.make("metrics");
  p.document = full;
  localStorage.setItem = (k, v) => {
    count++;
    writes.call(localStorage, k, v);
  };
  const start = performance.now();
  try {
    for (const link of batch) {
      full.links.push(link);
      store.changed(p, "link");
    }
    await ack;
    await new Promise((r) => setImmediate(r));
    console.log("Burst", {
      bytes: Buffer.byteLength(JSON.stringify(full)),
      writes: count,
      calls,
      sent,
      ms: Math.round(performance.now() - start),
    });
    assert.equal(p.version, 1);
    assert.equal(sent, 1);
  } finally {
    localStorage.setItem = writes;
    store.account("", null);
  }
});
test("local deletion, lost response and retry never drop the last live snapshot", async () => {
  const { full } = largeProject();
  const { p, rows, rpc } = fixtureAccount("lost", null, full);
  await store.sync();
  const id = p.id;
  store.account("", null);
  store.account("lost", async (actor, changes) => {
    await rpc(actor, changes);
    throw Error("offline");
  });
  const pending = store.list().find((x) => x.id === id);
  assert.equal(
    await store.resolve(pending, true, true, store.comparisonKey(pending)),
    "retry",
  );
  assert.equal(pending.conflict.document.links.length, 210);
  assert.equal(rows.get(id).document, null);
  store.account("", null);
  store.account("lost", rpc);
  await store.sync();
  const current = store.list().find((x) => x.id === id);
  assert.equal(current.conflict.document, null);
  assert.equal(
    await store.resolve(current, false, false, store.comparisonKey(current)),
    "ok",
  );
  assert(store.restore(store.recoveries()[0]));
  await store.sync();
  assert.equal(
    [...rows.values()].find((x) => x.id !== id).document.links.length,
    210,
  );
  store.account("", null);
});
