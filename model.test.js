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
  const { full } = largeProject();
  const abort = new AbortController();
  abort.abort();
  assert.equal(
    await store.commitImport("expired", p, p.mutation, full, {
      signal: abort.signal,
    }),
    "stale",
  );
  assert.deepEqual(p.document.files, {});
  assert.equal(await store.commitImport("expired", p, p.mutation, full), p);
  await store.sync();
  assert.match(store.status, /Sign in again/);
  assert(p.pending);
  store.account("", null);
  assert(!store.list().includes(p));
  store.account("expired", async (actor, changes) =>
    changes.map((c) => ({ ...c, version: c.version + 1 })),
  );
  await store.sync();
  const resumed = store.list().find((x) => x.id === p.id);
  assert.equal(resumed.version, 1);
  assert.equal(Object.keys(resumed.document.files).length, 133);
  assert(!resumed.pending);
  store.account("", null);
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
    assert.equal(calls, 1);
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

test("one immutable packet per project, latest edit follows a lost reply across restart", async () => {
  const calls = [];
  let release, started;
  const gate = new Promise((resolve) => (started = resolve));
  const remote = new Map();
  const rpc = async (_, [packet]) => {
    calls.push(packet);
    if ((remote.get(packet.id)?.version || 0) === packet.version)
      remote.set(packet.id, { ...packet, version: packet.version + 1 });
    if (calls.length === 1) {
      started();
      await new Promise((resolve) => (release = resolve));
      throw Error("lost");
    }
    return [...remote.values()];
  };
  store.account("flight", rpc);
  let p = store.make("original");
  store.changed(p);
  const inflight = store.sync();
  await gate;
  for (let i = 1; i <= 36; i++) {
    p.document.name = "edit" + i;
    store.changed(p, "rename");
  }
  await store.sync();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].document.name, "original");
  release();
  await inflight;
  store.account("", null);
  store.account("flight", rpc);
  p = store.list().find((x) => x.owner === "flight");
  await store.sync();
  assert.deepEqual(calls[1], calls[0]);
  assert.equal(p.version, 1);
  assert.equal(p.document.name, "edit36");
  assert(!p.conflict && p.pending);
  await store.sync();
  assert.equal(calls[2].version, 1);
  assert.notEqual(calls[2].mutation, calls[1].mutation);
  assert.equal(remote.get(p.id).document.name, "edit36");
  assert.equal(p.version, 2);
  assert(!p.pending && !p.sent);
  store.account("", null);
});

test("continuous input has a deadline; an invalid project cannot block a bulk edit", async () => {
  const calls = [];
  store.account("separate", async (_, changes) => {
    calls.push(changes);
    if (changes[0].document.name === "bad") throw Error("invalid");
    return changes.map((c) => ({ ...c, version: 1 }));
  });
  const a = store.make("bad"),
    b = store.make("bulk");
  store.changed(a);
  const now = Date.now;
  try {
    let time = now();
    Date.now = () => time;
    const start = time;
    for (let i = 0; i < 8; i++) {
      store.changed(a);
      time += 500;
    }
    assert(a.due <= start + 4000);
  } finally {
    Date.now = now;
  }
  b.document = largeProject().full;
  store.changed(b, "layout");
  await store.sync();
  assert.deepEqual(
    calls.map((x) => x.length),
    [1, 1],
  );
  assert.equal(b.version, 1);
  assert(!b.pending && a.pending);
  assert.match(store.progress(a), /retry/);
  assert.equal(
    calls.find(([x]) => x.id === b.id)[0].document.links.length,
    210,
  );
  store.account("", null);
});

test("offline reload, stale tab and quota denial preserve both drafts", async () => {
  const peer = await import("./playground/files.js?second");
  const rpc = async () => {
    throw Error("unexpected");
  };
  navigator.onLine = false;
  store.account("tabs", rpc);
  const p = store.make("initial");
  store.changed(p);
  peer.account("tabs", rpc);
  const other = peer.list().find((x) => x.id === p.id);
  p.document.name = "left";
  store.changed(p);
  other.document.name = "right";
  peer.changed(other);
  assert.equal(other.conflict.document.name, "left");
  assert.equal(other.document.name, "right");
  peer.account("", null);
  store.account("", null);
  store.account("tabs", rpc);
  const reopened = store.list().find((x) => x.id === p.id);
  assert(reopened.conflict.tab);
  assert.equal(
    await store.resolve(reopened, false, true, store.comparisonKey(reopened)),
    "ok",
  );
  assert.equal(reopened.document.name, "left");
  assert(store.list().some((x) => x.document?.name === "right (2)"));
  const write = localStorage.setItem;
  try {
    localStorage.setItem = () => {
      throw Error("quota");
    };
    reopened.document.name = "unsaved";
    assert.equal(store.changed(reopened), false);
    assert.match(store.status, /Storage/);
    assert.equal(reopened.document.name, "unsaved");
  } finally {
    localStorage.setItem = write;
    store.account("", null);
    navigator.onLine = true;
  }
});

test("two devices with separate offline stores converge through explicit comparison", async () => {
  const laptop = await import("./playground/files.js?laptop");
  const phone = await import("./playground/files.js?phone");
  const original = globalThis.localStorage;
  const device = () => ({
    getItem: original.getItem,
    setItem: original.setItem,
    removeItem: original.removeItem,
  });
  const first = device(),
    second = device();
  let row;
  const rpc = async (_, changes) => {
    for (const c of changes)
      if (c.version === (row?.version || 0))
        row = { ...c, version: c.version + 1 };
    return [structuredClone(row)];
  };
  try {
    globalThis.localStorage = first;
    laptop.account("pair", rpc);
    const p = laptop.make("shared");
    laptop.changed(p);
    await laptop.sync();
    globalThis.localStorage = second;
    phone.account("pair", rpc);
    await phone.sync();
    const q = phone.list()[0];
    navigator.onLine = false;
    q.document.name = "mobile";
    phone.changed(q, "rename");
    phone.account("", null);
    globalThis.localStorage = first;
    navigator.onLine = true;
    p.document.name = "desktop";
    laptop.changed(p, "rename");
    await laptop.sync();
    globalThis.localStorage = second;
    phone.account("pair", rpc);
    await phone.sync();
    const reopened = phone.list()[0];
    assert.equal(reopened.conflict.document.name, "desktop");
    assert.equal(reopened.document.name, "mobile");
    assert.equal(
      await phone.resolve(reopened, true, false, phone.comparisonKey(reopened)),
      "ok",
    );
    assert.equal(phone.recoveries()[0].document.name, "desktop");
    globalThis.localStorage = first;
    await laptop.sync();
    assert.equal(p.version, 3);
    assert.equal(p.document.name, "mobile");
  } finally {
    laptop.account("", null);
    phone.account("", null);
    navigator.onLine = true;
    globalThis.localStorage = original;
  }
});

import { pack, unpack, planLinks } from "./playground/exchange.js";
import { jsonbBytes, limit, tooLarge } from "./playground/size.js";
import { readFileSync } from "node:fs";
const english = (s) => s.split("|")[0];
test("project and graph v1, legacy downloads and private fields", () => {
  const example = (kind) =>
    readFileSync("exchange/" + kind + ".example.json", "utf8");
  const doc = unpack(example("project"), false, english);
  const graph = unpack(example("graph"), true, english);
  const id = Object.keys(doc.files)[0];
  const p = {
    id,
    owner: "secret",
    version: 42,
    mutation: "secret",
    document: { ...doc, revisionInfo: "secret", current: "secret" },
  };
  const json = JSON.stringify(pack(p));
  assert(!json.includes("secret"));
  assert.deepEqual(unpack(json, false, english), doc);
  assert.deepEqual(unpack(JSON.stringify(pack(p, true)), true, english), graph);
  delete p.owner;
  assert.deepEqual(unpack(JSON.stringify(p), false, english), doc);
  for (const extra of [
    { version: 9 },
    { owner: "secret" },
    { files: [] },
    { layout: { missing: {} } },
    { links: [{}] },
  ])
    assert.throws(() =>
      unpack(JSON.stringify({ ...JSON.parse(json), ...extra }), false, english),
    );
  const cards = ["Start", "Form"].map((name, i) => ({
    name,
    key: id + ":" + name,
    file: doc.files[id],
    kind: i ? "modal" : "message",
  }));
  const plan = (links, items = cards) =>
    planLinks(doc, links, items, true, english);
  assert.equal(doc.links[1].to, "back");
  assert.equal(graph.links[1].to, "back");
  for (const [data, onlyGraph] of [
    [JSON.parse(json), false],
    [graph, true],
  ]) {
    for (const invalid of [{ from: "back" }, { to: "previous" }, { to: null }])
      assert.throws(() =>
        unpack(
          JSON.stringify({
            ...data,
            links: [{ ...data.links[1], ...invalid }],
          }),
          onlyGraph,
          english,
        ),
      );
  }
  const option = graph.links[2];
  const variants = [
    { ...option, value: "other" },
    { ...option, custom_id: "other" },
  ];
  assert.equal(plan(variants).added.length, 2);
  assert.match(plan([option, option]).issues.join(), /Duplicate/);
  assert.match(
    plan([{ ...option, to: option.from }]).issues.join(),
    /Different target/,
  );
  for (const field of ["custom_id", "value"])
    assert.throws(() =>
      unpack(
        JSON.stringify({ ...graph, links: [{ ...option, [field]: "" }] }),
        true,
        english,
      ),
    );
  graph.links[0].from.id = crypto.randomUUID();
  assert.deepEqual(plan(graph.links).issues, []);
  assert.equal(plan(graph.links).added.length, 0);
  assert.match(
    plan(graph.links, [...cards, cards[0]]).issues.join(),
    /Ambiguous/,
  );
  assert.match(
    plan([...graph.links, ...graph.links]).issues.join(),
    /Duplicate/,
  );
  graph.links[0].to = graph.links[0].from;
  assert.match(plan(graph.links).issues.join(), /Different target/);
});
test("jsonb UTF-8 limit, atomic import, stale undo and quota", async () => {
  assert.equal(
    jsonbBytes({ a: [1e-7, -1.23e21, "Я,:🦀"] }),
    Buffer.byteLength('{"a": [0.0000001, -1230000000000000000000, "Я,:🦀"]}'),
  );
  const s = await import("./playground/files.js?exchange");
  let writes = 0;
  s.account("size", async (_, items) => {
    writes += items.length;
    return items.map((x) => ({ ...x, version: x.version + 1 }));
  });
  try {
    const doc = largeProject().full;
    const p = await s.commitImport("size", null, null, doc);
    const f = Object.values(doc.files)[0],
      old = p.mutation;
    f.source += "a".repeat(limit - jsonbBytes(doc));
    assert.equal(jsonbBytes(doc), limit);
    f.source += "x";
    s.changed(p, "restore");
    assert.equal(jsonbBytes(doc), limit + 1);
    assert(JSON.stringify(doc).length < limit);
    await s.sync();
    assert.equal(writes, 0);
    assert.equal(s.progress(p), tooLarge);
    assert.equal(s.status, tooLarge);
    assert.equal(await s.commitImport("size", p, old, null), "stale");
    f.source = f.source.slice(0, -1);
    s.changed(p, "restore");
    await s.sync();
    assert.equal(writes, 1);
    assert(!p.pending);
    const previous = localStorage.setItem;
    try {
      localStorage.setItem = () => {
        throw Error("quota");
      };
      assert.equal(
        await s.commitImport("size", p, p.mutation, null),
        "storage",
      );
      assert(p.document);
    } finally {
      localStorage.setItem = previous;
    }
  } finally {
    s.account("", null);
  }
});

import {
  fileKey,
  validPath,
  cardTitle,
  heading,
  suggest,
} from "./playground/names.js";
test("Discord titles, path collisions and existing graph keys", () => {
  assert.equal(
    heading("## ** **\n> ### **[Каталог](https://example.org)**\nBody"),
    "Каталог",
  );
  assert.equal(heading(" \n###\n---"), "");
  const taken = new Set(["Imported", "CAFÉ", "03"].map(fileKey));
  assert.equal(suggest("", "", taken), "Imported2");
  assert.equal(suggest("", "Café", taken), "Café (2)");
  assert.equal(suggest("03.json", "Каталог", taken), "03 (2)");
  assert.equal(suggest("..", "Каталог", taken), "Каталог");
  assert.equal(cardTitle("Папка/03-abc", "Каталог"), "03 · Каталог");
  assert.equal(cardTitle("03", "03 · Каталог"), "03 · Каталог");
  for (const name of [
    "",
    "/a",
    "a/",
    "a//b",
    "a/../b",
    "a/./b",
    "a\\b",
    "a:b",
    'a"b',
    "a$b",
  ])
    assert(!validPath(name));
  const { full } = largeProject();
  const [a, b] = Object.values(full.files);
  a.name = "Один/03";
  b.name = "Два/03";
  const updated = structuredClone(full);
  updated.settings[full.links[0].from] = { caption: "Каталог" };
  assert.equal(compare(full, updated).settings.length, 1);
  const backup = () =>
    unpack(
      JSON.stringify(pack({ id: crypto.randomUUID(), document: updated })),
      false,
      english,
    );
  assert.deepEqual(backup(), updated);
  assert.deepEqual(updated.links, full.links);
  Object.values(updated.files)[1].name = "ОДИН/03";
  assert.throws(backup, /duplicate/);
});

import { arrange } from "./playground/layout.js";
test("layout respects obstacles, sizes, sources, cycles and disconnected cards", () => {
  const { full } = largeProject();
  const rects = Object.entries(full.layout).map(([key, pos], i) => ({
    key,
    ...pos,
    w: 500 + i,
    h: 472 + i,
    fixed: i === 2 || i === 37,
  }));
  const run = (input) => arrange(input, full.links);
  const first = run(rects);
  assert.equal(first.size, 131);
  const output = rects.map((r) => ({ ...r, ...first.get(r.key) }));
  assert.deepEqual(run(output), first);
  for (const a of output) {
    if (a.fixed) assert.deepEqual({ x: a.x, y: a.y }, full.layout[a.key]);
    for (const b of output)
      if (a !== b)
        assert(
          a.x + a.w <= b.x ||
            b.x + b.w <= a.x ||
            a.y + a.h <= b.y ||
            b.y + b.h <= a.y,
        );
  }
  const small = arrange(
    "abcdefg".split("").map((key) => ({ key, w: 50, h: 60 })),
    ["ab", "cb", "bd", "db", "ef", "fe"].map(([from, to]) => ({ from, to })),
  );
  assert.equal(small.size, 7);
  assert.equal(small.get("a").x, small.get("c").x);
  assert(
    small.get("a").x < small.get("b").x && small.get("b").x < small.get("d").x,
  );
  assert(small.get("e").x < small.get("f").x);
  const updated = structuredClone(full);
  updated.settings[full.links[0].from] = {
    zone: "Survey",
    collapsed: true,
    pinned: true,
  };
  const reopen = () =>
    unpack(
      JSON.stringify(pack({ id: crypto.randomUUID(), document: updated })),
      false,
      english,
    );
  assert.deepEqual(reopen(), updated);
  assert.equal(compare(full, reopen()).settings.length, 1);
  updated.settings[full.links[0].from].pinned = "yes";
  assert.throws(reopen);
});
test("outcomes distinguish intentional branches, preserve IDs and compare order per action", () => {
  const doc = unpack(
    readFileSync("exchange/project.example.json", "utf8"),
    false,
    english,
  );
  const [first, submit, option, retry] = doc.links;
  const cards = [first.from, first.to].map((key, i) => ({
    key,
    name: key.split(":")[1],
    kind: i ? "modal" : "message",
    file: doc.files[key.split(":")[0]],
  }));
  const plan = (links) =>
    planLinks({ ...doc, links }, null, cards, false, english);
  assert.deepEqual(plan(doc.links).issues, []);
  assert.equal(
    compare(doc, { links: [submit, first, retry, option] }).added.length,
    0,
  );
  const delta = compare(doc, { links: [retry, submit, option, first] });
  assert.deepEqual(
    delta.added.map((e) => e.position),
    [1, 2],
  );
  assert.deepEqual(
    delta.removed.map((e) => e.outcome.id),
    [first.outcome.id, retry.outcome.id],
  );
  for (const other of [
    { ...first, outcome: undefined },
    { ...retry, outcome: { ...first.outcome, name: "Other" } },
    { ...retry, outcome: { ...retry.outcome, name: first.outcome.name } },
  ])
    assert.match(plan([first, other]).issues.join(), /Duplicate/);
  for (const outcome of [
    { id: "bad", name: "A" },
    { id: crypto.randomUUID(), name: " " },
    {},
  ]) {
    const json = JSON.parse(
      readFileSync("exchange/project.example.json", "utf8"),
    );
    json.links[0].outcome = outcome;
    assert.throws(() => unpack(JSON.stringify(json), false, english));
  }
});
