import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Chip, Field, Reveal, Screen, Title } from '../components/ui';
import { Card, NumberField, Row } from '../components/form';
import { useSession } from '../store/session';
import { listProducts } from '../offline/catalog';
import { readJSON } from '../offline/storage';
import { addToTab, cancelTab, payTab, removeFromTab, useOpenTabs, type TabLine } from '../offline/tabs';
import type { Product } from '../api/products';
import type { Customer } from '../api/customers';
import { ApiError } from '../api/client';
import { SyncBadge } from './SyncBadge';
import { errorText } from './errors';
import { money, qty, toInt } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';
import { VoiceAssist, itemsSummary, type Filled } from '../voice/VoiceAssist';
import { say, spokenAmount } from '../voice/speech';
import type { SaleVoice } from '../voice/types';

type Props = NativeStackScreenProps<RootParams, 'Tab'>;
const METHODS = ['CASH', 'MOBILE_MONEY', 'CARD', 'CREDIT'];

/**
 * Note d'une table : on ajoute les consommations au fil du service (elles
 * sortent du stock tout de suite), on retire une erreur, puis on encaisse.
 */
export default function TabScreen({ navigation, route }: Props) {
  const { t, i18n } = useTranslation();
  const { user } = useSession();
  const { tabs } = useOpenTabs();
  // Consommations dictées, en attente de confirmation (elles sortent du stock à l'ajout).
  const [proposal, setProposal] = useState<{ p: Product; packagingId: string; qty: number; label: string }[]>([]);
  const tab = tabs.find((x) => x.clientId === route.params.clientId);
  const [products, setProducts] = useState<Product[]>([]);
  const [offline, setOffline] = useState(false);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'serve' | 'pay' | 'cancel' | 'done'>('serve');
  const [method, setMethod] = useState('CASH');
  const [received, setReceived] = useState('');
  const [customer, setCustomer] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [paidNow, setPaidNow] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ label: string; total: number; change?: number; queued: boolean } | null>(null);

  const loadProducts = useCallback(async () => {
    try {
      const r = await listProducts();
      setProducts(r.items.filter((p) => p.active && p.packagings.some((pk) => pk.active && pk.sellable && pk.salePrice != null)));
      setOffline(r.fromCache);
    } catch (e) {
      setError(errorText(t, e));
    }
  }, [t]);
  useFocusEffect(
    useCallback(() => {
      loadProducts();
    }, [loadProducts]),
  );
  useEffect(() => {
    readJSON<Customer[]>('gstock.cache.customers', []).then(setCustomers);
  }, []);

  const lines = (tab?.lines || []).filter((l) => !l.removed);
  // Regroupé à l'écran : « 3 × Guinness » (chaque ajout reste une ligne distincte).
  const groups = useMemo(() => {
    const m = new Map<string, { key: string; name: string; label: string; unitPrice: number; qty: number; total: number; last: TabLine; productId: string; packagingId: string }>();
    for (const l of lines) {
      const k = `${l.productId}|${l.packagingId}|${l.unitPrice}`;
      const g = m.get(k) || { key: k, name: l.productName, label: l.packagingLabel, unitPrice: l.unitPrice, qty: 0, total: 0, last: l, productId: l.productId, packagingId: l.packagingId };
      g.qty += l.qty;
      g.total += l.lineTotal;
      g.last = l;
      m.set(k, g);
    }
    return [...m.values()];
  }, [lines]);
  const total = tab?.total || 0;

  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    setBusy(true);
    try {
      await fn();
      await loadProducts();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'INSUFFICIENT_STOCK') {
        const d = (e.details || {}) as { productName?: string; available?: number; baseUnit?: string };
        setError(t('tables.noStock', { name: d.productName, qty: qty(d.available ?? 0), unit: d.baseUnit || '' }));
      } else setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const add = (p: Product, packagingId: string) => tab && run(() => addToTab(user!.id, tab, p, packagingId));
  const fromVoice = (f: SaleVoice): Filled => {
    const missing: string[] = [];
    const next: typeof proposal = [];
    for (const it of f.items) {
      const p = it.productId ? products.find((x) => x._id === it.productId) : undefined;
      const pks = p ? p.packagings.filter((pk) => pk.active && pk.sellable && pk.salePrice != null).sort((a, b) => a.qtyInBase - b.qtyInBase) : [];
      if (!p || !pks.length) {
        missing.push(`« ${it.heard} »`);
        continue;
      }
      const pk = pks.find((x) => x._id === it.packagingId) || pks[0];
      next.push({ p, packagingId: pk._id, qty: it.qty || 1, label: pk.isBase ? p.baseUnit.label : pk.label });
    }
    setProposal(next);
    return { summary: itemsSummary(next.map((x) => ({ productName: x.p.name, packagingLabel: x.p.packagings.find((k) => k._id === x.packagingId)?.isBase ? null : x.label, qty: x.qty }))), missing };
  };
  const serveProposal = () =>
    tab &&
    run(async () => {
      for (const x of proposal) await addToTab(user!.id, tab, x.p, x.packagingId, x.qty);
      setProposal([]);
    });
  const removeOne = (l: TabLine) => tab && run(() => removeFromTab(user!.id, tab, l));

  const change = method === 'CASH' && toInt(received) != null ? toInt(received)! - total : null;
  const payOk =
    total > 0 &&
    !(method === 'CASH' && change != null && change < 0) &&
    !(method === 'CREDIT' && (!customer.trim() || (toInt(paidNow) || 0) > total));

  const pay = () =>
    tab &&
    run(async () => {
      const payment =
        method === 'CREDIT'
          ? { method, ...(customerId ? { customerId } : { customerName: customer.trim() }), ...((toInt(paidNow) || 0) > 0 ? { paidNow: toInt(paidNow)! } : {}) }
          : { method, ...(method === 'CASH' && toInt(received) != null ? { received: toInt(received)! } : {}) };
      const r = await payTab(user!.id, tab, payment);
      setDone({ label: tab.tableLabel, total, change: change ?? undefined, queued: r.queued });
      say(
        [t('voice.tabPaid', { label: tab.tableLabel, amount: spokenAmount(total, i18n.language) }), change ? t('voice.saleChange', { amount: spokenAmount(change, i18n.language) }) : '']
          .filter(Boolean)
          .join(' '),
        i18n.language,
      );
      setMode('done');
    });

  const cancel = () =>
    tab &&
    run(async () => {
      await cancelTab(user!.id, tab, reason.trim());
      navigation.goBack();
    });

  if (mode === 'done' && done) {
    return (
      <Screen footer={<Button variant="lime" label={t('tables.backToTables')} onPress={() => navigation.goBack()} />}>
        <Reveal index={0} style={{ gap: space.md, paddingTop: space.xl }}>
          <Title>{t('tables.paid', { label: done.label })}</Title>
          <Card dark style={{ borderRadius: radius.sheet, padding: space.xl }}>
            <Row dark strong label={t('sale.total')} value={money(done.total)} />
            {done.change != null ? <Row dark label={t('sale.change')} value={money(done.change)} /> : null}
          </Card>
          {done.queued ? <Banner tone="warn" text={t('tables.payQueued')} /> : null}
        </Reveal>
      </Screen>
    );
  }

  if (!tab) {
    return (
      <Screen>
        <BackButton onPress={() => navigation.goBack()} />
        <Body>{t('tables.closed')}</Body>
      </Screen>
    );
  }

  const shown = products.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()));

  const footer =
    mode === 'serve' ? (
      <Button variant="lime" label={t('tables.charge', { amount: money(total) })} onPress={() => setMode('pay')} disabled={!total || busy} />
    ) : mode === 'pay' ? (
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button variant="secondary" label={t('common.back')} onPress={() => setMode('serve')} style={{ flex: 1 }} />
        <Button variant="lime" label={t('tables.confirmPay')} onPress={pay} loading={busy} disabled={!payOk} style={{ flex: 1.6 }} />
      </View>
    ) : (
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button variant="secondary" label={t('common.back')} onPress={() => setMode('serve')} style={{ flex: 1 }} />
        <Button label={t('tables.cancelConfirm')} onPress={cancel} loading={busy} disabled={reason.trim().length < 3} style={{ flex: 1.6 }} />
      </View>
    );

  return (
    <Screen footer={footer}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <BackButton onPress={() => (mode === 'serve' ? navigation.goBack() : setMode('serve'))} />
        <SyncBadge />
      </View>
      <Reveal index={0} style={{ borderRadius: radius.sheet, backgroundColor: colors.ink, padding: space.xl, gap: 4 }}>
        <Text style={[{ fontSize: 14, color: colors.onInkMuted }, font.bold]}>{tab.tableLabel}</Text>
        <Text style={[{ fontSize: 36, color: colors.lime, letterSpacing: -0.8 }, font.heavy]}>{money(total)}</Text>
        <Text style={[{ fontSize: 12, color: '#E4DEF7' }, font.semibold]}>{t('tables.owes')}</Text>
      </Reveal>
      {offline ? <Banner tone="warn" text={t('tables.offline')} /> : null}
      {error ? <Banner text={error} /> : null}

      {/* Ce que la table a consommé */}
      <View style={{ gap: space.sm }}>
        {groups.length === 0 ? <Body>{t('tables.empty')}</Body> : null}
        {groups.map((g) => (
          <View key={g.key} style={{ backgroundColor: colors.surface, borderRadius: 16, padding: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text numberOfLines={1} style={[{ fontSize: 15, color: colors.ink }, font.bold]}>{`${qty(g.qty)} × ${g.name}`}</Text>
              <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>{`${g.label} · ${money(g.unitPrice)}`}</Text>
            </View>
            <Text style={[{ fontSize: 15, color: colors.ink }, font.heavy]}>{money(g.total)}</Text>
            {mode === 'serve' ? (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <RoundBtn label="−" a11y={t('tables.removeOne', { name: g.name })} onPress={() => removeOne(g.last)} disabled={busy} />
                <RoundBtn
                  label="+"
                  a11y={t('tables.addOne', { name: g.name })}
                  onPress={() => {
                    const p = products.find((x) => x._id === g.productId);
                    if (p) add(p, g.packagingId);
                  }}
                  disabled={busy}
                />
              </View>
            ) : null}
          </View>
        ))}
      </View>

      {mode === 'serve' ? (
        <>
          <Text style={[{ fontSize: 16, color: colors.ink }, font.heavy]}>{t('tables.addTitle')}</Text>
          <VoiceAssist kind="sale" onResult={fromVoice} />
          {proposal.length ? (
            <Card>
              <Text style={[{ fontSize: 14, color: colors.muted }, font.bold]}>{t('voice.proposal')}</Text>
              {proposal.map((x, i) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <Text style={[{ flex: 1, fontSize: 15, color: colors.ink }, font.bold]}>{`${x.qty} × ${x.p.name} · ${x.label}`}</Text>
                  <RoundBtn label="×" a11y={t('tables.removeOne', { name: x.p.name })} onPress={() => setProposal((ps) => ps.filter((_, j) => j !== i))} disabled={busy} />
                </View>
              ))}
              <Button variant="lime" label={t('voice.addToTab')} onPress={serveProposal} loading={busy} />
            </Card>
          ) : null}
          <Field label={t('sale.search')} value={search} onChangeText={setSearch} placeholder={t('sale.search')} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {shown.map((p) => {
              const sellable = p.packagings.filter((pk) => pk.active && pk.sellable && pk.salePrice != null).sort((a, b) => a.qtyInBase - b.qtyInBase);
              const out = p.stock.qtyBase <= 0;
              return (
                <View key={p._id} style={{ width: '47%', flexGrow: 1, backgroundColor: colors.surface, borderRadius: radius.card, padding: space.md, gap: 6, opacity: out ? 0.6 : 1 }}>
                  <Pressable onPress={() => add(p, sellable[0]._id)} disabled={busy} accessibilityRole="button" accessibilityLabel={t('tables.addOne', { name: p.name })} style={{ gap: 2 }}>
                    <Text numberOfLines={2} style={[{ fontSize: 15, color: colors.ink }, font.heavy]}>{p.name}</Text>
                    <Text style={[{ fontSize: 14, color: colors.violet }, font.heavy]}>{money(sellable[0].salePrice)}</Text>
                    <Text style={[{ fontSize: 11, color: out ? colors.dangerInk : colors.muted2 }, font.semibold]}>
                      {out ? t('tables.outOfStock') : t('tables.left', { qty: qty(p.stock.qtyBase), unit: p.baseUnit.label })}
                    </Text>
                  </Pressable>
                  {sellable.length > 1 ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                      {sellable.slice(1).map((pk) => (
                        <Chip key={pk._id} label={`${pk.label} · ${money(pk.salePrice)}`} onPress={() => add(p, pk._id)} />
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
          <Button variant="ghost" label={t('tables.cancelTab')} onPress={() => setMode('cancel')} />
        </>
      ) : null}

      {mode === 'pay' ? (
        <Card>
          <Text style={[{ fontSize: 16, color: colors.ink }, font.heavy]}>{t('tables.howPaid')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {METHODS.map((m) => (
              <Chip key={m} label={t(`sale.${m}`)} selected={method === m} onPress={() => setMethod(m)} />
            ))}
          </View>
          {method === 'CASH' ? (
            <>
              <NumberField label={t('sale.received')} value={received} onChange={setReceived} placeholder={String(total)} />
              {change != null ? (
                <Text style={[{ fontSize: 16, color: change < 0 ? colors.dangerInk : colors.successInk }, font.heavy]}>
                  {change < 0 ? t('tables.missingCash', { amount: money(-change) }) : `${t('sale.change')} : ${money(change)}`}
                </Text>
              ) : null}
            </>
          ) : null}
          {method === 'CREDIT' ? (
            <>
              <Body>{t('tables.creditHint')}</Body>
              <Field
                label={t('customers.pick')}
                value={customer}
                onChangeText={(v) => {
                  setCustomer(v);
                  setCustomerId(null);
                }}
                placeholder={t('sale.customerPlaceholder')}
              />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {customers
                  .filter((c) => !customer.trim() || c.name.toLowerCase().includes(customer.trim().toLowerCase()))
                  .slice(0, 8)
                  .map((c) => (
                    <Chip
                      key={c._id}
                      label={c.balance > 0 ? `${c.name} · ${money(c.balance)}` : c.name}
                      selected={customerId === c._id}
                      onPress={() => {
                        setCustomerId(c._id);
                        setCustomer(c.name);
                      }}
                    />
                  ))}
              </View>
              <NumberField label={`${t('customers.paidNow')} (${t('common.optional')})`} value={paidNow} onChange={setPaidNow} placeholder="0" />
              <Text style={[{ fontSize: 14, color: colors.dangerInk }, font.heavy]}>{t('customers.rest', { amount: money(Math.max(0, total - (toInt(paidNow) || 0))) })}</Text>
            </>
          ) : null}
        </Card>
      ) : null}

      {mode === 'cancel' ? (
        <Card>
          <Body>{t('tables.cancelHint')}</Body>
          <Field label={t('expenses.cancelReason')} value={reason} onChangeText={setReason} placeholder={t('tables.cancelPlaceholder')} autoFocus />
        </Card>
      ) : null}
    </Screen>
  );
}

function RoundBtn({ label, onPress, disabled, a11y }: { label: string; onPress: () => void; disabled?: boolean; a11y: string }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitSlop={4}
      style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.lilac, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
      <Text style={[{ fontSize: 20, color: colors.violet }, font.heavy]}>{label}</Text>
    </Pressable>
  );
}
