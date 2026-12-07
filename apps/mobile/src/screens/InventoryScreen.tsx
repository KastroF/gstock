import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Chip, Field, Reveal, Screen, Title } from '../components/ui';
import { Card, NumberField, Row } from '../components/form';
import { GAP_REASONS, inventoriesApi, type GapReason, type Inventory } from '../api/inventories';
import { productsApi, type Product } from '../api/products';
import { ApiError } from '../api/client';
import { errorText } from './errors';
import { money, qty, toInt } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';
import { VoiceAssist, missingOf, type Filled } from '../voice/VoiceAssist';
import type { InventoryVoice } from '../voice/types';

type Props = NativeStackScreenProps<RootParams, 'Inventory'>;
type Step = 'start' | 'count' | 'gaps' | 'done';
type Counts = Record<string, Record<string, string>>; // produit → conditionnement → saisie

/**
 * Inventaire en 3 temps : compter (par carton et par unité), expliquer
 * chaque manque (jamais supposé être des ventes), valider.
 */
export default function InventoryScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const [step, setStep] = useState<Step>('start');
  const [history, setHistory] = useState<Inventory[] | null>(null);
  const [inv, setInv] = useState<Inventory | null>(null);
  const [products, setProducts] = useState<Map<string, Product>>(new Map());
  const [counts, setCounts] = useState<Counts>({});
  const [search, setSearch] = useState('');
  const [breakdown, setBreakdown] = useState<Record<string, Partial<Record<GapReason, string>>>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    inventoriesApi
      .list()
      .then((r) => setHistory(r.items))
      .catch((e) => setError(errorText(t, e)));
  }, [t]);

  const loadProducts = async () => {
    const { items } = await productsApi.list();
    const m = new Map(items.map((p) => [p._id, p]));
    setProducts(m);
    return m;
  };

  const packs = (p: Product) => p.packagings.filter((x) => x.active).sort((a, b) => b.qtyInBase - a.qtyInBase);

  /** Total compté en unités de base, ou null si rien n'est saisi. */
  const countedOf = (productId: string): number | null => {
    const p = products.get(productId);
    const c = counts[productId];
    if (!p || !c || Object.values(c).every((v) => v === '')) return null;
    return packs(p).reduce((a, pk) => a + (toInt(c[pk._id] || '') || 0) * pk.qtyInBase, 0);
  };

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      const [{ inventory }, m] = await Promise.all([inventoriesApi.open(), loadProducts()]);
      setInv(inventory);
      // Reprise d'un brouillon : le compté revient dans le champ « unité ».
      const c: Counts = {};
      for (const l of inventory.lines) {
        const base = m.get(l.productId)?.packagings.find((x) => x.isBase);
        if (l.countedBase != null && base) c[l.productId] = { [base._id]: String(l.countedBase) };
      }
      setCounts(c);
      setStep('count');
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const countedIds = useMemo(() => (inv ? inv.lines.map((l) => l.productId).filter((id) => countedOf(id) != null) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [inv, counts, products]);

  // Note vocale : « Régab, il en reste deux casiers et cinq bouteilles » → cases remplies.
  const fromVoice = (f: InventoryVoice): Filled => {
    const next: Counts = {};
    const parts: string[] = [];
    const missing = missingOf(f.items);
    for (const it of f.items) {
      const p = it.productId ? products.get(it.productId) : undefined;
      if (!p || it.qty == null || !inv?.lines.some((l) => l.productId === p._id)) {
        if (p) missing.push(p.name);
        continue;
      }
      const pk = packs(p).find((x) => x._id === it.packagingId) || packs(p).find((x) => x.isBase) || packs(p)[0];
      next[p._id] = { ...next[p._id], [pk._id]: String(it.qty) };
      parts.push(`${p.name} : ${t('voice.counted', { qty: `${it.qty} ${pk.isBase ? p.baseUnit.label : pk.label}` })}`);
    }
    setCounts((x) => ({ ...x, ...next }));
    return { summary: parts.join(', '), missing };
  };

  const saveCounts = async () => {
    if (!inv) return false;
    const payload = inv.lines.map((l) => ({ productId: l.productId, countedBase: countedOf(l.productId) }));
    await inventoriesApi.counts(inv._id, payload);
    return true;
  };

  const toGaps = async () => {
    if (!countedIds.length) {
      setError(t('inventory.nothing'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      await saveCounts();
      await loadProducts(); // stock réel du moment : base des écarts
      setStep('gaps');
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const diffOf = (id: string) => (countedOf(id) ?? 0) - (products.get(id)?.stock.qtyBase ?? 0);
  const explainedOf = (id: string) => GAP_REASONS.reduce((a, r) => a + (toInt(breakdown[id]?.[r] || '') || 0), 0);
  const allExplained = countedIds.every((id) => diffOf(id) >= 0 || explainedOf(id) === -diffOf(id));

  const setAll = (id: string, r: GapReason) => setBreakdown((b) => ({ ...b, [id]: { [r]: String(-diffOf(id)) } }));

  const validate = async () => {
    if (!inv) return;
    setBusy(true);
    setError('');
    try {
      const lines = countedIds.map((id) => ({
        productId: id,
        theoreticalBase: products.get(id)!.stock.qtyBase,
        ...(diffOf(id) < 0 ? { breakdown: Object.fromEntries(GAP_REASONS.map((r) => [r, toInt(breakdown[id]?.[r] || '') || 0])) } : {}),
        ...(notes[id] ? { note: notes[id] } : {}),
      }));
      const { inventory } = await inventoriesApi.validate(inv._id, lines);
      setInv(inventory);
      setStep('done');
    } catch (e) {
      if (e instanceof ApiError && e.code === 'INVENTORY_STALE') {
        await loadProducts();
        setNotice(t('inventory.stale'));
      } else {
        setError(errorText(t, e));
      }
    } finally {
      setBusy(false);
    }
  };

  const abandon = async () => {
    if (!inv) return;
    await inventoriesApi.cancel(inv._id).catch(() => {});
    navigation.goBack();
  };

  const back = () => (step === 'gaps' ? setStep('count') : navigation.goBack());

  const footer =
    step === 'start' ? (
      <Button variant="lime" label={history?.some((h) => h.status === 'DRAFT') ? t('inventory.resume') : t('inventory.start')} onPress={start} loading={busy} />
    ) : step === 'count' ? (
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Button
          variant="secondary"
          label={t('common.save')}
          onPress={async () => {
            try {
              await saveCounts();
              setNotice(t('inventory.saved'));
            } catch (e) {
              setError(errorText(t, e));
            }
          }}
          style={{ flex: 1 }}
        />
        <Button variant="lime" label={t('inventory.toGaps')} onPress={toGaps} loading={busy} style={{ flex: 1.4 }} />
      </View>
    ) : step === 'gaps' ? (
      <Button variant="lime" label={t('inventory.validate')} onPress={validate} loading={busy} disabled={!allExplained} />
    ) : (
      <Button variant="lime" label={t('common.back')} onPress={() => navigation.goBack()} />
    );

  const lines = (inv?.lines || []).filter((l) => l.productName.toLowerCase().includes(search.trim().toLowerCase()));

  return (
    <Screen footer={footer}>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={back} />
      </View>
      {notice ? <Banner tone="warn" text={notice} /> : null}
      {error ? <Banner text={error} /> : null}

      {step === 'start' ? (
        <>
          <Reveal index={0} style={{ gap: space.sm }}>
            <Title>{t('inventory.title')}</Title>
            <Body>{t('inventory.sub')}</Body>
          </Reveal>
          <Reveal index={1} style={{ gap: space.sm }}>
            <Text style={[{ fontSize: 16, color: colors.ink }, font.heavy]}>{t('inventory.history')}</Text>
            {history === null && !error ? <ActivityIndicator color={colors.violet} /> : null}
            {history && history.length === 0 ? <Body>{t('inventory.none')}</Body> : null}
            {history?.map((h) => (
              <Card key={h._id}>
                <Row strong label={h.number} value={t(`inventory.status_${h.status}`)} />
                <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>{new Date(h.validatedAt || h.createdAt).toLocaleString(i18n.language)}</Text>
                {h.totals ? (
                  <>
                    <Row label={t('inventory.countedProducts')} value={qty(h.totals.countedProducts)} />
                    <Row label={t('inventory.estimated')} value={money(h.totals.estimatedSalesValue)} />
                    <Row label={t('inventory.losses')} value={money(h.totals.lossesValue)} />
                  </>
                ) : null}
              </Card>
            ))}
          </Reveal>
        </>
      ) : null}

      {step === 'count' && inv ? (
        <>
          <Reveal index={0} style={{ gap: space.sm }}>
            <Title>{`${t('inventory.countTitle')} · ${inv.number}`}</Title>
            <Body>{t('inventory.countHint')}</Body>
            <Text style={[{ fontSize: 13, color: colors.violet }, font.bold]}>{t('inventory.progress', { n: countedIds.length, total: inv.lines.length })}</Text>
          </Reveal>
          <VoiceAssist kind="inventory" onResult={fromVoice} />
          <Field label={t('inventory.search')} value={search} onChangeText={setSearch} placeholder={t('inventory.search')} />
          {lines.map((l) => {
            const p = products.get(l.productId);
            if (!p) return null;
            const c = countedOf(l.productId);
            return (
              <Card key={l.productId} style={c != null ? { borderWidth: 1.5, borderColor: colors.violet } : undefined}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                  <Text numberOfLines={1} style={[{ fontSize: 16, color: colors.ink, flex: 1 }, font.heavy]}>
                    {p.name}
                  </Text>
                  <Text style={[{ fontSize: 13, color: c != null ? colors.violet : colors.muted2 }, font.bold]}>
                    {c != null ? t('inventory.counted', { qty: `${qty(c)} × ${p.baseUnit.label}` }) : t('inventory.notCounted')}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  {packs(p).map((pk) => (
                    <View key={pk._id} style={{ flex: 1 }}>
                      <NumberField
                        label={pk.isBase ? p.baseUnit.label : pk.label}
                        value={counts[l.productId]?.[pk._id] || ''}
                        onChange={(v) => setCounts((x) => ({ ...x, [l.productId]: { ...x[l.productId], [pk._id]: v } }))}
                        placeholder="0"
                      />
                    </View>
                  ))}
                </View>
              </Card>
            );
          })}
          <Button variant="ghost" label={t('inventory.cancel')} onPress={abandon} />
        </>
      ) : null}

      {step === 'gaps' ? (
        <>
          <Reveal index={0} style={{ gap: space.sm }}>
            <Title>{t('inventory.gapsTitle')}</Title>
            <Body>{t('inventory.gapsSub')}</Body>
          </Reveal>
          {countedIds.map((id, i) => {
            const p = products.get(id)!;
            const d = diffOf(id);
            const left = -d - explainedOf(id);
            const unit = p.baseUnit.label;
            return (
              <Reveal key={id} index={Math.min(i, 8) + 1}>
                <Card>
                  <Text style={[{ fontSize: 16, color: colors.ink }, font.heavy]}>{p.name}</Text>
                  <Row label={t('inventory.expectedLabel')} value={`${qty(p.stock.qtyBase)} × ${unit}`} />
                  <Row label={t('inventory.countedLabel')} value={`${qty(countedOf(id)!)} × ${unit}`} strong />
                  {d === 0 ? <Text style={[{ fontSize: 13, color: colors.successInk }, font.bold]}>{t('inventory.equal')}</Text> : null}
                  {d > 0 ? (
                    <>
                      <Text style={[{ fontSize: 13, color: colors.successInk }, font.bold]}>{t('inventory.surplus', { qty: `${qty(d)} × ${unit}` })}</Text>
                      <Field label={t('inventory.note')} value={notes[id] || ''} onChangeText={(v) => setNotes((x) => ({ ...x, [id]: v }))} placeholder={t('inventory.notePlaceholder')} />
                    </>
                  ) : null}
                  {d < 0 ? (
                    <>
                      <Text style={[{ fontSize: 14, color: colors.dangerInk }, font.heavy]}>{t('inventory.missing', { qty: `${qty(-d)} × ${unit}` })}</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                        <Chip label={t('inventory.allSales')} onPress={() => setAll(id, 'ESTIMATED_SALE')} />
                        <Chip label={t('inventory.allLoss')} onPress={() => setAll(id, 'LOSS')} />
                      </View>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                        {GAP_REASONS.map((r) => (
                          <View key={r} style={{ width: '47%', flexGrow: 1 }}>
                            <NumberField
                              label={t(`inventory.${r}`)}
                              value={breakdown[id]?.[r] || ''}
                              onChange={(v) => setBreakdown((b) => ({ ...b, [id]: { ...b[id], [r]: v } }))}
                              placeholder="0"
                            />
                          </View>
                        ))}
                      </View>
                      <View style={{ borderRadius: 12, padding: space.md, backgroundColor: left === 0 ? colors.successBg : left < 0 ? colors.dangerBg : colors.warnBg }}>
                        <Text style={[{ fontSize: 13, color: left === 0 ? colors.successInk : left < 0 ? colors.dangerInk : colors.warnInk }, font.bold]}>
                          {left === 0 ? t('inventory.explained') : t('inventory.remaining', { qty: `${qty(left)} × ${unit}` })}
                        </Text>
                      </View>
                      <Field label={t('inventory.note')} value={notes[id] || ''} onChangeText={(v) => setNotes((x) => ({ ...x, [id]: v }))} placeholder={t('inventory.notePlaceholder')} />
                    </>
                  ) : null}
                </Card>
              </Reveal>
            );
          })}
        </>
      ) : null}

      {step === 'done' && inv?.totals ? (
        <>
          <Reveal index={0}>
            <Title>{t('inventory.validated')}</Title>
          </Reveal>
          <Reveal index={1}>
            <Card dark style={{ borderRadius: radius.sheet, padding: space.xl }}>
              <Row dark label={t('inventory.countedProducts')} value={qty(inv.totals.countedProducts)} />
              <Row dark strong label={t('inventory.estimated')} value={money(inv.totals.estimatedSalesValue)} />
              <Row dark label={t('inventory.losses')} value={money(inv.totals.lossesValue)} />
              <Row dark label={t('inventory.surplusValue')} value={money(inv.totals.surplusValue)} />
            </Card>
          </Reveal>
        </>
      ) : null}
    </Screen>
  );
}
