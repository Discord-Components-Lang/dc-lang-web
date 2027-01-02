import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
export async function testOutcomes(browser, url) {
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
  const names = ["Успех", "403", "404", "429", "Сеть"];
  const source =
    'message Start { action_row { primary("Run","run") } }\n' +
    names
      .map((_, i) => "message End" + i + ' { text("Destination ' + i + '") }')
      .join("\n");
  await p.addInitScript((source) => {
    const prefix = "dc-lang-web:v2:" + location.pathname + "::";
    if (localStorage.seeded) return;
    const id = crypto.randomUUID(),
      file = crypto.randomUUID();
    localStorage.seeded = prefix + id;
    localStorage[prefix + id] = JSON.stringify({
      id,
      owner: "",
      version: 0,
      document: {
        name: "Test",
        current: { name: "Test", top: 0, anchor: 0, head: 0 },
        files: { [file]: { name: "Test", source, target: "Start", time: 1 } },
        layout: {},
        settings: {},
        links: [
          {
            from: file + ":Start",
            event: "click",
            button: "run",
            to: file + ":End0",
          },
        ],
      },
    });
  }, source);
  const button = (name) => p.getByRole("button", { name, exact: true });
  const enter = (el) => el.press("Enter");
  const preview = p.locator("#preview"),
    run = preview.locator("[data-action=run]"),
    menu = p.locator(".outcomes"),
    editor = p.locator(".outcome-editor"),
    rows = editor.locator("article");
  const read = () =>
    p.evaluate(() => JSON.parse(localStorage[localStorage.seeded]).document);
  try {
    await p.goto(url, { waitUntil: "networkidle" });
    await enter(run);
    await preview.getByText("Destination 0").waitFor();
    await p.click("#previous");
    await run.waitFor();
    await p.click("#board");
    await enter(button("Links · 1"));
    await enter(p.locator(".finder").getByText("Edit", { exact: true }));
    await enter(button("Outcomes"));
    for (const [i, name] of names.entries()) {
      if (i) await enter(button("Add outcome"));
      const row = rows.nth(i);
      await row.locator("input").fill(name);
      await row
        .locator("select")
        .selectOption(
          await row
            .locator('option[value$=":End' + i + '"]')
            .getAttribute("value"),
        );
    }
    await enter(editor.getByText("Save", { exact: true }));
    await button("Links · 5").waitFor();
    await enter(p.locator('.tile[data-key$=":Start"] [data-action=run]'));
    await enter(menu.getByText(/403 → .*End1/));
    await p.locator('.tile[data-key$=":End1"] > button:focus').waitFor();
    const saved = await read();
    assert.equal(new Set(saved.links.map((e) => e.outcome.id)).size, 5);
    await p.click("#play");
    await p.click("#previous");
    await run.waitFor();
    await p.reload({ waitUntil: "networkidle" });
    await enter(run);
    await menu.waitFor();
    await p.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    await run.waitFor();
    for (const [i, name] of names.entries()) {
      await run.click();
      await enter(menu.getByText(new RegExp(name + " → .*End" + i)));
      await preview.getByText("Destination " + i).waitFor();
      await p.click("#previous");
    }
    await p.click("#board");
    await enter(button("Links · 5"));
    await p.locator(".finder input").first().fill("Сеть");
    await p.locator(".finder").getByText("1 / 5").waitFor();
    await enter(p.locator(".finder").getByText("Edit", { exact: true }));
    await enter(button("Outcomes"));
    await rows.last().getByRole("button", { name: "Move up" }).click();
    await rows.nth(1).getByText("Delete").click();
    await enter(editor.getByText("Save", { exact: true }));
    await button("Links · 4").waitFor();
    await p.click("#play");
    await p.click("#theme");
    await p.getByRole("menuitemradio", { name: "Light", exact: true }).click();
    await p.click(".account-trigger");
    await p.click("#lang");
    await p.setViewportSize({ width: 375, height: 720 });
    await p.reload({ waitUntil: "networkidle" });
    await enter(run);
    await menu.getByText("Выберите исход").waitFor();
    assert(await menu.evaluate((el) => el.scrollWidth <= el.clientWidth));
    const doc = await read();
    assert.deepEqual(
      doc.links,
      [0, 2, 4, 3].map((i) => saved.links[i]),
    );
    assert.equal(Object.values(doc.files)[0].source, source);
    assert.deepEqual(
      (await menu.locator("button").allTextContents())
        .slice(0, 4)
        .map((s) => s.split(" → ")[0]),
      ["Успех", "404", "Сеть", "429"],
    );
    await p.keyboard.press("Escape");
    await p.click("#board");
    await enter(button("Связи · 4"));
    await enter(
      p.locator(".finder").getByText("Изменить", { exact: true }).first(),
    );
    await enter(button("Исходы"));
    assert(await editor.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await rows.last().locator("input").fill("Успех");
    await enter(editor.getByText("Сохранить", { exact: true }));
    await editor.getByText(/уникальное название/).waitFor();
    await p.keyboard.press("Escape");
    await editor.waitFor({ state: "hidden" });
    assert.deepEqual((await read()).links, doc.links);
    assert.deepEqual(errors, []);
    console.log(
      "Outcomes: legacy, five targets, Escape, order, deletion, reload, RU/EN OK",
    );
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
    await testOutcomes(browser, process.argv[2]);
  } finally {
    await browser.close();
  }
}
