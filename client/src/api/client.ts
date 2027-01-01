import type {
  AdminOverview,
  AutoTagSuggestion,
  GapAnalysisItem,
  Garment,
  GeneratedOutfit,
  OccasionType,
  OutfitMode,
  SavedOutfit,
  ScheduleEntry,
  SharedOutfitView,
  User,
  UserUsage,
} from '../types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    ...options,
    headers: {
      ...(options.body !== undefined && !(options.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    let message = `Errore HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // fallback
    }
    throw new ApiError(message, res.status);
  }

  return res.json() as Promise<T>;
}

export const api = {
  health: () =>
    request<{
      status: string;
      database: string;
      features: {
        aiVision: boolean;
        serverBgRemoval: boolean;
        inviteRequired: boolean;
        maxUploadMb: number;
        maxGarmentsPerUser: number;
        publicBaseUrl?: string | null;
      };
    }>('/api/health'),

  me: () => request<{ user: User; usage: UserUsage }>('/api/auth/me'),

  login: (email: string, password: string) =>
    request<{ user: User; usage: UserUsage }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  register: (
    email: string,
    password: string,
    name: string,
    inviteCode = '',
    shareToken = ''
  ) =>
    request<{ user: User; usage: UserUsage }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, name, inviteCode, shareToken }),
    }),

  logout: () =>
    request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  updateProfile: (patch: {
    name?: string;
    email?: string;
    currentPassword?: string;
    newPassword?: string;
  }) =>
    request<{ user: User }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  deleteAccount: (password: string) =>
    request<{ ok: boolean }>('/api/auth/account', {
      method: 'DELETE',
      body: JSON.stringify({ password }),
    }),

  listGarments: (params: Record<string, string | undefined> = {}) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v && v !== 'all') qs.set(k, v);
    }
    const query = qs.toString();
    return request<{ garments: Garment[] }>(
      `/api/garments${query ? `?${query}` : ''}`
    );
  },

  listDuplicates: () =>
    request<{ duplicates: Garment[][] }>('/api/garments/duplicates'),

  analyzeGarment: (file: Blob, filename = 'garment.jpg') => {
    const form = new FormData();
    form.append('file', file, filename);
    return request<{ suggestion: AutoTagSuggestion }>('/api/garments/analyze', {
      method: 'POST',
      body: form,
    });
  },

  createGarment: (form: FormData) =>
    request<{
      garment: Garment;
      bgRemoved: boolean;
      possibleDuplicate: { id: string; title: string } | null;
    }>('/api/garments', {
      method: 'POST',
      body: form,
    }),

  updateGarment: (id: string, patch: Partial<Garment>) =>
    request<{ garment: Garment }>(`/api/garments/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  markGarmentWorn: (id: string) =>
    request<{ garment: Garment }>(`/api/garments/${id}/wear`, {
      method: 'POST',
    }),

  deleteGarment: (id: string) =>
    request<{ ok: boolean }>(`/api/garments/${id}`, { method: 'DELETE' }),

  listLocations: () =>
    request<{
      locations: Array<{ id: string; name: string; imageUrl: string | null }>;
    }>('/api/locations'),

  saveLocation: (name: string, file?: File | null) => {
    const form = new FormData();
    form.append('name', name);
    if (file) {
      form.append('file', file, file.name || 'cover.jpg');
    }
    return request<{
      location: { id: string; name: string; imageUrl: string | null };
    }>('/api/locations', {
      method: 'POST',
      body: form,
    });
  },

  deleteLocationImage: (id: string) =>
    request<{ ok: boolean }>(`/api/locations/${encodeURIComponent(id)}/image`, {
      method: 'DELETE',
    }),

  renameLocation: (oldName: string, newName: string) =>
    request<{ ok: boolean; name: string }>('/api/locations/rename', {
      method: 'POST',
      body: JSON.stringify({ oldName, newName }),
    }),

  deleteLocation: (name: string, moveTo?: string) =>
    request<{ ok: boolean }>('/api/locations/delete', {
      method: 'POST',
      body: JSON.stringify({ name, moveTo }),
    }),

  listLocationShares: () =>
    request<{
      myShares: Array<{
        id: string;
        token: string;
        joinPath: string;
        label: string;
        locations: string[];
        permission: 'view' | 'edit';
        createdAt: string;
        members: Array<{ id: string; name: string; email: string }>;
      }>;
      sharedWithMe: Array<{
        shareId: string;
        ownerId: string;
        ownerName: string;
        locationName: string;
        permission: 'view' | 'edit';
        garmentCount: number;
        coverUrl: string | null;
      }>;
    }>('/api/location-shares'),

  createLocationShare: (payload: {
    label: string;
    locations: string[];
    permission: 'view' | 'edit';
  }) =>
    request<{
      share: {
        id: string;
        token: string;
        joinPath: string;
        label: string;
        locations: string[];
        permission: 'view' | 'edit';
      };
    }>('/api/location-shares', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getLocationShareInvite: (token: string) =>
    request<{
      invite: {
        ownerName: string;
        label: string;
        locations: string[];
        permission: 'view' | 'edit';
      };
    }>(`/api/location-shares/invite/${encodeURIComponent(token)}`),

  acceptLocationShareInvite: (token: string) =>
    request<{ ok: boolean; locations: string[] }>(
      `/api/location-shares/invite/${encodeURIComponent(token)}/accept`,
      { method: 'POST' }
    ),

  getSharedLocationGarments: (shareId: string, locationName: string) =>
    request<{
      garments: Garment[];
      ownerName: string;
      permission: 'view' | 'edit';
    }>(
      `/api/location-shares/${encodeURIComponent(shareId)}/garments?location=${encodeURIComponent(locationName)}`
    ),

  revokeLocationShare: (id: string) =>
    request<{ ok: boolean }>(`/api/location-shares/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  leaveLocationShare: (id: string) =>
    request<{ ok: boolean }>(
      `/api/location-shares/${encodeURIComponent(id)}/leave`,
      { method: 'DELETE' }
    ),

  generateOutfits: (payload: {
    mode: OutfitMode;
    occasion: OccasionType;
    location?: string;
    temperatureC?: number | null;
    lockedGarmentIds?: string[];
    antiRepeatDays?: number;
    limit?: number;
  }) =>
    request<{ outfits: GeneratedOutfit[] }>('/api/outfits/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  suggestMatchForOutfit: (payload: {
    garmentIds: string[];
    mode: OutfitMode;
    occasion: OccasionType;
    location?: string;
    query?: string;
    category?: string;
    limit?: number;
  }) =>
    request<{
      matches: Array<{
        garment: Garment;
        matchScore: number;
        reason: string;
      }>;
    }>('/api/outfits/suggest-match', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  gapAnalysis: () =>
    request<{ gaps: GapAnalysisItem[] }>('/api/outfits/gap-analysis'),

  listOutfits: () => request<{ outfits: SavedOutfit[] }>('/api/outfits'),

  saveOutfit: (payload: {
    name: string;
    mode: OutfitMode;
    occasion: string;
    score: number;
    explanation: string;
    items: Array<{ garmentId: string; slot: string }>;
  }) =>
    request<{ outfit: SavedOutfit }>('/api/outfits', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateOutfit: (
    id: string,
    patch: {
      name?: string;
      mode?: OutfitMode;
      occasion?: string;
      items?: Array<{ garmentId: string; slot: string }>;
    }
  ) =>
    request<{ outfit: SavedOutfit }>(`/api/outfits/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  shareOutfit: (id: string) =>
    request<{ shareToken: string; sharePath: string }>(
      `/api/outfits/${id}/share`,
      { method: 'POST' }
    ),

  revokeShareOutfit: (id: string) =>
    request<{ ok: boolean }>(`/api/outfits/${id}/share`, {
      method: 'DELETE',
    }),

  getSharedOutfit: (token: string) =>
    request<{ outfit: SharedOutfitView }>(`/api/shared/${encodeURIComponent(token)}`),

  deleteOutfit: (id: string) =>
    request<{ ok: boolean }>(`/api/outfits/${id}`, { method: 'DELETE' }),

  sendFeedback: (payload: {
    outfitId?: string | null;
    garmentIds: string[];
    mode: OutfitMode;
    action: 'like' | 'save' | 'skip' | 'hide';
  }) =>
    request<{ ok: boolean }>('/api/outfits/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listSchedule: (from: string, to: string) =>
    request<{ schedule: ScheduleEntry[] }>(
      `/api/schedule?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    ),

  assignSchedule: (date: string, outfitId: string, notes = '') =>
    request<{ entry: ScheduleEntry }>('/api/schedule', {
      method: 'POST',
      body: JSON.stringify({ date, outfitId, notes }),
    }),

  updateScheduleStatus: (
    id: string,
    status: 'planned' | 'worn' | 'skipped'
  ) =>
    request<{ ok: boolean }>(`/api/schedule/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  deleteSchedule: (id: string) =>
    request<{ ok: boolean }>(`/api/schedule/${id}`, { method: 'DELETE' }),

  createMobileUploadSession: (location?: string) =>
    request<{
      token: string;
      location: string;
      uploadPath: string;
      expiresAt: string;
      ttlMinutes: number;
    }>('/api/mobile-upload/session', {
      method: 'POST',
      ...(location ? { body: JSON.stringify({ location }) } : {}),
    }),

  getMobileUploadSession: (token: string) =>
    request<{
      valid: boolean;
      ownerName: string;
      location: string;
      expiresAt: string;
      usage: UserUsage;
    }>(`/api/mobile-upload/${encodeURIComponent(token)}`),

  uploadViaMobileToken: (token: string, file: Blob, filename = 'foto.jpg') => {
    const form = new FormData();
    form.append('file', file, filename);
    return request<{ garment: Garment }>(
      `/api/mobile-upload/${encodeURIComponent(token)}/upload`,
      { method: 'POST', body: form }
    );
  },

  adminOverview: () => request<AdminOverview>('/api/admin/overview'),

  adminUpdateUser: (
    id: string,
    patch: { isActive?: boolean; revokeSessions?: boolean }
  ) =>
    request<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  adminDeleteUser: (id: string) =>
    request<{ ok: boolean }>(`/api/admin/users/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  adminRevokeMobileSession: (token: string) =>
    request<{ ok: boolean }>(
      `/api/admin/mobile-sessions/${encodeURIComponent(token)}`,
      { method: 'DELETE' }
    ),

  adminRevokeSharedOutfit: (id: string) =>
    request<{ ok: boolean }>(
      `/api/admin/shared-outfits/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  adminRevokeLocationShare: (id: string) =>
    request<{ ok: boolean }>(
      `/api/admin/location-shares/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  adminDisconnectLocationMember: (shareId: string, userId: string) =>
    request<{ ok: boolean }>(
      `/api/admin/location-shares/${encodeURIComponent(shareId)}/members/${encodeURIComponent(userId)}`,
      { method: 'DELETE' }
    ),

  adminUpdateSettings: (patch: {
    registrationsEnabled?: boolean;
    inviteCode?: string;
    maxGarmentsPerUser?: number;
    aiVisionEndpoint?: string;
    aiVisionModel?: string;
    aiVisionApiKey?: string;
    clearAiVisionApiKey?: boolean;
    bgRemovalUrl?: string;
  }) =>
    request<{ ok: boolean; settings: AdminOverview['settings'] }>(
      '/api/admin/settings',
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),
};
