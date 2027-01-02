export const actionKey = (e) =>
  JSON.stringify([
    e.from,
    e.event,
    ...(e.event === "select" ? [e.custom_id, e.value] : [e.button]),
  ]);
export function ambiguous(edges) {
  if (edges.length < 2) return false;
  return (
    edges.some((e) => !e.outcome?.name?.trim()) ||
    new Set(edges.map((e) => e.outcome?.id)).size !== edges.length ||
    new Set(edges.map((e) => e.outcome.name.trim())).size !== edges.length
  );
}
export function numbered(links = []) {
  const counts = new Map();
  return links.map((e) => {
    if (!e.outcome) return e;
    const k = actionKey(e),
      position = (counts.get(k) || 0) + 1;
    counts.set(k, position);
    return { ...e, position };
  });
}
export const suffix = (e) =>
  e.outcome
    ? " · " + (e.position ? e.position + ". " : "") + e.outcome.name
    : "";
