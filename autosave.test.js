import { strict as assert } from "node:assert";
import { largeProject } from "./project-fixture.js";

// Run the model with the browser's real storage events, lock manager and
// page lifetime. No credentials, real accounts or external requests.
export async function testAutosave(browser) {
  const page = await browser.newPage();
  try {
    await page.route("https://autosave.invalid/**", (route) =>
      /\/(files|size)\.js$/.test(route.request().url())
        ? route.fulfill({
            path: "playground" + new URL(route.request().url()).pathname,
            contentType: "text/javascript",
          })
        : route.fulfill({ contentType: "text/html", body: "<!doctype html>" }),
    );
    await page.goto("https://autosave.invalid/");
    const stats = await page.evaluate(async (full) => {
      const store = await import("/files.js");
      let writes = 0,
        calls = 0,
        sent = 0;
      const put = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        writes++;
        put.call(this, k, v);
      };
      const start = performance.now();
      store.account("perf", async (_, changes) => {
        calls++;
        sent += changes.length;
        return changes.map((c) => ({ ...c, version: c.version + 1 }));
      });
      const p = store.make("perf");
      p.document = full;
      const links = full.links.splice(-36);
      for (const link of links) {
        full.links.push(link);
        store.changed(p, "link");
      }
      while (p.pending && performance.now() - start < 5000)
        await new Promise((resolve) => setTimeout(resolve, 10));
      const stats = {
        writes,
        calls,
        sent,
        version: p.version,
        ms: Math.round(performance.now() - start),
      };
      // Navigate away before promotion. The new page must replay the journal
      // even with the network offline and no other tab left alive.
      await new Promise((resolve) =>
        navigator.locks.request("dc-lang-web:v2:/:perf:" + p.id, () => {
          resolve();
          return new Promise(() => {});
        }),
      );
      p.document.name = "after crash";
      store.changed(p, "rename");
      return stats;
    }, largeProject().full);
    console.log("Chromium burst", stats);
    assert.equal(stats.version, 1);
    assert.equal(stats.sent, 1);
    assert.equal(stats.calls, 1);
    await page.reload();
    await page.context().setOffline(true);
    await page.evaluate(async () => {
      const store = await import("/files.js");
      store.account("perf", async () => {
        throw Error("offline");
      });
      window.project = store.list()[0];
    });
    await page.waitForFunction(
      () =>
        window.project.document.name === "after crash" &&
        window.project.pending,
      null,
      { timeout: 5000 },
    );
    assert.equal(
      await page.evaluate(() => window.project.document.links.length),
      210,
    );
    console.log("Offline journal replay after interrupted tab commit OK");
  } finally {
    await page.close();
  }
}
