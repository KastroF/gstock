import { api, post } from './client';

export type Customer = { _id: string; name: string; phone?: string; balance: number; lastActivityAt?: string };
export type CustomerEntry = { _id: string; type: 'CREDIT_SALE' | 'PAYMENT' | 'SALE_CANCEL'; amount: number; balanceAfter: number; method?: string; saleNumber?: string; at: string };

export const customersApi = {
  list: (q = '') => api<{ items: Customer[]; receivables: { total: number; debtors: number } }>(`/customers${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  get: (id: string) => api<{ customer: Customer; entries: CustomerEntry[] }>(`/customers/${id}`),
  create: (body: { name: string; phone?: string }) => post<{ customer: Customer }>('/customers', body),
  pay: (id: string, body: { amount: number; method: string; idempotencyKey: string }) => post<{ customer: Customer }>(`/customers/${id}/payments`, body),
};
