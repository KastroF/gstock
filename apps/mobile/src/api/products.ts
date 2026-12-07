import { api, post } from './client';
import type { MarginMethod, PriceInfo } from '@gstock/shared';

export type Packaging = {
  _id: string;
  label: string;
  presentationCode: string;
  qtyInBase: number;
  isBase: boolean;
  purchasable: boolean;
  sellable: boolean;
  salePrice?: number;
  locked: boolean;
  active: boolean;
  costPrice: number | null;
  priceToReview?: boolean;
  suggested?: number;
  priceInfo?: PriceInfo;
};

export type Product = {
  _id: string;
  name: string;
  categoryId?: string;
  description: string;
  natureCode: string;
  presentationCode: string;
  baseUnit: { code: string; label: string };
  packagings: Packaging[];
  stock: { qtyBase: number; avgCostBase: number; lowStockThreshold: number; initialized: boolean; lowStock: boolean; valueAtCost: number };
  lastPurchase?: { packagingId: string; unitPrice: number; qty: number; charges: { type: string; amount: number }[]; unitCostBase: number; at: string };
  pricing?: { method: MarginMethod; value: number };
  active: boolean;
  version: number;
};

export type Option = { code: string; label: string | null; custom: boolean };
export type CatalogOptions = Record<'NATURE' | 'PRESENTATION' | 'UNIT' | 'EXPENSE_CATEGORY', Option[]>;
export type Category = { _id: string; name: string };
export type Movement = { _id: string; type: string; qtyBase: number; packagingQty?: number; balanceAfter: number; unitCostBase: number; at: string };

const put = <T = any>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });

export const productsApi = {
  list: (q = '', lowStock = false) =>
    api<{ items: Product[] }>(`/products?${new URLSearchParams({ ...(q ? { q } : {}), ...(lowStock ? { lowStock: '1' } : {}) })}`),
  get: (id: string) => api<{ product: Product }>(`/products/${id}`),
  create: (body: unknown) => post<{ product: Product }>('/products', body),
  setPrices: (id: string, prices: { packagingId: string; salePrice: number }[]) => put<{ product: Product }>(`/products/${id}/prices`, { prices }),
  initStock: (id: string, packagingId: string, qty: number) => post<{ product: Product }>(`/products/${id}/initial-stock`, { packagingId, qty }),
  movements: (id: string) => api<{ items: Movement[] }>(`/products/${id}/movements`),
  options: () => api<CatalogOptions>('/catalog-options'),
  addOption: (kind: string, label: string) => post<Option>('/catalog-options', { kind, label }),
  categories: () => api<{ items: Category[] }>('/categories'),
  addCategory: (name: string) => post<{ category: Category }>('/categories', { name }),
};
