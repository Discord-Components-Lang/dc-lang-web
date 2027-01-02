import { largeProject } from "./project-fixture.js";
import { pack } from "./playground/exchange.js";
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";

export async function testExchange(browser, url) {
  const { full } = largeProject();
  full.links[0].to = "back";
  full.view = { x: -1, y: 4, z: 0.7 };
  full.settings[full.links[0].from] = {
    input: "{}",
    caption: "Каталог",
    zone: "Intro",
    pinned: true,
    collapsed: true,
  };
  const [a, b] = Object.values(full.files);
  a.name = "Модалки/03";
  b.name = "Каталог/03";
  b.source = b.source.replace(
    /}\s*$/,
    ' action_row { string_select("menu") { option("Renamed","one") } } }',
  );
  const { from, to } = full.links[1];
  full.links[1] = {
    from,
    to,
    event: "select",
    custom_id: "menu",
    value: "one",
  };
  full.links[1].outcome = { id: crypto.randomUUID(), name: "Success" };
  full.links[3] = {
    ...full.links[1],
    to: "back",
    outcome: { id: crypto.randomUUID(), name: "Failure" },
  };
  const id = crypto.randomUUID();
  const errors = [];
  const page = async (locale) => {
    const p = await browser.newPage({
      locale,
      viewport: { width: 375, height: 720 },
    });
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(30000);
    await p.goto(url, { waitUntil: "networkidle" });
    await p.click("#brand");
    return p;
  };
  const get = async (p, re) => {
    const event = p.waitForEvent("download");
    await p.locator("#exchange").getByText(re).press("Enter");
    return JSON.parse(readFileSync(await (await event).path(), "utf8"));
  };
  const first = await page("en");
  await first.evaluate(
    ({ id, full }) => {
      localStorage["dc-lang-web:v2:" + location.pathname + "::" + id] =
        JSON.stringify({ id, version: 0, owner: "", document: full });
    },
    { id, full },
  );
  await first.reload({ waitUntil: "networkidle" });
  await first.click("#brand");
  const row = (p) => p.locator("#library > div").filter({ hasText: "133 .dc" });
  await row(first).getByText("JSON", { exact: true }).press("Enter");
  const backup = await get(first, "Download project"),
    graph = await get(first, "Download graph");
  assert.deepEqual(
    backup,
    JSON.parse(JSON.stringify(pack({ id, document: full }))),
  );
  await first.close();
  const p = await page("ru");
  const dlg = p.locator("#exchange");
  const upload = async (data) => {
    await dlg.locator("input").setInputFiles({
      name: "test.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(data)),
    });
    await p.waitForFunction(
      () => !document.querySelector("#exchange input")?.disabled,
    );
  };
  try {
    await p.getByText("Импорт проекта JSON", { exact: true }).press("Enter");
    await upload({ ...backup, version: 2 });
    assert.match(await dlg.innerText(), /Версия/);
    await upload(backup);
    if (!(await dlg.getByText("Создать копию").count()))
      throw Error((await dlg.innerText()).slice(0, 600));
    await dlg.getByText("Создать копию").press("Enter");
    await dlg.getByText("Отменить импорт").waitFor();
    await p.keyboard.press("Escape");
    await dlg.waitFor({ state: "detached" });
    await p.reload({ waitUntil: "networkidle" });
    await p.click("#brand");
    const open = () => row(p).getByText("JSON", { exact: true }).press("Enter");
    await open();
    const copy = await get(p, "Скачать проект");
    assert.notEqual(copy.id, id);
    assert.deepEqual({ ...copy, id }, backup);
    assert(await dlg.evaluate((el) => el.scrollWidth <= el.clientWidth));
    const bad = structuredClone(graph);
    bad.links[1].value = "missing";
    await upload(bad);
    assert.match(await dlg.innerText(), /Пункт отсутствует/);
    bad.links[1].value = "one";
    bad.links[1].to.declaration = "Missing";
    await upload(bad);
    assert.match(await dlg.innerText(), /Не найдено/);
    await p.keyboard.press("Escape");
    await dlg.waitFor({ state: "detached" });
    await open();
    assert.deepEqual(await get(p, "Скачать проект"), copy);
    await upload(graph);
    assert.match(await dlg.innerText(), /Связи \+0 −0/);
    await dlg.locator("select").selectOption("replace");
    assert.equal(await dlg.getByText("Применить").count(), 0);
    await upload({ ...graph, links: graph.links.slice(0, 1) });
    await dlg.locator("select").selectOption("replace");
    assert.match(await dlg.innerText(), /−209/);
    await dlg.getByText("Применить").press("Enter");
    await dlg.getByText("Отменить импорт").press("Enter");
    await dlg.getByText("Сохранено локально").waitFor();
    await p.keyboard.press("Escape");
    await dlg.waitFor({ state: "detached" });
    await open();
    assert.deepEqual(await get(p, "Скачать проект"), copy);
    assert.deepEqual(errors, []);
    console.log(
      "Exchange: 133 files, 210 links, clean profile, invalid input, merge, replace and undo OK",
    );
  } finally {
    await p.close();
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const b = await chromium.launch();
  try {
    await testExchange(b, process.argv[2]);
  } finally {
    await b.close();
  }
}
