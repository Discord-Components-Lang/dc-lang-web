import { chromium } from "playwright";
import { strict as assert } from "node:assert";

// Exercise a configured build with a mocked OAuth redirect and RPC. No external traffic.
const origin = "https://test.invalid";
const base = origin + "/dc-lang-web/";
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
  await p.click(".account-trigger");
  await p.getByText("Sign out", { exact: true }).click();
  await p.getByText("Sign in to send").waitFor();
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  console.log(
    "Mock PKCE, guild, custom emoji, preview, direct send, edit, component isolation, caret and logout OK",
  );
} finally {
  await browser.close();
}
