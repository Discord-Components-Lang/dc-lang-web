import { drawPreview } from "./discord/render";

// Isolate the plugin's layout and native form controls from the editor CSS.
export function createPreview(host) {
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = PREVIEW_CSS;
  const frame = document.createElement("div");
  root.append(style, frame);
  let dispose;
  function clear() {
    dispose?.();
    dispose = null;
    frame.replaceChildren();
    frame.className = host.classList.contains("narrow")
      ? "frame mobile"
      : "frame";
  }
  let custom = new Map(),
    localOnly = false;
  return {
    catalog(rows, imported) {
      localOnly = imported;
      custom = new Map(rows.map((e) => [e.id, e]));
    },
    render(payload, t) {
      clear();
      dispose = drawPreview(
        root,
        frame,
        payload,
        t,
        frame.classList.contains("mobile"),
        custom,
        localOnly,
      );
    },
    error(message, focus) {
      clear();
      const error = document.createElement("button");
      error.className = "error";
      error.textContent = message;
      error.onclick = focus;
      frame.append(error);
    },
    captureTarget() {
      return frame.querySelector(".message,.modal");
    },
  };
}
