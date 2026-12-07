import { ApiError } from '../api/client';
import { productsApi, type Product } from '../api/products';
import { readJSON, writeJSON } from './storage';

/**
 * Copie locale des produits : la caisse fonctionne sans réseau. Mise à jour à
 * chaque lecture réussie ; les ventes en attente sont déduites du stock affiché.
 */
const KEY = 'gstock.cache.products';

export async function listProducts(): Promise<{ items: Product[]; fromCache: boolean }> {
  try {
    const { items } = await productsApi.list();
    await writeJSON(KEY, items);
    return { items, fromCache: false };
  } catch (e) {
    if (e instanceof ApiError && (e.status === 0 || e.status >= 500)) {
      return { items: await readJSON<Product[]>(KEY, []), fromCache: true };
    }
    throw e;
  }
}

/** Retire du stock en cache ce qui vient d'être vendu hors connexion. */
export async function applyLocalSale(lines: { productId: string; qtyBase: number }[]) {
  const items = await readJSON<Product[]>(KEY, []);
  for (const l of lines) {
    const p = items.find((x) => x._id === l.productId);
    if (p) p.stock.qtyBase = Math.max(0, p.stock.qtyBase - l.qtyBase);
  }
  await writeJSON(KEY, items);
}
