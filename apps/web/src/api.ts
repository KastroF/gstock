import shared from "@gstock/shared";

const BASE = import.meta.env.VITE_API_URL || "http://localhost:4000/api/v1";
const KEY = "gstock.admin.session";

export type Session = { accessToken: string; refreshToken: string; user: { fullName: string; role: string } };

export const session = {
  get: (): Session | null => JSON.parse(localStorage.getItem(KEY) || "null"),
  set: (s: Session) => localStorage.setItem(KEY, JSON.stringify(s)),
  clear: () => localStorage.removeItem(KEY),
};

export class ApiError extends Error {
  constructor(public code: string, public status: number, public details?: any) {
    super(code);
  }
}

/** Message français d'un code d'erreur API (traductions partagées). */
export function errorMessage(e: unknown): string {
  const code = e instanceof ApiError ? e.code : "NETWORK";
  return (shared.i18n.fr.errors as Record<string, string>)[code] || code;
}

async function raw(path: string, init: RequestInit = {}, token?: string) {
  let res: Response;
  try {
    res = await fetch(BASE + path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new ApiError("NETWORK", 0);
  }
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(body?.error?.code || "INTERNAL", res.status, body?.error?.details);
  return body;
}

/** Appel authentifié ; un jeton expiré est rafraîchi une fois, sinon la session est fermée. */
export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const s = session.get();
  try {
    return await raw(path, init, s?.accessToken);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || !s) throw e;
    try {
      const fresh = await raw("/auth/refresh", { method: "POST", body: JSON.stringify({ refreshToken: s.refreshToken }) });
      session.set(fresh);
      return await raw(path, init, fresh.accessToken);
    } catch (err) {
      session.clear();
      window.location.assign("/login");
      throw err;
    }
  }
}

export async function login(phone: string, password: string) {
  const s = await raw("/auth/login", { method: "POST", body: JSON.stringify({ phone, password }) });
  if (!["ADMIN", "SUPER_ADMIN"].includes(s.user.role)) throw new ApiError("FORBIDDEN", 403);
  session.set(s);
  return s as Session;
}
