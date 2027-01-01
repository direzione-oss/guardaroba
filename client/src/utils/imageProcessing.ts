export interface CropRect {
  x: number; // 0..1 frazione larghezza
  y: number; // 0..1 frazione altezza
  w: number; // 0..1
  h: number; // 0..1
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Impossibile leggere immagine'));
    img.src = src;
  });
}

/**
 * Ritaglia e opzionalmente rimuove uno sfondo uniforme (flood-fill dai 4 angoli)
 * direttamente lato client su Canvas. In caso di errore restituisce il file originale.
 */
export async function processImageClientSide(
  sourceBlob: Blob,
  options: {
    crop?: CropRect;
    removeUniformBg?: boolean;
    tolerance?: number;
  } = {}
): Promise<Blob> {
  const url = URL.createObjectURL(sourceBlob);
  try {
    const img = await loadImage(url);
    const crop = options.crop || { x: 0, y: 0, w: 1, h: 1 };

    const sx = Math.max(0, Math.round(img.naturalWidth * crop.x));
    const sy = Math.max(0, Math.round(img.naturalHeight * crop.y));
    const sw = Math.max(16, Math.round(img.naturalWidth * crop.w));
    const sh = Math.max(16, Math.round(img.naturalHeight * crop.h));

    // Limita dimensione max lato client per velocità su smartphone
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(sw, sh));
    const dw = Math.max(16, Math.round(sw * scale));
    const dh = Math.max(16, Math.round(sh * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext('2d');
    if (!ctx) return sourceBlob;

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, dw, dh);

    if (options.removeUniformBg) {
      applyEdgeFloodFillBgRemoval(ctx, dw, dh, options.tolerance ?? 38);
    }

    const mime = options.removeUniformBg ? 'image/png' : 'image/jpeg';
    const out = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), mime, 0.88)
    );
    return out || sourceBlob;
  } catch {
    return sourceBlob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function applyEdgeFloodFillBgRemoval(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tolerance: number
): void {
  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Campiona il colore medio dei 4 angoli come colore sfondo
  const corners = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  for (const idx of corners) {
    bgR += data[idx];
    bgG += data[idx + 1];
    bgB += data[idx + 2];
  }
  bgR /= corners.length;
  bgG /= corners.length;
  bgB /= corners.length;

  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  const tolSq = tolerance * tolerance * 3;
  const isBg = (pixelIndex: number) => {
    const i = pixelIndex * 4;
    const dr = data[i] - bgR;
    const dg = data[i + 1] - bgG;
    const db = data[i + 2] - bgB;
    return dr * dr + dg * dg + db * db <= tolSq;
  };

  const enqueue = (x: number, y: number) => {
    const p = y * width + x;
    if (visited[p]) return;
    if (!isBg(p)) return;
    visited[p] = 1;
    queue[tail++] = p;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  let removed = 0;
  while (head < tail) {
    const p = queue[head++];
    data[p * 4 + 3] = 0;
    removed++;

    const x = p % width;
    const y = (p - x) / width;
    if (x > 0) enqueue(x - 1, y);
    if (x < width - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < height - 1) enqueue(x, y + 1);
  }

  // Fallback di sicurezza: se ha rimosso oltre l'88% dell'immagine, annulla
  if (removed / (width * height) < 0.88) {
    ctx.putImageData(imgData, 0, 0);
  }
}
