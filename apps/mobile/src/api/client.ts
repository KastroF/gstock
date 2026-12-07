import { API_URL } from '../config';

export class ApiError extends Error {
  constructor(public code: string, public status: number, public details?: { fields?: Record<string, string> }) {
    super(code);
  }
}

export type Tokens = { accessToken: string; refreshToken: string };

type TokenStore = {
  get: () => Tokens | null;
  set: (t: Tokens) => void;
  onExpired: () => void;
};

let store: TokenStore | null = null;
export const bindTokenStore = (s: TokenStore) => {
  store = s;
};

async function raw<T>(path: string, init: RequestInit, token?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  } catch {
    // Pas de réseau : les écrans le signalent ; la file hors connexion viendra au sprint 4.
    throw new ApiError('NETWORK', 0);
  }
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(body?.error?.code || 'INTERNAL', res.status, body?.error?.details);
  return body as T;
}

/** Appel à l'API ; un jeton expiré est rafraîchi une fois, sinon la session se ferme. */
export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const tokens = store?.get();
  try {
    return await raw<T>(path, init, tokens?.accessToken);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || !tokens) throw e;
    try {
      const fresh = await raw<Tokens>('/auth/refresh', {
        method: 'POST',
        body: JSON.stringify({ refreshToken: tokens.refreshToken }),
      });
      store?.set(fresh);
      return await raw<T>(path, init, fresh.accessToken);
    } catch (err) {
      store?.onExpired();
      throw err;
    }
  }
}

export const post = <T = any>(path: string, body: unknown) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const patch = <T = any>(path: string, body: unknown) =>
  api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
