import { api, post } from './client';

export type PaymentMethod = 'CASH' | 'MOBILE_MONEY' | 'CARD' | 'CREDIT';

export type SaleLine = {
  _id: string;
  productId: string;
  productName: string;
  packagingLabel: string;
  qty: number;
  qtyBase: number;
  unitPrice: number;
  catalogPrice?: number;
  lineTotal: number;
  cogs: number;
  shortageBase: number;
};

export type Sale = {
  _id: string;
  number: string;
  date: string;
  lines: SaleLine[];
  subtotal: number;
  discount: number;
  total: number;
  cogs: number;
  grossMargin: number;
  payment: { method: PaymentMethod | 'NONE'; received?: number; change?: number; customerName?: string; paidNow?: number; credited?: number };
  status: 'COMPLETED' | 'CANCELLED';
  cancelReason?: string;
  offline: boolean;
};

export type Summary = {
  count: number;
  revenue: number;
  cogs: number;
  grossMargin: number;
  discount: number;
  estimatedRevenue: number;
  lossesValue: number;
  creditSales: number;
  receivables: number;
  byPayment: Partial<Record<PaymentMethod, { count: number; amount: number }>>;
  top: { productId: string; name: string; qtyBase: number; revenue: number }[];
  openGaps: number;
};

export type StockGap = {
  _id: string;
  productName: string;
  baseUnitLabel?: string;
  saleNumber?: string;
  missingBase: number;
  createdAt: string;
};

/** Début et fin de la journée locale. */
export function today() {
  const from = new Date();
  from.setHours(0, 0, 0, 0);
  const to = new Date(from.getTime() + 86400000);
  return { from: from.toISOString(), to: to.toISOString() };
}

export const salesApi = {
  list: (from: string, to: string) => api<{ items: Sale[] }>(`/sales?${new URLSearchParams({ from, to, limit: '200' })}`),
  get: (id: string) => api<{ sale: Sale }>(`/sales/${id}`),
  cancel: (id: string, reason: string) => post<{ sale: Sale }>(`/sales/${id}/cancel`, { reason }),
  summary: (from: string, to: string) => api<Summary>(`/sales/summary?${new URLSearchParams({ from, to })}`),
  gaps: () => api<{ items: StockGap[] }>('/stock-gaps'),
  resolveGap: (id: string, resolution: string) => post(`/stock-gaps/${id}/resolve`, { resolution }),
};
