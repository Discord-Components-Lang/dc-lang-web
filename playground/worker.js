// Each worker owns a fresh instance of the already compiled module.
onmessage = async ({ data }) => {
  try {
    const { exports: core } = await WebAssembly.instantiate(data.module);
    const { reserve, memory, run, output } = core;
    const bytes = new TextEncoder().encode(JSON.stringify(data.request));
    const ptr = reserve(bytes.length);
    new Uint8Array(memory.buffer, ptr, bytes.length).set(bytes);
    const len = run();
    const response = new TextDecoder().decode(
      new Uint8Array(memory.buffer, output(), len),
    );
    postMessage(JSON.parse(response));
  } catch (error) {
    postMessage({ error: String(error) });
  }
};
