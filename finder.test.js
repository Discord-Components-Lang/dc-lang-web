import { largeProject } from "./project-fixture.js";
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

export async function testFinder(browser, url) {
  const { full } = largeProject();
  const files = Object.values(full.files);
  const edge = full.links.at(-2);
  files[131].name = "03";
  files[132].name = "37";
  files[131].source = files[131].source
    .replace("Screen 131", "Каталог")
    .replace("Open 132", "Каналы")
    .replace('") }', '", emoji="📁") }');
  files[132].source = files[132].source.replace("Screen 132", "Канал создан");
  files[130].source = files[130].source.replace(
    '"Open 131",',
    'emoji="📕",custom_id=',
  );
  files[129].source = "message Imported { invalid() }";
  files[128].source = 'component Part { text("Piece") }';
  const p = await browser.newPage({
    locale: "en",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const errors = [];
  p.setDefaultTimeout(30000);
  p.on("pageerror", (e) => errors.push(e.message));
  const press = (k) => p.keyboard.press(k);
  const dialog = p.locator(".finder");
  const input = dialog.locator("input").first();
  const rows = dialog.locator("article");
  const links = () =>
    p.getByRole("button", { name: /^Links · 210/ }).press("Enter");
  const focused = async (key) => {
    await p.locator('.tile[data-key="' + key + '"] > button:focus').waitFor();
    const box = await p.locator('.tile[data-key="' + key + '"]').boundingBox();
    assert(box.x >= 0 && box.y > 0 && box.y < 600 && box.width >= 340);
  };
  try {
    await p.goto(url, { waitUntil: "networkidle" });
    await p.evaluate((full) => {
      const id = crypto.randomUUID();
      localStorage["dc-lang-web:v2:" + location.pathname + "::" + id] =
        JSON.stringify({ id, version: 0, owner: "", document: full });
    }, full);
    await p.reload({ waitUntil: "networkidle" });
    await p.click("#brand");
    await p.locator("#library").getByText("Catalog", { exact: true }).click();
    await p.click("#board");
    await p.locator(".tile").first().waitFor();
    await links();
    await dialog.getByText("210 / 210").waitFor();
    await dialog.getByText(/→ .*Submit/).waitFor();
    await input.fill("📕");
    await rows.getByText(/📕 Unlabelled/).waitFor();
    for (const q of ["📁", "каналы", edge.button]) {
      await input.fill(q);
      await dialog.getByText("1 / 210").waitFor();
      assert.match(await rows.innerText(), /📁 Каналы/);
    }
    await input.fill("03.dc");
    await dialog.getByPlaceholder("Source").fill("Каталог");
    await dialog.getByPlaceholder("Target").fill("37");
    assert.equal(await rows.count(), 1);
    await rows.getByText("Copy ID").click();
    await rows.getByText("Copied").waitFor();
    assert.equal(
      await p.evaluate(() => navigator.clipboard.readText()),
      edge.button,
    );
    await input.press("Enter");
    await focused(edge.from);
    await links();
    await input.fill(edge.button);
    await rows
      .getByRole("button", { name: /37 · Канал создан/ })
      .press("Enter");
    await focused(edge.to);
    await press("Control+f");
    await dialog.locator("select").selectOption("modal");
    assert.equal(await rows.count(), 1);
    await dialog.locator("select").selectOption("component");
    assert.match(await rows.innerText(), /Part/);
    await dialog.locator("select").selectOption("error");
    await rows.getByText(/Screen129.dc .*Render error/).waitFor();
    await dialog.locator("select").selectOption("message");
    await input.fill("Screen1");
    await input.press("ArrowDown");
    assert.equal(
      await dialog.locator("article:nth-child(2)[aria-current]").count(),
      1,
    );
    await press("ArrowUp");
    await press("Escape");
    await dialog.waitFor({ state: "hidden" });
    p.once("dialog", (d) => d.accept("Renamed"));
    await p
      .locator('.tile[data-key="' + edge.to + '"]')
      .getByRole("button", { name: "Edit card title" })
      .click();
    await links();
    await input.fill("Renamed");
    assert.equal(await rows.count(), 2);
    await input.fill(edge.button);
    await rows.getByText("Edit").click();
    await p.getByText("Unlink", { exact: true }).click();
    await p.getByText("Links · 209").click();
    await input.fill(edge.button);
    await dialog.getByText("0 / 209").waitFor();
    await press("Escape");
    await p.click("#play");
    await p.click("#source .cm-content");
    await press("Control+f");
    await p.locator(".cm-search").waitFor();
    await press("Escape");
    await p.click("#theme");
    await p.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    await p.setViewportSize({ width: 375, height: 720 });
    await p.click(".account-trigger");
    await p.click("#lang");
    await p.locator("#board").getByText("Пространство").click();
    await p.locator(".tile").first().waitFor();
    await press("Meta+f");
    await dialog.getByText("Найти карточку").waitFor();
    await input.fill("Renamed");
    await press("Enter");
    await focused(edge.to);
    await p.getByText("Связи · 209").click();
    await dialog.getByText("209 / 209").waitFor();
    await dialog.getByPlaceholder("Источник").fill("Renamed");
    await dialog.getByText("1 / 209").waitFor();
    assert(
      await dialog.evaluate((el) =>
        [el, el.querySelector("section")].every(
          (n) => n.scrollWidth <= n.clientWidth,
        ),
      ),
    );
    await press("Escape");
    // Remove the declaration in the editor and revisit the same project.
    await press("Control+f");
    await input.fill("Renamed");
    await press("Enter");
    await focused(edge.to);
    await press("Enter");
    await p.click("#source .cm-content");
    await press("Control+a");
    await press("Backspace");
    await p.click("#board");
    await p.locator(".tile").first().waitFor();
    await press("Control+f");
    await input.fill("Renamed");
    await dialog.getByText("0 / 132").waitFor();
    await press("Escape");
    assert.deepEqual(errors, []);
    console.log(
      "Canvas search, offscreen endpoints, clipboard, filters and editor shortcut OK",
    );
  } catch (e) {
    console.log(errors, (await p.locator("body").innerText()).slice(0, 600));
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
    await testFinder(b, process.argv[2]);
  } finally {
    await b.close();
  }
}
