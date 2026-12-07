import { api, post } from './client';
import type { AllocationMethod } from '@gstock/shared';

export type SupplyLine = {
  _id: string;
  productId: string;
  productName: string;
  packagingId: string;
  packagingLabel: string;
  qty: number;
  qtyInBase: number;
  qtyBase: number;
  unitPrice: number;
  lineTotal: number;
  allocatedCharges: number;
  unitCostBase: number;
  avgCostBefore?: number;
  avgCostAfter?: number;
};

export type Supply = {
  _id: string;
  number: string;
  supplierName?: string;
  date: string;
  lines: SupplyLine[];
  charges: { type: string; amount: number }[];
  allocationMethod: AllocationMethod;
  totals: { goods: number; charges: number; grand: number };
  status: 'POSTED' | 'CANCELLED';
  cancelReason?: string;
  cancelledAt?: string;
};

export type NewSupply = {
  idempotencyKey: string;
  supplierName?: string;
  lines: { productId: string; packagingId: string; qty: number; unitPrice: number }[];
  charges: { type: 'TRANSPORT' | 'AUTRE'; amount: number }[];
  allocationMethod: AllocationMethod;
};

export const suppliesApi = {
  list: () => api<{ items: Supply[] }>('/supplies?limit=50'),
  get: (id: string) => api<{ supply: Supply }>(`/supplies/${id}`),
  create: (body: NewSupply) => post<{ supply: Supply; replayed: boolean }>('/supplies', body),
  cancel: (id: string, reason: string) => post<{ supply: Supply }>(`/supplies/${id}/cancel`, { reason }),
};

/** Identifiant unique d'un envoi : le serveur ignore un second envoi avec la même clé. */
export function newKey() {
  const r = () => Math.random().toString(16).slice(2, 10);
  return `${Date.now().toString(16)}-${r()}-${r()}`;
}
