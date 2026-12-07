import { useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { customersApi } from '../api/customers';
import { productsApi } from '../api/products';
import { flush, pendingItems } from './outbox';
import { listProducts } from './catalog';
import { writeJSON } from './storage';
import { TABS_KEY } from './tabs';

/**
 * Synchronisation : d'abord envoyer ce qui a été fait sur le téléphone, puis
 * recopier l'état du serveur (stock, clients, tables ouvertes, listes).
 * Lancée au démarrage, au retour dans l'app, puis toutes les minutes.
 */
type State = { lastSyncAt: string | null; online: boolean; syncing: boolean };
let state: State = { lastSyncAt: null, online: true, syncing: false };
const listeners = new Set<(s: State) => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l(state));
};

let running: Promise<void> | null = null;

export function syncNow(userId: string) {
  if (running) return running;
  running = (async () => {
    set({ syncing: true });
    try {
      await flush(userId);
      const [tabs, customers, options] = await Promise.all([
        api<{ items: unknown[] }>('/tabs'),
        customersApi.list(),
        productsApi.options(),
        listProducts(),
      ]);
      await Promise.all([
        writeJSON(TABS_KEY, tabs.items),
        writeJSON('gstock.cache.customers', customers.items),
        writeJSON('gstock.cache.options', options),
        writeJSON('gstock.cache.expenseCategories', options.EXPENSE_CATEGORY),
      ]);
      set({ online: true, lastSyncAt: new Date().toISOString() });
    } catch (e) {
      // « Hors connexion » seulement si le serveur est injoignable ; une autre erreur sera retentée.
      if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) set({ online: false });
    } finally {
      set({ syncing: false });
      running = null;
    }
  })();
  return running;
}

/** Signale une coupure constatée ailleurs (un envoi mis en file d'attente). */
export const markOffline = () => set({ online: false });

export function useSync() {
  const [s, setS] = useState(state);
  const [pending, setPending] = useState(0);
  useEffect(() => {
    listeners.add(setS);
    const tick = () => pendingItems().then((p) => setPending(p.length));
    tick();
    const t = setInterval(tick, 5000);
    return () => {
      listeners.delete(setS);
      clearInterval(t);
    };
  }, []);
  return { ...s, pending };
}
