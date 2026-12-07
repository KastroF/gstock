import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Chip, Field, Reveal, Screen, Title } from '../components/ui';
import { Card, Label, NumberField, Row } from '../components/form';
import type { Product } from '../api/products';
import type { PaymentMethod, Sale } from '../api/sales';
import { newKey } from '../api/supplies';
import { listProducts, applyLocalSale } from '../offline/catalog';
import { readJSON, writeJSON } from '../offline/storage';
import { customersApi, type Customer } from '../api/customers';
import { submit } from '../offline/outbox';
import { useSession } from '../store/session';
import { errorText } from './errors';
import { ApiError } from '../api/client';
import { money, qty as fmtQty, toInt } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';
import { VoiceAssist, itemsSummary, type Filled } from '../voice/VoiceAssist';
import { say, spokenAmount } from '../voice/speech';
import type { SaleVoice } from '../voice/types';

type Props = NativeStackScreenProps<RootParams, 'Sale'>;
type Line = { uid: number; productId: string; packagingId: string; qty: number; price: string };
type Mode = 'cart' | 'pay' | 'done';

const METHODS: PaymentMethod[] = ['CASH', 'MOBILE_MONEY', 'CARD', 'CREDIT'];

/**
 * Caisse : toucher un produit l'ajoute au panier, puis on encaisse.
 * Fonctionne sans réseau : la vente est gardée et envoyée plus tard.
 */
export default function SaleScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const { user } = useSession();
  const [products, setProducts] = useState<Product[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [mode, setMode] = useState<Mode>('cart');
  const [method, setMethod] = useState<PaymentMethod>('CASH');
  const [received, setReceived] = useState('');
  const [discount, setDiscount] = useState('');
  const [customer, setCustomer] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [paidNow, setPaidNow] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ total: number; change?: number; queued: boolean; number?: string } | null>(null);
  const key = useRef(newKey());

  const load = async () => {
    try {
      const r = await listProducts();
      setProducts(r.items);
      setFromCache(r.fromCache);
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  // Clients (copie locale : la vente à crédit marche aussi hors connexion).
  useEffect(() => {
    customersApi
      .list()
      .then((r) => {
        setCustomers(r.items);
        writeJSON('gstock.cache.customers', r.items);
      })
      .catch(() => readJSON<Customer[]>('gstock.cache.customers', []).then(setCustomers));
  }, []);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const byId = useMemo(() => new Map(products.map((p) => [p._id, p])), [products]);
  const sellable = (p: Product) => p.packagings.filter((x) => x.active && x.sellable && x.salePrice != null);
  const shown = products.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()));

  const add = (p: Product) => {
    const pks = sellable(p);
    if (!pks.length) {
      setError(`${p.name} : ${t('sale.notSellable')}`);
      return;
    }
    setError('');
    const pk = pks.find((x) => x.isBase) || pks[0];
    setLines((ls) => {
      const same = ls.find((l) => l.productId === p._id && l.packagingId === pk._id);
      if (same) return ls.map((l) => (l === same ? { ...l, qty: l.qty + 1 } : l));
      return [...ls, { uid: Date.now(), productId: p._id, packagingId: pk._id, qty: 1, price: String(pk.salePrice) }];
    });
  };
  // Note vocale : « deux Régab et un carton de lait » → articles ajoutés au panier.
  const fromVoice = (f: SaleVoice): Filled => {
    const missing: string[] = [];
    const picked: { p: Product; pk: Product['packagings'][number]; qty: number }[] = [];
    for (const it of f.items) {
      const p = it.productId ? byId.get(it.productId) : undefined;
      const pks = p ? sellable(p) : [];
      if (!p || !pks.length) {
        missing.push(p ? `${p.name} (${t('sale.notSellable')})` : `« ${it.heard} »`);
        continue;
      }
      const pk = pks.find((x) => x._id === it.packagingId) || pks.find((x) => x.isBase) || pks[0];
      picked.push({ p, pk, qty: it.qty || 1 });
    }
    if (picked.length) {
      setError('');
      setLines((ls) => {
        let next = ls;
        picked.forEach(({ p, pk, qty: q }, i) => {
          const same = next.find((l) => l.productId === p._id && l.packagingId === pk._id);
          next = same
            ? next.map((l) => (l === same ? { ...l, qty: l.qty + q } : l))
            : [...next, { uid: Date.now() + i, productId: p._id, packagingId: pk._id, qty: q, price: String(pk.salePrice) }];
        });
        return next;
      });
    }
    return {
      summary: itemsSummary(picked.map(({ p, pk, qty: q }) => ({ productName: p.name, packagingLabel: pk.isBase ? null : pk.label, qty: q }))),
      missing,
    };
  };
  const update = (uid: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.uid === uid ? { ...l, ...patch } : l)));
  const remove = (uid: number) => setLines((ls) => ls.filter((l) => l.uid !== uid));

  const subtotal = lines.reduce((a, l) => a + (toInt(l.price) || 0) * l.qty, 0);
  const disc = Math.min(toInt(discount) || 0, subtotal);
  const total = subtotal - disc;
  const rec = toInt(received);
  const change = method === 'CASH' && rec != null ? rec - total : null;

  // Base vendue par produit (panier) pour avertir si on dépasse le stock affiché.
  const baseByProduct = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of lines) {
      const p = byId.get(l.productId);
      const pk = p?.packagings.find((x) => x._id === l.packagingId);
      if (p && pk) m.set(p._id, (m.get(p._id) || 0) + l.qty * pk.qtyInBase);
    }
    return m;
  }, [lines, byId]);

  const confirm = async () => {
    setSaving(true);
    setError('');
    const body = {
      idempotencyKey: key.current,
      lines: lines.map((l) => {
        const pk = byId.get(l.productId)!.packagings.find((x) => x._id === l.packagingId)!;
        const price = toInt(l.price)!;
        return { productId: l.productId, packagingId: l.packagingId, qty: l.qty, ...(price !== pk.salePrice ? { unitPrice: price } : {}) };
      }),
      discount: disc,
      payment: {
        method,
        ...(method === 'CASH' && rec != null ? { received: rec } : {}),
        ...(method === 'CREDIT'
          ? {
              ...(customerId ? { customerId } : { customerName: customer.trim() }),
              ...((toInt(paidNow) || 0) > 0 ? { paidNow: toInt(paidNow) } : {}),
            }
          : {}),
      },
    };
    try {
      const r = await submit<{ sale: Sale }>('sale', '/sales', body, user!.id);
      if (r.queued) {
        await applyLocalSale([...baseByProduct.entries()].map(([productId, qtyBase]) => ({ productId, qtyBase })));
        setResult({ total, change: change ?? undefined, queued: true });
      } else {
        setResult({ total: r.result.sale.total, change: r.result.sale.payment.change, queued: false, number: r.result.sale.number });
      }
      const ch = r.queued ? change : r.result.sale.payment.change;
      say(
        [t('voice.saleSaved', { amount: spokenAmount(r.queued ? total : r.result.sale.total, i18n.language) }), ch ? t('voice.saleChange', { amount: spokenAmount(ch, i18n.language) }) : '']
          .filter(Boolean)
          .join(' '),
        i18n.language,
      );
      setMode('done');
    } catch (e) {
      const d = e instanceof ApiError ? (e.details as any) : null;
      setError(d?.productName ? `${d.productName} : ${errorText(t, e)}` : errorText(t, e));
      if (e instanceof ApiError && e.code === 'INSUFFICIENT_STOCK') setMode('cart');
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    key.current = newKey();
    setLines([]);
    setReceived('');
    setDiscount('');
    setCustomer('');
    setCustomerId(null);
    setPaidNow('');
    setMethod('CASH');
    setResult(null);
    setMode('cart');
    load();
  };

  if (mode === 'done' && result) {
    return (
      <Screen
        dark
        footer={
          <>
            <Button variant="lime" label={t('sale.newSale')} onPress={reset} />
            <Button variant="ghostOnDark" label={t('common.back')} onPress={() => navigation.goBack()} />
          </>
        }>
        <Done result={result} />
      </Screen>
    );
  }

  const footer =
    lines.length === 0 ? null : mode === 'cart' ? (
      <Button variant="lime" label={t('sale.checkout', { amount: money(total) })} onPress={() => setMode('pay')} disabled={lines.some((l) => toInt(l.price) == null)} />
    ) : (
      <Button
        variant="lime"
        label={t('sale.confirm')}
        onPress={confirm}
        loading={saving}
        disabled={(method === 'CASH' && change != null && change < 0) || (method === 'CREDIT' && (!customer.trim() || (toInt(paidNow) || 0) > total))}
      />
    );

  return (
    <Screen footer={footer}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <BackButton onPress={() => (mode === 'pay' ? setMode('cart') : navigation.goBack())} />
        <Title style={{ fontSize: 24, lineHeight: 30, flex: 1 }}>{mode === 'pay' ? t('sale.pay') : t('sale.title')}</Title>
      </View>
      {fromCache ? <Banner tone="warn" text={t('sale.offlineCatalog')} /> : null}
      {error ? <Banner text={error} /> : null}

      {mode === 'cart' ? (
        <>
          <VoiceAssist kind="sale" onResult={fromVoice} />
          <Field label={t('sale.search')} value={search} onChangeText={setSearch} placeholder={t('sale.search')} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {shown.slice(0, 40).map((p, i) => (
              <ProductTile key={p._id} p={p} index={i} inCart={baseByProduct.get(p._id) || 0} onPress={() => add(p)} />
            ))}
          </View>

          <View style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Label>{t('sale.cart')}</Label>
              {lines.length ? (
                <Pressable onPress={() => setLines([])} hitSlop={8}>
                  <Text style={[{ color: colors.dangerInk, fontSize: 13 }, font.bold]}>{t('sale.clear')}</Text>
                </Pressable>
              ) : null}
            </View>
            {lines.length === 0 ? <Body>{t('sale.empty')}</Body> : null}
            {lines.map((l) => {
              const p = byId.get(l.productId);
              if (!p) return null;
              const pk = p.packagings.find((x) => x._id === l.packagingId)!;
              const pks = sellable(p);
              const over = (baseByProduct.get(p._id) || 0) > p.stock.qtyBase;
              const changed = toInt(l.price) !== pk.salePrice;
              return (
                <Reveal key={l.uid}>
                  <Card>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text numberOfLines={1} style={[{ fontSize: 16, color: colors.ink }, font.heavy]}>
                          {p.name}
                        </Text>
                        <Pressable onPress={() => setEditing(editing === l.uid ? null : l.uid)} hitSlop={6}>
                          <Text style={[{ fontSize: 13, color: changed ? colors.warnInk : colors.violet }, font.bold]}>
                            {`${money(toInt(l.price))} × ${pk.isBase ? p.baseUnit.label : pk.label}`}
                          </Text>
                        </Pressable>
                      </View>
                      <Stepper value={l.qty} onChange={(q) => (q <= 0 ? remove(l.uid) : update(l.uid, { qty: q }))} />
                    </View>
                    {pks.length > 1 ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                        {pks.map((x) => (
                          <Chip
                            key={x._id}
                            label={x.isBase ? p.baseUnit.label : x.label}
                            selected={x._id === l.packagingId}
                            onPress={() => update(l.uid, { packagingId: x._id, price: String(x.salePrice) })}
                          />
                        ))}
                      </View>
                    ) : null}
                    {editing === l.uid ? (
                      <NumberField
                        label={t('sale.price')}
                        value={l.price}
                        onChange={(v) => update(l.uid, { price: v })}
                        hint={changed ? t('sale.priceChanged', { price: money(pk.salePrice) }) : undefined}
                        autoFocus
                      />
                    ) : null}
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      {over ? (
                        <Text style={[{ fontSize: 12, color: colors.warnInk, flex: 1 }, font.bold]}>
                          {t('sale.overStock', { qty: `${fmtQty(p.stock.qtyBase)} × ${p.baseUnit.label}` })}
                        </Text>
                      ) : (
                        <View />
                      )}
                      <Text style={[{ fontSize: 15, color: colors.ink }, font.heavy]}>{money((toInt(l.price) || 0) * l.qty)}</Text>
                    </View>
                  </Card>
                </Reveal>
              );
            })}
          </View>
        </>
      ) : (
        <>
          <Reveal index={0}>
            <Card dark style={{ borderRadius: radius.sheet, padding: space.xl }}>
              {disc ? <Row dark label={t('sale.subtotal')} value={money(subtotal)} /> : null}
              {disc ? <Row dark label={t('sale.discount')} value={`− ${money(disc)}`} /> : null}
              <Text style={[{ color: colors.onInkMuted, fontSize: 13 }, font.semibold]}>{t('sale.total')}</Text>
              <Text style={[{ color: colors.lime, fontSize: 40, letterSpacing: -0.8 }, font.heavy]}>{money(total)}</Text>
            </Card>
          </Reveal>
          <Reveal index={1} style={{ gap: space.sm }}>
            <Label>{t('sale.pay')}</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {METHODS.map((m) => (
                <Chip key={m} label={t(`sale.${m}`)} selected={method === m} onPress={() => setMethod(m)} />
              ))}
            </View>
          </Reveal>
          {method === 'CASH' ? (
            <Reveal index={2} style={{ gap: space.sm }}>
              <NumberField label={t('sale.received')} value={received} onChange={setReceived} placeholder={t('sale.receivedPlaceholder')} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                {quickAmounts(total).map((a) => (
                  <Chip key={a} label={money(a)} selected={rec === a} onPress={() => setReceived(String(a))} />
                ))}
              </View>
              {change != null ? (
                <View style={{ backgroundColor: change < 0 ? colors.dangerBg : colors.successBg, borderRadius: 16, padding: space.lg, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={[{ fontSize: 14, color: change < 0 ? colors.dangerInk : colors.successInk }, font.bold]}>{t('sale.change')}</Text>
                  <Text style={[{ fontSize: 24, color: change < 0 ? colors.dangerInk : colors.successInk }, font.heavy]}>{money(change)}</Text>
                </View>
              ) : null}
            </Reveal>
          ) : null}
          {method === 'CREDIT' ? (
            <Reveal index={2} style={{ gap: space.sm }}>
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
              {!customerId && customer.trim() ? (
                <Text style={[{ fontSize: 13, color: colors.violet }, font.bold]}>{t('customers.newCustomer', { name: customer.trim() })}</Text>
              ) : null}
              <NumberField label={`${t('customers.paidNow')} (${t('common.optional')})`} value={paidNow} onChange={setPaidNow} placeholder="0" />
              <Text style={[{ fontSize: 14, color: colors.dangerInk }, font.heavy]}>{t('customers.rest', { amount: money(Math.max(0, total - (toInt(paidNow) || 0))) })}</Text>
            </Reveal>
          ) : null}
          <Reveal index={3}>
            <NumberField label={`${t('sale.discount')} (${t('common.optional')})`} value={discount} onChange={setDiscount} placeholder="0" />
          </Reveal>
        </>
      )}
    </Screen>
  );
}

/** Billets proposés : le montant exact puis les arrondis supérieurs usuels. */
function quickAmounts(total: number) {
  const set = new Set<number>([total]);
  for (const step of [500, 1000, 5000, 10000]) set.add(Math.ceil(total / step) * step);
  return [...set].filter((x) => x > 0).sort((a, b) => a - b).slice(0, 4);
}

function ProductTile({ p, index, inCart, onPress }: { p: Product; index: number; inCart: number; onPress: () => void }) {
  const { t } = useTranslation();
  const base = p.packagings.find((x) => x.isBase && x.sellable && x.salePrice != null) || p.packagings.find((x) => x.sellable && x.salePrice != null);
  const scale = useRef(new Animated.Value(1)).current;
  const bump = () =>
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.94, duration: 70, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, speed: 30, bounciness: 10, useNativeDriver: true }),
    ]).start();
  return (
    <Reveal index={Math.min(index, 10)} style={{ width: '48%', flexGrow: 1 }}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          onPress={() => {
            bump();
            onPress();
          }}
          accessibilityRole="button"
          style={{
            backgroundColor: inCart ? colors.lilac : colors.surface,
            borderRadius: radius.card,
            padding: space.md,
            gap: 4,
            minHeight: 92,
            borderWidth: 1.5,
            borderColor: inCart ? colors.violet : 'transparent',
          }}>
          <Text numberOfLines={2} style={[{ fontSize: 14, color: colors.ink }, font.bold]}>
            {p.name}
          </Text>
          <Text style={[{ fontSize: 15, color: base ? colors.violet : colors.muted2 }, base ? font.heavy : font.medium]}>
            {base ? money(base.salePrice) : t('sale.noPrice')}
          </Text>
          <Text style={[{ fontSize: 11, color: p.stock.qtyBase > 0 ? colors.muted2 : colors.dangerInk }, font.semibold]}>
            {t('sale.stock', { qty: `${fmtQty(p.stock.qtyBase)} × ${p.baseUnit.label}` })}
          </Text>
        </Pressable>
      </Animated.View>
    </Reveal>
  );
}

function Stepper({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const btn = (label: string, v: number) => (
    <Pressable
      onPress={() => onChange(v)}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.lilac, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={[{ fontSize: 20, color: colors.violet }, font.heavy]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {btn('−', value - 1)}
      <Text style={[{ fontSize: 17, color: colors.ink, minWidth: 28, textAlign: 'center' }, font.heavy]}>{fmtQty(value)}</Text>
      {btn('+', value + 1)}
    </View>
  );
}

/** Confirmation animée (coche qui apparaît). */
function Done({ result }: { result: { total: number; change?: number; queued: boolean; number?: string } }) {
  const { t } = useTranslation();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, speed: 8, bounciness: 12, useNativeDriver: true }).start();
  }, [v]);
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: space.xl }}>
      <Animated.View
        style={{
          width: 88,
          height: 88,
          borderRadius: 30,
          backgroundColor: result.queued ? colors.warnBg : colors.lime,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: v }],
        }}>
        <View style={{ width: 34, height: 18, borderLeftWidth: 6, borderBottomWidth: 6, borderColor: colors.ink, transform: [{ rotate: '-45deg' }], marginTop: -8 }} />
      </Animated.View>
      <Reveal index={1} style={{ gap: space.sm }}>
        <Title dark>{result.queued ? t('sale.doneOffline') : t('sale.done')}</Title>
        {result.queued ? <Body dark>{t('sale.doneOfflineHint')}</Body> : result.number ? <Body dark>{result.number}</Body> : null}
      </Reveal>
      <Reveal index={2}>
        <Card dark style={{ backgroundColor: colors.inkSoft, borderRadius: radius.sheet, padding: space.xl }}>
          <Row dark strong label={t('sale.total')} value={money(result.total)} />
          {result.change != null ? <Row dark strong label={t('sale.change')} value={money(result.change)} /> : null}
        </Card>
      </Reveal>
    </View>
  );
}
