export type GarmentCategory =
  | 'top'
  | 'bottom'
  | 'outerwear'
  | 'shoes'
  | 'accessory'
  | 'one_piece';

export type GarmentPattern =
  | 'solido'
  | 'righe'
  | 'quadri'
  | 'stampa'
  | 'pois'
  | 'melange';

export type GarmentStatus =
  | 'disponibile'
  | 'in_lavaggio'
  | 'prestato'
  | 'archiviato';

export type GarmentWeight = 'leggero' | 'medio' | 'pesante';

export interface ColorSwatch {
  hex: string;
  name: string;
  isNeutral?: boolean;
}

export interface User {
  id: string;
  email: string;
  name: string;
}

export interface UserUsage {
  garmentCount: number;
  maxGarments: number;
}

export interface Garment {
  id: string;
  title: string;
  category: GarmentCategory;
  subcategory: string;
  colors: ColorSwatch[];
  pattern: GarmentPattern;
  fabric: string;
  weight: GarmentWeight;
  formality: number;
  seasons: string[];
  occasions: string[];
  status: GarmentStatus;
  notes: string;
  imageUrl: string;
  thumbUrl: string;
  imageHash: string;
  wearCount: number;
  lastWornAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AutoTagSuggestion {
  title: string;
  category: GarmentCategory;
  subcategory: string;
  colors: ColorSwatch[];
  pattern: GarmentPattern;
  fabric: string;
  weight: GarmentWeight;
  formality: number;
  seasons: string[];
  occasions: string[];
  source: 'ai' | 'local';
}

export type OutfitMode = 'intonato' | 'moda';
export type OccasionType = 'ufficio' | 'casual' | 'sera' | 'viaggio' | 'tutti';

export interface OutfitItem {
  slot: string;
  garment: Garment;
}

export interface GeneratedOutfit {
  id: string;
  name: string;
  mode: OutfitMode;
  occasion: string;
  score: number;
  explanation: string;
  tags: string[];
  items: OutfitItem[];
}

export interface SavedOutfit {
  id: string;
  name: string;
  mode: OutfitMode;
  occasion: string;
  score: number;
  explanation: string;
  isFavorite: boolean;
  shareToken: string | null;
  createdAt: string;
  items: OutfitItem[];
}

export interface SharedOutfitView {
  name: string;
  ownerName: string;
  mode: OutfitMode;
  occasion: string;
  score: number;
  explanation: string;
  createdAt: string;
  items: Array<{
    slot: string;
    garment: {
      id: string;
      title: string;
      category: GarmentCategory;
      subcategory: string;
      colors: ColorSwatch[];
      pattern: GarmentPattern;
      fabric: string;
      thumbUrl: string;
      imageUrl: string;
    };
  }>;
}

export interface GapAnalysisItem {
  severity: 'alta' | 'media' | 'bassa';
  category: string;
  title: string;
  suggestion: string;
}

export interface ScheduleEntry {
  id: string;
  date: string;
  outfitId: string;
  status: 'planned' | 'worn' | 'skipped';
  notes: string;
  outfit: SavedOutfit | null;
}

export const CATEGORY_LABELS: Record<GarmentCategory, string> = {
  top: 'Top / Maglie',
  bottom: 'Pantaloni / Gonne',
  outerwear: 'Capispalla',
  shoes: 'Scarpe',
  accessory: 'Accessori',
  one_piece: 'Abiti / Tute',
};

export const STATUS_LABELS: Record<GarmentStatus, string> = {
  disponibile: 'Disponibile',
  in_lavaggio: 'In lavaggio',
  prestato: 'Prestato',
  archiviato: 'Archiviato',
};

export const PATTERN_LABELS: Record<GarmentPattern, string> = {
  solido: 'Tinta unita',
  righe: 'Righe',
  quadri: 'Quadri',
  stampa: 'Stampa',
  pois: 'Pois',
  melange: 'Mélange',
};

export const SEASONS = ['primavera', 'estate', 'autunno', 'inverno'] as const;
export const OCCASIONS = ['ufficio', 'casual', 'sera', 'viaggio'] as const;
