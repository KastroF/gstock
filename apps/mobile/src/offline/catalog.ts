import { ApiError } from '../api/client';
import { productsApi, type Product } from '../api/products';
import { pendingItems, type OutboxItem } from './outbox';
import { readJSON, writeJSON } from './storage';

/**
 * Copie locale des produits et du stock : la caisse et les tables marchent
 * sans réseau. Rafraîchie toutes les minutes par la synchronisation ; les
 * opérations encore en attente d'envoi sont déduites (ou rajoutées) au stock
 * affiché, pour que le téléphone montre toujours le stock réel du moment.
 */
const KEY = 'gstock.cache.products';

type Move = { productId: string; packagingId: string; qty: number };

/** Ce que les opérations en attente retirent (+) ou rendent (−) au stock, par produit, en unités de base. */
function pendingOut(pending: OutboxItem[], products: Product[]) {
  const out = new Map<string, number>();
  const add = (m: Move, sign: number) => {
    const p = products.find((x) => x._id === m.productId);
    const pk = p?.packagings.find((x) => x._id === m.packagingId);
    if (!p || !pk) return;
    out.set(p._id, (out.get(p._id) || 0) + sign * m.qty * pk.qtyInBase);
  };
  for (const it of pending) {
    if (it.kind === 'sale') (it.body.lines || []).forEach((l: Move) => add(l, 1));
    if (it.kind === 'tab' && /\/lines$/.test(it.path)) add(it.body as Move, 1);
    if (it.kind === 'tab') (it.body.meta?.returns || []).forEach((l: Move) => add(l, -1));
  }
  return out;
}

function withPending(items: Product[], pending: OutboxItem[]) {
  const out = pendingOut(pending, items);
  return items.map((p) => (out.has(p._id) ? { ...p, stock: { ...p.stock, qtyBase: Math.max(0, p.stock.qtyBase - out.get(p._id)!) } } : p));
}

export async function listProducts(): Promise<{ items: Product[]; fromCache: boolean }> {
  try {
    const { items } = await productsApi.list();
    await writeJSON(KEY, items);
    return { items: withPending(items, await pendingItems()), fromCache: false };
  } catch (e) {
    if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) {
      return { items: withPending(await readJSON<Product[]>(KEY, []), await pendingItems()), fromCache: true };
    }
    throw e;
  }
}

/** Copie serveur seule (sans les opérations en attente), pour les calculs locaux. */
export const cachedProducts = () => readJSON<Product[]>(KEY, []);

/**
 * Compatibilité : la déduction des ventes en attente est désormais calculée
 * à la lecture (voir withPending) ; rien à écrire ici.
 */
export async function applyLocalSale(_lines: { productId: string; qtyBase: number }[]) {}
