import sharp from 'sharp';
import type { AppConfig } from '../config.js';
import { enrichColor, type ColorSwatch } from '../utils/colors.js';
import { extractDominantColors } from './storage.js';

export type GarmentCategory =
  | 'top'
  | 'shirt'
  | 'trousers'
  | 'skirt'
  | 'outerwear'
  | 'dress'
  | 'jumpsuit'
  | 'shoes'
  | 'accessory';

export type GarmentPattern =
  | 'solido'
  | 'righe'
  | 'quadri'
  | 'stampa'
  | 'pois'
  | 'melange';

export interface AutoTagSuggestion {
  title: string;
  category: GarmentCategory;
  subcategory: string;
  colors: ColorSwatch[];
  pattern: GarmentPattern;
  fabric: string;
  weight: 'leggero' | 'medio' | 'pesante';
  formality: number;
  seasons: string[];
  occasions: string[];
  source: 'ai' | 'local';
}

const VALID_CATEGORIES = new Set<GarmentCategory>([
  'top',
  'shirt',
  'trousers',
  'skirt',
  'outerwear',
  'dress',
  'jumpsuit',
  'shoes',
  'accessory',
]);

const VALID_PATTERNS = new Set<GarmentPattern>([
  'solido',
  'righe',
  'quadri',
  'stampa',
  'pois',
  'melange',
]);

function heuristicFromFilename(
  filename: string,
  colors: ColorSwatch[]
): AutoTagSuggestion {
  const lower = (filename || '').toLowerCase();
  const primaryColor = colors[0]?.name || 'Neutro';

  let category: GarmentCategory = 'top';
  let subcategory = 'T-shirt';
  let fabric = 'cotone';
  let weight: 'leggero' | 'medio' | 'pesante' = 'medio';
  let formality = 2;
  let seasons = ['primavera', 'estate', 'autunno'];
  let occasions = ['casual'];

  if (/(gonna|skirt)/.test(lower)) {
    category = 'skirt';
    subcategory = 'Gonna';
    fabric = 'cotone';
    formality = 3;
  } else if (/(jean|pant|chino|trouser|short|bermuda)/.test(lower)) {
    category = 'trousers';
    subcategory = /jean/.test(lower) ? 'Jeans' : 'Pantaloni';
    fabric = /jean/.test(lower) ? 'denim' : 'cotone';
    formality = /chino|trouser/.test(lower) ? 3 : 2;
  } else if (/(giacc|blazer|cappott|coat|parka|piumin|trench|bomber)/.test(lower)) {
    category = 'outerwear';
    subcategory = /blazer/.test(lower)
      ? 'Blazer'
      : /cappott|coat/.test(lower)
        ? 'Cappotto'
        : 'Giacca';
    fabric = /cappott|coat|lana/.test(lower) ? 'lana' : 'tessuto tecnico';
    weight = /cappott|piumin|parka/.test(lower) ? 'pesante' : 'medio';
    formality = /blazer|cappott|trench/.test(lower) ? 4 : 3;
    seasons = ['autunno', 'inverno', 'primavera'];
    occasions = formality >= 4 ? ['ufficio', 'sera'] : ['casual', 'viaggio'];
  } else if (/(scarp|sneaker|stival|boot|mocassin|loafer|tacco|sandal)/.test(lower)) {
    category = 'shoes';
    subcategory = /sneaker/.test(lower)
      ? 'Sneakers'
      : /stival|boot/.test(lower)
        ? 'Stivaletti'
        : /mocassin|loafer/.test(lower)
          ? 'Mocassini'
          : 'Scarpe';
    fabric = 'pelle';
    formality = /mocassin|loafer|tacco/.test(lower) ? 4 : 2;
    seasons = ['primavera', 'estate', 'autunno', 'inverno'];
  } else if (/(tuta|jumpsuit|salopette)/.test(lower)) {
    category = 'jumpsuit';
    subcategory = 'Tuta intera';
    formality = 3;
    occasions = ['casual', 'sera'];
  } else if (/(abit|dress|tubin|chemisier)/.test(lower)) {
    category = 'dress';
    subcategory = 'Abito';
    formality = 4;
    occasions = ['sera', 'ufficio'];
  } else if (/(cravatt|tie|bors|bag|cintur|belt|sciarpa|scarf|cappell|hat|occhial|orolog)/.test(lower)) {
    category = 'accessory';
    subcategory = /cravatt|tie/.test(lower)
      ? 'Cravatta'
      : /bors|bag/.test(lower)
        ? 'Borsa'
        : /cintur|belt/.test(lower)
          ? 'Cintura'
          : /sciarpa|scarf/.test(lower)
            ? 'Sciarpa'
            : 'Accessorio';
    fabric = /cravatt|tie/.test(lower) ? 'seta' : 'pelle';
    formality = /cravatt|tie/.test(lower) ? 4 : 3;
    seasons = ['primavera', 'estate', 'autunno', 'inverno'];
  } else if (/(camici|blus)/.test(lower) || (/shirt/.test(lower) && !/t-?shirt/.test(lower))) {
    category = 'shirt';
    subcategory = 'Camicia';
    formality = 4;
    occasions = ['ufficio', 'sera', 'casual'];
  } else if (/(maglion|sweater|pullover|felpa|hoodie|cardigan)/.test(lower)) {
    category = 'top';
    subcategory = /felpa|hoodie/.test(lower) ? 'Felpa' : 'Maglione';
    fabric = /felpa|hoodie/.test(lower) ? 'cotone' : 'lana';
    weight = 'pesante';
    formality = /felpa|hoodie/.test(lower) ? 1 : 3;
    seasons = ['autunno', 'inverno'];
  }

  return {
    title: `${subcategory} ${primaryColor}`,
    category,
    subcategory,
    colors,
    pattern: 'solido',
    fabric,
    weight,
    formality,
    seasons,
    occasions,
    source: 'local',
  };
}

export async function analyzeGarmentImage(
  buffer: Buffer,
  filename: string,
  config: AppConfig
): Promise<AutoTagSuggestion> {
  const localColors = await extractDominantColors(buffer, 3);
  const fallback = heuristicFromFilename(filename, localColors);

  if (!config.aiVisionApiKey || !config.aiVisionEndpoint) {
    return fallback;
  }

  try {
    const resized = await sharp(buffer, { limitInputPixels: 25_000_000 })
      .rotate()
      .resize(768, 768, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    const base64 = resized.toString('base64');

    const prompt = `Analizza questo capo di abbigliamento e rispondi SOLO con un oggetto JSON valido (nessun testo extra, nessun markdown) con questo schema esatto:
{
  "title": "Nome breve descrittivo in italiano (es. Blazer Blu Navy, Camicia Bianca, Cravatta a Quadri)",
  "category": "top" | "shirt" | "trousers" | "skirt" | "outerwear" | "dress" | "jumpsuit" | "shoes" | "accessory",
  "subcategory": "es. T-shirt, Maglione, Camicia, Jeans, Chino, Gonna midi, Cappotto, Abito, Tuta intera, Sneakers, Cravatta, Borsa",
  "colors": [{"hex": "#RRGGBB", "name": "Nome colore in italiano"}],
  "pattern": "solido" | "righe" | "quadri" | "stampa" | "pois" | "melange",
  "fabric": "es. cotone, lana, denim, seta, lino, pelle, sintetico",
  "weight": "leggero" | "medio" | "pesante",
  "formality": 1..5,
  "seasons": ["primavera"|"estate"|"autunno"|"inverno"],
  "occasions": ["ufficio"|"casual"|"sera"|"viaggio"]
}`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(config.aiVisionEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.aiVisionApiKey}`,
      },
      body: JSON.stringify({
        model: config.aiVisionModel,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: prompt },
              {
                type: 'image_url',
                image_url: { url: `data:image/jpeg;base64,${base64}` },
              },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) return fallback;
    const json = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = json.choices?.[0]?.message?.content;
    if (!rawContent) return fallback;

    const cleaned = rawContent
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as Partial<AutoTagSuggestion>;

    const category = VALID_CATEGORIES.has(parsed.category as GarmentCategory)
      ? (parsed.category as GarmentCategory)
      : fallback.category;

    const pattern = VALID_PATTERNS.has(parsed.pattern as GarmentPattern)
      ? (parsed.pattern as GarmentPattern)
      : fallback.pattern;

    const colors =
      Array.isArray(parsed.colors) && parsed.colors.length > 0
        ? parsed.colors
            .slice(0, 3)
            .map((c) => enrichColor(c.hex || '#808080', c.name))
        : localColors;

    const formality =
      typeof parsed.formality === 'number' &&
      parsed.formality >= 1 &&
      parsed.formality <= 5
        ? Math.round(parsed.formality)
        : fallback.formality;

    return {
      title:
        typeof parsed.title === 'string' && parsed.title.trim()
          ? parsed.title.trim()
          : fallback.title,
      category,
      subcategory:
        typeof parsed.subcategory === 'string' && parsed.subcategory.trim()
          ? parsed.subcategory.trim()
          : fallback.subcategory,
      colors,
      pattern,
      fabric:
        typeof parsed.fabric === 'string' && parsed.fabric.trim()
          ? parsed.fabric.trim()
          : fallback.fabric,
      weight:
        parsed.weight === 'leggero' ||
        parsed.weight === 'medio' ||
        parsed.weight === 'pesante'
          ? parsed.weight
          : fallback.weight,
      formality,
      seasons:
        Array.isArray(parsed.seasons) && parsed.seasons.length > 0
          ? parsed.seasons
          : fallback.seasons,
      occasions:
        Array.isArray(parsed.occasions) && parsed.occasions.length > 0
          ? parsed.occasions
          : fallback.occasions,
      source: 'ai',
    };
  } catch {
    return fallback;
  }
}
