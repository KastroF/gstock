import { useCallback, useEffect, useState } from 'react';
import { newKey } from '../api/supplies';
import type { Product } from '../api/products';
import { onOutboxChange, pendingItems, submit, type OutboxItem } from './outbox';
import { readJSON, writeJSON } from './storage';

/**
 * Notes de table, utilisables sans réseau. Ce qu'on voit = dernière copie du
 * serveur + opérations encore en attente rejouées par-dessus. Chaque note a
 * un identifiant créé sur le téléphone, chaque consommation aussi : un renvoi
 * n'est jamais compté deux fois.
 */
export const TABS_KEY = 'gstock.cache.tabs';

export type TabLine = {
  lineId: string;
  productId: string;
  productName: string;
  packagingId: string;
  packagingLabel: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  removed?: boolean;
  addedAt: string;
};
export type Tab = { clientId: string; tableLabel: string; status: string; lines: TabLine[]; total: number; openedAt: string; pending?: boolean };
export type TabPayment = { method: string; received?: number; customerId?: string; customerName?: string; paidNow?: number };

const recompute = (t: Tab): Tab => ({ ...t, total: t.lines.filter((l) => !l.removed).reduce((a, l) => a + l.lineTotal, 0) });

function replay(server: Tab[], pending: OutboxItem[]): Tab[] {
  const tabs = new Map(server.filter((t) => t.status === 'OPEN').map((t) => [t.clientId, { ...t, lines: [...t.lines] }]));
  for (const it of pending.filter((i) => i.kind === 'tab')) {
    const m = it.path.match(/^\/tabs(?:\/([^/]+))?(?:\/(lines)(?:\/([^/]+)\/remove)?|\/(pay|cancel))?$/);
    if (!m) continue;
    const [, cid, lines, removeId, end] = m;
    if (!cid) {
      if (!tabs.has(it.body.clientId)) tabs.set(it.body.clientId, { clientId: it.body.clientId, tableLabel: it.body.tableLabel, status: 'OPEN', lines: [], total: 0, openedAt: it.body.date, pending: true });
      continue;
    }
    const t = tabs.get(cid);
    if (!t) continue;
    t.pending = true;
    if (end) tabs.delete(cid);
    else if (removeId) t.lines = t.lines.map((l) => (l.lineId === removeId ? { ...l, removed: true } : l));
    else if (lines && !t.lines.some((l) => l.lineId === it.body.lineId)) t.lines.push(it.body.meta.line);
  }
  return [...tabs.values()].map(recompute).sort((a, b) => a.openedAt.localeCompare(b.openedAt));
}

export async function openTabsView(): Promise<Tab[]> {
  return replay(await readJSON<Tab[]>(TABS_KEY, []), await pendingItems());
}

/** Met à jour la copie locale avec la réponse du serveur. */
async function store(tab: Tab | null, removeId?: string) {
  const list = await readJSON<Tab[]>(TABS_KEY, []);
  const next = list.filter((t) => t.clientId !== (tab?.clientId || removeId));
  if (tab && tab.status === 'OPEN') next.push(tab);
  await writeJSON(TABS_KEY, next);
  changed();
}

const subs = new Set<() => void>();
const changed = () => subs.forEach((f) => f());

/** Notes ouvertes, tenues à jour (réponses du serveur et file d'attente). */
export function useOpenTabs() {
  const [tabs, setTabs] = useState<Tab[]>([]);
  const refresh = useCallback(() => {
    openTabsView().then(setTabs);
  }, []);
  useEffect(() => {
    refresh();
    subs.add(refresh);
    const off = onOutboxChange(refresh);
    return () => {
      subs.delete(refresh);
      off();
    };
  }, [refresh]);
  return { tabs, refresh };
}
export const notifyTabs = changed;

type R = { tab: Tab };

export async function openTab(userId: string, tableLabel: string) {
  const clientId = `tab-${newKey()}`;
  const body = { clientId, tableLabel, date: new Date().toISOString() };
  const r = await submit<R>('tab', '/tabs', body, userId, `${clientId}-open`);
  if (!r.queued) await store(r.result.tab);
  else changed();
  return clientId;
}

export async function addToTab(userId: string, tab: Tab, p: Product, packagingId: string, qty = 1) {
  const pk = p.packagings.find((x) => x._id === packagingId)!;
  const lineId = `l-${newKey()}`;
  const line: TabLine = {
    lineId,
    productId: p._id,
    productName: p.name,
    packagingId,
    packagingLabel: pk.isBase ? p.baseUnit.label : pk.label,
    qty,
    unitPrice: pk.salePrice!,
    lineTotal: pk.salePrice! * qty,
    addedAt: new Date().toISOString(),
  };
  const body = { lineId, productId: p._id, packagingId, qty, unitPrice: pk.salePrice, date: line.addedAt, meta: { line } };
  const r = await submit<R>('tab', `/tabs/${tab.clientId}/lines`, body, userId, lineId);
  if (!r.queued) await store(r.result.tab);
  else changed();
}

export async function removeFromTab(userId: string, tab: Tab, line: TabLine) {
  const body = { meta: { returns: [{ productId: line.productId, packagingId: line.packagingId, qty: line.qty }] } };
  const r = await submit<R>('tab', `/tabs/${tab.clientId}/lines/${line.lineId}/remove`, body, userId, `${line.lineId}-rm`);
  if (!r.queued) await store(r.result.tab);
  else changed();
}

export async function payTab(userId: string, tab: Tab, payment: TabPayment) {
  const idempotencyKey = `pay-${tab.clientId}`.slice(0, 64);
  const r = await submit<{ sale: { number: string; total: number; payment: { change?: number } } }>('tab', `/tabs/${tab.clientId}/pay`, { idempotencyKey, payment }, userId, idempotencyKey);
  if (!r.queued) await store(null, tab.clientId);
  else changed();
  return r;
}

export async function cancelTab(userId: string, tab: Tab, reason: string) {
  const returns = tab.lines.filter((l) => !l.removed).map((l) => ({ productId: l.productId, packagingId: l.packagingId, qty: l.qty }));
  const r = await submit<R>('tab', `/tabs/${tab.clientId}/cancel`, { reason, meta: { returns } }, userId, `${tab.clientId}-cancel`);
  if (!r.queued) await store(null, tab.clientId);
  else changed();
}
