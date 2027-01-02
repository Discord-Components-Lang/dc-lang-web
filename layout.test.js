import { largeProject } from "./project-fixture.js";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

export async function testLayout(browser, url) {
  const { full } = largeProject();
  const edge = full.links.pop();
  const keys = Object.keys(full.layout);
  const p = await browser.newPage({ locale: "en" });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(20000);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  const press = (key) => p.keyboard.press(key);
  const panel = p.locator(".organize");
  const boxes = panel.getByRole("checkbox");
  const layout = () => click("Layout & zones");
  try {
    await p.goto(url, { waitUntil: "networkidle" });
    const storage = await p.evaluate((doc) => {
      const key =
        "dc-lang-web:v2:" + location.pathname + "::" + crypto.randomUUID();
      localStorage[key] = JSON.stringify({
        id: key.split("::").at(-1),
        version: 0,
        owner: "",
        document: doc,
      });
      return key;
    }, full);
    const read = async () => {
      await p.waitForFunction(
        () =>
          !Object.keys(localStorage).some((k) =>
            k.startsWith("dc-lang-web:draft:"),
          ),
      );
      return p.evaluate(
        (key) => JSON.parse(localStorage[key]).document,
        storage,
      );
    };
    await p.reload({ waitUntil: "networkidle" });
    await p.click("#brand");
    await p.locator("#library").getByText("Catalog", { exact: true }).click();
    await p.click("#board");
    await p.locator(".tile").first().waitFor();
    await click("Fit all");
    assert((await read()).view.z < 0.2);
    await click("New link");
    await panel.getByText(edge.button, { exact: false }).click();
    await panel.getByText("Screen1.dc", { exact: false }).click();
    assert.deepEqual((await read()).links, [...full.links, edge]);
    await layout();
    await boxes.first().check();
    await click("Pin");
    await boxes.nth(1).check();
    await boxes.nth(2).check();
    p.once("dialog", (d) => d.accept("Survey"));
    await click("Set zone");
    await click("Survey · 2");
    await click("Preview selection · 2");
    await click("Apply");
    const selected = await read();
    assert.equal(
      keys.filter(
        (k) =>
          selected.layout[k].x !== full.layout[k].x ||
          selected.layout[k].y !== full.layout[k].y,
      ).length,
      2,
    );
    await click("Undo layout");
    const before = await read();
    assert.deepEqual(before.layout, full.layout);
    await layout();
    await click("Preview all");
    assert.deepEqual(await read(), before);
    await press("Escape");
    await p.locator(".layout-preview").waitFor({ state: "hidden" });
    assert.deepEqual(await read(), before);
    const apply = async () => {
      await layout();
      await click("Preview all");
      await click("Apply");
      return read();
    };
    const after = await apply();
    assert.deepEqual(after.layout[keys[0]], before.layout[keys[0]]);
    assert.notDeepEqual(after.layout, before.layout);
    const boxesOnCanvas = await p
      .locator(".tile")
      .evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect().toJSON()),
      );
    assert.equal(boxesOnCanvas.length, 133);
    for (const a of boxesOnCanvas)
      for (const b of boxesOnCanvas)
        if (a !== b)
          assert(
            a.right <= b.left ||
              b.right <= a.left ||
              a.bottom <= b.top ||
              b.bottom <= a.top,
          );
    await layout();
    await click("Preview all");
    await p.locator(".layout-preview").getByText("Cancel").click();
    assert.deepEqual(await read(), after);
    await click("Undo layout");
    assert.deepEqual((await read()).layout, before.layout);
    assert.deepEqual((await read()).view, before.view);
    await apply();
    assert.deepEqual((await apply()).layout, after.layout);
    const move = p.getByRole("button", { name: "Move zone Survey" });
    await move.press("ArrowRight");
    const moved = await read();
    for (const k of keys)
      assert.equal(
        moved.layout[k].x,
        after.layout[k].x + (moved.settings[k]?.zone ? 30 : 0),
      );
    await p.locator(".zone-head button").last().click();
    await p.reload({ waitUntil: "networkidle" });
    await p.click("#board");
    await p.locator(".zone-head").waitFor();
    assert.equal(await p.locator(".tile[hidden]").count(), 2);
    assert.equal(await p.locator(".tile.pinned").count(), 1);
    assert.deepEqual((await read()).files, full.files);
    await p.click("#play");
    await p.click("#theme");
    await p.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    await p.setViewportSize({ width: 375, height: 720 });
    await p.click(".account-trigger");
    await p.click("#lang");
    await p.locator("#board").getByText("Пространство").click();
    await click("Раскладка и зоны");
    assert(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await click("Развернуть");
    await press("Escape");
    await click("Новая связь");
    await p.keyboard.insertText(edge.button);
    await press("Enter");
    await p.keyboard.insertText("Screen2.dc");
    await press("Enter");
    assert.equal((await read()).links.at(-1).to, keys[2]);
    assert.deepEqual(errors, []);
    console.log("Layout, zones and overview links OK");
  } finally {
    await p.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const b = await chromium.launch();
  try {
    await testLayout(b, process.argv[2]);
  } finally {
    await b.close();
  }
}
