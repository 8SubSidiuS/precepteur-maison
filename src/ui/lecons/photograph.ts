export async function photograph(file: File) {
  if (file.size > 14 * 1024 * 1024) throw Error('Cette photo est trop lourde. Choisis une photo de moins de 14 Mo.');
  const img = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1500 / Math.max(img.width, img.height));
    if (Math.min(img.width, img.height) < 200)
      throw Error('L’image est trop petite. Reprends la feuille de plus près.');
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
    let edges = 0,
      samples = 0;
    for (let y = 1; y < canvas.height - 1; y += 3)
      for (let x = 1; x < canvas.width - 1; x += 3) {
        const i = 4 * (y * canvas.width + x),
          dy = 4 * canvas.width;
        const edge = 4 * data[i + 1] - data[i - 3] - data[i + 5] - data[i - dy + 1] - data[i + dy + 1];
        edges += edge * edge;
        samples++;
      }
    if (edges / samples < 7)
      throw Error(
        'La photo n’est pas assez nette. Éclaire la feuille, attends que l’image soit nette, puis reprends la photo.',
      );
    for (const quality of [0.85, 0.7, 0.55]) {
      const image = canvas.toDataURL('image/jpeg', quality);
      if (image.length < 490000) return image;
    }
    throw Error('La photo est trop lourde. Rapproche-toi de ta réponse, puis reprends la photo.');
  } finally {
    img.close();
  }
}

export type Framing = { left: number; right: number; top: number; bottom: number };
export async function cropPhoto(source: string, crop: Framing, turns: number) {
  const img = new Image();
  img.src = source;
  await img.decode();
  const left = Math.round((img.naturalWidth * crop.left) / 100);
  const top = Math.round((img.naturalHeight * crop.top) / 100);
  const w = Math.round((img.naturalWidth * (100 - crop.left - crop.right)) / 100);
  const h = Math.round((img.naturalHeight * (100 - crop.top - crop.bottom)) / 100);
  if (Math.min(w, h) < 120) throw Error('Le cadre est trop petit. Élargis-le pour qu’on puisse lire ta réponse.');
  const canvas = document.createElement('canvas');
  canvas.width = turns % 2 ? h : w;
  canvas.height = turns % 2 ? w : h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Cette photo ne peut pas être cadrée ici. Tu peux garder la photo entière.');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.drawImage(img, left, top, w, h, -w / 2, -h / 2, w, h);
  for (const quality of [0.85, 0.7, 0.55]) {
    const result = canvas.toDataURL('image/jpeg', quality);
    if (result.length < 490000) {
      return result;
    }
  }
  throw Error('La photo est trop lourde. Resserre le cadre autour de ta réponse.');
}

// Les curseurs suivent les bords de l'aperçu. Le recadrage final est toujours
// effectué sur le fichier d'origine, pour ne pas cumuler les pertes JPEG.
export function rotateFrame(frame: Framing, turns: number): Framing {
  let box = frame;
  for (let i = 0; i < ((turns % 4) + 4) % 4; i++) {
    box = { top: box.left, right: box.top, bottom: box.right, left: box.bottom };
  }
  return box;
}

export async function rotatedPreview(original: string, turns: number) {
  return turns ? cropPhoto(original, { left: 0, right: 0, top: 0, bottom: 0 }, turns) : original;
}
