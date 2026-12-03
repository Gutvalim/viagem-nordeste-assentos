import type {
  AdminOverviewResponse,
  AuthUser,
  BulkImportResponse,
  SeatsResponse,
  UserRole,
} from "./types";

class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new ApiError(data.error || "Não foi possível concluir a operação.", res.status);
  }
  return data;
}

export const api = {
  getMe: () => apiFetch<{ user: AuthUser }>("/api/auth/me"),

  login: (name: string, phone: string) =>
    apiFetch<{ user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ name, phone }),
    }),

  logout: () =>
    apiFetch<{ ok: boolean }>("/api/auth/logout", {
      method: "POST",
    }),

  getSeats: () => apiFetch<SeatsResponse>("/api/seats"),

  selectSeat: (seatNumber: number) =>
    apiFetch<{ ok: boolean; seatNumber: number }>(`/api/seats/${seatNumber}/select`, {
      method: "POST",
    }),

  releaseMySeat: () =>
    apiFetch<{ ok: boolean }>("/api/seats/mine", {
      method: "DELETE",
    }),

  adminGetOverview: () => apiFetch<AdminOverviewResponse>("/api/admin/overview"),

  adminUpdateSettings: (selectionOpen: boolean) =>
    apiFetch<{ ok: boolean; selectionOpen: boolean }>("/api/admin/settings", {
      method: "PATCH",
      body: JSON.stringify({ selectionOpen }),
    }),

  adminAddPassenger: (name: string, phone: string, role: UserRole) =>
    apiFetch<{ ok: boolean; id: number }>("/api/admin/passengers", {
      method: "POST",
      body: JSON.stringify({ name, phone, role }),
    }),

  adminBulkImport: (text: string) =>
    apiFetch<BulkImportResponse>("/api/admin/passengers/bulk", {
      method: "POST",
      body: JSON.stringify({ text }),
    }),

  adminUpdatePassenger: (id: number, payload: { name?: string; phone?: string; role?: UserRole }) =>
    apiFetch<{ ok: boolean }>(`/api/admin/passengers/${id}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  adminDeletePassenger: (id: number) =>
    apiFetch<{ ok: boolean }>(`/api/admin/passengers/${id}`, {
      method: "DELETE",
    }),

  adminAssignSeat: (seatNumber: number, passengerId: number | null) =>
    apiFetch<{ ok: boolean }>(`/api/admin/seats/${seatNumber}/assign`, {
      method: "POST",
      body: JSON.stringify({ passengerId }),
    }),

  adminBlockSeat: (seatNumber: number, blocked: boolean, reason?: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/seats/${seatNumber}/block`, {
      method: "POST",
      body: JSON.stringify({ blocked, reason }),
    }),
};

export { ApiError };
