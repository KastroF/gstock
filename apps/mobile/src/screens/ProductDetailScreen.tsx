import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Chip, Eyebrow, Reveal, Screen, Title } from '../components/ui';
import { Card, NumberField, Row } from '../components/form';
import { productsApi, type Movement, type Packaging, type Product } from '../api/products';
import { errorText } from './errors';
import { money, optionLabel, pct, qty, toInt } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'ProductDetail'>;

/** Fiche produit : stock, prix par conditionnement, mouvements. */
export default function ProductDetailScreen({ navigation, route }: Props) {
  const { t } = useTranslation();
  const { id, created } = route.params;
  const [p, setP] = useState<Product | null>(null);
  const [moves, setMoves] = useState<Movement[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(created ? t('form.saved') : '');

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([productsApi.get(id), productsApi.movements(id)]);
      setP(a.product);
      setMoves(b.items);
      setError('');
    } catch (e) {
      setError(errorText(t, e));
    }
  }, [id, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onSaved = (np: Product, msg: string) => {
    setP(np);
    setNotice(msg);
    productsApi.movements(id).then((r) => setMoves(r.items)).catch(() => {});
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <BackButton onPress={() => (navigation.canGoBack() ? navigation.goBack() : navigation.navigate('Home'))} />
      </View>
      {error ? <Banner text={error} /> : null}
      {notice ? <Banner tone="success" text={notice} /> : null}
      {!p ? (
        !error ? <ActivityIndicator color={colors.violet} /> : null
      ) : (
        <>
          <Reveal index={0} style={{ gap: space.sm }}>
            <Title>{p.name}</Title>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              <Tag text={optionLabel('PRESENTATION', p.presentationCode)} />
              <Tag text={optionLabel('NATURE', p.natureCode)} />
            </View>
            {p.description ? <Body>{p.description}</Body> : null}
          </Reveal>

          <Reveal index={1}>
            <Card dark style={{ borderRadius: radius.sheet, padding: space.xl, gap: space.lg }}>
              <View style={{ gap: 2 }}>
                <Text style={[{ fontSize: 13, color: colors.onInkMuted }, font.semibold]}>{t('detail.stock')}</Text>
                <Text style={[{ fontSize: 34, color: '#fff', letterSpacing: -0.6 }, font.heavy]}>
                  {p.stock.initialized ? qty(p.stock.qtyBase) : '—'}{' '}
                  <Text style={[{ fontSize: 16, color: colors.onInkMuted }, font.semibold]}>{p.baseUnit.label}</Text>
                </Text>
                <StockSplit p={p} />
              </View>
              <View style={{ gap: space.sm }}>
                <Row dark label={t('detail.value')} value={money(p.stock.valueAtCost)} strong />
                <Row dark label={t('detail.avgCost')} value={p.stock.avgCostBase ? `${money(p.stock.avgCostBase)} / ${p.baseUnit.label}` : '—'} />
              </View>
              {p.stock.lowStock ? <Banner tone="warn" text={t('products.low')} /> : null}
            </Card>
          </Reveal>

          <Reveal index={2}>
            <Button variant="lime" label={t('supply.new')} onPress={() => navigation.navigate('SupplyForm', { productId: p._id })} />
          </Reveal>

          {!p.stock.initialized ? <InitStock p={p} onSaved={(np) => onSaved(np, t('form.saved'))} /> : null}

          <Reveal index={2} style={{ gap: space.md }}>
            <Eyebrow>{t('detail.prices')}</Eyebrow>
            {p.packagings
              .filter((pk) => pk.active && pk.sellable)
              .map((pk) => (
                <PriceCard key={pk._id} p={p} pk={pk} onSaved={(np) => onSaved(np, t('detail.priceSaved'))} />
              ))}
          </Reveal>

          {p.lastPurchase ? (
            <Reveal index={3}>
              <Card>
                <Eyebrow>{t('detail.purchase')}</Eyebrow>
                <Row
                  label={`${qty(p.lastPurchase.qty)} × ${p.packagings.find((x) => x._id === p.lastPurchase!.packagingId)?.label || ''}`}
                  value={money(p.lastPurchase.unitPrice * p.lastPurchase.qty)}
                />
                {p.lastPurchase.charges.map((c) => (
                  <Row key={c.type} label={t(`catalog.CHARGE.${c.type}`)} value={`+ ${money(c.amount)}`} />
                ))}
                <Row label={`${t('form.costTitle')} · ${p.baseUnit.label}`} value={money(p.lastPurchase.unitCostBase)} strong />
                {p.pricing ? (
                  <Row
                    label={t('detail.method')}
                    value={`${t(`form.${p.pricing.method}`)} · ${p.pricing.method === 'FIXED_PROFIT' ? money(p.pricing.value) : pct(p.pricing.value)}`}
                  />
                ) : null}
              </Card>
            </Reveal>
          ) : null}

          <Reveal index={4} style={{ gap: space.md }}>
            <Eyebrow>{t('detail.movements')}</Eyebrow>
            {moves.length === 0 ? <Body>{t('detail.noMovements')}</Body> : null}
            {moves.map((m) => (
              <View key={m._id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: 16, padding: space.md }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[{ fontSize: 14, color: colors.ink }, font.bold]}>{t(`detail.mv_${m.type}`)}</Text>
                  <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>{new Date(m.at).toLocaleString()}</Text>
                </View>
                <Text style={[{ fontSize: 15, color: m.qtyBase >= 0 ? colors.successInk : colors.dangerInk }, font.heavy]}>
                  {`${m.qtyBase >= 0 ? '+' : '−'}${qty(Math.abs(m.qtyBase))}`}
                </Text>
              </View>
            ))}
          </Reveal>
        </>
      )}
    </Screen>
  );
}

function Tag({ text }: { text: string }) {
  return (
    <View style={{ backgroundColor: colors.lilac, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 }}>
      <Text style={[{ fontSize: 12, color: colors.violet }, font.bold]}>{text}</Text>
    </View>
  );
}

/** « 48 boîtes = 2 cartons » : le stock lu dans le plus grand conditionnement. */
function StockSplit({ p }: { p: Product }) {
  const big = [...p.packagings].filter((x) => x.active && !x.isBase).sort((a, b) => b.qtyInBase - a.qtyInBase)[0];
  if (!big || !p.stock.initialized || p.stock.qtyBase < big.qtyInBase) return null;
  const n = Math.floor(p.stock.qtyBase / big.qtyInBase);
  const rest = p.stock.qtyBase % big.qtyInBase;
  return (
    <Text style={[{ fontSize: 13, color: colors.onInkMuted }, font.medium]}>
      {`= ${qty(n)} × ${big.label}${rest ? ` + ${qty(rest)} × ${p.baseUnit.label}` : ''}`}
    </Text>
  );
}

function PriceCard({ p, pk, onSaved }: { p: Product; pk: Packaging; onSaved: (p: Product) => void }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(pk.salePrice != null ? String(pk.salePrice) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const save = async (price: number | null) => {
    if (price == null) return;
    setBusy(true);
    setError('');
    try {
      onSaved((await productsApi.setPrices(p._id, [{ packagingId: pk._id, salePrice: price }])).product);
      setEditing(false);
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[{ fontSize: 17, color: colors.ink }, font.heavy]}>{pk.isBase ? p.baseUnit.label : pk.label}</Text>
          {!pk.isBase ? <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>{t('detail.contains', { qty: qty(pk.qtyInBase), unit: p.baseUnit.label })}</Text> : null}
        </View>
        <Text style={[{ fontSize: 22, color: pk.salePrice != null ? colors.ink : colors.muted2 }, font.heavy]}>
          {pk.salePrice != null ? money(pk.salePrice) : '—'}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', gap: space.lg, flexWrap: 'wrap' }}>
        <Mini label={t('detail.cost')} value={money(pk.costPrice)} />
        {pk.suggested != null ? <Mini label={t('detail.suggested')} value={money(pk.suggested)} /> : null}
        {pk.priceInfo ? (
          <Mini label={t('form.margin')} value={`${money(pk.priceInfo.margin)} · ${pct(pk.priceInfo.markupRate)}`} tone={pk.priceInfo.belowCost ? 'bad' : 'good'} />
        ) : null}
      </View>
      {pk.priceInfo?.belowCost ? <Banner tone="warn" text={t('form.belowCost')} /> : null}
      {pk.priceToReview && !pk.priceInfo?.belowCost ? <Banner tone="warn" text={t('supply.priceToReview')} /> : null}
      {error ? <Banner text={error} /> : null}
      {editing ? (
        <View style={{ gap: space.sm }}>
          <NumberField label={t('form.yourPrice')} value={value} onChange={setValue} placeholder={pk.suggested != null ? String(pk.suggested) : '0'} autoFocus />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button variant="secondary" label={t('common.cancel')} onPress={() => setEditing(false)} style={{ flex: 1 }} />
            <Button label={t('common.save')} onPress={() => save(toInt(value))} loading={busy} disabled={value === ''} style={{ flex: 1 }} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
          {pk.suggested != null && pk.suggested !== pk.salePrice ? (
            <Chip label={`${t('form.accept')} ${money(pk.suggested)}`} onPress={() => save(pk.suggested!)} />
          ) : null}
          <Chip label={t('detail.editPrice')} onPress={() => setEditing(true)} />
        </View>
      )}
    </Card>
  );
}

function Mini({ label, value, tone }: { label: string; value: string; tone?: 'good' | 'bad' }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={[{ fontSize: 11, color: colors.muted2 }, font.semibold]}>{label}</Text>
      <Text style={[{ fontSize: 14, color: tone === 'bad' ? colors.dangerInk : tone === 'good' ? colors.successInk : colors.ink }, font.bold]}>{value}</Text>
    </View>
  );
}

function InitStock({ p, onSaved }: { p: Product; onSaved: (p: Product) => void }) {
  const { t } = useTranslation();
  const pks = p.packagings.filter((x) => x.active);
  const [pkId, setPkId] = useState(pks.find((x) => !x.isBase)?._id || pks[0]._id);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pk = pks.find((x) => x._id === pkId)!;
  const hasCost = !!(p.stock.avgCostBase || p.lastPurchase);

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      onSaved((await productsApi.initStock(p._id, pkId, toInt(value) || 0)).product);
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Reveal index={2}>
      <Card>
        <Eyebrow>{t('detail.initStock')}</Eyebrow>
        {!hasCost ? <Banner tone="warn" text={t('form.needPurchase')} /> : null}
        {pks.length > 1 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {pks.map((x) => (
              <Chip key={x._id} label={x.isBase ? p.baseUnit.label : x.label} selected={pkId === x._id} onPress={() => setPkId(x._id)} />
            ))}
          </View>
        ) : null}
        <NumberField
          label={t('form.initialQty')}
          value={value}
          onChange={setValue}
          placeholder={t('form.initialPlaceholder')}
          hint={toInt(value) != null && pk.qtyInBase > 1 ? t('form.equals', { qty: qty(toInt(value)! * pk.qtyInBase), unit: p.baseUnit.label }) : undefined}
        />
        {error ? <Banner text={error} /> : null}
        <Button label={t('common.save')} onPress={save} loading={busy} disabled={value === '' || (!hasCost && (toInt(value) || 0) > 0)} />
      </Card>
    </Reveal>
  );
}
