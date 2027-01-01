import type { GarmentDto } from '../routes/garments.js';
import { hexToHsl, hueDistance, isNeutralHex } from '../utils/colors.js';

export type OutfitMode = 'intonato' | 'moda';
export type OccasionType = 'ufficio' | 'casual' | 'sera' | 'viaggio' | 'tutti';

export interface FeedbackSignal {
  garmentIds: string[];
  action: 'like' | 'save' | 'skip' | 'hide';
  mode: string;
}

export interface GenerateOutfitsParams {
  garments: GarmentDto[];
  mode: OutfitMode;
  occasion?: OccasionType;
  temperatureC?: number | null;
  lockedGarmentIds?: string[];
  antiRepeatDays?: number;
  limit?: number;
  feedback?: FeedbackSignal[];
}

export interface GeneratedOutfitCandidate {
  id: string;
  name: string;
  mode: OutfitMode;
  occasion: string;
  score: number;
  explanation: string;
  tags: string[];
  items: Array<{ slot: string; garment: GarmentDto }>;
}

export interface GapAnalysisItem {
  severity: 'alta' | 'media' | 'bassa';
  category: string;
  title: string;
  suggestion: string;
}

const OCCASION_FORMALITY: Record<OccasionType, [number, number]> = {
  casual: [1, 3],
  viaggio: [1, 3],
  ufficio: [3, 5],
  sera: [3, 5],
  tutti: [1, 5],
};

function primaryColorHex(g: GarmentDto): string {
  return g.colors[0]?.hex || '#808080';
}

function isGarmentNeutral(g: GarmentDto): boolean {
  if (g.colors.length === 0) return true;
  return isNeutralHex(g.colors[0].hex);
}

function daysSinceLastWorn(g: GarmentDto): number | null {
  if (!g.lastWornAt) return null;
  const dt = new Date(g.lastWornAt.replace(' ', 'T') + (g.lastWornAt.includes('Z') ? '' : 'Z'));
  if (Number.isNaN(dt.getTime())) return null;
  const diffMs = Date.now() - dt.getTime();
  return Math.max(0, diffMs / (1000 * 60 * 60 * 24));
}

function fitsTemperature(g: GarmentDto, tempC: number | null | undefined): number {
  if (tempC === null || tempC === undefined || !Number.isFinite(tempC)) return 0;
  // Freddo (< 12°C): favorisci pesante/medio, penalizza leggero/estate-only
  if (tempC < 12) {
    if (g.weight === 'pesante') return 8;
    if (g.weight === 'leggero' && !g.seasons.includes('inverno')) return -12;
    return 0;
  }
  // Caldo (> 24°C): favorisci leggero/estate, penalizza pesante/inverno-only
  if (tempC > 24) {
    if (g.weight === 'pesante') return -18;
    if (g.weight === 'leggero') return 8;
    return 0;
  }
  // Temperato (12..24°C)
  if (g.weight === 'medio') return 5;
  return 0;
}

function buildFeedbackWeights(feedback: FeedbackSignal[]): {
  garmentScore: Map<string, number>;
  pairScore: Map<string, number>;
  hiddenCombos: Set<string>;
} {
  const garmentScore = new Map<string, number>();
  const pairScore = new Map<string, number>();
  const hiddenCombos = new Set<string>();

  for (const fb of feedback) {
    const delta =
      fb.action === 'save'
        ? 6
        : fb.action === 'like'
          ? 4
          : fb.action === 'skip'
            ? -4
            : -10;

    const sortedIds = [...fb.garmentIds].sort();
    if (fb.action === 'hide') {
      hiddenCombos.add(sortedIds.join('|'));
    }

    for (const id of sortedIds) {
      garmentScore.set(id, (garmentScore.get(id) || 0) + delta);
    }

    for (let i = 0; i < sortedIds.length; i++) {
      for (let j = i + 1; j < sortedIds.length; j++) {
        const pairKey = `${sortedIds[i]}:${sortedIds[j]}`;
        pairScore.set(pairKey, (pairScore.get(pairKey) || 0) + delta * 1.3);
      }
    }
  }

  return { garmentScore, pairScore, hiddenCombos };
}

function scoreColorHarmony(
  items: GarmentDto[],
  mode: OutfitMode
): { points: number; note: string; tag: string } {
  const primaries = items.map((g) => ({
    hex: primaryColorHex(g),
    hsl: hexToHsl(primaryColorHex(g)),
    neutral: isGarmentNeutral(g),
  }));

  const chromatics = primaries.filter((c) => !c.neutral);
  const neutrals = primaries.filter((c) => c.neutral);

  // Tutti neutri
  if (chromatics.length === 0) {
    const lightnesses = primaries.map((c) => c.hsl.l);
    const spread = Math.max(...lightnesses) - Math.min(...lightnesses);
    if (mode === 'intonato') {
      return {
        points: 24 + (spread >= 15 && spread <= 60 ? 5 : 0),
        note: 'Palette interamente neutra, equilibrata e senza sforzo',
        tag: 'Palette Neutra',
      };
    }
    return {
      points: 18 + (spread >= 35 ? 7 : 0),
      note: 'Total neutral dal taglio pulito con gioco di chiari e scuri',
      tag: 'Minimal Neutro',
    };
  }

  // Neutri + 1 colore accento
  if (chromatics.length === 1) {
    const accent = chromatics[0];
    if (mode === 'intonato') {
      return {
        points: 26,
        note: `Base neutra (${neutrals.length} capi) con singolo accento cromatico armonico`,
        tag: 'Neutri + Accento',
      };
    }
    const isVivid = accent.hsl.s >= 50;
    return {
      points: isVivid ? 28 : 22,
      note: isVivid
        ? 'Pezzo statement saturo bilanciato da basi neutre'
        : 'Accento cromatico controllato su base neutra',
      tag: isVivid ? 'Statement Piece' : 'Accento Sofisticato',
    };
  }

  // 2 o più colori cromatici: analizza distanze di tonalità
  let maxHueDiff = 0;
  let minHueDiff = 180;
  for (let i = 0; i < chromatics.length; i++) {
    for (let j = i + 1; j < chromatics.length; j++) {
      const d = hueDistance(chromatics[i].hsl.h, chromatics[j].hsl.h);
      if (d > maxHueDiff) maxHueDiff = d;
      if (d < minHueDiff) minHueDiff = d;
    }
  }

  if (mode === 'intonato') {
    if (maxHueDiff <= 22) {
      return {
        points: 30,
        note: 'Armonia monocromatica tono su tono',
        tag: 'Monocromo',
      };
    }
    if (maxHueDiff <= 50) {
      return {
        points: 26,
        note: 'Schema cromatico analogo adiacente, molto armonico',
        tag: 'Colori Analoghi',
      };
    }
    // Troppi colori distanti penalizzati in modalità intonato
    return {
      points: Math.max(4, 16 - (chromatics.length - 1) * 5),
      note: 'Contrasto cromatico marcato',
      tag: 'Contrasto',
    };
  } else {
    // Modalità Moda / Editoriale
    if (chromatics.length === 2 && minHueDiff >= 120 && maxHueDiff <= 180) {
      return {
        points: 30,
        note: 'Contrasto complementare editoriale ben dosato',
        tag: 'Color Block',
      };
    }
    if (chromatics.length === 2 && minHueDiff >= 75 && maxHueDiff < 120) {
      return {
        points: 25,
        note: 'Abbinamento cromatico dinamico di tendenza',
        tag: 'Contrasto Controllato',
      };
    }
    if (maxHueDiff <= 25) {
      return {
        points: 23,
        note: 'Monocromo editoriale pulito',
        tag: 'Total Look',
      };
    }
    return {
      points: chromatics.length > 2 ? 12 : 18,
      note: 'Mix cromatico deciso',
      tag: 'Eclettico',
    };
  }
}

function scoreCandidate(
  itemsWithSlots: Array<{ slot: string; garment: GarmentDto }>,
  params: GenerateOutfitsParams,
  fbWeights: ReturnType<typeof buildFeedbackWeights>
): { score: number; explanation: string; tags: string[] } {
  const items = itemsWithSlots.map((x) => x.garment);
  const mode = params.mode;
  const occasion = params.occasion || 'tutti';
  const antiRepeatDays = params.antiRepeatDays ?? 10;

  let score = 40;
  const reasons: string[] = [];
  const tags: string[] = [];

  // 1. Armonia cromatica (0..30)
  const colorRes = scoreColorHarmony(items, mode);
  score += colorRes.points;
  reasons.push(colorRes.note);
  tags.push(colorRes.tag);

  // 2. Pattern balance
  const nonSolid = items.filter((g) => g.pattern !== 'solido');
  if (nonSolid.length === 0) {
    score += mode === 'intonato' ? 8 : 4;
  } else if (nonSolid.length === 1) {
    score += mode === 'moda' ? 10 : 7;
    tags.push(`Pattern ${nonSolid[0].pattern}`);
  } else {
    // 2+ pattern: penalizza forte in intonato, meno in moda
    score -= mode === 'intonato' ? 14 : 6;
  }

  // 3. Layering & texture (premiato in modalità moda)
  const hasOuterwear = itemsWithSlots.some((x) => x.slot === 'outerwear');
  const hasAccessory = itemsWithSlots.some((x) => x.slot === 'accessory');
  const uniqueFabrics = new Set(items.map((g) => g.fabric.toLowerCase())).size;

  if (mode === 'moda') {
    if (hasOuterwear) {
      score += 10;
      tags.push('Layering');
      reasons.push('stratificazione con capospalla');
    }
    if (hasAccessory) {
      score += 5;
      tags.push('Dettaglio Accessorio');
    }
    if (uniqueFabrics >= 3) {
      score += 6;
      reasons.push('mix di texture');
    }
  } else {
    if (hasOuterwear && params.temperatureC !== undefined && params.temperatureC !== null && params.temperatureC < 18) {
      score += 6;
    }
  }

  // 4. Coerenza di formalità e occasione
  const formalities = items.map((g) => g.formality);
  const fSpread = Math.max(...formalities) - Math.min(...formalities);
  if (fSpread <= 1) {
    score += 10;
  } else if (fSpread === 2) {
    score += mode === 'moda' ? 6 : 2;
    if (mode === 'moda') tags.push('High-Low Mix');
  } else {
    score -= 10;
  }

  if (occasion !== 'tutti') {
    const [minF, maxF] = OCCASION_FORMALITY[occasion];
    let occasionMatches = 0;
    for (const g of items) {
      const inRange = g.formality >= minF && g.formality <= maxF;
      const tagged = g.occasions.includes(occasion);
      if (inRange || tagged) occasionMatches++;
      else score -= 6;
    }
    if (occasionMatches === items.length) {
      score += 8;
      tags.push(`Ideale ${occasion}`);
    }
  }

  // 5. Meteo / Temperatura
  if (params.temperatureC !== null && params.temperatureC !== undefined) {
    let tempScore = 0;
    for (const g of items) {
      tempScore += fitsTemperature(g, params.temperatureC);
    }
    if (params.temperatureC < 14 && !hasOuterwear) {
      tempScore -= 12;
    }
    if (params.temperatureC > 25 && hasOuterwear) {
      tempScore -= 18;
    }
    score += tempScore;
  }

  // 6. Anti-ripetizione
  if (antiRepeatDays > 0) {
    let recentCount = 0;
    for (const g of items) {
      const days = daysSinceLastWorn(g);
      if (days !== null && days < antiRepeatDays) {
        recentCount++;
        const ratio = (antiRepeatDays - days) / antiRepeatDays;
        score -= Math.round(12 * ratio);
      }
    }
    if (recentCount === 0) {
      score += 4;
      tags.push('Fresco');
    }
  }

  // 7. Preferenze utente da feedback esplicito
  const sortedIds = items.map((g) => g.id).sort();
  if (fbWeights.hiddenCombos.has(sortedIds.join('|'))) {
    score -= 50;
  }
  for (const id of sortedIds) {
    score += Math.max(-12, Math.min(12, fbWeights.garmentScore.get(id) || 0));
  }
  for (let i = 0; i < sortedIds.length; i++) {
    for (let j = i + 1; j < sortedIds.length; j++) {
      const pairKey = `${sortedIds[i]}:${sortedIds[j]}`;
      score += Math.max(-15, Math.min(15, fbWeights.pairScore.get(pairKey) || 0));
    }
  }

  const normalizedScore = Math.max(10, Math.min(99, Math.round(score)));
  const explanation =
    reasons.length > 0
      ? reasons[0].charAt(0).toUpperCase() +
        reasons[0].slice(1) +
        (reasons.length > 1 ? ` con ${reasons.slice(1).join(' e ')}.` : '.')
      : 'Abbinamento bilanciato.';

  return {
    score: normalizedScore,
    explanation,
    tags: Array.from(new Set(tags)).slice(0, 4),
  };
}

function buildOutfitName(
  items: Array<{ slot: string; garment: GarmentDto }>,
  mode: OutfitMode,
  occasion: string
): string {
  const modeLabel = mode === 'moda' ? 'Editorial' : 'Armonia';
  const mainPiece =
    items.find((x) => x.slot === 'outerwear')?.garment ||
    items.find((x) => x.slot === 'dress' || x.slot === 'jumpsuit')?.garment ||
    items.find((x) => x.slot === 'shirt' || x.slot === 'top')?.garment ||
    items[0]?.garment;
  const mainColor = mainPiece?.colors[0]?.name || 'Neutro';
  const occLabel = occasion && occasion !== 'tutti' ? ` · ${occasion}` : '';
  return `${modeLabel} ${mainColor}${occLabel}`;
}

export function generateOutfits(
  params: GenerateOutfitsParams
): GeneratedOutfitCandidate[] {
  const available = params.garments.filter((g) => g.status === 'disponibile');
  const lockedSet = new Set(params.lockedGarmentIds || []);
  const lockedItems = available.filter((g) => lockedSet.has(g.id));

  const isUpper = (c: string) => c === 'top' || c === 'shirt';
  const isLower = (c: string) => c === 'trousers' || c === 'skirt' || c === 'bottom';
  const isFullBody = (c: string) => c === 'dress' || c === 'jumpsuit' || c === 'one_piece';

  const byGroup = {
    upper: available.filter((g) => isUpper(g.category)),
    lower: available.filter((g) => isLower(g.category)),
    fullBody: available.filter((g) => isFullBody(g.category)),
    outerwear: available.filter((g) => g.category === 'outerwear'),
    shoes: available.filter((g) => g.category === 'shoes'),
    accessory: available.filter((g) => g.category === 'accessory'),
  };

  const lockedByGroup = new Map<string, GarmentDto>();
  for (const item of lockedItems) {
    if (isUpper(item.category)) lockedByGroup.set('upper', item);
    else if (isLower(item.category)) lockedByGroup.set('lower', item);
    else if (isFullBody(item.category)) lockedByGroup.set('fullBody', item);
    else lockedByGroup.set(item.category, item);
  }

  const uppers = lockedByGroup.has('upper')
    ? [lockedByGroup.get('upper')!]
    : byGroup.upper;
  const lowers = lockedByGroup.has('lower')
    ? [lockedByGroup.get('lower')!]
    : byGroup.lower;
  const fullBodies = lockedByGroup.has('fullBody')
    ? [lockedByGroup.get('fullBody')!]
    : byGroup.fullBody;
  const shoesList = lockedByGroup.has('shoes')
    ? [lockedByGroup.get('shoes')!]
    : byGroup.shoes.length > 0
      ? byGroup.shoes
      : [null];

  const needOuterwear =
    lockedByGroup.has('outerwear') ||
    (params.temperatureC !== null &&
      params.temperatureC !== undefined &&
      params.temperatureC < 16);
  const skipOuterwear =
    !lockedByGroup.has('outerwear') &&
    params.temperatureC !== null &&
    params.temperatureC !== undefined &&
    params.temperatureC > 25;

  const outerwearOptions: Array<GarmentDto | null> = lockedByGroup.has(
    'outerwear'
  )
    ? [lockedByGroup.get('outerwear')!]
    : skipOuterwear
      ? [null]
      : needOuterwear && byGroup.outerwear.length > 0
        ? byGroup.outerwear
        : [null, ...byGroup.outerwear.slice(0, 6)];

  const accessoryOptions: Array<GarmentDto | null> = lockedByGroup.has(
    'accessory'
  )
    ? [lockedByGroup.get('accessory')!]
    : byGroup.accessory.length > 0
      ? [null, ...byGroup.accessory.slice(0, 4)]
      : [null];

  const rawCombos: Array<Array<{ slot: string; garment: GarmentDto }>> = [];
  const MAX_RAW = 450;

  // Combinazioni Parte Alta (Maglia/Camicia) + Parte Bassa (Pantaloni/Gonna)
  if (
    !lockedByGroup.has('fullBody') &&
    uppers.length > 0 &&
    lowers.length > 0
  ) {
    outer: for (const upper of uppers.slice(0, 12)) {
      for (const lower of lowers.slice(0, 12)) {
        for (const shoes of shoesList.slice(0, 6)) {
          for (const outer of outerwearOptions.slice(0, 5)) {
            const acc =
              accessoryOptions[
                rawCombos.length % accessoryOptions.length
              ] || null;
            const combo: Array<{ slot: string; garment: GarmentDto }> = [
              { slot: upper.category, garment: upper },
              { slot: lower.category, garment: lower },
            ];
            if (outer) combo.push({ slot: 'outerwear', garment: outer });
            if (shoes) combo.push({ slot: 'shoes', garment: shoes });
            if (acc) combo.push({ slot: 'accessory', garment: acc });
            rawCombos.push(combo);
            if (rawCombos.length >= MAX_RAW) break outer;
          }
        }
      }
    }
  }

  // Combinazioni Abito / Tuta intera
  if (
    !lockedByGroup.has('upper') &&
    !lockedByGroup.has('lower') &&
    fullBodies.length > 0
  ) {
    outer2: for (const fb of fullBodies.slice(0, 10)) {
      for (const shoes of shoesList.slice(0, 6)) {
        for (const outer of outerwearOptions.slice(0, 5)) {
          const acc =
            accessoryOptions[rawCombos.length % accessoryOptions.length] ||
            null;
          const combo: Array<{ slot: string; garment: GarmentDto }> = [
            { slot: fb.category, garment: fb },
          ];
          if (outer) combo.push({ slot: 'outerwear', garment: outer });
          if (shoes) combo.push({ slot: 'shoes', garment: shoes });
          if (acc) combo.push({ slot: 'accessory', garment: acc });
          rawCombos.push(combo);
          if (rawCombos.length >= MAX_RAW + 120) break outer2;
        }
      }
    }
  }

  const fbWeights = buildFeedbackWeights(params.feedback || []);
  const occasion = params.occasion || 'tutti';

  const scored: GeneratedOutfitCandidate[] = rawCombos.map((combo) => {
    const { score, explanation, tags } = scoreCandidate(
      combo,
      params,
      fbWeights
    );
    const key = combo
      .map((c) => c.garment.id)
      .sort()
      .join('-');
    return {
      id: `gen-${key.slice(0, 24)}`,
      name: buildOutfitName(combo, params.mode, occasion),
      mode: params.mode,
      occasion,
      score,
      explanation,
      tags,
      items: combo,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Diversificazione: evita di restituire 6 outfit quasi identici
  const limit = Math.max(1, Math.min(12, params.limit || 6));
  const selected: GeneratedOutfitCandidate[] = [];
  const seenSignatures = new Set<string>();

  for (const candidate of scored) {
    const sig = candidate.items
      .map((i) => i.garment.id)
      .sort()
      .join('|');
    if (seenSignatures.has(sig)) continue;

    // Se abbiamo già molti risultati, limita la sovrapposizione sui capi non bloccati
    const tooSimilar = selected.some((existing) => {
      const existingUnlocked = new Set(
        existing.items
          .map((i) => i.garment.id)
          .filter((id) => !lockedSet.has(id))
      );
      const candUnlocked = candidate.items
        .map((i) => i.garment.id)
        .filter((id) => !lockedSet.has(id));
      if (candUnlocked.length <= 1) return false;
      const overlap = candUnlocked.filter((id) =>
        existingUnlocked.has(id)
      ).length;
      return overlap >= candUnlocked.length;
    });

    if (tooSimilar && scored.length > limit * 2) continue;

    seenSignatures.add(sig);
    selected.push(candidate);
    if (selected.length >= limit) break;
  }

  return selected;
}

export interface MatchingGarmentSuggestion {
  garment: GarmentDto;
  matchScore: number;
  reason: string;
}

export function suggestMatchingGarments(params: {
  baseGarments: GarmentDto[];
  allGarments: GarmentDto[];
  mode: OutfitMode;
  occasion?: OccasionType;
  query?: string;
  category?: string;
  antiRepeatDays?: number;
  limit?: number;
}): MatchingGarmentSuggestion[] {
  const baseIds = new Set(params.baseGarments.map((g) => g.id));
  const queryNorm = (params.query || '').trim().toLowerCase();
  const catFilter = (params.category || '').trim().toLowerCase();

  const candidates = params.allGarments.filter((g) => {
    if (g.status !== 'disponibile') return false;
    if (baseIds.has(g.id)) return false;
    if (catFilter && catFilter !== 'all' && g.category !== catFilter) {
      return false;
    }
    if (queryNorm) {
      const hay = [
        g.title,
        g.subcategory,
        g.category,
        g.fabric,
        g.pattern,
        g.notes,
        ...g.colors.map((c) => c.name),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(queryNorm)) return false;
    }
    return true;
  });

  const emptyFb = buildFeedbackWeights([]);
  const baseWithSlots = params.baseGarments.map((g) => ({
    slot: g.category,
    garment: g,
  }));

  const scored: MatchingGarmentSuggestion[] = candidates.map((cand) => {
    const combo = [...baseWithSlots, { slot: cand.category, garment: cand }];
    const res = scoreCandidate(
      combo,
      {
        garments: params.allGarments,
        mode: params.mode,
        occasion: params.occasion || 'tutti',
        antiRepeatDays: params.antiRepeatDays ?? 10,
      },
      emptyFb
    );
    return {
      garment: cand,
      matchScore: res.score,
      reason: res.explanation,
    };
  });

  scored.sort((a, b) => b.matchScore - a.matchScore);
  const limit = Math.max(1, Math.min(30, params.limit || 12));
  return scored.slice(0, limit);
}

export function analyzeWardrobeGaps(garments: GarmentDto[]): GapAnalysisItem[] {
  const active = garments.filter((g) => g.status !== 'archiviato');
  const gaps: GapAnalysisItem[] = [];

  if (active.length === 0) {
    return [
      {
        severity: 'alta',
        category: 'generale',
        title: 'Guardaroba ancora vuoto',
        suggestion:
          'Inizia catalogando almeno 2-3 top, 2 pantaloni/gonne e 1 paio di scarpe per sbloccare gli abbinamenti.',
      },
    ];
  }

  const tops = active.filter(
    (g) => g.category === 'top' || g.category === 'shirt'
  );
  const bottoms = active.filter(
    (g) =>
      g.category === 'trousers' ||
      g.category === 'skirt' ||
      g.category === 'bottom'
  );
  const shoes = active.filter((g) => g.category === 'shoes');
  const outerwear = active.filter((g) => g.category === 'outerwear');
  const accessories = active.filter((g) => g.category === 'accessory');

  // 1. Scarpe neutre per outfit formali
  const formalNeutralShoes = shoes.filter(
    (s) => s.formality >= 4 && isGarmentNeutral(s)
  );
  const formalTopsOrOuter = active.filter(
    (g) =>
      (g.category === 'top' ||
        g.category === 'shirt' ||
        g.category === 'outerwear') &&
      g.formality >= 4
  );
  if (formalNeutralShoes.length === 0 && (formalTopsOrOuter.length > 0 || active.length >= 4)) {
    gaps.push({
      severity: 'alta',
      category: 'shoes',
      title: 'Mancano scarpe neutre per outfit formali',
      suggestion:
        'Aggiungi mocassini, derby o décolleté in nero, cuoio o beige per completare i look da ufficio e sera.',
    });
  }

  // 2. Basi neutre per bilanciare pezzi statement
  const neutralTops = tops.filter(isGarmentNeutral);
  if (tops.length >= 2 && neutralTops.length === 0) {
    gaps.push({
      severity: 'media',
      category: 'top',
      title: 'Nessun top neutro di base',
      suggestion:
        'Una t-shirt bianca, una camicia azzurra/crema o un maglione grigio moltiplica gli abbinamenti possibili.',
    });
  }

  const neutralBottoms = bottoms.filter(isGarmentNeutral);
  if (bottoms.length === 0) {
    gaps.push({
      severity: 'alta',
      category: 'bottom',
      title: 'Mancano capi inferiori (pantaloni/gonne)',
      suggestion:
        'Aggiungi almeno un pantalone chino beige/blu o un denim scuro per generare outfit completi.',
    });
  } else if (neutralBottoms.length === 0) {
    gaps.push({
      severity: 'media',
      category: 'bottom',
      title: 'Nessun pantalone/gonna neutro',
      suggestion:
        'Un pantalone nero, blu navy o sabbia facilita sia i look intonati che lo stile editoriale.',
    });
  }

  // 3. Capispalla per layering / stagioni fredde
  const winterOuter = outerwear.filter(
    (o) => o.weight === 'pesante' || o.seasons.includes('inverno')
  );
  if (outerwear.length === 0) {
    gaps.push({
      severity: 'media',
      category: 'outerwear',
      title: 'Nessun capospalla per layering',
      suggestion:
        'Un blazer strutturato o un trench neutro apre la modalità Moda/Editoriale e copre le mezze stagioni.',
    });
  } else if (winterOuter.length === 0) {
    gaps.push({
      severity: 'bassa',
      category: 'outerwear',
      title: 'Manca un capospalla invernale pesante',
      suggestion:
        'Considera un cappotto in lana o un piumino neutro per temperature sotto i 12°C.',
    });
  }

  // 4. Squilibrio top/bottom
  if (tops.length >= 5 && bottoms.length <= 1) {
    gaps.push({
      severity: 'media',
      category: 'bottom',
      title: 'Squilibrio tra parte alta e parte bassa',
      suggestion: `Hai ${tops.length} top ma solo ${bottoms.length} capo inferiore: aggiungere 1-2 pantaloni aumenta drasticamente la varietà.`,
    });
  }

  // 5. Accessori per rifinire i look
  if (active.length >= 6 && accessories.length === 0) {
    gaps.push({
      severity: 'bassa',
      category: 'accessory',
      title: 'Nessun accessorio catalogato',
      suggestion:
        'Catalogare 1-2 cinture o borse neutre migliora il punteggio dei look editoriali.',
    });
  }

  return gaps;
}
