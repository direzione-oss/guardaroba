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
  isSuperAdmin?: boolean;
}

export interface AdminOverview {
  stats: {
    totalUsers: number;
    activeUsers: number;
    totalGarments: number;
    totalOutfits: number;
    activeMobileSessions: number;
    activeSharedLinks: number;
    activeLocationShares?: number;
  };
  users: Array<{
    id: string;
    email: string;
    name: string;
    isActive: boolean;
    isSuperAdmin: boolean;
    tokenVersion: number;
    garmentCount: number;
    outfitCount: number;
    lastLoginAt: string | null;
    createdAt: string;
  }>;
  locationsOverview?: Array<{
    ownerId: string;
    ownerName: string;
    ownerEmail: string;
    locationName: string;
    garmentCount: number;
    connectedAccounts: Array<{
      shareId: string;
      shareLabel: string;
      permission: string;
      userId: string;
      userName: string;
      userEmail: string;
      joinedAt: string;
    }>;
  }>;
  locationShares?: Array<{
    id: string;
    label: string;
    ownerName: string;
    ownerEmail: string;
    locations: string[];
    permission: string;
    members: Array<{
      userId: string;
      userName: string;
      userEmail: string;
      joinedAt: string;
    }>;
    createdAt: string;
  }>;
  mobileSessions: Array<{
    token: string;
    tokenPreview: string;
    userId: string;
    userEmail: string;
    userName: string;
    expiresAt: string;
    createdAt: string;
  }>;
  sharedOutfits: Array<{
    id: string;
    name: string;
    shareToken: string;
    sharePath: string;
    mode: string;
    ownerEmail: string;
    ownerName: string;
    createdAt: string;
  }>;
  settings: {
    registrationsEnabled: boolean;
    inviteCode: string;
    maxGarmentsPerUser: number;
    aiVisionEndpoint: string;
    aiVisionModel: string;
    hasAiVisionApiKey: boolean;
    bgRemovalUrl: string;
  };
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
  location: string;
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
  top: 'Maglie / T-shirt',
  shirt: 'Camicie',
  trousers: 'Pantaloni',
  skirt: 'Gonne',
  outerwear: 'Capispalla',
  dress: 'Abiti',
  jumpsuit: 'Tute',
  shoes: 'Scarpe',
  accessory: 'Accessori',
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
export const DEFAULT_LOCATIONS = [
  'Casa Bergamo',
  'Casa al mare',
  'Casa in montagna',
  'In viaggio / Valigia',
] as const;
