import { declarations, fingerprint } from "./cards";
import { recoverPreview } from "./recover";

// Each worker owns a fresh instance. Retry renders use the same WASM buffer.
onmessage = async ({ data }) => {
  try {
    const { exports: core } = await WebAssembly.instantiate(data.module);
    const { reserve, memory, run, output } = core;
    const encoder = new TextEncoder(),
      decoder = new TextDecoder();
    function call(request) {
      const bytes = encoder.encode(JSON.stringify(request));
      const ptr = reserve(bytes.length);
      new Uint8Array(memory.buffer, ptr, bytes.length).set(bytes);
      const len = run();
      return JSON.parse(
        decoder.decode(new Uint8Array(memory.buffer, output(), len)),
      );
    }
    if (data.request.file) {
      data.request.source = new TextDecoder("utf-8", { fatal: true }).decode(
        await data.request.file.arrayBuffer(),
      );
    }
    const { feature, source, normalize } = data.request;
    // Discord payloads are standalone. Keep project files out of the WASM input.
    const result = call(
      feature === "import" ? { feature, source, normalize } : data.request,
    );
    if (data.request.file && result.source) {
      const ranges = call({ feature: "ranges", source: result.source });
      const [card] = declarations({ source: result.source }, ranges);
      result.hash = fingerprint(card);
    }
    if (!data.request.feature && (result.error || result.names?.length > 1)) {
      try {
        recoverPreview(data.request, result, call);
      } catch {
        // Unbalanced source or an exhausted retry budget: keep the original diagnostic.
      }
    }
    postMessage(result);
  } catch (error) {
    postMessage({ error: String(error) });
  }
};
