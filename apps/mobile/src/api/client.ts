import { API_URL } from '../config';

export class ApiError extends Error {
  constructor(public code: string, public status: number, public details?: { fields?: Record<string, string> }) {
    super(code);
  }
}

/** Au-delà, la requête est abandonnée (le réveil d'un serveur Render gratuit prend ~1 min). */
const TIMEOUT_MS = 75_000;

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
  // Délai maximal : un serveur qui se réveille (Render) ou un réseau mobile faible ne laisse jamais un écran vide.
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    res = await fetch(API_URL + path, {
      ...init,
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  } catch {
    clearTimeout(timer);
    // Pas de réseau, ou délai dépassé : statut 0, que la file hors connexion sait reconnaître.
    throw new ApiError(ctrl.signal.aborted ? 'TIMEOUT' : 'NETWORK', 0);
  }
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  clearTimeout(timer);
  if (!res.ok) throw new ApiError(body?.error?.code || 'INTERNAL', res.status, body?.error?.details);
  return body as T;
}

// Un seul rafraîchissement à la fois, partagé par les appels qui échouent ensemble.
let refreshing: Promise<Tokens> | null = null;

function refreshTokens(refreshToken: string) {
  if (!refreshing) {
    refreshing = raw<Tokens>('/auth/refresh', { method: 'POST', body: JSON.stringify({ refreshToken }) }).finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

/**
 * Appel à l'API ; un jeton expiré est rafraîchi une fois. La session n'est
 * fermée que si le serveur REFUSE le rafraîchissement (401/403) : une coupure
 * réseau ou un serveur qui redémarre ne déconnecte jamais le commerçant.
 */
export async function api<T = any>(path: string, init: RequestInit = {}): Promise<T> {
  const tokens = store?.get();
  try {
    return await raw<T>(path, init, tokens?.accessToken);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || !tokens) throw e;
    let fresh: Tokens;
    try {
      fresh = await refreshTokens(tokens.refreshToken);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) store?.onExpired();
      throw err;
    }
    store?.set(fresh);
    return await raw<T>(path, init, fresh.accessToken);
  }
}

export const post = <T = any>(path: string, body: unknown) =>
  api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const patch = <T = any>(path: string, body: unknown) =>
  api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
