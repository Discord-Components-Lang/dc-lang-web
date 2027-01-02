// Fixed rectangles are obstacles. Never use movable positions as tie breakers.
export function arrange(rects, links) {
  const nodes = new Map(
    rects.map((r) => [r.key, { ...r, out: new Set(), incoming: new Set() }]),
  );
  for (const { from, to } of links) {
    if (from === to || !nodes.has(from) || !nodes.has(to)) continue;
    nodes.get(from).out.add(nodes.get(to));
    nodes.get(to).incoming.add(nodes.get(from));
  }
  const placed = rects.filter((r) => r.fixed),
    result = new Map();
  const gap = 90;
  // Share a row between small independent components.
  const rowWidth =
    Math.ceil(Math.sqrt(rects.length)) *
    (Math.max(...rects.map((r) => r.w)) + gap);
  let top = 0,
    left = 0,
    rowBottom = 0;
  const unseen = new Set(nodes.values());
  for (const root of nodes.values()) {
    if (!unseen.delete(root)) continue;
    const group = [root];
    for (const n of group)
      for (const next of [...n.out, ...n.incoming])
        if (unseen.delete(next)) group.push(next);

    // Multi-source BFS. Seed remaining cycles in stable traversal order.
    const levels = [];
    const queue = group.filter((n) => !n.incoming.size);
    for (const n of queue) n.depth = 0;
    for (const seed of [null, ...group]) {
      if (seed) {
        if (seed.depth != null) continue;
        seed.depth = 0;
        queue.push(seed);
      }
      for (const n of queue) {
        (levels[n.depth] ??= []).push(n);
        for (const next of n.out)
          if (next.depth == null) {
            next.depth = n.depth + 1;
            queue.push(next);
          }
      }
      queue.length = 0;
    }
    const columns = Math.max(4, Math.ceil(Math.sqrt(group.length)));
    if (group.every((n) => n.fixed)) continue;
    const span = levels
      .slice(0, columns)
      .reduce((w, level) => w + Math.max(...level.map((n) => n.w)) + gap, 0);
    if (left && left + span > rowWidth) {
      left = 0;
      top = rowBottom + gap;
    }
    let bottom = top,
      x = left;
    for (const [i, level] of levels.entries()) {
      if (i && i % columns === 0) {
        x = left;
        top = bottom + gap;
      }
      let y = top,
        width = 0;
      for (const n of level) {
        width = Math.max(width, n.w);
        if (n.fixed) continue;
        for (;;) {
          const hit = placed.find(
            (p) =>
              x < p.x + p.w + gap &&
              p.x < x + n.w + gap &&
              y < p.y + p.h + gap &&
              p.y < y + n.h + gap,
          );
          if (!hit) break;
          y = hit.y + hit.h + gap;
        }
        placed.push({ x, y, w: n.w, h: n.h });
        result.set(n.key, { x, y });
        y += n.h + gap;
        bottom = Math.max(bottom, y);
      }
      x += width + gap;
    }
    rowBottom = Math.max(rowBottom, bottom);
    left = levels.length > columns ? rowWidth : x + gap;
  }
  return result;
}
