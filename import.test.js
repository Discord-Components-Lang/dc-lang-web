import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";

export async function testImport(browser, url) {
  const page = await browser.newPage({ locale: "en-US" });
  page.setDefaultTimeout(10000);
  const responses = [];
  page.on("response", (r) => {
    if (r.url().endsWith("core.wasm")) responses.push(r.status());
  });
  await page.goto(url, { waitUntil: "networkidle" });
  assert.deepEqual(responses, [200]);
  const requests = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await page.context().setOffline(true);
  for (const [i, name] of ["Rewards", "Feedback", "Welcome"].entries()) {
    if (i) await page.click("#file");
    await page.click(".import-json:visible");
    const dialog = page.locator("#import-dialog");
    const raw = dialog.locator("textarea");
    await raw.fill('{"components":[{"type":99}]}');
    await dialog.getByText(/components\[0\].type/).waitFor();
    assert.equal(await dialog.locator(".create").isVisible(), false);
    if (i)
      assert.equal(
        await page.locator("#file span").first().innerText(),
        i === 1 ? "Rewards (2).dc" : "Feedback (2).dc",
      );
    const path = "examples/expected/" + name + ".json";
    const source = readFileSync(
      "../dc-lang-rust/tests/import/" + name + ".dc",
      "utf8",
    );
    await raw.fill(readFileSync(path, "utf8"));
    await dialog.locator("pre").waitFor();
    assert.equal(await dialog.locator("pre").textContent(), source);
    await dialog.locator("input[type=file]").setInputFiles(path);
    await dialog.locator(".download").waitFor();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.locator(".download").click(),
    ]);
    assert.equal(download.suggestedFilename(), name + " (2).dc");
    assert.equal(readFileSync(await download.path(), "utf8"), source);
    await dialog.locator(".create").click();
    await page.locator("#visual [data-kind]").first().waitFor();
    await page.click("#code");
    await page
      .locator("#source .cm-content")
      .getByText(/Imported/)
      .first()
      .waitFor();
    await page
      .locator("#preview")
      .getByText(["Награды", "Your feedback", "Hello, Ada!"][i], {
        exact: false,
      })
      .first()
      .waitFor();
  }
  await page.click("#file");
  await page.click(".import-json:visible");
  const editorExport = {
    content: "",
    tts: false,
    variables: "expr",
    embeds: [],
    flags: 32768,
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 2,
            label: "",
            emoji: { name: "go", id: "123" },
            action_set_id: "42",
          },
        ],
      },
    ],
    actions: { 42: { actions: [] } },
  };
  await page.fill("#import-dialog textarea", JSON.stringify(editorExport));
  await page
    .locator("#import-dialog")
    .getByText(/custom_id="42"/)
    .waitFor();
  editorExport.actions["42"].actions.push({ type: 1 });
  await page.fill("#import-dialog textarea", JSON.stringify(editorExport));
  await page
    .locator("#import-dialog")
    .getByText(/actions.42.actions/)
    .waitFor();
  const selectExport = {
    username: "demo",
    avatar_url: "https://example.invalid/avatar.png",
    components: [
      {
        type: 1,
        components: [
          {
            type: 3,
            id: 15,
            options: [{ label: "Demo", action_set_id: "123" }],
          },
        ],
      },
    ],
    actions: { 123: { actions: [] } },
  };
  await page.fill("#import-dialog textarea", JSON.stringify(selectExport));
  await page
    .locator("#import-dialog pre")
    .filter({ hasText: "select_15" })
    .waitFor();
  const imported = await page.locator("#import-dialog pre").textContent();
  assert.match(imported, /value="123"/);
  assert.match(imported, /Webhook only/);
  await page.click("#import-dialog .cancel");
  await page.context().setOffline(false);
  await page.route("https://example.invalid/**", (route) => route.abort());
  await page.route("https://cdn.discordapp.com/**", (route) => route.abort());
  await page.click("#file");
  await page.click(".import-json:visible");
  await page.fill(
    "#import-dialog textarea",
    JSON.stringify({
      components: [
        { type: 10, content: "<:test:123456789012345678>" },
        {
          type: 12,
          items: [
            {
              media: { url: "https://example.invalid/private.png" },
              description: "Local preview",
            },
          ],
        },
      ],
    }),
  );
  await page.click("#import-dialog .create");
  await page.locator("#preview").getByText("Local preview").waitFor();
  assert.deepEqual(requests, []);
  await page.route("https://cdn.discordapp.com/emojis/**", (route) =>
    route.fulfill({ path: "playground/bot.svg" }),
  );
  await page.click("#file");
  await page.click(".import-json:visible");
  const id = "1587566803666870392";
  const cdn = `https://cdn.discordapp.com/emojis/${id}.png?size=64`;
  await page.fill(
    "#import-dialog textarea",
    JSON.stringify({
      flags: 32768,
      components: [
        {
          type: 9,
          components: [{ type: 10, content: "Channel" }],
          accessory: {
            type: 2,
            style: 2,
            custom_id: "next",
            emoji: { name: "perexod", id, animated: false },
          },
        },
      ],
    }),
  );
  await page.click("#import-dialog .create");
  for (const selector of ["#visual .field-emoji", "#preview .button"]) {
    const img = page.locator(selector + " img");
    await img.waitFor();
    assert.equal(await img.getAttribute("src"), cdn);
    assert.ok(
      await img.evaluate(async (image) => {
        await image.decode();
        return image.naturalWidth > 0;
      }),
    );
  }
  assert.deepEqual([...new Set(requests)], [cdn]);
  await page.click("#code");
  assert.match(
    await page.locator("#source .cm-content").innerText(),
    /<:perexod:1587566803666870392>/,
  );
  await page.close();
  console.log("Discord JSON imports, downloads and offline previews OK");
}

export async function testTitles(browser, url) {
  const page = await browser.newPage({
    locale: "ru",
    viewport: { width: 375, height: 720 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page.setDefaultTimeout(12000);
  try {
    await page.goto(url, { waitUntil: "networkidle" });
    const dialog = page.locator("#import-dialog");
    const path = dialog.locator("[name=path]");
    const caption = dialog.locator("[name=caption]");
    const create = dialog.locator(".create");
    const json = JSON.stringify({
      components: [{ type: 10, content: "## **Каталог**\nТовары" }],
    });
    const open = async (first = false) => {
      if (!first) await page.click("#file");
      await page.locator(".import-json:visible").press("Enter");
    };
    const upload = async () => {
      await dialog
        .locator("input[type=file]")
        .setInputFiles({
          name: "03.json",
          mimeType: "application/json",
          buffer: Buffer.from(json),
        });
      await path.waitFor();
    };
    await open(true);
    await upload();
    assert.equal(await path.inputValue(), "03.dc");
    assert.equal(await caption.getAttribute("placeholder"), "Каталог");
    assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await create.press("Enter");
    await page
      .locator("#preview")
      .getByText("Каталог", { exact: false })
      .first()
      .waitFor();
    await open();
    await upload();
    assert.equal(await path.inputValue(), "03 (2).dc");
    for (const invalid of ["../03", "03.DC", "a//b", "a$b"]) {
      await path.fill(invalid);
      await create.press("Enter");
      assert(await dialog.locator("[role=alert]").innerText());
    }
    await path.fill("Архив/03.dc");
    await caption.fill("Витрина");
    const event = page.waitForEvent("download");
    await dialog.locator(".download").press("Enter");
    const file = await event;
    assert.equal(file.suggestedFilename(), "03.dc");
    assert.equal(
      readFileSync(await file.path(), "utf8"),
      await dialog.locator("pre").textContent(),
    );
    await create.press("Enter");
    await page.locator("#file").getByText("Архив/03.dc").waitFor();
    await open();
    await page.evaluate((text) => navigator.clipboard.writeText(text), json);
    await dialog.locator("textarea").press("Control+v");
    await path.waitFor();
    assert.equal(await path.inputValue(), "Каталог.dc");
    await dialog.locator(".cancel").press("Enter");
    await page.click("#board");
    const check = async () => {
      for (const [name, title] of [
        ["03.dc", "03 · Каталог"],
        ["Архив/03.dc", "03 · Витрина"],
      ]) {
        const tile = page
          .locator(".tile")
          .filter({
            has: page.getByText(name + " · Imported", { exact: true }),
          });
        await tile.locator("strong").first().waitFor();
        assert.equal(
          await tile.locator("button > strong").textContent(),
          title,
        );
      }
    };
    await check();
    await page.reload({ waitUntil: "networkidle" });
    await check();
    console.log(
      "RU mobile card titles, clipboard, paths, download and reload OK",
    );
  } finally {
    await page.close();
  }
}

export async function testModalImport(browser, url) {
  const page = await browser.newPage({ locale: "en-US", colorScheme: "dark" });
  page.setDefaultTimeout(15000);
  try {
    await page.goto(url, { waitUntil: "networkidle" });
    const dialog = page.locator("#import-dialog");
    const raw = dialog.locator("textarea");
    const warnings = dialog.locator(".import-warnings");
    const data = JSON.parse(
      readFileSync("examples/expected/Feedback.json", "utf8"),
    );
    const expected = readFileSync(
      "../dc-lang-rust/tests/import/Feedback.dc",
      "utf8",
    );
    data.components[0].component.disabled = false;
    for (const ru of [false, true]) {
      if (ru) {
        await page.click("#theme");
        await page
          .getByRole("menuitemradio", { name: "Light", exact: true })
          .click();
        await page.setViewportSize({ width: 375, height: 720 });
        await page.click(".account-trigger");
        await page.click("#lang");
        await page.click("#file");
      }
      await page.locator(".import-json:visible").first().press("Enter");
      const payload = ru ? data : { type: 9, data };
      await raw.fill(JSON.stringify(payload));
      await warnings.getByText(ru ? /Поля формы/ : /Modal fields/).waitFor();
      assert(
        (await warnings.textContent()).includes(
          (ru ? "$" : "$.data") + ".components[0].component.disabled",
        ),
      );
      assert.equal(await dialog.locator("pre").textContent(), expected);
      assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
      await raw.fill(JSON.stringify({ type: 9, data: { title: "Bad" } }));
      await dialog.getByText(/\$\.data\.custom_id/).waitFor();
      assert.equal(await warnings.textContent(), "");
      assert.equal(await dialog.locator(".create").isVisible(), false);
      await raw.fill(JSON.stringify(payload));
      await dialog.locator(".create").waitFor();
      if (ru) await page.keyboard.press("Escape");
      else await dialog.locator(".create").press("Enter");
      await dialog.waitFor({ state: "hidden" });
    }
  } finally {
    await page.close();
  }
}
