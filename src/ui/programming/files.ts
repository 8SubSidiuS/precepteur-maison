export function downloadProject(contents: string, title: string, qualifier?: string): void {
  const url = URL.createObjectURL(new Blob([contents], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `Projet ${projectFilenameStem(title, qualifier)}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function projectFilenameStem(title: string, qualifier?: string): string {
  const clean = (part: string) => part.replace(/[^\p{L}\p{N} _-]/gu, '');
  const suffix = qualifier ? ` ${clean(qualifier)}` : '';
  return (clean(title).slice(0, 70 - suffix.length) || 'Cap') + suffix;
}
