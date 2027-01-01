export interface ColorSwatch {
  hex: string;
  name: string;
  isNeutral?: boolean;
}

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export function normalizeHex(hex: string): string {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return (
      '#' +
      cleaned
        .split('')
        .map((c) => c + c)
        .join('')
        .toUpperCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return '#' + cleaned.toUpperCase();
  }
  return '#808080';
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const norm = normalizeHex(hex).slice(1);
  return {
    r: Number.parseInt(norm.slice(0, 2), 16),
    g: Number.parseInt(norm.slice(2, 4), 16),
    b: Number.parseInt(norm.slice(4, 6), 16),
  };
}

export function rgbToHsl(r: number, g: number, b: number): HslColor {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hexToHsl(hex: string): HslColor {
  const { r, g, b } = hexToRgb(hex);
  return rgbToHsl(r, g, b);
}

export function isNeutralHex(hex: string): boolean {
  const { h, s, l } = hexToHsl(hex);
  // Bianco, nero, grigi
  if (s <= 16 || l <= 12 || l >= 92) return true;
  // Beige, crema, sabbia, tortora, cammello, marrone caldo tenue
  if (h >= 20 && h <= 52 && s <= 42 && l >= 20 && l <= 88) return true;
  // Blu navy scuro / denim desaturato
  if (h >= 200 && h <= 245 && s <= 48 && l <= 30) return true;
  // Verde oliva molto desaturato / kaki
  if (h >= 65 && h <= 110 && s <= 28 && l >= 22 && l <= 55) return true;
  return false;
}

export function nameColorItalian(hex: string): string {
  const { h, s, l } = hexToHsl(hex);

  if (l <= 11) return 'Nero';
  if (l >= 93 && s <= 15) return 'Bianco';
  if (s <= 12) {
    if (l < 30) return 'Antracite';
    if (l < 58) return 'Grigio';
    if (l < 80) return 'Grigio chiaro';
    return 'Panna';
  }

  if (h >= 22 && h <= 48 && s <= 45) {
    if (l > 78) return 'Crema';
    if (l > 60) return 'Beige';
    if (l > 42) return 'Cammello';
    return 'Marrone';
  }

  if (h < 12 || h >= 348) {
    if (l < 32) return 'Bordeaux';
    if (l > 72) return 'Rosa corallo';
    return 'Rosso';
  }
  if (h < 32) {
    if (l < 35) return 'Ruggine';
    if (l > 72) return 'Pesca';
    return 'Arancione';
  }
  if (h < 58) {
    if (l < 42) return 'Senape';
    if (l > 78) return 'Giallo pastello';
    return 'Giallo';
  }
  if (h < 95) {
    if (l < 40) return 'Verde oliva';
    return 'Verde lime';
  }
  if (h < 155) {
    if (l < 30) return 'Verde bosco';
    if (l > 70) return 'Verde salvia';
    return 'Verde';
  }
  if (h < 195) {
    if (l < 35) return 'Ottanio';
    if (l > 72) return 'Acquamarina';
    return 'Turchese';
  }
  if (h < 225) {
    if (l < 30) return 'Blu navy';
    if (l > 70) return 'Celeste';
    return 'Azzurro';
  }
  if (h < 258) {
    if (l < 28) return 'Blu notte';
    if (s < 42) return 'Blu denim';
    return 'Blu';
  }
  if (h < 292) {
    if (l > 72) return 'Lilla';
    if (l < 35) return 'Melanzana';
    return 'Viola';
  }
  if (h < 348) {
    if (l > 72) return 'Rosa cipria';
    if (l < 36) return 'Prugna';
    return 'Fucsia';
  }

  return 'Neutro';
}

export function hueDistance(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function colorDistanceRgb(hex1: string, hex2: string): number {
  const a = hexToRgb(hex1);
  const b = hexToRgb(hex2);
  return Math.sqrt((a.r - b.r) ** 2 + (a.g - b.g) ** 2 + (a.b - b.b) ** 2);
}

export function enrichColor(hex: string, customName?: string): ColorSwatch {
  const normalized = normalizeHex(hex);
  return {
    hex: normalized,
    name: customName && customName.trim() ? customName.trim() : nameColorItalian(normalized),
    isNeutral: isNeutralHex(normalized),
  };
}
