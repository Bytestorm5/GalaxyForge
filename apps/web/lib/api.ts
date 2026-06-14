import type { CountryDefinition, Galaxy, Member, Project, ResourceDefinition, Star } from "./types";

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ??
  (process.env.NODE_ENV === "development"
    ? "http://localhost:8000"
    : "");

const TOKEN_KEY = "galaxyforge_token";

export const getToken = (): string | null => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
};

export const setToken = (token: string) => {
  if (typeof window !== "undefined") localStorage.setItem(TOKEN_KEY, token);
};

export const clearToken = () => {
  if (typeof window !== "undefined") localStorage.removeItem(TOKEN_KEY);
};

const authHeaders = (): Record<string, string> => {
  const token = getToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
};

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { ...authHeaders(), ...(options.headers as Record<string, string> || {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail ?? `HTTP ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export interface TokenResponse {
  token: string;
  user_id: string;
  username: string;
}

export const authApi = {
  register: (username: string, email: string, password: string) =>
    request<TokenResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    }),

  login: (username: string, password: string) =>
    request<TokenResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ username, password }),
    }),
};

// ── Projects ──────────────────────────────────────────────────────────────────

export const projectsApi = {
  list: () => request<Project[]>("/api/projects"),

  create: (name: string, public_view: boolean) =>
    request<Project>("/api/projects", {
      method: "POST",
      body: JSON.stringify({ name, public_view }),
    }),

  get: (projectId: string) => request<Project>(`/api/projects/${projectId}`),

  update: (projectId: string, data: { name?: string; public_view?: boolean }) =>
    request<Project>(`/api/projects/${projectId}`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }),

  delete: (projectId: string) =>
    request<void>(`/api/projects/${projectId}`, { method: "DELETE" }),

  listMembers: (projectId: string) =>
    request<Member[]>(`/api/projects/${projectId}/members`),

  addMember: (projectId: string, username: string, role: string) =>
    request<{ ok: boolean; user_id: string; username: string; role: string }>(
      `/api/projects/${projectId}/members`,
      { method: "POST", body: JSON.stringify({ username, role }) }
    ),

  removeMember: (projectId: string, userId: string) =>
    request<void>(`/api/projects/${projectId}/members/${userId}`, {
      method: "DELETE",
    }),
};

// ── Galaxy (project-scoped) ───────────────────────────────────────────────────

export interface GalaxyResponse {
  galaxy: Galaxy;
  resources?: ResourceDefinition[];
  countries?: CountryDefinition[];
}

export const galaxyApi = (projectId: string) => ({
  get: () =>
    request<GalaxyResponse>(`/api/projects/${projectId}/galaxy`),

  save: (galaxy: Galaxy, countries?: CountryDefinition[]) =>
    request<GalaxyResponse>(`/api/projects/${projectId}/galaxy`, {
      method: "POST",
      body: JSON.stringify({ galaxy, countries }),
    }),

  generate: (system_count: number, seed?: number) =>
    request<GalaxyResponse>(`/api/projects/${projectId}/galaxy/generate`, {
      method: "POST",
      body: JSON.stringify({ system_count, seed }),
    }),

  generateSystem: (galaxy: Galaxy, star_index: number, seed?: number) =>
    request<Record<string, unknown>>(`/api/projects/${projectId}/galaxy/generate-system`, {
      method: "POST",
      body: JSON.stringify({ galaxy, star_index, seed }),
    }),

  updateStar: (starIdx: number, star: Star) =>
    request<{ star: Star }>(`/api/projects/${projectId}/galaxy/star/${starIdx}`, {
      method: "PATCH",
      body: JSON.stringify({ star }),
    }),

  updateStarMeta: (starIdx: number, fields: Partial<Star>) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/galaxy/star/${starIdx}/meta`, {
      method: "PATCH",
      body: JSON.stringify(fields),
    }),

  addBody: (starIdx: number, body: object) =>
    request<{ index: number }>(`/api/projects/${projectId}/galaxy/star/${starIdx}/body`, {
      method: "POST",
      body: JSON.stringify({ body }),
    }),

  updateBody: (starIdx: number, bodyIdx: number, body: object) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/galaxy/star/${starIdx}/body/${bodyIdx}`, {
      method: "PATCH",
      body: JSON.stringify({ body }),
    }),

  deleteBody: (starIdx: number, bodyIdx: number) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/galaxy/star/${starIdx}/body/${bodyIdx}`, {
      method: "DELETE",
    }),

  addStar: (star: Star, width: number, height: number) =>
    request<{ index: number }>(`/api/projects/${projectId}/galaxy/star`, {
      method: "POST",
      body: JSON.stringify({ star, width, height }),
    }),

  deleteStar: (starIdx: number) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/galaxy/star/${starIdx}`, {
      method: "DELETE",
    }),

  addHyperlane: (a: number, b: number) =>
    request<{ index: number }>(`/api/projects/${projectId}/galaxy/hyperlane`, {
      method: "POST",
      body: JSON.stringify({ a, b }),
    }),

  deleteHyperlane: (laneIdx: number) =>
    request<{ ok: boolean }>(`/api/projects/${projectId}/galaxy/hyperlane/${laneIdx}`, {
      method: "DELETE",
    }),

  updateCountries: (countries: CountryDefinition[]) =>
    request<{ countries: CountryDefinition[] }>(`/api/projects/${projectId}/galaxy/countries`, {
      method: "PUT",
      body: JSON.stringify({ countries }),
    }),

  updateOverview: (overview: string) =>
    request<{ overview: string }>(`/api/projects/${projectId}/galaxy/overview`, {
      method: "PUT",
      body: JSON.stringify({ overview }),
    }),
});
