import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { computeSupply, weightedAverageCost, type AllocationMethod } from '@gstock/shared';
import { BackButton, Banner, Body, Button, Chip, Field, Reveal, Screen, Title } from '../components/ui';
import { Card, Label, NumberField, Row } from '../components/form';
import type { Product } from '../api/products';
import { newKey } from '../api/supplies';
import { submit } from '../offline/outbox';
import { listProducts } from '../offline/catalog';
import { useSession } from '../store/session';
import { errorText } from './errors';
import { money, qty as fmtQty, toInt } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';
import { VoiceAssist, missingOf, type Filled } from '../voice/VoiceAssist';
import { say } from '../voice/speech';
import type { SupplyVoice } from '../voice/types';

type Props = NativeStackScreenProps<RootParams, 'SupplyForm'>;
type Line = { uid: number; productId: string; packagingId: string; qty: string; unitPrice: string };

const METHODS: AllocationMethod[] = ['BY_VALUE', 'BY_QUANTITY'];

/**
 * Saisie d'un achat (approvisionnement). Le coût de revient de chaque ligne,
 * la part des frais et le nouveau coût moyen s'affichent pendant la saisie ;
 * le serveur refait le calcul à l'enregistrement.
 */
export default function SupplyFormScreen({ navigation, route }: Props) {
  const { t, i18n } = useTranslation();
  const { user } = useSession();
  const [products, setProducts] = useState<Product[]>([]);
  const [loadError, setLoadError] = useState('');
  const [supplier, setSupplier] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const [transport, setTransport] = useState('');
  const [other, setOther] = useState('');
  const [method, setMethod] = useState<AllocationMethod>('BY_VALUE');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Une clé par achat : si l'envoi est répété (réseau coupé, double appui), le serveur n'enregistre qu'une fois.
  const key = useRef(newKey()).current;

  const byId = useMemo(() => new Map(products.map((p) => [p._id, p])), [products]);

  const addLine = (p: Product) => {
    // Par défaut : le conditionnement du dernier achat, sinon le plus grand achetable.
    const buyable = p.packagings.filter((x) => x.active && x.purchasable);
    const last = p.lastPurchase && buyable.find((x) => x._id === p.lastPurchase!.packagingId);
    const pk = last || [...buyable].sort((a, b) => b.qtyInBase - a.qtyInBase)[0] || p.packagings[0];
    setLines((l) => [
      ...l,
      { uid: Date.now(), productId: p._id, packagingId: pk._id, qty: '1', unitPrice: last ? String(p.lastPurchase!.unitPrice) : '' },
    ]);
    setPicking(false);
    setSearch('');
  };

  const load = async () => {
    setLoadError('');
    try {
      const { items } = await listProducts();
      setProducts(items);
      const pre = route.params?.productId && items.find((p) => p._id === route.params!.productId);
      if (pre && lines.length === 0) addLine(pre);
    } catch (e) {
      setLoadError(errorText(t, e));
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Note vocale : produits, quantités, prix, frais et fournisseur pré-remplis.
  const fromVoice = (f: SupplyVoice): Filled => {
    const parts: string[] = [];
    const added: Line[] = [];
    f.items.forEach((it, i) => {
      const p = it.productId ? byId.get(it.productId) : undefined;
      if (!p) return;
      const buyable = p.packagings.filter((x) => x.active && x.purchasable);
      const pk =
        buyable.find((x) => x._id === it.packagingId) ||
        buyable.find((x) => x._id === p.lastPurchase?.packagingId) ||
        [...buyable].sort((a, b) => b.qtyInBase - a.qtyInBase)[0] ||
        p.packagings[0];
      const price = it.unitPrice ?? (p.lastPurchase?.packagingId === pk._id ? p.lastPurchase.unitPrice : null);
      added.push({ uid: Date.now() + i, productId: p._id, packagingId: pk._id, qty: String(it.qty || 1), unitPrice: price != null ? String(price) : '' });
      parts.push(`${it.qty || 1} × ${pk.isBase ? p.baseUnit.label : pk.label} ${p.name}${it.unitPrice != null ? ` ${money(it.unitPrice)}` : ''}`);
    });
    if (added.length) setLines((l) => [...l, ...added]);
    if (f.transport != null) {
      setTransport(String(f.transport));
      parts.push(t('voice.fees', { amount: money(f.transport) }));
    }
    if (f.otherFees != null) {
      setOther(String(f.otherFees));
      parts.push(t('voice.otherFees', { amount: money(f.otherFees) }));
    }
    if (f.supplier) {
      setSupplier(f.supplier);
      parts.push(t('voice.supplier', { name: f.supplier }));
    }
    return { summary: parts.join(', '), missing: missingOf(f.items) };
  };

  const update = (uid: number, patch: Partial<Line>) => setLines((l) => l.map((x) => (x.uid === uid ? { ...x, ...patch } : x)));

  // ── Calcul en direct (mêmes règles que le serveur) ──
  const ready = lines.filter((l) => (toInt(l.qty) || 0) > 0 && toInt(l.unitPrice) != null && byId.has(l.productId));
  const calc = useMemo(() => {
    if (!ready.length) return null;
    const res = computeSupply(
      ready.map((l) => ({
        qty: toInt(l.qty)!,
        qtyInBase: byId.get(l.productId)!.packagings.find((x) => x._id === l.packagingId)!.qtyInBase,
        unitPrice: toInt(l.unitPrice)!,
      })),
      [toInt(transport) || 0, toInt(other) || 0],
      method,
    );
    // Coût moyen projeté, cumulé si un produit apparaît sur plusieurs lignes.
    const running = new Map<string, { q: number; avg: number }>();
    const byUid = new Map<number, (typeof res.lines)[number] & { avgAfter: number; stockAfter: number }>();
    ready.forEach((l, i) => {
      const p = byId.get(l.productId)!;
      const cur = running.get(p._id) || { q: p.stock.qtyBase, avg: p.stock.avgCostBase };
      const c = res.lines[i];
      const avgAfter = weightedAverageCost({ stockQty: cur.q, stockCost: cur.avg, inQty: c.qtyBase, inCost: c.unitCostBase });
      running.set(p._id, { q: cur.q + c.qtyBase, avg: avgAfter });
      byUid.set(l.uid, { ...c, avgAfter, stockAfter: cur.q + c.qtyBase });
    });
    return { totals: res.totals, byUid };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, transport, other, method, products]);

  const save = async () => {
    if (!ready.length || ready.length !== lines.length) {
      setError(t('supply.needLine'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      const r = await submit('supply', '/supplies', {
        idempotencyKey: key,
        ...(supplier.trim() ? { supplierName: supplier.trim() } : {}),
        lines: lines.map((l) => ({ productId: l.productId, packagingId: l.packagingId, qty: toInt(l.qty)!, unitPrice: toInt(l.unitPrice)! })),
        charges: [
          ...((toInt(transport) || 0) > 0 ? [{ type: 'TRANSPORT' as const, amount: toInt(transport)! }] : []),
          ...((toInt(other) || 0) > 0 ? [{ type: 'AUTRE' as const, amount: toInt(other)! }] : []),
        ],
        allocationMethod: method,
      }, user!.id);
      say(t('voice.supplySaved'), i18n.language);
      if (r.queued) navigation.navigate('Home');
      else navigation.replace('Supplies', { notice: t('supply.saved') });
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setSaving(false);
    }
  };

  const matches = products.filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const hasCharges = (toInt(transport) || 0) + (toInt(other) || 0) > 0;

  return (
    <Screen footer={<Button variant="lime" label={t('supply.save')} onPress={save} loading={saving} disabled={!lines.length} />}>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <Reveal index={0} style={{ gap: space.sm }}>
        <Title>{t('supply.title')}</Title>
        <Body>{t('supply.sub')}</Body>
      </Reveal>
      {loadError ? (
        <View style={{ gap: space.md }}>
          <Banner text={loadError} />
          <Button variant="secondary" label={t('common.retry')} onPress={load} />
        </View>
      ) : null}

      <VoiceAssist kind="supply" onResult={fromVoice} />

      <Reveal index={1}>
        <Field
          label={`${t('supply.supplier')} (${t('common.optional')})`}
          value={supplier}
          onChangeText={setSupplier}
          placeholder={t('supply.supplierPlaceholder')}
        />
      </Reveal>

      <Reveal index={2} style={{ gap: space.md }}>
        <Label>{t('supply.lines')}</Label>
        {lines.map((l) => {
          const p = byId.get(l.productId);
          if (!p) return null;
          const pk = p.packagings.find((x) => x._id === l.packagingId)!;
          const c = calc?.byUid.get(l.uid);
          const buyable = p.packagings.filter((x) => x.active && x.purchasable);
          return (
            <Card key={l.uid}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[{ fontSize: 17, color: colors.ink, flex: 1 }, font.heavy]} numberOfLines={1}>
                  {p.name}
                </Text>
                <Pressable onPress={() => setLines((x) => x.filter((y) => y.uid !== l.uid))} hitSlop={8}>
                  <Text style={[{ color: colors.dangerInk, fontSize: 13 }, font.bold]}>{t('supply.remove')}</Text>
                </Pressable>
              </View>
              {buyable.length > 1 ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {buyable.map((x) => (
                    <Chip key={x._id} label={x.isBase ? p.baseUnit.label : x.label} selected={x._id === l.packagingId} onPress={() => update(l.uid, { packagingId: x._id })} />
                  ))}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: space.md }}>
                <View style={{ flex: 1 }}>
                  <NumberField label={t('supply.qty')} value={l.qty} onChange={(v) => update(l.uid, { qty: v })} placeholder="1" />
                </View>
                <View style={{ flex: 2 }}>
                  <NumberField
                    label={t('supply.unitPrice', { pk: pk.isBase ? p.baseUnit.label : pk.label })}
                    value={l.unitPrice}
                    onChange={(v) => update(l.uid, { unitPrice: v })}
                    placeholder={t('form.unitPricePlaceholder')}
                  />
                </View>
              </View>
              {c ? (
                <View style={{ backgroundColor: colors.lilac, borderRadius: 14, padding: space.md, gap: 6 }}>
                  <Row label={t('supply.totalGoods')} value={money(c.lineTotal)} />
                  {hasCharges ? <Row label={t('supply.fees')} value={`+ ${money(c.allocatedCharges)}`} /> : null}
                  <Row label={`${t('supply.unitCost')} · ${p.baseUnit.label}`} value={money(c.unitCostBase)} strong />
                  <Row label={t('supply.avg')} value={`${money(p.stock.avgCostBase || null)} → ${money(c.avgAfter)}`} />
                  <Row label={t('supply.stockAfter')} value={`${fmtQty(c.stockAfter)} × ${p.baseUnit.label}`} />
                </View>
              ) : null}
            </Card>
          );
        })}

        {picking ? (
          <Card>
            <Field label={t('supply.searchProduct')} value={search} onChangeText={setSearch} placeholder={t('supply.searchProduct')} autoFocus />
            {products.length === 0 ? <Body>{t('supply.noProducts')}</Body> : null}
            {matches.slice(0, 30).map((p) => (
              <Pressable
                key={p._id}
                onPress={() => addLine(p)}
                accessibilityRole="button"
                style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line, flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                <Text style={[{ fontSize: 15, color: colors.ink, flex: 1 }, font.bold]} numberOfLines={1}>
                  {p.name}
                </Text>
                <Text style={[{ fontSize: 13, color: colors.muted2 }, font.semibold]}>{`${fmtQty(p.stock.qtyBase)} × ${p.baseUnit.label}`}</Text>
              </Pressable>
            ))}
            <Button variant="ghost" label={t('common.cancel')} onPress={() => setPicking(false)} />
          </Card>
        ) : (
          <Button variant="secondary" label={t('supply.addLine')} onPress={() => setPicking(true)} />
        )}
      </Reveal>

      <Reveal index={3} style={{ gap: space.md }}>
        <Label hint={t('supply.chargesHint')}>{t('supply.charges')}</Label>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <View style={{ flex: 1 }}>
            <NumberField label={t('catalog.CHARGE.TRANSPORT')} value={transport} onChange={setTransport} placeholder="0" />
          </View>
          <View style={{ flex: 1 }}>
            <NumberField label={t('catalog.CHARGE.AUTRE')} value={other} onChange={setOther} placeholder="0" />
          </View>
        </View>
        {hasCharges && lines.length > 1 ? (
          <View style={{ gap: space.sm }}>
            <Label hint={t(`supply.hint_${method}`)}>{t('supply.allocation')}</Label>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {METHODS.map((m) => (
                <Chip key={m} label={t(`supply.${m}`)} selected={method === m} onPress={() => setMethod(m)} />
              ))}
            </View>
          </View>
        ) : null}
      </Reveal>

      {calc ? (
        <Reveal index={4}>
          <Card dark style={{ borderRadius: radius.sheet, padding: space.xl }}>
            <Row dark label={t('supply.totalGoods')} value={money(calc.totals.goods)} />
            <Row dark label={t('supply.totalCharges')} value={`+ ${money(calc.totals.charges)}`} />
            <View style={{ height: 1, backgroundColor: colors.inkLine }} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[{ color: '#fff', fontSize: 15 }, font.bold]}>{t('supply.total')}</Text>
              <Text style={[{ color: colors.lime, fontSize: 26 }, font.heavy]}>{money(calc.totals.grand)}</Text>
            </View>
          </Card>
        </Reveal>
      ) : null}
      {error ? <Banner text={error} /> : null}
    </Screen>
  );
}
