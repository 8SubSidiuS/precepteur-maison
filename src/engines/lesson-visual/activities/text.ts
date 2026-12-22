// Share the actual unsolved order between the MCP preview and the child’s controls.
export function initialOrder(items: string[]) {
  return [...items.slice(1), items[0]];
}

/** Keep French high punctuation with the preceding word in HTML and SVG. */
export const typeset = (s: string) => s.replace(/[ \t\u00a0\u202f]+([?!;:])/g, '\u00a0$1');
export function annotationGroups<T extends { text: string; tag?: string }>(parts: T[]) {
  const groups: { text: string; tag?: string; index: number }[] = [];
  parts.forEach((p, index) => {
    const previous = groups.at(-1);
    if (previous && !p.tag && /^[.,!?;:…]+$/.test(p.text)) {
      previous.text += (/^[!?;:]/.test(p.text) ? '\u00a0' : '') + p.text;
    } else groups.push({ ...p, text: typeset(p.text), index });
  });
  return groups;
}
