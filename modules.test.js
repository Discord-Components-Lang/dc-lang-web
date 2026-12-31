import assert from "node:assert/strict";

export async function testModules(browser, url) {
  const page = await browser.newPage({
    locale: "en-US",
    viewport: { width: 1440, height: 900 },
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const wasm = page.waitForResponse((r) => r.url().includes("core.wasm"), {
    timeout: 45000,
  });
  await page.goto(url, { waitUntil: "networkidle", timeout: 45000 });
  assert.equal((await wasm).status(), 200);
  const check = (text) =>
    page
      .locator("#preview")
      .getByText(text, { exact: false })
      .first()
      .waitFor();
  const press = (key) => page.keyboard.press(key);
  async function edit(text) {
    await page.click("#source .cm-content");
    await press("Control+a");
    await page.keyboard.insertText(text);
  }
  async function open(name) {
    await page.click("#file");
    await page
      .locator(".file-popover")
      .getByText(name + ".dc", { exact: true })
      .click();
  }
  await page.locator("#home").getByText("LevelUp.dc").click();
  await check("Nova");
  await page.context().setOffline(true);
  const lib =
    'const BRAND = "Sample" struct Player { name: String } component Greeting(who: String) { text("Hi $who") }';
  await edit(lib);
  await open("Welcome");
  const complete = async () => {
    await press("Control+Space");
    return page.locator(".cm-completionLabel");
  };
  await edit('import { BRAND } from "./Le');
  await (await complete()).filter({ hasText: "./LevelUp.dc" }).first().click();
  await page.locator("#source").filter({ hasText: "./LevelUp.dc" }).waitFor();
  await edit("import { ");
  const choices = await complete();
  for (const name of ["BRAND", "Player", "Greeting"])
    await choices.filter({ hasText: name }).first().waitFor();
  await press("Escape");
  const main =
    'import { BRAND, Player, Greeting } from "./LevelUp.dc"\nmessage Main(p: Player) { Greeting(BRAND) }';
  await edit(main);
  await check("Hi Sample");
  await page
    .locator("#source .dc-function")
    .getByText("Greeting", { exact: true })
    .last()
    .click();
  await press("F12");
  await page.waitForFunction(
    () =>
      window.getSelection()?.toString() === "Greeting" &&
      document.querySelector("#file").textContent === "LevelUp.dc",
  );
  await edit(lib.replace("Sample", "Updated"));
  await open("Welcome");
  await check("Hi Updated");
  await page.context().setOffline(false);
  await page.reload({ waitUntil: "networkidle", timeout: 45000 });
  await check("Hi Updated");
  await edit(main.replace("LevelUp", "missing"));
  await page.locator("#check.bad").filter({ hasText: "missing.dc" }).waitFor();
  await edit(main.replace("LevelUp", "Welcome"));
  await page.locator("#check.bad").filter({ hasText: "cycle" }).waitFor();
  await edit(main.replace("./LevelUp", "../LevelUp"));
  await page
    .locator("#check.bad")
    .filter({ hasText: "outside project" })
    .waitFor();
  await edit(main + '\nconst BRAND = "clash"');
  await page.locator("#check.bad").filter({ hasText: "conflicts" }).waitFor();
  await open("LevelUp");
  await edit(lib + '\nmessage Hidden { text("hidden") }');
  await open("Welcome");
  await edit('import { Hidden } from "./LevelUp.dc"');
  await page
    .locator("#check.bad")
    .filter({ hasText: "cannot import" })
    .waitFor();
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    "Modules OK: WASM, offline completion, F12, preview, edit, reload, missing file and cycle",
  );
}
