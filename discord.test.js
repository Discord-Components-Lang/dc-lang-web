import { batchReview } from "./batch.test.js";
import { readFileSync } from "node:fs";
import { largeProject } from "./project-fixture.js";
import { chromium } from "playwright";
import { strict as assert } from "node:assert";

// Exercise a configured build with a mocked OAuth redirect and RPC. No external traffic.
const origin = "https://test.invalid";
const base = origin + "/";
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({
    locale: "en",
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const p = await ctx.newPage();
  const calls = [],
    errors = [],
    unexpected = [];
  p.setDefaultTimeout(7500);
  p.on("pageerror", (e) => errors.push(e.message));
  const user = {
    id: "test",
    identities: [
      { provider: "discord", identity_data: { full_name: "Tester" } },
    ],
  };
  const now = Math.floor(Date.now() / 1000);
  const jwt = [
    { alg: "HS256", typ: "JWT" },
    { sub: "test", exp: now + 3600, iat: now },
    "signature",
  ]
    .map((x) => Buffer.from(JSON.stringify(x)).toString("base64url"))
    .join(".");
  const projects = new Map();
  let writes = 0;
  let guildReads = 0;
  let reads = 0;
  let catalogAttempts = 0;
  await ctx.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    const path = url.pathname;
    if (url.origin === origin) {
      const file = path.split("/").at(-1) || "index.html";
      assert(/^[a-z.]+$/.test(file));
      return route.fulfill({ path: "target/discord-fixture/" + file });
    }
    if (url.hostname === "cdn.discordapp.com")
      return route.fulfill({ path: "playground/bot.svg" });
    if (url.hostname !== "fixture.supabase.co") {
      unexpected.push(url.origin);
      return route.abort();
    }
    const reply = (json) =>
      route.fulfill({
        json,
        headers: { "access-control-allow-origin": origin },
      });
    if (path === "/auth/v1/authorize") {
      assert.equal(url.searchParams.get("provider"), "discord");
      assert.equal(url.searchParams.get("redirect_to"), base);
      assert(url.searchParams.get("code_challenge"));
      return route.fulfill({
        contentType: "text/html",
        body: `<script>location.replace("${base}?code=test-code")</script>`,
      });
    }
    if (path === "/auth/v1/token") {
      assert(req.postDataJSON().code_verifier);
      return reply({
        access_token: jwt,
        token_type: "bearer",
        expires_in: 3600,
        refresh_token: "fixture",
        user,
      });
    }
    if (path === "/auth/v1/user") return reply(user);
    if (path === "/auth/v1/logout") return reply({});
    if (path === "/rest/v1/rpc/dc_projects") {
      const { actor, changes } = req.postDataJSON();
      assert.equal(actor, user.id);
      assert(changes.every((x) => x.back_links === true));
      assert(changes.every((x) => x.outcome_links === true));
      if (changes.length) writes++;
      for (const c of changes) {
        assert(!JSON.stringify(c).includes(jwt));
        if (c.version === (projects.get(c.id)?.version || 0))
          projects.set(c.id, { ...c, version: c.version + 1 });
      }
      return reply([...projects.values()]);
    }
    if (path === "/rest/v1/rpc/dc_submit") {
      const job = req.postDataJSON();
      if (job.op === "catalog") {
        catalogAttempts++;
        if (catalogAttempts === 1)
          return route.fulfill({ status: 403, json: { message: "denied" } });
        if (catalogAttempts === 2) return route.abort();
      }
      calls.push(job);
      return reply("ticket");
    }
    if (path === "/rest/v1/rpc/dc_result") {
      const op = calls.at(-1).op;
      if (op === "guilds" && ++guildReads <= 3) return route.abort();
      if (op === "catalog" && ++reads <= 3) return route.abort();
      return reply(
        {
          guilds: { guilds: [{ name: "Community", id: "111111111111111111" }] },
          catalog: {
            channels: [{ name: "news", id: "222222222222222222" }],
            emojis: [{ name: "party_test_icon", id: "123456789012345678" }],
          },
          send: { message: "123456789012345679" },
        }[op],
      );
    }
    unexpected.push(path);
    return route.abort();
  });
  await p.goto(base);
  await p.locator("#home").getByText("LevelUp.dc").click();
  await p.locator("#preview").getByText(/Nova/).first().waitFor();
  await p.click(".account-trigger");
  await p.getByText("Invite bot").waitFor();
  await p.keyboard.press("Escape");
  await p.getByText("Sign in to send").click();
  await p.waitForSelector(".deliver:enabled");
  await p.click(".account-trigger");
  await p.getByText("Tester", { exact: true }).waitFor();
  await p.keyboard.press("Escape");
  await p.click(".deliver");
  const refresh = p.getByRole("button", { name: "Refresh servers" });
  await p.getByText("Loading servers…").waitFor();
  assert.ok(await refresh.isVisible());
  assert.ok(await refresh.isDisabled());
  assert.equal(
    await refresh.evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  await p
    .getByText("Could not read the bot response (connection interrupted)")
    .waitFor();
  await refresh.click();
  await p.locator(".refresh-servers:enabled").waitFor();
  assert.equal(guildReads, 4);
  assert.equal(calls.length, 1);
  await p.selectOption(
    ".account select[aria-label=Server]",
    "111111111111111111",
  );
  await p.getByText("Sign in again with Discord.").waitFor();
  await p.getByText("Reload channels and emoji").click();
  await p
    .getByText("Could not read the bot response (connection interrupted)")
    .waitFor();
  await p.getByText("Reload channels and emoji").click();
  await p.selectOption(
    ".account select[aria-label=Channel]",
    "222222222222222222",
  );
  assert.equal(reads, 4);
  assert.equal(catalogAttempts, 3);
  assert.equal(calls.length, 2);
  assert.equal(await p.locator(".delivery-panel .confirm-delivery").count(), 0);
  await p.click(".bind");
  assert.equal(await p.textContent("#discord .destination"), "#news");
  assert.equal(calls.length, 2);
  await p.click("#discord .deliver");
  await p.getByText("Message sent", { exact: true }).waitFor();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].body.payload.flags, 32768);
  assert(!JSON.stringify(calls).includes("message LevelUp"));
  await p.waitForSelector(".deliver:enabled");
  assert.equal(await p.textContent(".deliver"), "Edit");
  assert.equal(await p.textContent(".destination"), "#news");
  await p.click(".alternate");
  assert.equal(await p.locator(".alternatives button").count(), 1);
  assert.equal(await p.textContent(".alternatives button"), "Send");
  assert.ok(
    (await p.locator(".alternatives").boundingBox()).y <
      (await p.locator(".alternate").boundingBox()).y,
  );
  await p.keyboard.press("Escape");
  await p.reload();
  await p.waitForSelector(".deliver:enabled");
  assert.equal(await p.textContent(".deliver"), "Edit");
  await p.setViewportSize({ width: 375, height: 812 });
  assert.ok(
    await p.evaluate(
      () =>
        document.querySelector("#delivery").getBoundingClientRect().right <=
        innerWidth,
    ),
  );
  if (process.env.SHOTS)
    await p.screenshot({ path: "/tmp/discord-mobile.png" });
  await p.click(".deliver");
  await p.getByText("Message updated", { exact: true }).waitFor();
  assert.equal(calls.at(-1).body.edit.id, "123456789012345679");
  assert.equal(calls.at(-1).body.edit.payload.flags, 32768);
  assert.equal(calls.at(-1).body.channel, "222222222222222222");
  assert.equal(calls.at(-1).body.guild, "111111111111111111");
  assert.equal(calls.at(-1).body.payload, undefined);
  await p.setViewportSize({ width: 1280, height: 840 });
  const code = p.locator("#source .cm-content");
  await code.click();
  await p.keyboard.press("Control+a");
  await p.keyboard.insertText(
    'message LevelUp() { text("before  after :grinning:") }\nmessage Second() { text("other") }\nmodal Form(title="Feedback",custom_id="form") { label("Your feedback") { paragraph("comment") } }',
  );
  await p.waitForSelector("#source .cm-inline-emoji");
  await p.keyboard.press("Control+Home");
  for (let n = 0; n < 'message LevelUp() { text("before '.length; n++)
    await p.keyboard.press("ArrowRight");
  await p.click("#emoji-trigger");
  assert.equal(
    await p.locator(".emoji-groups button").first().getAttribute("aria-label"),
    "Server",
  );
  assert.equal(
    await p
      .locator(".emoji-groups button")
      .first()
      .getAttribute("aria-pressed"),
    "true",
  );
  await p.click('.emoji-grid button[aria-label=":party_test_icon:"]');
  assert.equal(
    await p.evaluate(() => navigator.clipboard.readText()),
    "<:party_test_icon:123456789012345678>",
  );
  await p.keyboard.press("Escape");
  await p.waitForSelector("#preview img.unicodeEmoji");
  assert.equal(await p.locator("#source .cm-inline-emoji").count(), 2);
  await p.keyboard.insertText("!");
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Control+c");
  assert.match(
    await p.evaluate(() => navigator.clipboard.readText()),
    /before <:party_test_icon:123456789012345678>! after :grinning:/,
  );
  await p.selectOption("#target", "Form");
  await p.getByText("Cannot send a modal").waitFor();
  assert.ok(await p.locator("#delivery button").isDisabled());
  await p.selectOption("#target", "Second");
  await p.waitForSelector(".deliver:enabled");
  assert.equal(await p.textContent(".destination"), "#choose-chat");
  assert.equal(await p.textContent(".deliver"), "Send");
  await p.click(".destination");
  await p.waitForSelector(".delivery-panel input:enabled");
  await p.fill(
    ".delivery-panel input",
    "https://discord.com/channels/111111111111111111/222222222222222222/123456789012345679",
  );
  await p.click(".bind");
  await p.click(".deliver");
  await p.getByText("Message updated", { exact: true }).waitFor();
  assert.match(JSON.stringify(calls.at(-1).body.edit.payload), /other/);
  assert.doesNotMatch(JSON.stringify(calls.at(-1).body.edit.payload), /before/);
  await p.selectOption("#target", "LevelUp");
  await p.waitForSelector(".deliver:enabled");
  assert.equal(await p.textContent(".destination"), "#news");
  assert.equal(await p.textContent(".deliver"), "Edit");
  // Render HTTPS media under the real CSP with a stub image host.
  const signed = "https://images.invalid/test.png?ex=123&token=some%2Bdata&";
  const mediaRequests = [];
  await ctx.route("https://images.invalid/**", (route) => {
    mediaRequests.push(route.request());
    if (route.request().url() !== signed)
      return route.fulfill({ contentType: "text/plain", body: "not an image" });
    return route.fulfill({
      path: "playground/bot.svg",
      headers: { "access-control-allow-origin": "*" },
    });
  });
  const replaceSource = async (text) => {
    await p.click("#source .cm-content");
    await p.keyboard.press("Control+a");
    await p.keyboard.insertText(text);
  };
  await replaceSource(`message LevelUp() {
    section { text("Pic") thumbnail("${signed}",size=SMALL,description="Badge") }
    media_gallery { media("${signed}") media("https://images.invalid/missing") media("attachment://local.png") }
    action_row {
      primary("Go","go")
      overflow_menu { group { menu_action_item("Send",custom_id="share") } }
    }
  }`);
  await p.locator("#preview .media.unavailable").waitFor();
  await p.locator("#preview .gallery img").evaluate((img) => img.decode());
  await p.locator("#preview .thumb img").evaluate((img) => img.decode());
  assert.equal(
    await p.locator("#preview .thumb img").getAttribute("alt"),
    "Badge",
  );
  assert.equal(
    await p.locator("#preview .thumb img").getAttribute("src"),
    signed,
  );
  assert(mediaRequests.some((req) => req.url() === signed));
  assert(
    mediaRequests.every(
      (req) => !req.headers().referer && req.resourceType() === "image",
    ),
  );
  await p.click("#design");
  const entries = p.locator("#visual [data-kind=menu_action_item]");
  await entries.locator(".menu-entry").click();
  for (const node of [p.locator("#visual [data-kind=primary]"), entries]) {
    await node.getByRole("button", { name: "Emoji", exact: true }).click();
    await p.click('.emoji-grid button[aria-label=":party_test_icon:"]');
    await node.locator(".field-emoji img").evaluate((img) => img.decode());
  }
  await p.locator("#preview .button img.unicodeEmoji").waitFor();
  await p.locator("#preview .overflow").click();
  await p.locator("#preview [role=menuitem] img.unicodeEmoji").waitFor();
  await p.keyboard.press("Escape");
  await p.click("#code");
  await p.keyboard.press("Control+a");
  await p.keyboard.press("Control+c");
  const sourceWithIcons = await p.evaluate(() =>
    navigator.clipboard.readText(),
  );
  assert.equal(
    sourceWithIcons.split('emoji="<:party_test_icon:123456789012345678>"')
      .length,
    3,
  );
  assert(sourceWithIcons.includes(signed));
  // Pasted emoji from outside the current server do not need a catalog entry.
  await p.click("#design");
  await p.click("#visual [data-kind=primary] .field-emoji");
  await p.fill(".emoji-panel input", "<a:wave_icon:223456789012345678>");
  await p.click('.emoji-grid button[aria-label=":wave_icon:"]');
  await p
    .locator('#preview .button img[src*="223456789012345678.gif"]')
    .waitFor();
  await p.click("#code");
  console.log(
    "External media, fallback and server emoji in buttons and menu items OK",
  );

  await p.click("#brand");
  await p.locator("#library").getByText("Copy to account").first().click();
  await p.locator("#sync").getByText("Synced").waitFor();
  assert.equal(projects.size, 1);
  const opened = p.waitForEvent("popup");
  await p.evaluate(() => {
    window.open("/#play", "_blank");
  });
  const tab = await opened;
  tab.setDefaultTimeout(7500);
  tab.on("pageerror", (e) => errors.push(e.message));
  await tab.waitForLoadState();
  await tab.locator("#sync").getByText("Synced").waitFor();
  const [shared] = projects.values();
  assert.equal(shared.version, 1);
  await tab.click("#source .cm-content");
  await tab.keyboard.press("Control+a");
  await tab.keyboard.insertText('message LevelUp { text("shared edit") }');
  await p.locator("#preview").getByText("shared edit").waitFor();
  await p.locator("#sync").getByText("Synced").waitFor();
  assert.equal(projects.get(shared.id).version, 2);
  assert.equal(projects.size, 1);
  await tab.close();
  console.log("Two tabs share one project and one revision per edit OK");
  await ctx.setOffline(true);
  await p.click("#source .cm-content");
  await p.keyboard.press("Control+a");
  await p.keyboard.insertText('message Offline { text("offline copy") }');
  await p.locator("#preview").getByText("offline copy").waitFor();
  const [remote] = projects.values();
  remote.version++;
  remote.mutation = "from-another-device";
  remote.document.name = "Cloud copy";
  await ctx.setOffline(false);
  await p.locator("#sync").getByText("Conflict").waitFor();
  await p.click("#sync");
  const compare = p.locator("#library .compare");
  await compare.click();
  const dialog = p.locator("#comparison");
  assert.match(await dialog.innerText(), /Cloud copy/);
  const downloaded = p.waitForEvent("download");
  await dialog.getByText("Download JSON").first().click();
  assert.match((await downloaded).suggestedFilename(), /local-v2/);
  await p.keyboard.press("Escape");
  assert.equal(projects.size, 1);
  await compare.click();
  await dialog.locator(".differences summary").first().click();
  await dialog.locator("details details summary").first().click();
  await dialog
    .locator("pre")
    .getByText(/offline copy/)
    .first()
    .waitFor();
  remote.version++;
  remote.mutation = "newer";
  await p.getByText("Use local").click();
  await dialog.getByText(/Versions changed/).waitFor();
  assert.equal(remote.version, 4);
  await p.getByText("Use local").click();
  await p.locator("#sync").getByText("Synced").waitFor();
  assert.equal(projects.size, 2);
  await p.reload({ waitUntil: "networkidle" });
  await p.locator("#preview").getByText("offline copy").waitFor();
  console.log(
    "Account copy, offline edit, cloud conflict, retry and reload OK",
  );
  const { full, small } = largeProject();
  full.links[0].to = "back";
  full.links[0].outcome = { id: crypto.randomUUID(), name: "Вернуться" };
  full.links[10] = {
    ...full.links[0],
    to: full.links[1].to,
    outcome: { id: crypto.randomUUID(), name: "Далее" },
  };
  const version = {
    id: crypto.randomUUID(),
    version: 2,
    mutation: crypto.randomUUID(),
    document: full,
    accepted_at: "2027-01-01T10:00:00Z",
  };
  projects.set(version.id, version);
  await p.click("#theme");
  await p.getByRole("menuitemradio", { name: "Light", exact: true }).click();
  await p.evaluate(
    ({ version, small }) => {
      localStorage["dc-lang-web:preferences:/:ru"] = "true";
      localStorage["dc-lang-web:v2:/:test:" + version.id] = JSON.stringify({
        id: version.id,
        owner: "test",
        version: 1,
        mutation: crypto.randomUUID(),
        document: small,
        pending: true,
        conflict: version,
      });
    },
    { version, small },
  );
  await p.setViewportSize({ width: 375, height: 720 });
  await p.reload({ waitUntil: "networkidle" });
  await p.click("#brand");
  await compare.press("Enter");
  await dialog.getByText("Сравнение версий").waitFor();
  assert.match(await dialog.innerText(), /Файлы \+89 · Связи \+124/);
  assert(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth));
  await dialog.locator("select").selectOption("1");
  await dialog.locator("input").uncheck();
  await dialog.getByText("Выбрать облачную").click();
  await dialog.waitFor({ state: "detached" });
  await p.click("#brand");
  await p
    .locator("#library > div")
    .filter({ hasText: "44 .dc" })
    .getByText("Восстановить копию")
    .click();
  await p.locator("#sync").getByText("Сохранено").waitFor();
  await p.getByText("Импорт проекта JSON", { exact: true }).press("Enter");
  const exchange = p.locator("#exchange");
  await exchange
    .locator("input")
    .setInputFiles("exchange/project.example.json");
  await exchange.getByText("Создать копию").press("Enter");
  await exchange.getByText("Отменить импорт").waitFor();
  await p.locator("#sync").getByText("Сохранено").waitFor();
  const imported = [...projects.values()].find(
    (x) => x.document?.name === "Survey",
  );
  assert.equal(imported.document.links.length, 4);
  assert.deepEqual(
    imported.document.links.filter((e) => e.outcome).map((e) => e.outcome.name),
    ["Open survey", "Retry"],
  );
  assert.equal(imported.document.links[1].to, "back");
  assert.equal(imported.document.links[2].value, "survey");
  assert.equal(Object.values(imported.document.settings)[0].caption, "Welcome");
  assert.equal(
    Object.values(imported.document.settings)[0].zone,
    "Introduction",
  );
  assert.equal(Object.values(imported.document.settings)[0].pinned, true);
  assert.equal(imported.version, 1);
  await exchange.getByText("Отменить импорт").press("Enter");
  await exchange.getByText("Сохранено локально").waitFor();
  await p.locator("#sync").getByText("Сохранено").waitFor();
  assert.equal(projects.get(imported.id).document, null);
  await p.keyboard.press("Escape");
  console.log("Cloud copy and versioned undo OK");
  await p.click("#brand");
  await p
    .locator("#library > div")
    .filter({ hasText: "133 .dc" })
    .locator("button")
    .first()
    .click();
  await p.click("#board");
  await p.getByText("Связи · 210").click();
  await p.locator(".finder input").first().fill(full.links.at(-1).button);
  await p.locator(".finder").getByText("1 / 210").waitFor();
  await p
    .locator(".finder article span")
    .filter({ hasText: /Open 1/ })
    .waitFor({ timeout: 30000 });
  await p.keyboard.press("Escape");
  const caller = p
    .locator('.tile [data-action="' + full.links[2].button + '"]')
    .first();
  await caller.press("Enter");
  await p.fill("#simulation input[type=text]", "Test");
  await p.locator("#simulation .primary").press("Enter");
  await p
    .locator(".outcomes")
    .getByText(/Вернуться →/)
    .press("Enter");
  await p.locator("#simulation").waitFor({ state: "hidden" });
  assert(await caller.evaluate((el) => el.matches(":focus")));
  await p.getByText("Раскладка и зоны", { exact: true }).click();
  const panel = p.locator(".organize");
  await panel.getByRole("checkbox").first().check();
  p.once("dialog", (d) => d.accept("Cloud"));
  await panel.getByText("Задать зону").click();
  await panel.getByText("Свернуть", { exact: true }).click();
  await panel.getByText("Раскладка всех").click();
  await p.locator(".layout-preview").getByText("Применить").click();
  await p.locator("#sync").getByText("Сохранено", { exact: true }).waitFor();
  const canvas = projects.get(version.id).document;
  assert(
    Object.values(canvas.settings).some(
      (s) => s.zone === "Cloud" && s.collapsed,
    ),
  );
  assert.notDeepEqual(canvas.layout, full.layout);
  await p.click("#play");
  console.log("Cloud canvas search, zones and layout OK");
  assert.equal(projects.get(version.id).document.links.length, 210);
  assert([...projects.values()].some((x) => x.document?.links.length === 86));
  await p.evaluate(
    () => (localStorage["dc-lang-web:preferences:/:ru"] = "false"),
  );
  await p.setViewportSize({ width: 1280, height: 800 });
  await p.reload({ waitUntil: "networkidle" });
  const data = JSON.parse(
    readFileSync("examples/expected/Feedback.json", "utf8"),
  );
  data.components[0].component.disabled = true;
  await p.click("#file");
  await p.click(".import-json:visible");
  await p.fill("#import-dialog textarea", JSON.stringify({ type: 9, data }));
  await p
    .locator(".import-warnings")
    .getByText(/disabled/)
    .waitFor();
  await p.click("#import-dialog .create");
  await p
    .locator("#preview")
    .getByText("Your feedback", { exact: false })
    .first()
    .waitFor();
  await p.locator("#sync").getByText("Synced").waitFor();
  const saved = projects.get(version.id).document;
  assert.equal(saved.links.length, 210);
  assert(
    Object.values(saved.files).some(
      (file) =>
        file.source.includes('custom_id="feedback"') &&
        !file.source.includes("disabled"),
    ),
  );
  console.log("Normalized modal saved to cloud alongside 210 links OK");
  const before = projects.get(version.id).version;
  const previousWrites = writes;
  await p.click("#file");
  await p.click(".import-json:visible");
  const batch = await batchReview(p);
  assert.equal(writes, previousWrites);
  await batch.locator(".apply").click();
  await batch.waitFor({ state: "hidden" });
  await p.locator("#sync").getByText("Synced").waitFor();
  const after = projects.get(version.id);
  assert.equal(after.version, before + 1);
  assert.equal(writes, previousWrites + 1);
  assert.equal(
    Object.keys(after.document.files).length,
    Object.keys(saved.files).length + 133,
  );
  assert.deepEqual(after.document.links, saved.links);
  assert.equal(
    await p
      .locator("#preview")
      .getByText("Your feedback", { exact: false })
      .first()
      .isVisible(),
    true,
  );
  console.log("133 imports, 2 errors, one RPC and one cloud revision OK");
  await p.click(".account-trigger");
  await p.getByText("Sign out", { exact: true }).click();
  await p.getByText("Sign in to send").waitFor();
  assert.equal(
    await p
      .locator("#projects option")
      .filter({ hasText: "Cloud copy" })
      .count(),
    0,
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  console.log(
    "Mock PKCE, guild, custom emoji, preview, direct send, edit, component isolation, caret and logout OK",
  );
} finally {
  await browser.close();
}
