import type { ImageCredit, ImageContent } from '@/shared/agent/study-image';
export async function printStudyImage(
  figure: HTMLElement,
  heading: string,
  instruction: string,
  description: string,
  credit?: ImageCredit,
  scale?: ImageContent['calibration']
) {
  const src = figure.querySelector('img')?.src;
  if (!src) throw new Error('Image indisponible.');
  const frame = document.createElement('iframe');
  frame.setAttribute('title', 'Fiche à imprimer');
  frame.style.cssText = 'position:fixed;width:1px;height:1px;left:-100vw;border:0';
  document.body.appendChild(frame);
  try {
    const doc = frame.contentDocument!,
      win = frame.contentWindow!;
    doc.documentElement.lang = 'fr';
    doc.title = heading;
    const style = doc.createElement('style');
    style.textContent =
      '@page {margin:16mm} body{font:12pt system-ui;color:black} h1{font-size:18pt} .media{position:relative;display:inline-block;max-width:100%} img{display:block;max-width:100%;max-height:115mm} svg{position:absolute;inset:0;width:100%;height:100%} p{line-height:1.4} .answer{height:32mm;border-bottom:1pt solid black}';
    doc.head.append(style);
    const line = (tag: string, text: string) => {
      const el = doc.createElement(tag);
      el.textContent = text;
      doc.body.append(el);
      return el;
    };
    line('h1', heading);
    line('p', instruction);
    line('p', description);
    const box = doc.createElement('div');
    box.className = 'media';
    doc.body.append(box);
    const img = doc.createElement('img');
    if (scale?.print_width_mm) {
      img.style.width = scale.print_width_mm + 'mm';
      img.style.maxHeight = 'none';
    }
    img.src = src;
    img.alt = description;
    box.append(img);
    const overlay = figure.querySelector('svg');
    if (overlay) box.append(doc.importNode(overlay, true));
    if (scale) {
      line('p', 'La barre noire en bas à gauche de l’image représente ' + scale.value + ' ' + scale.unit + '. ' + scale.source);
      if (scale.print_width_mm) {
        line('p', 'Imprime à 100 %. Vérifie à la règle que le trait suivant mesure exactement 5 cm.');
        const ruler = line('div', '');
        ruler.style.cssText = 'width:50mm;border-top:2px solid black';
      }
    }
    if (credit)
      line(
        'p',
        [
          credit.title,
          credit.creator,
          credit.date,
          credit.source,
          credit.rights,
          credit.source_url,
          credit.page && 'page ' + credit.page,
        ]
          .filter(Boolean)
          .join(' · ')
      );
    line(
      'p',
      'Entoure ou relie un détail. Décris ce que tu observes, puis explique ce que tu en déduis.'
    ).className = 'answer';
    line('p', 'Je me relis. Ai-je montré mon indice et expliqué le lien avec ma réponse ?');
    await img.decode();
    win.addEventListener('afterprint', () => frame.remove(), { once: true });
    win.focus();
    win.print();
    window.setTimeout(() => frame.remove(), 120000);
  } catch (error) {
    frame.remove();
    throw error;
  }
}
