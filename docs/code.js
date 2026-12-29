import hljs from "highlight.js/lib/core";
import rust from "highlight.js/lib/languages/rust";
import java from "highlight.js/lib/languages/java";
import python from "highlight.js/lib/languages/python";
import json from "highlight.js/lib/languages/json";
import bash from "highlight.js/lib/languages/bash";
import { Text } from "@codemirror/state";
import { highlights } from "../playground/editor";
for (const [id, grammar] of Object.entries({ rust, java, python, json, bash }))
  hljs.registerLanguage(id, grammar);

export function codeBlock(parent, source, language, t, ask, notice) {
  const block = document.createElement("div"),
    pre = document.createElement("pre"),
    button = document.createElement("button");
  block.className = "code-block";
  const text = source.trim();
  pre.textContent = text;
  button.textContent = t("Copy|Скопировать");
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      notice("Code copied|Код скопирован");
    } catch {
      notice("Clipboard unavailable|Буфер обмена недоступен");
    }
  };
  block.append(button, pre);
  parent.append(block);
  if (language !== "dc") {
    pre.innerHTML = hljs.highlight(text, { language }).value;
    return;
  }
  const doc = Text.of(text.split("\n"));
  ask(text, "tokens").then((result) => {
    if (!result?.data) return;
    const frag = document.createDocumentFragment();
    let pos = 0;
    for (let it = highlights(doc, result).iter(); it.value; it.next()) {
      const span = document.createElement("span");
      span.className = it.value.spec.class;
      span.textContent = text.slice(it.from, it.to);
      frag.append(text.slice(pos, it.from), span);
      pos = it.to;
    }
    frag.append(text.slice(pos));
    pre.replaceChildren(frag);
  });
}
