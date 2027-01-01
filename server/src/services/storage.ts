import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp, { type Metadata } from 'sharp';
import type { AppConfig } from '../config.js';
import {
  colorDistanceRgb,
  enrichColor,
  rgbToHex,
  type ColorSwatch,
} from '../utils/colors.js';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/heif',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.heic',
  '.heif',
]);

export interface StoredImageResult {
  imagePath: string; // percorso relativo rispetto a uploadDir: <userId>/<uuid>.webp
  thumbPath: string; // percorso relativo rispetto a uploadDir: <userId>/thumbs/<uuid>.webp
  imageHash: string;
  dominantColors: ColorSwatch[];
  bgRemoved: boolean;
}

export function validateUploadMetadata(
  filename: string,
  mimetype: string,
  byteLength: number,
  maxBytes: number
): void {
  if (byteLength <= 0) {
    throw new Error('File vuoto');
  }
  if (byteLength > maxBytes) {
    throw new Error(
      `File troppo grande (massimo ${Math.round(maxBytes / (1024 * 1024))} MB)`
    );
  }
  const normalizedMime = mimetype.toLowerCase().trim();
  if (!ALLOWED_MIME_TYPES.has(normalizedMime)) {
    throw new Error(
      `Formato MIME non supportato: ${mimetype}. Usa JPG, PNG o WebP.`
    );
  }
  const ext = path.extname(filename || '').toLowerCase();
  if (ext && !ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Estensione file non supportata: ${ext}`);
  }
}

async function tryExternalBgRemoval(
  buffer: Buffer,
  config: AppConfig
): Promise<Buffer | null> {
  if (!config.bgRemovalUrl) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const form = new FormData();
    const blob = new Blob([new Uint8Array(buffer)], { type: 'image/png' });
    form.append('file', blob, 'garment.png');

    const headers: Record<string, string> = {};
    if (config.bgRemovalApiKey) {
      headers['Authorization'] = `Bearer ${config.bgRemovalApiKey}`;
    }

    const res = await fetch(config.bgRemovalUrl, {
      method: 'POST',
      body: form,
      headers,
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength < 100) return null;
    return Buffer.from(arrayBuf);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

const SHARP_SAFE_OPTS = { limitInputPixels: 25_000_000 };

export async function extractDominantColors(
  buffer: Buffer,
  maxColors = 3
): Promise<ColorSwatch[]> {
  try {
    const { data, info } = await sharp(buffer, SHARP_SAFE_OPTS)
      .rotate()
      .resize(64, 64, { fit: 'inside' })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const buckets = new Map<
      string,
      { rSum: number; gSum: number; bSum: number; weight: number }
    >();

    const cx = info.width / 2;
    const cy = info.height / 2;
    const maxDist = Math.sqrt(cx * cx + cy * cy) || 1;

    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const idx = (y * info.width + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const a = data[idx + 3];

        // Ignora pixel trasparenti
        if (a < 180) continue;

        // Dai più peso al centro dell'immagine (dove sta il capo, evitando lo sfondo sui bordi)
        const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2) / maxDist;
        if (dist > 0.85) continue;
        const centerWeight = dist < 0.5 ? 2.2 : 1.0;

        // Quantizzazione a 24 step per canale
        const qr = Math.floor(r / 24) * 24;
        const qg = Math.floor(g / 24) * 24;
        const qb = Math.floor(b / 24) * 24;
        const key = `${qr},${qg},${qb}`;

        const entry = buckets.get(key) || {
          rSum: 0,
          gSum: 0,
          bSum: 0,
          weight: 0,
        };
        entry.rSum += r * centerWeight;
        entry.gSum += g * centerWeight;
        entry.bSum += b * centerWeight;
        entry.weight += centerWeight;
        buckets.set(key, entry);
      }
    }

    const sorted = Array.from(buckets.values()).sort(
      (a, b) => b.weight - a.weight
    );

    const selected: ColorSwatch[] = [];
    for (const bucket of sorted) {
      const hex = rgbToHex(
        bucket.rSum / bucket.weight,
        bucket.gSum / bucket.weight,
        bucket.bSum / bucket.weight
      );
      const isTooClose = selected.some((c) => colorDistanceRgb(c.hex, hex) < 42);
      if (!isTooClose) {
        selected.push(enrichColor(hex));
      }
      if (selected.length >= maxColors) break;
    }

    return selected.length > 0 ? selected : [enrichColor('#808080')];
  } catch {
    return [enrichColor('#808080')];
  }
}

export async function processAndStoreImage(
  rawBuffer: Buffer,
  userId: string,
  config: AppConfig,
  options: { removeBackground?: boolean } = {}
): Promise<StoredImageResult> {
  // Verifica che sia realmente un'immagine valida decodificabile
  let metadata: Metadata;
  try {
    metadata = await sharp(rawBuffer, SHARP_SAFE_OPTS).metadata();
  } catch {
    throw new Error('Il file caricato non è un immagine valida o supera i limiti di risoluzione.');
  }

  if (
    !metadata.format ||
    !['jpeg', 'png', 'webp', 'avif', 'heif', 'gif'].includes(metadata.format)
  ) {
    throw new Error(`Formato immagine non consentito: ${metadata.format || 'sconosciuto'}`);
  }

  // Rimozione sfondo opzionale lato server (con fallback trasparente all'originale)
  let workingBuffer = rawBuffer;
  let bgRemoved = false;
  if (options.removeBackground && config.bgRemovalUrl) {
    const cleaned = await tryExternalBgRemoval(rawBuffer, config);
    if (cleaned) {
      try {
        await sharp(cleaned).metadata();
        workingBuffer = cleaned;
        bgRemoved = true;
      } catch {
        workingBuffer = rawBuffer;
      }
    }
  }

  // Hash percettivo semplice (8x8 grayscale) + SHA256 compatto per rilevare duplicati
  const tinyGray = await sharp(workingBuffer, SHARP_SAFE_OPTS)
    .rotate()
    .resize(16, 16, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer();

  const imageHash = crypto
    .createHash('sha256')
    .update(tinyGray)
    .digest('hex')
    .slice(0, 16);

  const dominantColors = await extractDominantColors(workingBuffer, 3);

  // Nomi file randomizzati UUID v4 per evitare path traversal
  const fileId = crypto.randomUUID();
  const safeUserDir = path.basename(userId);
  const userDir = path.join(config.uploadDir, safeUserDir);
  const thumbDir = path.join(userDir, 'thumbs');

  await fs.mkdir(thumbDir, { recursive: true });

  const fullFileName = `${fileId}.webp`;
  const fullAbsPath = path.join(userDir, fullFileName);
  const thumbAbsPath = path.join(thumbDir, fullFileName);

  await sharp(workingBuffer, SHARP_SAFE_OPTS)
    .rotate()
    .resize(1600, 1600, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 84 })
    .toFile(fullAbsPath);

  await sharp(workingBuffer, SHARP_SAFE_OPTS)
    .rotate()
    .resize(420, 420, { fit: 'cover', position: 'centre' })
    .webp({ quality: 78 })
    .toFile(thumbAbsPath);

  return {
    imagePath: `${safeUserDir}/${fullFileName}`,
    thumbPath: `${safeUserDir}/thumbs/${fullFileName}`,
    imageHash,
    dominantColors,
    bgRemoved,
  };
}

export function resolveSafeUploadPath(
  uploadDir: string,
  relativePath: string
): string | null {
  const normalizedRoot = path.resolve(uploadDir);
  const resolved = path.resolve(normalizedRoot, relativePath);
  if (!resolved.startsWith(normalizedRoot + path.sep)) {
    return null;
  }
  return resolved;
}

export async function deleteStoredFiles(
  uploadDir: string,
  paths: string[]
): Promise<void> {
  for (const rel of paths) {
    const abs = resolveSafeUploadPath(uploadDir, rel);
    if (!abs) continue;
    try {
      await fs.unlink(abs);
    } catch {
      // File già assente, ignora
    }
  }
}

export async function deleteUserUploadDirectory(
  uploadDir: string,
  userId: string
): Promise<void> {
  const safeUserDir = path.basename(userId);
  if (!safeUserDir || safeUserDir === '.' || safeUserDir === '..') return;
  const abs = resolveSafeUploadPath(uploadDir, safeUserDir);
  if (!abs) return;
  try {
    await fs.rm(abs, { recursive: true, force: true });
  } catch {
    // Directory già assente, ignora
  }
}
