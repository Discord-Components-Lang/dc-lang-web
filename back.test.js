import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

export async function testBack(browser, url) {
  const p = await browser.newPage({
    locale: "en",
    viewport: { width: 1450, height: 940 },
  });
  p.setDefaultTimeout(9000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().includes("dc_submit")) errors.push("sent");
  });
  const names = ["Catalog", "DraftA", "DraftB", "Settings"];
  const source =
    names
      .map(
        (name) =>
          `message ${name}(who="default") { text("${name} $who") action_row {primary("Open","open") secondary("Next","next") secondary("Return","prev")} }`,
      )
      .join("\n") +
    '\nmodal M01(title="Shared",custom_id="form"){ label("Name"){short("name")} }';
  await p.addInitScript(
    ({ names, source }) => {
      const prefix = "dc-lang-web:v2:" + location.pathname + "::";
      if (Object.keys(localStorage).some((k) => k.startsWith(prefix))) return;
      const id = crypto.randomUUID(),
        file = crypto.randomUUID(),
        key = (n) => file + ":" + n;
      const document = {
        name: "Routes",
        current: { name: "Routes", top: 0, anchor: 0, head: 0 },
        files: {
          [file]: { name: "Routes", source, target: names[0], time: 1 },
        },
        layout: {},
        settings: {},
        links: [],
      };
      names.forEach((name, i) => {
        const from = key(name);
        document.settings[from] = {
          input: JSON.stringify({ who: "data" + i }),
        };
        for (const [button, to] of [
          ["open", key("M01")],
          ["next", key(names[(i + 1) % 4])],
          ["prev", "back"],
        ])
          if (i || button !== "prev")
            document.links.push({ from, event: "click", button, to });
      });
      localStorage[prefix + id] = JSON.stringify({
        id,
        owner: "",
        version: 0,
        document,
      });
    },
    { names, source },
  );
  const preview = p.locator("#preview"),
    dialog = p.locator("#simulation");
  const enter = (el) => el.press("Enter");
  const action = (host, id) => host.locator("[data-action=" + id + "]");
  const tile = (n) => p.locator('.tile[data-key$=":' + n + '"]');
  const screen = (i) => preview.getByText(names[i] + " data" + i).waitFor();
  async function form(host, cancel = false) {
    const opener = action(host, "open");
    await enter(opener);
    await dialog.waitFor();
    if (cancel) await enter(dialog.locator(".ghost"));
    else {
      await dialog.locator("input[type=text]").fill("Test");
      await enter(dialog.locator(".primary"));
    }
    await dialog.waitFor({ state: "hidden" });
    assert(await opener.evaluate((el) => el.matches(":focus")));
  }
  try {
    await p.goto(url, { waitUntil: "networkidle" });
    await screen(0);
    await p.click("#board");
    await p.getByText("Connect", { exact: true }).click();
    await enter(action(tile("Catalog"), "prev"));
    await p.locator(".tools select:visible").first().selectOption("back");
    await enter(p.getByText("New link", { exact: true }));
    await enter(p.locator(".organize").getByText(/→ Submit/));
    await enter(p.locator(".organize").getByText("← Back (to caller)"));
    await enter(p.getByText("Links · 13", { exact: true }));
    assert.equal(
      await p.locator(".finder").getByText("← Back (to caller)").count(),
      5,
    );
    await p.keyboard.press("Escape");
    await p.getByText("Connect", { exact: true }).click();
    await form(tile("DraftB"));
    await p.click("#play");
    await p.reload({ waitUntil: "networkidle" });
    await screen(0);
    await enter(action(preview, "prev"));
    await p.locator("#toast").getByText("No previous screen").waitFor();
    for (let i = 0; i < 4; i++) {
      await screen(i);
      await form(preview, true);
      await form(preview);
      await form(preview);
      await screen(i);
      await enter(action(preview, "next"));
    }
    await screen(0);
    for (let i = 3; i >= 0; i--) {
      await enter(action(preview, "prev"));
      await screen(i);
    }
    assert(await p.locator("#previous").isHidden());
    await enter(action(preview, "next"));
    await screen(1);
    await p.click("#source .cm-content");
    await p.keyboard.press("Control+a");
    await p.keyboard.insertText(source.slice(source.indexOf("message DraftA")));
    await p.waitForFunction(
      () =>
        ![...document.querySelectorAll("#target option")].some(
          (o) => o.value === "Catalog",
        ),
    );
    await enter(action(preview, "prev"));
    await p
      .locator("#toast")
      .getByText("The calling screen no longer exists")
      .waitFor();
    assert(await p.locator("#previous").isHidden());
    await enter(action(preview, "next"));
    await screen(2);
    assert(await p.locator("#previous").isVisible());
    await p.click("#brand");
    p.once("dialog", (d) => d.accept("Empty"));
    await p.click(".newProject");
    await p
      .locator("#library > div")
      .filter({ hasText: "Routes" })
      .locator("button")
      .first()
      .click();
    await screen(2);
    assert(await p.locator("#previous").isHidden());
    await p.click("#theme");
    await p.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    await p.click(".account-trigger");
    await p.click("#lang");
    await p.setViewportSize({ width: 375, height: 720 });
    await screen(2);
    await form(preview);
    await p.selectOption("#target", "M01");
    await preview.locator("input[type=text]").fill("Test");
    await enter(preview.locator(".primary"));
    await p
      .locator("#toast")
      .getByText(/Форма открыта напрямую/)
      .waitFor();
    assert.equal(await p.inputValue("#target"), "M01");
    assert.deepEqual(errors, []);
    console.log(
      "Back: shared M01, focus, cancellation, parameters, cycle and direct launch OK",
    );
  } catch (e) {
    console.error((await p.locator("body").innerText()).slice(-550), errors);
    throw e;
  } finally {
    await p.close();
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const browser = await chromium.launch();
  try {
    await testBack(browser, process.argv[2]);
  } finally {
    await browser.close();
  }
}
