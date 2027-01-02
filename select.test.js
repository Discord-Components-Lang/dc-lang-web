import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
export async function testSelect(browser, url) {
  const p = await browser.newPage({
    locale: "en",
    viewport: { width: 1450, height: 940 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().includes("dc_submit")) errors.push("sent");
  });
  p.setDefaultTimeout(9000);
  const source = `message Start {
 action_row { string_select("route", placeholder="Route") { option("Same","one",emoji="📁") option("Same","two") option("None","none") } }
 action_row { string_select("multi", max_values=2) { option("Alpha","one") option("Beta","two") } }
 action_row { string_select("off", disabled=true) { option("Disabled","one") } }
 }
 message A { text("First destination") }
 message B { text("Second destination") }`;
  await p.addInitScript((source) => {
    const key = "dc-lang-web:v1:" + location.pathname + ":Menu";
    if (localStorage.getItem("test-seeded")) return;
    localStorage["test-seeded"] = "1";
    localStorage[key] = JSON.stringify({ source, target: "Start", time: 1 });
    localStorage["dc-lang-web:preferences:" + location.pathname + ":current"] =
      JSON.stringify({ name: "Menu", top: 0, anchor: 0, head: 0 });
  }, source);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const preview = p.locator("#preview"),
    tile = p.locator('.tile[data-key$=":Start"]');
  const menu = (host, id) => host.locator("[data-select=" + id + "]");
  const enter = (el) => el.press("Enter");
  const options = (host) => host.locator(".dropdown button");
  const panel = p.locator(".organize");
  try {
    await p.goto(url, { waitUntil: "networkidle" });
    await menu(preview, "route").waitFor();
    assert(await menu(preview, "off").isDisabled());
    await p.click("#board");
    await button("Connect").click();
    await menu(tile, "route").click();
    await options(tile).first().click();
    const target = p.locator(".tools select:visible").first();
    await target.selectOption(
      await target.locator('option[value$=":A"]').getAttribute("value"),
    );
    for (const [id, value, to] of [
      ["route", "two", "B"],
      ["multi", "one", "B"],
      ["multi", "two", "A"],
    ]) {
      await enter(button("New link"));
      assert.equal(await panel.getByText(/Disabled · off/).count(), 0);
      await enter(panel.getByText(id + " · " + value));
      await enter(panel.getByText(new RegExp("Menu.dc.*" + to + "$")));
    }
    await button("Links · 4").waitFor();
    await button("Connect").click();
    await enter(menu(tile, "route"));
    await p.keyboard.press("ArrowDown");
    await p.keyboard.press("Enter");
    await p.locator('.tile[data-key$=":B"] > button:focus').waitFor();
    await p.click("#play");
    await preview.getByText("Second destination").waitFor();
    await p.click("#previous");
    await menu(preview, "route").waitFor();
    await p.click("#source .cm-content");
    await p.keyboard.press("Control+a");
    await p.keyboard.insertText(source.replace("Same", "Renamed"));
    await p
      .locator("#source")
      .getByText(/Renamed/)
      .first()
      .waitFor();
    await p.click("#board");
    await button("Links · 4").click();
    await p
      .locator(".finder")
      .getByText(/📁 Renamed/)
      .waitFor();
    await p.keyboard.press("Escape");
    await p.click("#play");
    await p.reload({ waitUntil: "networkidle" });
    const pick = async (i) => {
      await enter(menu(preview, "route"));
      await enter(options(preview).nth(i));
    };
    await pick(2);
    await menu(preview, "multi").waitFor();
    for (const [index, label] of [
      [0, "First destination"],
      [1, "Second destination"],
    ]) {
      await pick(index);
      await preview.getByText(label).waitFor();
      await p.click("#previous");
    }
    await p.click("#theme");
    await p.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    await p.click(".account-trigger");
    await p.click("#lang");
    await p.setViewportSize({ width: 375, height: 720 });
    await menu(preview, "multi")
      .filter({ hasText: /Выберите/ })
      .waitFor();
    await menu(preview, "multi").focus();
    await p.waitForTimeout(400);
    await enter(menu(preview, "multi"));
    await enter(options(preview).first());
    await enter(options(preview).nth(1));
    await enter(preview.getByText("Подтвердить"));
    await preview.getByText("Выберите один переход").waitFor();
    await enter(options(preview).first());
    await preview.getByText("Second destination").waitFor();
    await p.click("#previous");
    await menu(preview, "multi").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "String select: binding, disabled, reload, keyboard and multi-choice OK",
    );
  } catch (e) {
    console.error(
      await p
        .locator("body")
        .innerText()
        .then((x) => x.slice(-550)),
      errors,
    );
    throw e;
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
    await testSelect(b, process.argv[2]);
  } finally {
    await b.close();
  }
}
