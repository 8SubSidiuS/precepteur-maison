/** Les URL temporaires ne sont jamais enregistrées dans le cartable. */
export function pdfBlob(bytes: Uint8Array): Blob {
  return new Blob([new Uint8Array(bytes).buffer], { type: 'application/pdf' });
}

export function downloadPdfBytes(bytes: Uint8Array, filename: string): void {
  const url = URL.createObjectURL(pdfBlob(bytes));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Le navigateur doit avoir le temps de prendre possession du fichier.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}
