import { useEffect, useState } from 'react';
import { ApiError, post } from '../api/client';
import { readJSON, writeJSON } from './storage';

/**
 * File d'attente hors connexion (« outbox »).
 *
 * Connecté : l'opération part tout de suite. Pas de réseau : elle est gardée
 * sur le téléphone avec sa clé unique (idempotencyKey) et renvoyée dès que
 * possible, dans l'ordre. La clé garantit qu'un renvoi n'enregistre jamais
 * deux fois la même vente ou le même achat.
 */
export type OutboxItem = {
  id: string;
  kind: 'sale' | 'supply' | 'expense' | 'tab';
  path: string;
  body: Record<string, any>;
  userId: string;
  createdAt: string;
  status: 'pending' | 'failed';
  error?: string;
  details?: any;
};

const KEY = 'gstock.outbox';
let items: OutboxItem[] = [];
let loaded = false;
let flushing = false;
const listeners = new Set<(i: OutboxItem[]) => void>();

async function load() {
  if (!loaded) {
    items = await readJSON<OutboxItem[]>(KEY, []);
    loaded = true;
  }
}
async function save() {
  await writeJSON(KEY, items);
  listeners.forEach((l) => l([...items]));
}

/** Erreur « pas joignable » : réseau absent, ou serveur qui redémarre. */
const unreachable = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status >= 500 || e.status === 429);

export type Submitted<T> = { queued: false; result: T } | { queued: true; item: OutboxItem };

/**
 * Envoie l'opération, ou la met en file si le serveur est injoignable.
 * Une erreur métier (stock insuffisant en ligne, champ invalide…) est levée normalement.
 */
export async function submit<T>(kind: OutboxItem['kind'], path: string, body: Record<string, any>, userId: string, id: string = body.idempotencyKey): Promise<Submitted<T>> {
  await load();
  // L'ordre compte (ouvrir une note avant d'y ajouter) : s'il reste des
  // opérations en attente, on les envoie d'abord ; sinon celle-ci attend son tour.
  if (items.some((i) => i.status === 'pending' && i.userId === userId)) await flush(userId);
  const blocked = items.some((i) => i.status === 'pending' && i.userId === userId);
  try {
    if (blocked) throw new ApiError('NETWORK', 0);
    return { queued: false, result: await post<T>(path, body) };
  } catch (e) {
    if (!unreachable(e)) throw e;
    const item: OutboxItem = {
      id,
      kind,
      path,
      // Date réelle de l'opération + marque « hors connexion » (le serveur tolère alors l'écart de stock).
      body: { ...body, date: body.date || new Date().toISOString(), ...(kind === 'sale' || (kind === 'tab' && /\/(lines|pay)$/.test(path)) ? { offline: true } : {}) },
      userId,
      createdAt: new Date().toISOString(),
      status: 'pending',
    };
    items.push(item);
    await save();
    return { queued: true, item };
  }
}

/** Renvoie les opérations en attente de cet utilisateur, dans l'ordre. */
export async function flush(userId: string) {
  await load();
  if (flushing) return;
  flushing = true;
  try {
    for (const item of items.filter((i) => i.status === 'pending' && i.userId === userId)) {
      try {
        await post(item.path, item.body);
        items = items.filter((i) => i.id !== item.id);
        await save();
      } catch (e) {
        if (unreachable(e) || (e instanceof ApiError && e.status === 401)) break; // on réessaiera plus tard
        // Refus définitif (ex. produit archivé entre-temps) : gardé et montré au commerçant.
        item.status = 'failed';
        item.error = e instanceof ApiError ? e.code : 'INTERNAL';
        item.details = e instanceof ApiError ? e.details : undefined;
        await save();
      }
    }
  } finally {
    flushing = false;
  }
}

/** Opérations en attente (pour recalculer le stock et les notes affichés hors connexion). */
export async function pendingItems(userId?: string) {
  await load();
  return items.filter((i) => i.status === 'pending' && (!userId || i.userId === userId));
}
export const onOutboxChange = (l: (i: OutboxItem[]) => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export async function retry(id: string) {
  await load();
  items = items.map((i) => (i.id === id ? { ...i, status: 'pending', error: undefined } : i));
  await save();
}

export async function discard(id: string) {
  await load();
  items = items.filter((i) => i.id !== id);
  await save();
}

export function useOutbox(userId?: string) {
  const [list, setList] = useState<OutboxItem[]>(items);
  useEffect(() => {
    load().then(() => setList([...items]));
    listeners.add(setList);
    return () => {
      listeners.delete(setList);
    };
  }, []);
  const mine = list.filter((i) => !userId || i.userId === userId);
  return { items: mine, pending: mine.filter((i) => i.status === 'pending'), failed: mine.filter((i) => i.status === 'failed') };
}
