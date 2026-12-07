import { api, post } from './client';

export type Expense = { _id: string; date: string; categoryCode: string; label?: string; amount: number; paymentMethod: string; status: 'ACTIVE' | 'CANCELLED' };

export type Figures = {
  count: number;
  revenue: number;
  estimatedRevenue: number;
  cogs: number;
  grossMargin: number;
  expenses: number;
  losses: number;
  result: number;
  creditSales: number;
};

export type Dashboard = {
  current: Figures;
  previous: Figures;
  changes: { revenue: number | null; result: number | null; grossMargin: number | null };
  series: { day: string; revenue: number; margin: number; expenses: number; count: number }[];
  topProducts: { productId: string; name: string; qtyBase: number; revenue: number; margin: number }[];
  expensesByCategory: { categoryCode: string; amount: number; count: number }[];
  byPayment: Record<string, { amount: number; count: number }>;
  stock: { value: number; products: number; outOfStock: number; lowStock: number; toRestock: { productId: string; name: string; qtyBase: number; baseUnit: string }[] };
  receivables: { total: number; debtors: number };
  openGaps: number;
};

const range = (from: Date, to: Date) => `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
const tz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Libreville';
  } catch {
    return 'Africa/Libreville';
  }
};

export const reportsApi = {
  dashboard: (from: Date, to: Date) => api<Dashboard>(`/reports/dashboard?${range(from, to)}&tz=${encodeURIComponent(tz())}`),
  expenses: (from: Date, to: Date) => api<{ items: Expense[] }>(`/expenses?${range(from, to)}`),
  cancelExpense: (id: string, reason: string) => post(`/expenses/${id}/cancel`, { reason }),
};

/** Début du jour local, décalé de `days` jours. */
export const dayStart = (days = 0) => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d;
};
export const monthStart = () => {
  const d = dayStart();
  d.setDate(1);
  return d;
};
