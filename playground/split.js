export function splitter(workspace, handle) {
  const portrait = matchMedia("(max-width: 760px)");
  let ratio = 50;
  function set(value) {
    ratio = Math.max(25, Math.min(75, value));
    workspace.style.setProperty("--split", ratio + "%");
    handle.setAttribute("aria-valuenow", Math.round(ratio));
  }
  function orient() {
    handle.setAttribute(
      "aria-orientation",
      portrait.matches ? "horizontal" : "vertical",
    );
  }
  orient();
  portrait.addEventListener("change", orient);
  handle.onpointerdown = (event) => {
    if (event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    workspace.classList.add("dragging");
  };
  handle.onpointermove = (event) => {
    if (!handle.hasPointerCapture(event.pointerId)) return;
    const rect = workspace.getBoundingClientRect();
    const fraction = portrait.matches
      ? (event.clientY - rect.top) / rect.height
      : (event.clientX - rect.left) / rect.width;
    set(fraction * 100);
  };
  handle.onlostpointercapture = () => workspace.classList.remove("dragging");
  handle.ondblclick = () => set(50);
  handle.onkeydown = (event) => {
    const keys = {
      Home: 25,
      End: 75,
      Enter: 50,
      ArrowUp: ratio - 5,
      ArrowDown: ratio + 5,
      ArrowLeft: ratio - 5,
      ArrowRight: ratio + 5,
    };
    if (Object.hasOwn(keys, event.key)) {
      event.preventDefault();
      set(keys[event.key]);
    }
  };
}
