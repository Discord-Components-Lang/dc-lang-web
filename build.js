import { build } from "esbuild";
import { mkdirSync, copyFileSync, readFileSync } from "node:fs";
const read = (path) => readFileSync(path, "utf8").trim();
const samples = ["Welcome", "Feedback", "Rewards"].map((name) => {
  const get = (dir, ext = "json") =>
    read(`examples/${dir}/${name}.${ext}`);
  return {
    name,
    source: get("templates", "dc"),
    input: JSON.stringify(JSON.parse(get("input")), null, 2),
    expected: get("expected"),
  };
});
mkdirSync("dist", { recursive: true });
for (const [path, file] of Object.entries({
  "target/wasm32-unknown-unknown/release/dc_web.wasm": "core.wasm",
  ".github/logo-dark.svg": "logo.svg",
  "playground/index.html": "index.html",
  "playground/shadcn-LICENSE.txt": "shadcn-LICENSE.txt",
  LICENSE: "LICENSE.txt",
  "node_modules/@fontsource/noto-sans/LICENSE": "NotoSans-LICENSE.txt",
  "target/Twemoji-LICENSE.txt": "Twemoji-LICENSE.txt",
  "playground/bot.svg": "bot.svg",
  "node_modules/html-to-image/LICENSE": "html-to-image-LICENSE.txt",
  "node_modules/@fontsource/jetbrains-mono/LICENSE": "Mono-LICENSE.txt",
  "node_modules/@fontsource-variable/inter/LICENSE": "Inter-LICENSE.txt",
  "node_modules/lucide/LICENSE": "Lucide-LICENSE.txt",
}))
  copyFileSync(path, "dist/" + file);
await build({
  entryPoints: ["playground/app.js"],
  bundle: true,
  minify: true,
  outdir: "dist",
  loader: {
    ".woff2": "dataurl",
    ".svg": "dataurl",
    ".dc": "text",
    ".java": "text",
    ".py": "text",
    ".rs": "text",
  },
  define: {
    PREVIEW_CSS: JSON.stringify(read("playground/discord/preview.css")),
    WORKER: JSON.stringify(read("playground/worker.js")),
    SHARED: JSON.stringify(samples),
  },
});
