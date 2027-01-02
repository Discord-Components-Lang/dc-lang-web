import { testOutcomes } from "./outcomes.test.js";
import { testBack } from "./back.test.js";
import { testSelect } from "./select.test.js";
import { testBatch } from "./batch.test.js";
import { testLayout } from "./layout.test.js";
import { testFinder } from "./finder.test.js";
import { testExchange } from "./exchange.test.js";
import { testAutosave } from "./autosave.test.js";
import { testProjects } from "./projects.test.js";
import { testModules } from "./modules.test.js";
import { testImport, testModalImport, testTitles } from "./import.test.js";
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFileSync, writeFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";

const read = (path) => readFileSync(path, "utf8");
const expected = (name) =>
  JSON.parse(read("examples/expected/" + name + ".json"));
function normalize(obj) {
  const ids = new Set();
  function visit(v) {
    if (!v || typeof v !== "object") return;
    if (typeof v.type === "number") {
      assert(Number.isSafeInteger(v.id) && v.id > 0 && !ids.has(v.id));
      ids.add(v.id);
      delete v.id;
    }
    Object.values(v).forEach(visit);
  }
  visit(obj);
  return obj;
}
for (const [tool, ...args] of [
  ["cargo", "run", "--locked", "--example", "welcome"],
  ["python3", "docs/welcome.py"],
  ["java", "docs/Welcome.java"],
]) {
  assert.deepEqual(JSON.parse(execFileSync(tool, args)), expected("Welcome"));
  console.log(tool, "Welcome OK");
}
const prefix = "/dc-lang-web/";
const server = createServer((req, res) => {
  const file = req.url.slice(prefix.length) || "index.html";
  const mime = {
    html: "text/html",
    js: "text/javascript",
    css: "text/css",
    svg: "image/svg+xml",
    wasm: "application/wasm",
  }[file.split(".").at(-1)];
  if (!req.url.startsWith(prefix) || !mime || !/^[\w.-]+$/.test(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": mime });
  res.end(readFileSync("dist/" + file));
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch();
  const url = "http://127.0.0.1:" + server.address().port + prefix;
  const benchmark = await browser.newPage();
  await benchmark.goto(url + "#docs/python-java");
  await benchmark.click('aside a[href="benchmark.html"]');
  await benchmark.waitForSelector("table");
  const bodies = benchmark.locator("tbody");
  assert.deepEqual(
    await bodies.evaluateAll((tables) => tables.map((table) => table.rows.length)),
    [3, 45, 45],
  );
  assert.deepEqual(await bodies.first().locator("th").allTextContents(), [
    "py-cord",
    "disnake",
    "discord.py",
  ]);
  assert.equal(await benchmark.locator("svg circle").count(), 450);
  await benchmark.close();
  console.log("Python benchmark link, SDKs, tables and charts OK");
  await testImport(browser, url);
  await testModalImport(browser, url);
  await testBatch(browser, url);
  await testTitles(browser, url);
  await testModules(browser, url);
  await testProjects(browser, url);
  await testExchange(browser, url);
  await testFinder(browser, url);
  await testSelect(browser, url);
  await testBack(browser, url);
  await testOutcomes(browser, url);
  await testLayout(browser, url);
  await testAutosave(browser);
  const context = await browser.newContext({
    locale: "en-US",
    permissions: ["clipboard-read", "clipboard-write"],
    viewport: { width: 1440, height: 800 },
  });
  const p = await context.newPage();
  p.setDefaultTimeout(5000);

  const errors = [],
    requests = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  p.on("request", (r) => {
    if (!r.url().startsWith("blob:") && !r.url().startsWith("data:"))
      requests.push(r.url());
  });
  const check = async (text) =>
    p.locator("#preview").getByText(text, { exact: false }).first().waitFor();
  const edit = async (id, s) => {
    await p.click("#" + id + " .cm-content");
    await p.keyboard.press("Control+a");
    if (s) await p.keyboard.insertText(s);
    else await p.keyboard.press("Backspace");
  };
  if (process.env.SHOTS) {
    await p.route("**/core.wasm", async (route) => {
      await p.waitForSelector("#home .create-file");
      for (const width of [1440, 375]) {
        await p.setViewportSize({ width, height: 800 });
        await p.screenshot({ path: "/tmp/loading" + width + ".png" });
      }
      await p.setViewportSize({ width: 1440, height: 800 });
      await route.continue();
    });
  }
  await p.goto(url);
  await p.locator("#home").getByText("LevelUp.dc").click();
  await check("Nova");
  await p.evaluate(() => document.fonts.ready);
  const size = async (selector) =>
    await p
      .locator("#preview " + selector)
      .first()
      .boundingBox();
  assert.equal((await size(".avatar")).width, 40);
  assert.equal((await size(".button")).height, 32);
  assert((await size(".box")).width < 400);
  assert.equal(await p.locator("#preview .unicodeEmoji").count(), 4);
  assert(requests.every((r) => r.startsWith(url)));
  requests.length = 0;
  await context.setOffline(true);
  assert.equal(await p.evaluate(() => navigator.onLine), false);
  if (process.env.SHOTS)
    await p.screenshot({ path: "/tmp/web.png", fullPage: true });
  assert.equal(await p.locator("#reset,#examples").count(), 0);
  await p.locator("#source .dc-button").first().hover();
  await p.waitForSelector(".dc-help img");
  assert.match(await p.textContent(".dc-help"), /custom_id/);
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/hover.png" });
  await p.click("#emoji-trigger");
  await p.click('.emoji-groups button[aria-label="Nature"]');
  await p.click('.emoji-panel [aria-label=":dog:"]');
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()), "🐶");
  await p.selectOption(".emoji-bottom select", "alias");
  await p.fill(".emoji-panel input", "grinning");
  await p.click('.emoji-panel [aria-label=":grinning:"]');
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    ":grinning:",
  );
  await p.fill(".emoji-panel input", "");
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/emoji.png" });
  await p.keyboard.press("Escape");
  const selectFormat = async (ext) => {
    await p.click("#export-trigger");
    await p.getByRole("radio", { name: "." + ext, exact: true }).check();
  };
  const copy = async (ext) => {
    await selectFormat(ext);
    await p.click("#copy");
    await p.getByText("Copied ." + ext, { exact: true }).waitFor();
  };
  const download = async (ext, name) => {
    await selectFormat(ext);
    const event = p.waitForEvent("download");
    await p.click("#download");
    const file = await event;
    assert.equal(file.suggestedFilename(), name + "." + ext);
    return readFileSync(await file.path());
  };
  async function png(name) {
    await copy("png");
    const bytes = await p.evaluate(async () => {
      const [item] = await navigator.clipboard.read();
      return Array.from(
        new Uint8Array(await (await item.getType("image/png")).arrayBuffer()),
      );
    });
    const image = Buffer.from(bytes);
    assert.equal(image.toString("ascii", 1, 4), "PNG");
    assert(image.readUInt32BE(16) > 200 && image.readUInt32BE(20) > 100);
    if (process.env.SHOTS) writeFileSync("/tmp/" + name + ".png", image);
  }
  assert.equal(await p.locator("#local,#input,#output,.tools").count(), 0);
  assert((await p.locator(".dc-parameter").count()) >= 4);
  assert.equal(await p.locator("#cursor + #export").count(), 1);
  await p.click("#export-trigger");
  await p.locator(".export-popover").waitFor();
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/export.png" });
  await p.keyboard.press("Escape");
  await p.waitForSelector("#export-trigger:focus");
  const palette = async (label) => {
    await p.click("#theme");
    const item = p.getByRole("menuitemradio", { name: label, exact: true });
    await item.click();
    await p.waitForSelector(".theme-menu", { state: "hidden" });
  };
  const editorColors = () =>
    p.evaluate(() =>
      [
        "body",
        "header",
        "#editor .bar",
        ".dc-layout",
        ".dc-content",
        ".dc-button",
      ].map((selector) => {
        const style = getComputedStyle(document.querySelector(selector));
        return [style.backgroundColor, style.color];
      }),
    );
  const initial = await editorColors();
  assert.equal(new Set(initial.slice(3).map(([, color]) => color)).size, 3);
  assert.deepEqual(await p.locator(".dc-button").allTextContents(), [
    "primary",
    "secondary",
  ]);
  assert.deepEqual(await p.locator(".dc-bracket-0").allTextContents(), [
    "(",
    ")",
    "{",
    "}",
  ]);
  await p.click("#theme");
  assert.equal(
    await p.getByRole("menuitemradio", { checked: true }).textContent(),
    "Dark",
  );
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/palette.png" });
  await p.keyboard.press("Escape");
  for (const [label, base, surface] of [
    ["Ash", "rgb(54, 55, 62)", "rgb(57, 58, 65)"],
    ["Onyx", "rgb(0, 0, 0)", "rgb(10, 10, 12)"],
    ["Dark", "rgb(32, 32, 36)", "rgb(36, 36, 41)"],
    ["Light", "rgb(251, 251, 251)", "rgb(255, 255, 255)"],
  ]) {
    await palette(label);
    assert.deepEqual(await editorColors(), initial);
    assert.deepEqual(
      await p.evaluate(() =>
        ["#preview", ".container"].map(
          (s) =>
            getComputedStyle(
              document.querySelector(s) ||
                document.querySelector("#preview").shadowRoot.querySelector(s),
            ).backgroundColor,
        ),
      ),
      [base, surface],
    );
  }
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/light.png" });
  await png("LevelUp");
  const corner = await p.evaluate(async () => {
    const [item] = await navigator.clipboard.read();
    const img = await createImageBitmap(await item.getType("image/png"));
    const ctx = document.createElement("canvas").getContext("2d");
    ctx.drawImage(img, 0, 0);
    return Array.from(ctx.getImageData(0, 0, 1, 1).data);
  });
  assert.deepEqual(corner, [251, 251, 251, 255]);
  await palette("Dark");

  const pngFile = await download("png", "LevelUp");
  assert.equal(pngFile.toString("ascii", 1, 4), "PNG");
  assert.equal(
    (await download("dc", "LevelUp")).toString(),
    read("playground/LevelUp.dc").trim(),
  );
  assert.equal(JSON.parse(await download("json", "LevelUp")).flags, 32768);

  await p.click("#design");
  const visual = p.locator("#visual");
  await visual.getByLabel("name", { exact: true }).fill("Alex 🌟");
  await visual.locator("textarea").first().fill('Hello "$name"');
  await check('Hello "Alex 🌟"');
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/visual.png" });
  const action = async (item) => {
    await visual
      .getByRole("button", { name: "Actions for Text", exact: true })
      .last()
      .click();
    await p.getByRole("menuitem", { name: item }).click();
  };
  const fold = visual.getByRole("button", { name: "Action row", exact: true });
  await fold.click();
  assert.equal(await visual.getByLabel("Style").count(), 0);
  await visual.getByRole("button", { name: "Add to Container" }).click();
  await p.getByRole("menuitem", { name: "Text", exact: true }).click();
  await check("New text");
  assert.equal(await fold.getAttribute("aria-expanded"), "false");
  assert(
    await visual
      .locator("textarea")
      .last()
      .evaluate(
        (el) =>
          el === document.activeElement && el.selectionEnd === el.value.length,
      ),
  );
  await p.keyboard.insertText("Last block");
  await check("Last block");
  await action("Delete");
  await visual.locator("textarea").nth(4).waitFor({ state: "detached" });
  await p.click("#undo");
  await visual.locator("textarea").nth(4).waitFor();
  await p.click("#redo");
  await visual.locator("textarea").nth(4).waitFor({ state: "detached" });
  await p.click("#undo");
  await visual.locator("textarea").nth(4).waitFor();
  await action("Move up");
  await p.getByText("No issues", { exact: true }).waitFor();
  const firstText = visual
    .locator(".component-line")
    .filter({ has: p.locator("textarea") })
    .first();
  const lastText = visual
    .locator(".component-line")
    .filter({ has: p.locator("textarea") })
    .last();
  // Keep both handles visible so the browser doesn't scroll mid-drag.
  await firstText.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await lastText
    .locator(".grip")
    .dragTo(firstText, { targetPosition: { x: 4, y: 3 } });
  await p.waitForFunction(
    () => document.querySelector("#visual textarea")?.value === "Last block",
  );
  await visual.getByLabel("HEX").fill("AABBCC");
  await p.getByText("No issues", { exact: true }).waitFor();
  await p.click("#code");
  const changed = (await download("dc", "LevelUp")).toString();
  assert(changed.includes('name: String = "Alex 🌟"'));
  assert(changed.includes('hex("#AABBCC")'));
  assert(changed.includes("Last block"));
  assert(changed.indexOf("Last block") < changed.indexOf("Hello"));
  assert(changed.indexOf("Last block") < changed.indexOf("action_row"));
  assert(changed.includes('secondary("View profile", "profile")'));
  const colors = `message Colors {
    container(color=171) { text("Decimal") }
    container(hex("#0000ab")) { text("Hex") }
    container(color=rgb(0, 0, 171)) { text("RGB") }
}
modal Palette(title="Palette", custom_id="palette") {
    label("Shade") { color_picker("shade", default=171) }
    label("Name") { short("name", max_length=171) }
}`;
  await edit("source", colors);
  await check("Decimal");
  await p.click("#design");
  const swatches = visual.locator('input[type="color"]');
  await swatches.first().waitFor();
  for (const kind of ["color_picker", "short"])
    await visual.locator(`[data-kind="${kind}"] .block-options-toggle`).click();
  assert.deepEqual(await swatches.evaluateAll(nodes => nodes.map(n => n.value)), Array(4).fill("#0000ab"));
  assert.equal(await visual.getByLabel("Max. length").inputValue(), "171");
  for (const field of await visual.locator(".block-color input[type=text]").all()) {
    await field.fill("#FF1001");
    await field.blur();
    assert.equal(await field.inputValue(), "#FF1001");
  }
  await p.click("#code");
  assert.equal((await download("dc", "LevelUp")).toString(), colors
    .replace("color=171", "color=16715777")
    .replace("#0000ab", "#FF1001")
    .replace("rgb(0, 0, 171)", "rgb(255, 16, 1)")
    .replace("default=171", "default=16715777"));
  const form = `modal Application(title="Application", custom_id="apply") {
    label("Team") { short("team") }
    label("Rooms") { channel_select("rooms", channel_types=[TEXT, VOICE]) }
    label("Attachments") { file_upload("files") }
    label("Skills") { role_select("skills") }
    label("Accent") { color_picker("accent") }
}`;
  await edit("source", form);
  await check("Application");
  await p.click("#design");
  const more = visual.locator(".block-options-toggle");
  await more.first().waitFor();
  assert.equal(await more.count(), 5);
  assert.equal(await visual.locator(".block-options").count(), 0);
  for (const button of await more.all()) await button.click();
  const panel = (k) => visual.locator(`[data-kind="${k}"] > .block-options`);
  await panel("short").getByLabel("Placeholder").fill("Your team");
  await panel("short").getByLabel("Description").fill("Public");
  await panel("short").getByLabel("Max. length").fill("45");
  await panel("channel_select").locator('[title="VOICE"]').click();
  await panel("file_upload").locator('[title="IMAGE"]').click();
  await panel("file_upload").getByLabel("Required").uncheck();
  const roleId = panel("role_select").getByPlaceholder("Discord ID");
  await roleId.fill("123");
  await roleId.press("Enter");
  await panel("color_picker").getByText("Add color").click();
  await panel("color_picker").getByLabel("HEX").fill("#010203");
  await p.getByText("No issues", { exact: true }).waitFor();
  await p.click("#code");
  const formCode = (await download("dc", "LevelUp")).toString();
  for (const part of [
    'label("Team", description="Public")', 'placeholder="Your team"', "max_length=45",
    "channel_types=[TEXT]", "file_types=[IMAGE]", "required=false",
    'const DEFAULTS_1: List<Role> = ["123"]', "default_values=DEFAULTS_1",
    'default=hex("#010203")',
  ]) assert(formCode.includes(part), formCode);
  await p.click("#design");
  await more.nth(3).click();
  await panel("role_select").getByLabel("Remove 123").click();
  await p.click("#code");
  assert(!(await download("dc", "LevelUp")).toString().includes("DEFAULTS_1"));
  console.log("Inline optional fields and typed defaults OK");
  const reusable = `component Hello(who: String) { text("Hi $who") }
component Pair(xs: List<String>, show=true) {
    if show { for person in xs { Hello(who=person) } }
}
message Welcome {
    Pair(["Ada", "Lin"])
    Pair(["Hidden"], show=false)
    text("End")
}`;
  await edit("source", reusable);
  await check("Hi Ada");
  await check("Hi Lin");
  await p.keyboard.press("Control+Home");
  for (let i=0; i<5; i++) await p.keyboard.press("ArrowDown");
  await p.keyboard.press("Home");
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("F12");
  await p.waitForFunction(() => window.getSelection()?.toString() === "Pair");
  assert.equal(await p.locator("#preview").getByText("Hi Hidden").count(), 0);
  assert.deepEqual(await p.locator("#target option").allTextContents(), ["Welcome"]);
  await p.click("#design");
  await visual.locator('[data-kind="Pair"] .expression').first().waitFor();
  await visual.locator("textarea").first().fill("Updated");
  await check("Updated");
  await p.click("#code");
  assert.equal((await download("dc", "LevelUp")).toString(), reusable.replace('"End"', '"Updated"'));
  await edit("source", 'component A { B() } component B { A() }');
  await p.locator("#check.bad").filter({hasText:/recursive component/}).waitFor();
  await edit("source", 'component A { text("x") } message M { action_row { A() } }');
  await p.locator("#check.bad").filter({hasText:/not allowed in action_row/}).waitFor();
  await edit("source", read("playground/Rewards.dc").trim());
  await check("Ada");
  await p.click("#design");
  await visual.locator("textarea").first().fill("Rewards for $name");
  await check("Rewards for Ada");
  await visual
    .locator(".expression")
    .getByText("accent", { exact: true })
    .click();
  await p.locator("#source .cm-content").waitFor();
  assert.equal(
    await p.evaluate(() => window.getSelection().toString()),
    "color=accent",
  );
  assert.equal(
    (await download("dc", "LevelUp")).toString(),
    read("playground/Rewards.dc").trim().replace("## Награды", "Rewards for"),
  );
  console.log("Visual editor, nested blocks and source round trip OK");

  // Visual groups start empty, even when Discord requires children to render.
  const group = (name) => visual.locator('[data-kind="' + name + '"]');
  const checkButtonLayout = async (node, destination = "ID") => {
    const type = await node.locator(".button-style").boundingBox();
    const target = await node
      .getByLabel(destination, { exact: true })
      .boundingBox();
    const emoji = await node.locator(".field-emoji").boundingBox();
    const text = await node.locator(".button-caption input").boundingBox();
    assert(type.x + type.width <= target.x && Math.abs(type.y - target.y) < 1);
    assert(emoji.x + emoji.width <= text.x && Math.abs(emoji.y - text.y) < 1);
    assert(text.y >= target.y + target.height);
    assert(
      await node
        .locator(".button-fields .block-field")
        .evaluateAll((fields) =>
          fields.every(
            (f) =>
              f.firstElementChild.getBoundingClientRect().bottom <=
              f.lastElementChild.getBoundingClientRect().top,
          ),
        ),
    );
  };
  const addBlock = async (parent, name) => {
    await group(parent)
      .locator(":scope > .component-line .component-add")
      .click();
    await p.getByRole("menuitem", { name, exact: true }).click();
  };
  await edit(
    "source",
    'message Groups() {\n    text("Hello world!")\n    separator()\n}',
  );
  await check("Hello world!");
  await p.click("#design");
  const field = visual.locator("textarea").first();
  const initialSize = await field.boundingBox();
  const x = initialSize.x + initialSize.width - 4;
  const y = initialSize.y + initialSize.height - 4;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x - 70, y + 100, { steps: 6 });
  await p.mouse.up();
  await field.fill("Hello world!\nSecond line\nThird line");
  await check("Third line");
  const resized = await field.boundingBox();
  assert.equal(resized.width, initialSize.width);
  assert(resized.height >= initialSize.height + 90);
  await field.fill("Hello world!");
  await field.focus();
  await field.evaluate((el) => el.setSelectionRange(6, 11));
  await p.click("#emoji-trigger");
  const picker = p.locator(".emoji-panel");
  assert(Math.abs((await picker.boundingBox()).height - 468 * 1.05) < 1);
  await p.selectOption(".emoji-bottom select", "unicode");
  await p.fill(".emoji-panel input", "grinning");
  await p.click('.emoji-panel [aria-label=":grinning:"]');
  await p.keyboard.press("Escape");
  assert.equal(await field.inputValue(), "Hello 😀!");
  await check("Hello");
  await addBlock("message", "Container");
  await group("container").locator(".empty-group").waitFor();
  await visual
    .locator(".block-error")
    .getByText("Add a block to “Container” to see the preview.")
    .waitFor();
  await check("Hello");
  assert.equal(await visual.locator("textarea").count(), 1);
  const dragText = async (from, to) => {
    const handle = group(from)
      .locator(':scope > .component-body > [data-kind="text"] .grip')
      .first();
    await handle.dragTo(to);
  };
  await dragText("message", group("container").locator(".empty-group"));
  await group("container").locator("textarea").waitFor();
  await check("Hello");
  await addBlock("message", "Section");
  await group("section").locator(".empty-group").waitFor();
  await dragText("container", group("section").locator(".fold"));
  await group("section").locator("textarea").waitFor();
  await group("container").locator(".empty-group").waitFor();
  await p.click("#undo");
  await group("container").locator("textarea").waitFor();
  await p.click("#redo");
  await group("section").locator("textarea").waitFor();
  await addBlock("section", "Button");
  await group("section").locator(".button-style").waitFor();
  await addBlock("container", "Accordion");
  await group("collapsible").locator(".empty-group").waitFor();
  await dragText("section", group("collapsible").locator(".empty-group"));
  await visual.getByText("Create item and move").waitFor();
  assert.equal(await group("item").count(), 0);
  await visual.getByText("Create item and move").click();
  await group("item").locator("textarea").waitFor();
  await dragText("item", group("section").locator(".fold"));
  await group("section").locator("textarea").waitFor();
  await dragText("section", group("collapsible").locator(".fold").first());
  await group("item").locator("textarea").waitFor();
  // Invalid targets cannot consume the block.
  await addBlock("message", "Action row");
  await group("action_row").locator(".empty-group").waitFor();
  await dragText("item", group("action_row").locator(".empty-group"));
  assert.equal(
    await group("item").locator("textarea").inputValue(),
    "Hello 😀!",
  );
  await p.setViewportSize({ width: 375, height: 812 });
  await group("text").locator(".component-more").click();
  await p.getByRole("menuitem", { name: "Move to…" }).click();
  await visual
    .locator(".move-picker")
    .getByText("Groups / Section", { exact: true })
    .click();
  await group("section").locator("textarea").waitFor();
  await addBlock("item", "Text");
  await group("item").locator("textarea").waitFor();
  await group("action_row").locator(".component-add").click();
  const options = await p.getByRole("menuitem").allTextContents();
  assert(options.includes("Menu button"));
  assert(
    !options.some((o) =>
      [
        "Primary",
        "Secondary",
        "Success",
        "Danger",
        "Link",
        "Purchase",
        "overflow_menu",
      ].includes(o),
    ),
  );
  await p.getByRole("menuitem", { name: "Button", exact: true }).click();
  await checkButtonLayout(group("action_row"));
  await group("action_row").locator(".field-emoji svg").waitFor();
  await group("action_row").locator(".button-style").click();
  assert.deepEqual(await p.getByRole("menuitemradio").allTextContents(), [
    "Primary",
    "Secondary",
    "Success",
    "Danger",
    "Link",
  ]);
  assert.equal(
    await p.getByRole("menuitemradio").locator(".button-line").count(),
    5,
  );
  await p.getByRole("menuitemradio", { name: "Secondary" }).click();
  await group("secondary").waitFor();
  await group("secondary").getByLabel("Text", { exact: true }).fill("Details");
  await group("secondary").locator(".button-style").click();
  await p.getByRole("menuitemradio", { name: "Link" }).click();
  await group("link").getByLabel("URL").fill("https://example.com/details");
  await checkButtonLayout(group("link"), "URL");
  assert.equal(
    await group("link").getByLabel("Text", { exact: true }).inputValue(),
    "Details",
  );
  await group("link").locator(".button-style").click();
  await p.getByRole("menuitemradio", { name: "Success" }).click();
  await group("success").getByLabel("ID").waitFor();
  assert.equal(
    await group("success").getByLabel("Text", { exact: true }).inputValue(),
    "Details",
  );
  await p.getByText("No issues", { exact: true }).waitFor();
  await check("Hello");
  await p.setViewportSize({ width: 1440, height: 800 });
  await p.click("#code");
  const moved = (await download("dc", "LevelUp")).toString();
  assert.equal(moved.split('text("Hello 😀!")').length, 2);
  assert.match(
    moved,
    /section \{\s+primary\("Button", "primary1"\)\s+text\("Hello 😀!"\)\s+\}/,
  );
  assert.match(
    moved,
    /collapsible \{\s+item\("Details"\) \{\s+text\("New text"\)/,
  );
  console.log(
    "Empty groups, cross-level moves, mobile destinations and emoji insertion OK",
  );

  // Compile and runtime diagnostics should preserve valid siblings and offsets.
  await edit(
    "source",
    'message Status() { text("OK 😁") container { text("") text("") text("valid") } action_row {} }',
  );
  await check("valid");
  await p.click("#design");
  await group("text").locator(".block-error").nth(1).waitFor();
  assert.equal(await visual.locator(".block-error").count(), 3);
  const containerFold = group("container").locator(".fold");
  await containerFold.click();
  await group("container").getByText("2 errors in child blocks").waitFor();
  await group("message").locator(".fold").first().click();
  await visual.getByText("3 errors in child blocks").waitFor();
  await group("message").locator(".fold").first().click();
  await containerFold.click();
  await group("container").locator("textarea").first().fill("Fixed");
  await check("Fixed");
  assert.equal(await group("container").locator(".block-error").count(), 1);
  await group("container").locator("textarea").nth(1).fill("Fixed too");
  await check("Fixed too");
  await addBlock("action_row", "Menu button");
  await group("overflow_menu").locator(".empty-group").waitFor();
  assert.equal(
    await group("overflow_menu").locator(".button-style").count(),
    0,
  );
  await group("overflow_menu")
    .getByRole("button", { name: "Add group", exact: true })
    .click();
  await group("group").locator(".empty-group").waitFor();
  await group("group").getByLabel("Title").fill("My actions");
  await group("group")
    .getByRole("button", { name: "Add menu item", exact: true })
    .click();
  const entry = group("menu_action_item");
  await entry.getByLabel("Title").fill("Open docs");
  await checkButtonLayout(entry);
  await entry.getByLabel("Item style").click();
  assert.deepEqual(await p.getByRole("menuitemradio").allTextContents(), [
    "Default",
    "Danger",
    "Link",
  ]);
  await p.getByRole("menuitemradio", { name: "Link" }).click();
  await entry.getByLabel("URL").fill("https://example.com/docs");
  await entry.locator(".menu-entry").click();
  await entry.locator(".entry-editor").waitFor({ state: "detached" });
  await entry.getByText("example.com/docs", { exact: true }).waitFor();
  await p.getByText("No issues", { exact: true }).waitFor();
  await p.locator("#preview .overflow").click();
  await check("My actions");
  await check("Open docs");
  await p.keyboard.press("Escape");
  await entry.locator(".menu-entry").click();
  await entry.getByLabel("Item style").click();
  await p.getByRole("menuitemradio", { name: "Danger" }).click();
  await entry.getByLabel("ID").waitFor();
  assert.equal(await entry.getByLabel("Title").inputValue(), "Open docs");
  await entry.locator('.menu-entry[data-style="danger"]').waitFor();
  await p.getByText("No issues", { exact: true }).waitFor();
  assert.equal(await visual.locator(".block-error").count(), 0);
  await p.click("#code");

  await edit(
    "source",
    'message Status(user_name: String = "Ada") { text("Hello $user_name") }',
  );
  await check("Hello Ada");
  await p.click("#design");
  const addTemplate = async (label) => {
    await visual
      .getByRole("button", { name: "Add component", exact: true })
      .click();
    await p.getByRole("menuitem", { name: label, exact: true }).click();
  };
  const cta = visual.locator(".add-template button");
  const bottomGap = () =>
    visual.evaluate(
      (v) =>
        v.getBoundingClientRect().bottom -
        v.querySelector(".add-template button").getBoundingClientRect().bottom,
    );
  await cta.waitFor();
  assert((await bottomGap()) >= 0 && (await bottomGap()) < 32);
  const vars = group("message").locator(".variable");
  await visual.getByRole("button", { name: "Variables", exact: true }).click();
  assert(await vars.isHidden());
  await visual.getByRole("button", { name: "Variables", exact: true }).click();
  await vars.getByTitle("Remove variable").click();
  await vars.getByText("Still used in this template.").waitFor();
  const varName = vars.locator(".var-name").first();
  await varName.fill("newName");
  await vars.getByText(/snake_case/).waitFor();
  await varName.fill("container");
  await vars.getByText(/Reserved/).waitFor();
  await varName.fill("first_name");
  await varName.press("Enter");
  await p.waitForFunction(
    () =>
      document.querySelector("#visual textarea").value === "Hello $first_name",
  );
  await check("Hello Ada");
  await visual.getByTitle("Add variable").click();
  const row = vars.last();
  await row.locator(".var-name").fill("first_name");
  await row.getByText(/already in use/).waitFor();
  await row.locator(".var-name").fill("score");
  await row.getByLabel("Data type").selectOption("Int");
  await row.locator(".var-default").fill("three");
  await row.getByText("Invalid default for Int").waitFor();
  await row.locator(".var-default").fill("3");
  await row.getByTitle("Save variable").click();
  await row.getByTitle("Remove variable").waitFor();
  await field.fill("Hello $first_name, score $score");
  await check("Hello Ada, score 3");
  await addTemplate("Modal");
  await group("modal").locator(".empty-group").waitFor();
  assert.equal(await group("modal").locator(".variable").count(), 0);
  await group("modal").getByTitle("Add variable").click();
  const modalVar = group("modal").locator(".variable");
  await modalVar.locator(".var-name").fill("kind");
  await modalVar.getByLabel("Data type").selectOption("ChannelType");
  await modalVar.getByLabel("kind").selectOption("VOICE");
  await modalVar.getByTitle("Save variable").click();
  await modalVar.getByTitle("Remove variable").waitFor();
  await addBlock("modal", "Text");
  await check("New text");
  await group("modal").locator("textarea").fill("");
  await group("modal").locator(".block-error").waitFor();
  await group("modal").locator(".fold").click();
  await group("modal").getByText("1 error in child blocks").waitFor();
  await addTemplate("Message");
  await group("message").last().locator(".empty-group").waitFor();
  await group("message").last().locator(".block-error").waitFor();
  await group("modal").getByText("1 error in child blocks").waitFor();
  await field.focus();
  await check("Hello Ada, score 3");
  await group("modal").getByText("1 error in child blocks").waitFor();
  await p.setViewportSize({ width: 375, height: 812 });
  await visual.evaluate((v) => (v.scrollTop = 0));
  assert((await bottomGap()) < 0);
  await visual.evaluate((v) => (v.scrollTop = v.scrollHeight));
  assert((await bottomGap()) >= 0 && (await bottomGap()) < 32);
  await p.setViewportSize({ width: 1440, height: 800 });
  await p.click("#code");
  const templates = (await download("dc", "LevelUp")).toString();
  assert(
    templates.includes(
      'message Status(first_name: String = "Ada", score: Int = 3)',
    ),
  );
  assert(
    templates.includes(
      'modal Modal(title="Modal", custom_id="modal", kind: ChannelType = VOICE)',
    ),
  );
  assert(templates.includes("message Message() {\n}"));
  console.log(
    "Partial previews, error counts, menu buttons, variables and template creation OK",
  );

  // Optional fields stay out of the source until edited. Updating one must
  // preserve sibling fields, comments, caret position and later token offsets.
  const optionalSource = `message Buttons() {
    section {
      text("Details")
      thumbnail("attachment://pic.png")
    }
    action_row {
      primary("Go", "go",) // keep me
      overflow_menu { group {
        menu_action_item("Share", custom_id="share")
      } }
    }
  }`;
  await edit("source", optionalSource);
  await check("Details");
  await p.click("#design");
  const thumb = group("thumbnail");
  const sizeSelect = thumb.getByLabel("Size");
  await sizeSelect.waitFor();
  await checkButtonLayout(group("primary"));
  assert.deepEqual(
    await sizeSelect
      .locator("option")
      .evaluateAll((nodes) => nodes.map((n) => n.value)),
    ["", "LARGE_RESPONSIVE", "LARGE", "MEDIUM_RESPONSIVE", "MEDIUM", "SMALL"],
  );
  await sizeSelect.selectOption("SMALL");
  await p.waitForFunction(
    () =>
      document.querySelector("#preview").shadowRoot.querySelector(".thumb")
        ?.offsetWidth === 40,
  );
  await thumb.getByLabel("Description").fill("Illustration");
  await check("Illustration");
  const pickEmoji = async (node) => {
    await node.getByRole("button", { name: "Emoji", exact: true }).click();
    await p.locator('.emoji-panel [aria-label=":grinning:"]').click();
    await p.locator(".emoji-panel").waitFor({ state: "detached" });
  };
  await pickEmoji(group("primary"));
  await p.locator("#preview .button .unicodeEmoji").waitFor();
  await group("primary")
    .getByRole("button", { name: "Emoji", exact: true })
    .click();
  await p.getByRole("button", { name: "Remove emoji" }).click();
  await p
    .locator("#preview .button .unicodeEmoji")
    .waitFor({ state: "detached" });
  await pickEmoji(group("primary"));
  await entry.locator(".menu-entry").click();
  const description = entry.getByLabel("Description");
  await description.pressSequentially('Hello "world"');
  await pickEmoji(entry);
  await description.fill("");
  await description.fill("Share this 🎉");
  await entry.getByLabel("Item style").click();
  await p.getByRole("menuitemradio", { name: "Danger" }).click();
  await entry.locator(".menu-entry[data-style=danger]").waitFor();
  await entry.getByLabel("ID").fill("share2");
  await entry.locator(".menu-entry[data-style=danger]").click();
  await p.getByText("No issues", { exact: true }).waitFor();
  await p.locator("#preview .overflow").click();
  await check("Share this");
  await p.locator("#preview [role=menuitem] .unicodeEmoji").first().waitFor();
  await p.keyboard.press("Escape");
  await entry.locator(".component-more").click();
  await p.getByRole("menuitemcheckbox", { name: "Disabled" }).click();
  await p.getByText("No issues", { exact: true }).waitFor();
  await p.click("#code");
  const buttonCode = (await download("dc", "LevelUp")).toString();
  assert(buttonCode.includes('primary("Go", "go", emoji="😀") // keep me'));
  assert(
    buttonCode.includes(
      'thumbnail("attachment://pic.png", size=SMALL, description="Illustration")',
    ),
  );
  const buttonJson = JSON.parse(await download("json", "Buttons"));
  const [normal, overflow] = buttonJson.components[1].components;
  assert.equal(normal.emoji.name, "😀");
  const menuItem = overflow.groups[0].components[0];
  assert.equal(menuItem.emoji.name, "😀");
  assert.equal(menuItem.description, "Share this 🎉");
  assert.equal(menuItem.disabled, true);
  assert.equal(menuItem.custom_id, "share2");
  assert.equal(menuItem.style, 2);
  assert.equal(buttonJson.components[0].accessory.size, 4);
  await edit(
    "source",
    `message Icons() {
    action_row {
      secondary("Info", "info", emoji="😀")
      link("Help", "https://example.com/help", emoji="🎉")
    }
  }`,
  );
  await check("Info");
  await p.click("#design");
  const caption = group("secondary").getByLabel("Text", { exact: true });
  await caption.fill("");
  await group("secondary").getByLabel("ID").fill("info2");
  await group("link").getByLabel("Text", { exact: true }).fill("");
  await p.getByText("No issues", { exact: true }).waitFor();
  await p.click("#code");
  const icons = JSON.parse(await download("json", "Icons")).components[0]
    .components;
  assert.equal(icons[0].custom_id, "info2");
  assert.equal(icons[1].url, "https://example.com/help");
  assert(icons.every((button) => button.emoji.name && !button.label));
  await p.click("#design");
  await caption.pressSequentially("Info again");
  await check("Info again");
  await p.click("#code");
  console.log("Thumbnail size, inline emoji, menu description and toggles OK");

  await p.mouse.move(720, 350);
  await p.mouse.down();
  await p.mouse.move(864, 350, { steps: 5 });
  await p.mouse.up();
  assert.equal(await p.getAttribute("#split", "aria-valuenow"), "60");
  await p.focus("#split");
  await p.keyboard.press("Enter");
  assert.equal(await p.getAttribute("#split", "aria-valuenow"), "50");
  await edit(
    "source",
    'message Test(xs: List<String> = ["[)]"]) { text("(Hi)") }',
  );
  await check("(Hi)");
  assert.deepEqual(await p.locator(".dc-bracket-1").allTextContents(), [
    "<",
    ">",
    "[",
    "]",
    "(",
    ")",
  ]);
  await edit("source", 'message Hello(name: String) { text("Hi $name") }');
  await check("Hi $name");
  await edit("source", 'message Demo() { action_row { primary("hi", ');
  await p.keyboard.press("Control+Space");
  await p
    .locator(".cm-completionLabel")
    .filter({ hasText: "custom_id" })
    .first()
    .waitFor();
  assert.equal(
    await p
      .locator(".cm-completionLabel")
      .filter({ hasText: /^title$/ })
      .count(),
    0,
  );
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/complete.png" });
  await p
    .locator(".cm-completionLabel")
    .filter({ hasText: "custom_id" })
    .first()
    .click();
  assert.match(await p.textContent("#source .cm-content"), /custom_id=/);
  await edit("source", "message Demo() { action_row { ");
  await p.keyboard.type("pri", { delay: 35 });
  await p
    .locator(".cm-completionLabel")
    .filter({ hasText: "primary" })
    .first()
    .waitFor();
  assert.equal(
    await p
      .locator(".cm-completionLabel")
      .filter({ hasText: "paragraph" })
      .count(),
    0,
  );
  await p.keyboard.press("Escape");
  await edit(
    "source",
    'message Hello(name: String = "Alice") { text("Hi $name") }',
  );
  await check("Hi Alice");
  await p.click("#mobile");
  assert(await p.locator("#preview.narrow").count());
  assert.equal((await size(".avatar")).width, 36);
  await p.click("#desktop");
  for (const name of ["Welcome", "Feedback", "Rewards"]) {
    await p.click("#file");
    await p
      .locator(".file-popover")
      .getByText(name + ".dc", { exact: true })
      .click();
    await check(
      { Feedback: "Your feedback", Welcome: "Hello, Ada!", Rewards: "Premium" }[
        name
      ],
    );
    await copy("json");
    const raw = await p.evaluate(() => navigator.clipboard.readText());
    const payload = JSON.parse(raw);
    if (name !== "Rewards") assert.deepEqual(payload, expected(name));
    assert.deepEqual(normalize(payload), normalize(expected(name)));
    if (name === "Feedback") {
      await png(name);
      assert.equal((await size(".modal")).width, 480);
      assert.equal((await size("textarea")).height, 90);
      await p.click("#preview .end .primary");
      await p.waitForSelector("#preview .field.invalid");
      await p.fill("#preview textarea", "Example feedback for local preview");
      await p.click("#preview .end .primary");
      await check("No data sent.");
      await p.click("#preview .modalClose");
      assert.equal(await p.inputValue("#preview textarea"), "");
    }
    console.log(name, "offline WASM and clipboard OK");
  }
  await edit("source", "message Broken(");
  await p.waitForSelector("#check.bad");
  await p.click("#export-trigger");
  assert.equal(await p.locator(".formats input:disabled").count(), 2);
  assert(await p.locator(".formats input[value=dc]").isChecked());
  await p.click("#copy");
  await p.getByText("Copied .dc", { exact: true }).waitFor();
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    "message Broken(",
  );
  assert.match(await p.textContent("#check"), /DC00/);
  await edit(
    "source",
    'message One() { text("first") }\nmessage Two() { text("second") }',
  );
  await p.waitForSelector("#discord #target:enabled");

  await check("first");
  await p.selectOption("#target", "Two");
  await check("second");
  await edit("source", read("examples/templates/Feedback.dc"));
  await check("Your feedback");
  await p.click(".account-trigger");
  await p.click("#lang");
  await p.click("#guide");
  await p.locator("article:visible h1").getByText("Первое сообщение").waitFor();
  await p.waitForSelector("article:visible .dc-keyword");
  await p.click("article:visible .code-block button");
  assert.match(
    await p.evaluate(() => navigator.clipboard.readText()),
    /message Welcome/,
  );
  await p.click('aside a[href="#docs/examples"]');
  await p.waitForSelector('aside a[aria-current=page][href="#docs/examples"]');
  assert.equal(await p.locator("article:visible").count(), 1);
  assert.equal(await p.locator("article details pre").count(), 3);
  await p.getByText("Открыть Feedback.dc").click();
  await check("Отправить");
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForSelector('#split[aria-orientation="horizontal"]');
  await palette("Светлая");
  assert.equal(
    await p
      .locator(".modal")
      .evaluate((n) => getComputedStyle(n).backgroundColor),
    "rgb(255, 255, 255)",
  );
  await palette("Тёмная");
  await p.focus("#split");
  await p.keyboard.press("ArrowDown");
  assert.equal(await p.getAttribute("#split", "aria-valuenow"), "55");
  await p.keyboard.press("Enter");
  await edit(
    "source",
    'message Safe() { media_gallery { media("https://example.invalid/private") } text("<img src=x>") }',
  );
  await check("https://example.invalid/private");
  assert.equal(await p.locator("#preview .markup img").count(), 0);
  await edit("source", read("examples/templates/Feedback.dc"));
  await check("Отправить");
  await p.setViewportSize({ width: 320, height: 844 });
  await p.click("#design");
  await visual.getByLabel("Стиль").selectOption("short");
  await visual
    .locator('select[aria-label="Стиль"] option[value="short"]:checked')
    .waitFor({ state: "attached" });
  assert(await visual.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await p.click("#code");
  assert.match(
    await p.textContent("#source .cm-content"),
    /short\("comment"\)/,
  );
  await edit("source", read("examples/templates/Feedback.dc"));
  await check("Отправить");
  for (const width of [375, 320, 768, 1024]) {
    await p.setViewportSize({ width, height: 844 });
    await p.waitForTimeout(120);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "overflow " + width,
    );
    await p.click("#export-trigger");
    const pop = await p.locator(".export-popover").boundingBox();
    assert(
      pop.x >= 0 && pop.x + pop.width <= width && pop.y + pop.height <= 844,
    );
    if (width === 375 && process.env.SHOTS)
      await p.screenshot({ path: "/tmp/export-mobile.png" });
    await p.keyboard.press("Escape");
    if (width === 375 && process.env.SHOTS)
      await p.screenshot({ path: "/tmp/mob.png", fullPage: true });
  }
  for (const width of [375, 1440]) {
    await p.setViewportSize({ width, height: 800 });
    await p.click("#guide");
    await p.waitForSelector("#docs article:visible .dc-keyword");
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "guide overflow " + width,
    );
    if (process.env.SHOTS)
      await p.screenshot({ path: "/tmp/docs" + width + ".png" });
    await p.click("#play");
    await p.click("#file");
    const menu = await p.locator(".file-popover").boundingBox();
    assert(menu.x >= 0 && menu.x + menu.width <= width);
    if (process.env.SHOTS)
      await p.screenshot({ path: "/tmp/menu" + width + ".png" });
    await p.keyboard.press("Escape");
    await edit("source", "");
    await p.waitForSelector("#check.bad");
    if (process.env.SHOTS)
      await p.screenshot({ path: "/tmp/empty" + width + ".png" });
    await edit("source", read("examples/templates/Feedback.dc"));
    await check("Отправить");
  }
  await p.setViewportSize({ width: 375, height: 844 });
  await p.click("#file");
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/file-mobile.png" });
  await p.click(".file-popover .create-file");
  await p.fill("input[name=filename]", "Notes.dc");
  await p.press("input[name=filename]", "Enter");
  await check("Hello!");
  assert.equal(await p.textContent("#file"), "Notes.dc");
  await p.click("#source .cm-content");
  await p.keyboard.press("Control+z");
  await check("Hello!");
  await edit(
    "source",
    'message One() { text("first") }\nmessage Two() { text("second") }',
  );
  await check("first");
  await p.selectOption("#discord #target", "Two");
  await check("second");
  await p.waitForFunction(
    () =>
      Object.keys(localStorage).some(
        (k) =>
          k.startsWith("dc-lang-web:v2:") &&
          Object.values(JSON.parse(localStorage[k]).document?.files || {}).some(
            (f) => f.name === "Notes" && f.target === "Two",
          ),
      ),
    null,
    { timeout: 12500 },
  );
  await p.click("#file");
  await p.fill(".file-search input", "feed");
  await p.click(".file-popover .recent-files button");
  await check("Отправить");
  await p.click("#file");
  await p.fill(".file-search input", "not");
  await p.press(".file-search input", "Enter");
  await check("second");
  assert.equal(await p.inputValue("#target"), "Two");
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log(
    "Diagnostics, editing, templates, RU/EN, viewports OK. Zero additional requests.",
  );
  await context.setOffline(false);
  await p.unroute("**/core.wasm");
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.reload();
  await check("second");
  assert.equal(await p.inputValue("#target"), "Two");
  assert.equal(await p.getAttribute("html", "lang"), "ru");
  await p.click("#brand");
  await p.waitForSelector("#home .recent-files button");
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/recents.png" });
  assert.equal(
    await p.locator("#home .recent-files button").first().textContent(),
    "Notes.dc",
  );
  await p.locator("#home .recent-files button").first().click();
  await check("second");
  await p.click("#file");
  if (process.env.SHOTS) await p.screenshot({ path: "/tmp/files.png" });
  assert.deepEqual(errors, []);
  const blocked = await context.newPage();
  blocked.setDefaultTimeout(5000);
  await blocked.addInitScript(() => {
    Object.defineProperties(navigator.storage, {
      persisted: { value: async () => false },
      persist: {
        value: async () => {
          window.asked = true;
          return false;
        },
      },
    });
    Storage.prototype.setItem = () => {
      throw new DOMException("Full", "QuotaExceededError");
    };
  });
  await blocked.goto(url);
  await blocked.locator("#preview").getByText("second").waitFor();
  await blocked.click("#brand");
  await blocked.click("#home .create-file");
  await blocked.fill("[name=filename]", "Notes.dc");
  await blocked.press("[name=filename]", "Enter");
  await blocked.waitForSelector(".new-file [role=alert]");
  await blocked.fill("[name=filename]", "Offline.dc");
  await blocked.press("[name=filename]", "Enter");
  await blocked.waitForSelector("#save-error");
  assert(await blocked.evaluate(() => window.asked));
  await blocked.locator("#preview").getByText("Hello!").waitFor();
  await blocked.click("#save-error");
  const backup = blocked.waitForEvent("download");
  await blocked.locator("#exchange").getByText("Скачать проект").click();
  assert(
    Object.values(
      JSON.parse(readFileSync(await (await backup).path(), "utf8")).files,
    ).some((f) => f.name === "Offline" && f.source.includes("Hello!")),
  );
  await blocked.close();
  console.log("Storage denial and duplicate name OK");
  console.log("New file, search, autosave, reload and component selection OK");
} finally {
  await browser?.close();
  server.close();
}
