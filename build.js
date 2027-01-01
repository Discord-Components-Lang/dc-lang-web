import { reference } from "./docs/reference.js";
import { build } from "esbuild";
import { mkdirSync, copyFileSync, readFileSync, writeFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8").trim();
const samples = ["Welcome", "Feedback", "Rewards"].map((name) => {
  const get = (dir, ext = "json") => read(`examples/${dir}/${name}.${ext}`);
  return {
    name,
    source: get("templates", "dc"),
    input: JSON.stringify(JSON.parse(get("input")), null, 2),
    expected: get("expected"),
  };
});
const output = process.argv.includes("--fixture")
  ? "target/discord-fixture"
  : "dist";
mkdirSync(output, { recursive: true });
for (const [path, file] of Object.entries({
  "target/wasm32-unknown-unknown/release/dc_web.wasm": "core.wasm",
  ".github/logo-dark.svg": "logo.svg",
  "playground/index.html": "index.html",
  "docs/benchmark.html": "benchmark.html",
  "playground/shadcn-LICENSE.txt": "shadcn-LICENSE.txt",
  LICENSE: "LICENSE.txt",
  "node_modules/@fontsource/noto-sans/LICENSE": "NotoSans-LICENSE.txt",
  "target/Twemoji-LICENSE.txt": "Twemoji-LICENSE.txt",
  "playground/bot.svg": "bot.svg",
  "node_modules/@supabase/supabase-js/LICENSE": "supabase-LICENSE.txt",
  "node_modules/highlight.js/LICENSE": "highlight-LICENSE.txt",
  "node_modules/diff/LICENSE": "diff-LICENSE.txt",
  "node_modules/html-to-image/LICENSE": "html-to-image-LICENSE.txt",
  "node_modules/@fontsource/jetbrains-mono/LICENSE": "Mono-LICENSE.txt",
  "node_modules/@fontsource-variable/inter/LICENSE": "Inter-LICENSE.txt",
  "node_modules/lucide/LICENSE": "Lucide-LICENSE.txt",
}))
  copyFileSync(path, output + "/" + file);
// Local development uses only these three public build settings.
if (!process.env.CI && !process.argv.includes("--fixture")) {
  try {
    process.loadEnvFile(".env");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
const {
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: key,
  DISCORD_CLIENT_ID: id,
} = process.env;
const discord = url || key || id ? { url, key, id } : null;
if (discord) {
  if (
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) ||
    !/^sb_publishable_[a-zA-Z0-9_-]+$/.test(key) ||
    !/^\d{17,20}$/.test(id)
  )
    throw Error(
      "Expected Supabase URL, publishable key and Discord application ID",
    );
  writeFileSync(
    output + "/index.html",
    read("playground/index.html").replace(
      "connect-src 'self'",
      "connect-src 'self' " + url + " https://cdn.discordapp.com",
    ),
  );
}
const worker = await build({
  entryPoints: ["playground/worker.js"],
  bundle: true,
  minify: true,
  write: false,
});
await build({
  entryPoints: ["playground/app.js"],
  bundle: true,
  minify: true,
  outdir: output,
  loader: {
    ".woff2": "dataurl",
    ".svg": "dataurl",
    ".dc": "text",
    ".java": "text",
    ".py": "text",
    ".rs": "text",
  },
  define: {
    DISCORD_CONFIG: JSON.stringify(discord),
    REFERENCE: JSON.stringify(reference),
    EMOJI_LIST: JSON.stringify(
      read("../dc-lang-rust/crates/core/src/discord-emoji.tsv"),
    ),
    PREVIEW_CSS: JSON.stringify(read("playground/discord/preview.css")),
    WORKER: JSON.stringify(worker.outputFiles[0].text),
    SHARED: JSON.stringify(samples),
  },
});
