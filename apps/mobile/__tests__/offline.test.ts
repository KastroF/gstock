/**
 * Hors connexion : notes de table et stock local rejoués depuis la file
 * d'attente, puis envoyés dans l'ordre au retour du réseau.
 */
const mockStore: Record<string, string> = {};
jest.mock('@react-native-async-storage/async-storage', () => ({
  getMany: async (keys: string[]) => Object.fromEntries(keys.map((k) => [k, mockStore[k] ?? null])),
  setItem: async (k: string, v: string) => {
    mockStore[k] = v;
  },
}));

let mockOnline = false;
const mockSent: { path: string; body: any }[] = [];
jest.mock('../src/api/client', () => {
  class ApiError extends Error {
    code: string;
    status: number;
    details?: unknown;
    constructor(code: string, status: number, details?: unknown) {
      super(code);
      this.code = code;
      this.status = status;
      this.details = details;
    }
  }
  return {
    ApiError,
    post: jest.fn(async (path: string, body: any) => {
      if (!mockOnline) throw new ApiError('NETWORK', 0);
      mockSent.push({ path, body });
      return { tab: null };
    }),
    api: jest.fn(async () => {
      if (!mockOnline) throw new ApiError('NETWORK', 0);
      return { items: [] };
    }),
  };
});

import { openTab, addToTab, removeFromTab, openTabsView } from '../src/offline/tabs';
import { listProducts } from '../src/offline/catalog';
import { flush, pendingItems } from '../src/offline/outbox';

const beer: any = {
  _id: 'p1',
  name: 'Régab',
  active: true,
  baseUnit: { label: 'Bouteille' },
  stock: { qtyBase: 10 },
  packagings: [
    { _id: 'b', isBase: true, qtyInBase: 1, label: 'Bouteille', salePrice: 1000, sellable: true, active: true },
    { _id: 'c', isBase: false, qtyInBase: 12, label: 'Casier de 12', salePrice: 11000, sellable: true, active: true },
  ],
};

test("une table servie sans réseau : la note et le stock local suivent, puis tout part dans l'ordre", async () => {
  mockStore['gstock.cache.products'] = JSON.stringify([beer]);
  const id = await openTab('u1', 'Table 3');
  let [tab] = await openTabsView();
  expect(tab.tableLabel).toBe('Table 3');
  await addToTab('u1', tab, beer, 'b', 2);
  [tab] = await openTabsView();
  await addToTab('u1', tab, beer, 'b', 1);
  [tab] = await openTabsView();
  expect(tab.total).toBe(3000);
  expect(tab.pending).toBe(true);
  await removeFromTab('u1', tab, tab.lines[1]);
  [tab] = await openTabsView();
  expect(tab.total).toBe(2000);
  expect(tab.lines.filter((l) => !l.removed)).toHaveLength(1);

  // Stock affiché : 10 − 3 + 1 = 8, sans réseau.
  const { items, fromCache } = await listProducts();
  expect(fromCache).toBe(true);
  expect(items[0].stock.qtyBase).toBe(8);

  // Retour du réseau : 4 opérations envoyées dans l'ordre, marquées « hors connexion ».
  mockOnline = true;
  await flush('u1');
  expect(mockSent.map((s) => s.path)).toEqual([
    '/tabs',
    `/tabs/${id}/lines`,
    `/tabs/${id}/lines`,
    `/tabs/${id}/lines/${tab.lines[1].lineId}/remove`,
  ]);
  expect(mockSent[1].body.offline).toBe(true);
  expect(mockSent[1].body.qty).toBe(2);
  expect(await pendingItems()).toHaveLength(0);
});
