import * as THREE from 'three';

export interface FabricMaterialOptions {
  primaryHex: string;
  secondaryHex?: string;
  pattern: string;
  fabric: string;
  photoUrl?: string;
  usePhotoTexture?: boolean;
}

function getFabricSurfaceProps(fabric: string): {
  roughness: number;
  metalness: number;
  weaveStrength: number;
} {
  const f = (fabric || '').toLowerCase();
  if (f.includes('pelle') || f.includes('leather') || f.includes('ecopelle')) {
    return { roughness: 0.34, metalness: 0.08, weaveStrength: 0.06 };
  }
  if (f.includes('seta') || f.includes('raso') || f.includes('satin')) {
    return { roughness: 0.28, metalness: 0.12, weaveStrength: 0.03 };
  }
  if (f.includes('lana') || f.includes('cashmere') || f.includes('maglia')) {
    return { roughness: 0.92, metalness: 0.0, weaveStrength: 0.18 };
  }
  if (f.includes('denim') || f.includes('jeans')) {
    return { roughness: 0.85, metalness: 0.0, weaveStrength: 0.2 };
  }
  if (f.includes('lino')) {
    return { roughness: 0.88, metalness: 0.0, weaveStrength: 0.15 };
  }
  if (f.includes('tecnic') || f.includes('nylon') || f.includes('poliestere')) {
    return { roughness: 0.5, metalness: 0.05, weaveStrength: 0.05 };
  }
  // cotone / default
  return { roughness: 0.78, metalness: 0.0, weaveStrength: 0.1 };
}

function shiftHexLightness(hex: string, delta: number): string {
  const clean = hex.replace('#', '');
  const r = Math.max(0, Math.min(255, parseInt(clean.slice(0, 2), 16) + delta));
  const g = Math.max(0, Math.min(255, parseInt(clean.slice(2, 4), 16) + delta));
  const b = Math.max(0, Math.min(255, parseInt(clean.slice(4, 6), 16) + delta));
  return `rgb(${r},${g},${b})`;
}

export function createGarmentMaterial(
  opts: FabricMaterialOptions,
  textureLoader: THREE.TextureLoader
): THREE.MeshStandardMaterial {
  const primary = /^#[0-9a-fA-F]{6}$/.test(opts.primaryHex || '')
    ? opts.primaryHex
    : '#78716c';
  const secondary =
    opts.secondaryHex && /^#[0-9a-fA-F]{6}$/.test(opts.secondaryHex)
      ? opts.secondaryHex
      : shiftHexLightness(primary, -38);

  const surface = getFabricSurfaceProps(opts.fabric);

  if (opts.usePhotoTexture && opts.photoUrl) {
    const tex = textureLoader.load(opts.photoUrl);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1.2, 1.2);
    return new THREE.MeshStandardMaterial({
      map: tex,
      roughness: surface.roughness,
      metalness: surface.metalness,
    });
  }

  // Genera texture procedurale 256x256 su canvas per pattern + trama tessuto
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, size, size);

    const pat = (opts.pattern || 'solido').toLowerCase();
    if (pat === 'righe') {
      ctx.fillStyle = secondary;
      for (let x = 0; x < size; x += 24) {
        ctx.fillRect(x, 0, 8, size);
      }
    } else if (pat === 'quadri') {
      ctx.fillStyle = secondary;
      ctx.globalAlpha = 0.55;
      for (let i = 0; i < size; i += 32) {
        ctx.fillRect(i, 0, 6, size);
        ctx.fillRect(0, i, size, 6);
      }
      ctx.globalAlpha = 1;
    } else if (pat === 'pois') {
      ctx.fillStyle = secondary;
      for (let y = 16; y < size; y += 32) {
        for (let x = 16; x < size; x += 32) {
          ctx.beginPath();
          ctx.arc(x + ((y / 32) % 2) * 16, y, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (pat === 'stampa') {
      ctx.fillStyle = secondary;
      ctx.globalAlpha = 0.45;
      for (let i = 0; i < 42; i++) {
        const x = ((i * 67) % size);
        const y = ((i * 113) % size);
        const r = 8 + (i % 14);
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.6, (i * 0.7) % Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (pat === 'melange') {
      for (let i = 0; i < 1600; i++) {
        const x = (i * 73) % size;
        const y = (i * 137) % size;
        ctx.fillStyle =
          i % 2 === 0
            ? shiftHexLightness(primary, 24)
            : shiftHexLightness(primary, -24);
        ctx.fillRect(x, y, 2, 2);
      }
    }

    // Trama sottile del tessuto (denim diagonale, lana, cotone)
    const f = (opts.fabric || '').toLowerCase();
    ctx.globalAlpha = surface.weaveStrength;
    if (f.includes('denim') || f.includes('jeans')) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      for (let i = -size; i < size * 2; i += 6) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + size, size);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#000000';
      for (let y = 0; y < size; y += 4) {
        ctx.fillRect(0, y, size, 1);
      }
      ctx.fillStyle = '#ffffff';
      for (let x = 0; x < size; x += 4) {
        ctx.fillRect(x, 0, 1, size);
      }
    }
    ctx.globalAlpha = 1;
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.5, 2.5);

  return new THREE.MeshStandardMaterial({
    map: texture,
    roughness: surface.roughness,
    metalness: surface.metalness,
  });
}
