import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";

export async function testProjects(browser, url) {
  const context = await browser.newContext({
    locale: "en",
    viewport: { width: 1500, height: 950 },
  });
  const p = await context.newPage();
  const errors = [];
  p.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  p.on("request", (r) => {
    if (r.url().includes("dc_submit")) errors.push("unexpected Discord job");
  });
  p.setDefaultTimeout(10000);
  const first =
    'message A { action_row { primary("Next","go") secondary("Same","same") } } message B { text("Here") }';
  const second =
    'message C { action_row { success("Form","open") } } modal D(title="Test",custom_id="form") { label("Your name") { short("name") } }';
  await p.addInitScript(
    ({ first, second }) => {
      const prefix = "dc-lang-web:v1:" + location.pathname + ":";
      if (localStorage[prefix + "First"]) return;
      for (const [name, source, target] of [
        ["First", first, "A"],
        ["Second", second, "C"],
        ["Common", 'component Hello(who: String) { text("Hi $who") }', ""],
      ])
        localStorage[prefix + name] = JSON.stringify({
          source,
          target,
          time: 1,
        });
      localStorage[
        "dc-lang-web:preferences:" + location.pathname + ":current"
      ] = JSON.stringify({ name: "First", top: 0, anchor: 0, head: 0 });
    },
    { first, second },
  );
  try {
    await p.goto(url, { waitUntil: "networkidle" });
    const button = (name) => p.getByRole("button", { name, exact: true });
    const tile = (name) => p.locator('.tile[data-key$=":' + name + '"]');
    const preview = p.locator("#preview");
    await preview.locator('[data-action="go"]').waitFor();
    const snapshots = async () => {
      await p.waitForFunction(
        () =>
          !Object.keys(localStorage).some((k) =>
            k.startsWith("dc-lang-web:draft:"),
          ),
      );
      return p.evaluate(() =>
        Object.keys(localStorage)
          .filter((k) => k.startsWith("dc-lang-web:v2:"))
          .map((k) => JSON.parse(localStorage[k]).document),
      );
    };
    async function exports() {
      const outputs = [];
      for (const ext of ["dc", "json"]) {
        await p.click("#export-trigger");
        await p.getByRole("radio", { name: "." + ext, exact: true }).check();
        const event = p.waitForEvent("download");
        await p.click("#download");
        const file = await event;
        outputs.push(readFileSync(await file.path(), "utf8"));
      }
      return outputs;
    }
    const baseline = await exports();
    const original = (await snapshots())[0].files;
    // Storage key order is unspecified once the second project is created.
    const originalId = Object.keys(original)[0];
    const localProject = async () =>
      (await snapshots()).find((doc) => Object.hasOwn(doc.files, originalId));
    await p.click("#board");
    await button("Connect").click();
    await tile("A").waitFor();
    await button("Fit all").click();
    await tile("Hello").getByText(/Hi /).first().waitFor();
    for (const card of await p.locator(".tile").all()) {
      assert(
        await card.evaluate((node) => node.offsetHeight < 510),
        "card exceeds layout row",
      );
    }
    const drag = async (a, id, b) => {
      const source = tile(a).locator(
        id ? '[data-action="' + id + '"]' : ".end .primary",
      );
      await source.waitFor();
      await source.dragTo(tile(b).locator(":scope > div"), { steps: 10 });
    };
    await drag("A", "go", "B");
    await drag("A", "go", "C");
    await tile("A").locator("[data-action=go]").press("Enter");
    await button("Unlink").click();
    assert.equal((await localProject()).links.length, 0);
    await drag("A", "go", "C");
    await drag("A", "same", "B");
    await drag("C", "open", "D");
    await drag("D", null, "A");
    assert.equal((await localProject()).links.length, 4);
    const links = (await localProject()).links;
    const label = (name) => tile(name).locator("button > strong");
    assert.equal(await label("A").textContent(), "A");
    assert.equal(await label("B").textContent(), "Here");
    assert.equal(await label("D").textContent(), "Test");
    p.once("dialog", (d) => d.accept("Start here"));
    await tile("A")
      .getByRole("button", { name: "Edit card title" })
      .press("Enter");
    assert.equal(await label("A").textContent(), "Start here");
    assert.deepEqual((await localProject()).links, links);
    assert.deepEqual((await localProject()).files, original);
    await p.click("#play");
    assert.deepEqual(await exports(), baseline);
    await p.click("#board");
    await button("Connect").click();
    await tile("A").locator("[data-action=go]").click();
    await p.waitForFunction(
      () => document.querySelector("#target").value === "C",
    );
    await p.click("#play");
    assert.equal(await p.textContent("#file"), "Second.dc");
    await p.click("#previous");
    await preview.locator("[data-action=same]").click();
    await preview.getByText("Here").waitFor();
    assert.equal(await p.inputValue("#target"), "B");
    assert.equal(await p.textContent("#file"), "First.dc");
    await p.click("#previous");
    await preview.locator("[data-action=go]").click();
    await preview.locator("[data-action=open]").click();
    await p.click("#simulation .ghost");
    await preview.locator("[data-action=open]").click();
    await p.click("#simulation .primary");
    await p.fill("#simulation input[type=text]", "Test");
    await p.click("#simulation .primary");
    await preview.locator("[data-action=go]").waitFor();
    await p.reload({ waitUntil: "networkidle" });
    await preview.locator("[data-action=go]").waitFor();
    assert.equal((await snapshots()).length, 1);
    await p.click("#brand");
    p.once("dialog", (d) => d.accept("Other"));
    await p.click(".newProject");
    await p.click("#home .create-file");
    await p.fill("[name=filename]", "First");
    await p.press("[name=filename]", "Enter");
    await preview.getByText("Hello!").waitFor();
    await p.selectOption("#projects", { label: "Local files" });
    await preview.locator("[data-action=go]").waitFor();
    await p.click("#theme");
    await p.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    await p.setViewportSize({ width: 375, height: 720 });
    await p.click("#board");
    await tile("A").waitFor();
    await button("Fit all").click();
    await tile("A").locator("[data-action=go]").waitFor();
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    assert.equal(await tile("A").getAttribute("data-discord-theme"), "light");
    await tile("A").locator(".handle").press("ArrowRight");
    const layout = (await localProject()).layout;
    await p.reload({ waitUntil: "networkidle" });
    await tile("A").locator("[data-action=go]").waitFor();
    assert.deepEqual((await localProject()).layout, layout);
    assert.equal(await label("A").textContent(), "Start here");
    p.once("dialog", (d) => d.accept(""));
    await tile("A")
      .getByRole("button", { name: "Edit card title" })
      .press("Enter");
    assert.equal(await label("A").textContent(), "A");
    assert.deepEqual((await localProject()).links, links);
    await p.click("#play");
    await p.selectOption("#projects", { label: "Other" });
    await p.click("#source .cm-content");
    await p.keyboard.press("Control+a");
    await p.keyboard.insertText(
      Array.from(
        { length: 50 },
        (_, i) => "message Item" + i + ' { text("test ' + i + '") }',
      ).join("\n"),
    );
    await p.click("#board");
    await p.waitForFunction(
      () => document.querySelectorAll(".tile").length === 50,
    );
    await tile("Item0").getByText("test 0").waitFor();
    await p.click(".account-trigger");
    await p.click("#lang");
    await p.locator("#board").getByText("Пространство").waitFor();
    // Hold the commit lock until both windows have made independent edits.
    const tab = await p.context().newPage();
    tab.setDefaultTimeout(10000);
    await tab.goto(url + "#play");
    await tab.locator("#source .cm-content").waitFor();
    await tab.evaluate(async () => {
      const k = Object.keys(localStorage).find(
        (k) =>
          k.startsWith("dc-lang-web:v2:") &&
          JSON.parse(localStorage[k]).document?.name === "Other",
      );
      await new Promise((ready) =>
        navigator.locks.request(
          k,
          () =>
            new Promise((resolve) => {
              window.release = resolve;
              ready();
            }),
        ),
      );
    });
    await p.click("#play");
    for (const [page, text] of [
      [p, "left"],
      [tab, "right"],
    ]) {
      await page.click("#source .cm-content");
      await page.keyboard.press("Control+a");
      await page.keyboard.insertText('message Item0 { text("' + text + '") }');
    }
    await tab.evaluate(() => window.release());
    await p.locator("#sync").getByText("Конфликт").waitFor();
    await p.click("#sync");
    await p.locator(".compare").press("Enter");
    await p
      .locator("#comparison")
      .getByText(/Другая вкладка/)
      .first()
      .waitFor();
    await p.locator("#comparison .apply").press("Enter");
    await p.locator("#comparison").waitFor({ state: "detached" });
    await tab.close();
    const docs = (await snapshots()).filter((d) => d.name.startsWith("Other"));
    assert.deepEqual(docs.map((d) => Object.values(d.files)[0].source).sort(), [
      'message Item0 { text("left") }',
      'message Item0 { text("right") }',
    ]);
    console.log(
      "Simultaneous guest edits, keyboard comparison and both copies OK",
    );
    assert.deepEqual(errors, []);
    console.log(
      "Projects: v1, isolation, components, drag, cycle, form, cancel, reload, narrow viewport OK",
    );
  } catch (e) {
    console.error((await p.locator("body").innerText()).slice(0, 800));
    throw e;
  } finally {
    await context.close();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const browser = await chromium.launch();
  try {
    await testProjects(browser, process.argv[2]);
  } finally {
    await browser.close();
  }
}
