import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import assert from "node:assert/strict";
import { largeProject } from "./project-fixture.js";

const file = (name, buffer) => ({ name, buffer, mimeType: "application/json" });
export async function batchReview(p) {
  const d = p.locator("#import-dialog");
  const data = JSON.parse(readFileSync("examples/expected/Feedback.json"));
  data.components[0].component.disabled = false;
  const payloads = Object.values(largeProject().full.files).map(({ name }, i) =>
    file(
      name + ".json",
      Buffer.from(
        JSON.stringify(
          i
            ? { flags: 32768, components: [{ type: 10, content: name }] }
            : { type: 9, data },
        ),
      ),
    ),
  );
  payloads.splice(
    2,
    0,
    file("broken.json", Buffer.from("{")),
    file("big.json", Buffer.alloc(1048577)),
  );
  await d.locator("input[type=file]").setInputFiles(payloads);
  await d
    .locator(".summary")
    .getByText("Selected 133/135")
    .waitFor({ timeout: 30000 });
  assert.equal(await d.locator(".problem").count(), 2);
  assert.match(await d.locator(".report").innerText(), /Modal fields/);
  assert.equal(await d.locator("input:checked").count(), 133);
  return d;
}
export async function testBatch(browser, url) {
  const p = await browser.newPage({ locale: "en", colorScheme: "dark" });
  const dir = mkdtempSync(join(tmpdir(), "batch-"));
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.setDefaultTimeout(15000);
  const d = p.locator("#import-dialog");
  const open = () => p.locator(".import-json:visible").first().press("Enter");
  const read = () =>
    p.evaluate(
      () =>
        Object.keys(localStorage)
          .filter((k) => k.startsWith("dc-lang-web:v2:"))
          .map((k) => JSON.parse(localStorage[k]).document)
          .find((d) => d.name === "My project").files,
    );
  try {
    await p.goto(url, { waitUntil: "networkidle" });
    await open();
    await d
      .locator("input[type=file]")
      .setInputFiles([
        file("big.json", Buffer.alloc(16 * 1024 * 1024)),
        file("b.json", Buffer.alloc(1)),
      ]);
    await d.getByText(/exceeds 16/).waitFor();
    await p.keyboard.press("Escape");
    await open();
    const feedback = readFileSync("examples/expected/Feedback.json");
    mkdirSync(join(dir, "nested"));
    writeFileSync(join(dir, "nested", "03.json"), feedback);
    writeFileSync(join(dir, "skip.txt"), "");
    const picker = p.waitForEvent("filechooser");
    await d.locator(".folder").click();
    await (await picker).setFiles(dir);
    await d
      .getByText(basename(dir) + "/nested/03.dc", { exact: false })
      .waitFor();
    await d.evaluate((el) => {
      const dataTransfer = new DataTransfer();
      for (const name of ["Welcome.json", "welcome.json"])
        dataTransfer.items.add(
          new File(
            ['{"components":[{"type":10,"content":"Hello"}],"flags":32768}'],
            name,
          ),
        );
      el.dispatchEvent(
        new DragEvent("drop", {
          dataTransfer,
          bubbles: true,
          cancelable: true,
        }),
      );
    });
    await d.getByText(/welcome \(3\).dc/).waitFor();
    await d.locator("input:checked").first().uncheck();
    await d.getByText("Selected 1/2", { exact: false }).waitFor();
    await p.keyboard.press("Escape");
    await open();
    await d
      .locator("input[type=file]")
      .setInputFiles(
        Array.from({ length: 50 }, (_, i) => file(i + ".json", feedback)),
      );
    await p.keyboard.press("Escape");
    assert.deepEqual(await read(), {});
    await open();
    await batchReview(p);
    await d.locator(".retry").click();
    await d.getByText(/Selected 133\/135/).waitFor();
    await d.locator(".background").click();
    await p.setViewportSize({ width: 375, height: 720 });
    await p.click(".account-trigger");
    await p.click("#lang");
    await p.locator("#resume-batch").press("Enter");
    await d.getByText(/Выбрано 133/).waitFor();
    assert(await d.evaluate((el) => el.scrollWidth <= el.clientWidth));
    assert.deepEqual(await read(), {});
    await d.locator(".apply").press("Enter");
    await d.waitFor({ state: "hidden" });
    assert.deepEqual(
      Object.values(await read()).map((f) => f.name),
      Object.values(largeProject().full.files).map((f) => f.name),
    );
    await p.getByText("Screen1.dc", { exact: true }).first().click();
    await p
      .locator("#preview")
      .getByText("Screen1", { exact: true })
      .first()
      .waitFor();
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.click("#theme");
    await p
      .getByRole("menuitemradio", { name: "Светлая", exact: true })
      .click();
    await p.click("#mobile");
    await p
      .locator("#preview")
      .getByText("Screen1", { exact: true })
      .first()
      .waitFor();
    await p.reload({ waitUntil: "networkidle" });
    await p.click("#board");
    await p.waitForFunction(
      () => document.querySelectorAll(".tile").length === 133,
    );
    assert.deepEqual(errors, []);
    console.log(
      "Batch import: folder, drop, cancellation, limits, retry, RU/EN, 133 cards OK",
    );
  } finally {
    await p.close();
    rmSync(dir, { recursive: true, force: true });
  }
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const browser = await chromium.launch();
  try {
    await testBatch(browser, process.argv[2]);
  } finally {
    await browser.close();
  }
}
