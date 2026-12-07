import { api, post } from './client';

export type GapReason = 'ESTIMATED_SALE' | 'LOSS' | 'BREAKAGE' | 'INTERNAL_USE' | 'OTHER_OUT';
export const GAP_REASONS: GapReason[] = ['ESTIMATED_SALE', 'LOSS', 'BREAKAGE', 'INTERNAL_USE', 'OTHER_OUT'];

export type InventoryLine = { productId: string; productName: string; baseUnitLabel?: string; theoreticalBase: number; countedBase?: number; diffBase?: number };
export type Inventory = {
  _id: string;
  number: string;
  status: 'DRAFT' | 'VALIDATED' | 'CANCELLED';
  lines: InventoryLine[];
  totals?: { countedProducts: number; estimatedSalesValue: number; lossesValue: number; surplusValue: number };
  createdAt: string;
  validatedAt?: string;
};

const put = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });

export const inventoriesApi = {
  list: () => api<{ items: Inventory[] }>('/inventories'),
  open: () => post<{ inventory: Inventory; existing: boolean }>('/inventories', { scope: 'ALL' }),
  counts: (id: string, counts: { productId: string; countedBase: number | null }[]) => put<{ inventory: Inventory }>(`/inventories/${id}/counts`, { counts }),
  validate: (id: string, lines: { productId: string; theoreticalBase: number; breakdown?: Partial<Record<GapReason, number>>; note?: string }[]) =>
    post<{ inventory: Inventory }>(`/inventories/${id}/validate`, { lines }),
  cancel: (id: string) => post(`/inventories/${id}/cancel`, {}),
};
