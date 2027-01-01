// Fixed identifiers keep snapshots comparable across test runs.
export function largeProject() {
  const full = {
    name: "Catalog",
    files: {},
    links: [],
    layout: {},
    settings: {},
  };
  const id = (i) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
  const key = (i) => id(i) + ":Imported";
  for (let i = 0; i < 133; i++) {
    const name = "Screen" + i;
    let source =
      'modal Imported(title="Edit",custom_id="form") { label("Name") { short("name") } }';
    if (i === 0) full.links.push({ from: key(0), event: "submit", to: key(1) });
    else {
      const buttons = [];
      const targets = [i === 132 ? 1 : i + 1];
      if (i <= 77) targets.push(i <= 4 ? 0 : i - 1);
      for (const to of targets) {
        const button =
          "catalog:v1:450300c0492440b29eff8e4dd1faa76a:" + i + ":" + to;
        buttons.push('success("Open ' + to + '","' + button + '")');
        full.links.push({ from: key(i), event: "click", button, to: key(to) });
      }
      source =
        'message Imported {\n text("Screen ' +
        i +
        '")\n action_row { ' +
        buttons.join(" ") +
        " }\n}";
    }
    full.files[id(i)] = { name, source, target: "Imported", time: 1 };
    full.layout[key(i)] = { x: (i % 12) * 550, y: Math.floor(i / 12) * 500 };
  }
  const small = structuredClone(full);
  for (let i = 44; i < 133; i++) {
    delete small.files[id(i)];
    delete small.layout[key(i)];
  }
  small.links = small.links.filter(
    (e) => small.files[e.from.split(":")[0]] && small.files[e.to.split(":")[0]],
  );
  small.files[id(1)].name = "Catalog";
  small.files[id(1)].source = small.files[id(1)].source.replace(
    "Screen 1",
    "Start",
  );
  small.settings[key(1)] = { input: "{}" };
  return { full, small };
}
