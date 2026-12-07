import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, Pressable, RefreshControl, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Banner, Body, Button, Chip, Field, Reveal, Screen } from '../components/ui';
import type { Product } from '../api/products';
import { salesApi, today, type Summary } from '../api/sales';
import { listProducts } from '../offline/catalog';
import { flush, useOutbox } from '../offline/outbox';
import { useSession } from '../store/session';
import { SyncBadge } from './SyncBadge';
import { errorText } from './errors';
import { money, qty } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Home'>;

/** Espace commercial : les produits, la valeur du stock et les alertes. */
export default function HomeScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const { user, structure } = useSession();
  const periodic = structure?.settings?.stockMode === 'PERIODIC';
  // Service à table : tables configurées, ou commerce de type bar/restaurant.
  const tableService = (structure?.settings?.tables?.length || 0) > 0 || ['BAR', 'BOITE_DE_NUIT', 'RESTAURANT', 'SNACK'].includes(structure?.businessType || '');
  const [items, setItems] = useState<Product[] | null>(null);
  const [sum, setSum] = useState<Summary | null>(null);
  const [offline, setOffline] = useState(false);
  const { pending, failed } = useOutbox(user?.id);
  const [q, setQ] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const firstName = user?.fullName.split(' ')[0] || '';

  const load = useCallback(async () => {
    try {
      const r = await listProducts();
      setItems(r.items);
      setOffline(r.fromCache);
      setError('');
      if (!r.fromCache) {
        const { from, to } = today();
        salesApi.summary(from, to).then(setSum).catch(() => {});
      }
    } catch (e) {
      setError(errorText(t, e));
    }
  }, [t]);

  // Rechargé à chaque retour sur l'écran (après création ou modification).
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    if (user) await flush(user.id).catch(() => {});
    await load();
    setRefreshing(false);
  };

  // Recherche et filtre en local : instantané, sans attendre le réseau.
  const shown = useMemo(() => {
    const key = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return (items || []).filter((p) => (!lowOnly || p.stock.lowStock) && (!q.trim() || key(p.name).includes(key(q.trim()))));
  }, [items, q, lowOnly]);

  const kpis = useMemo(() => {
    const list = items || [];
    return {
      count: list.length,
      value: list.reduce((a, p) => a + p.stock.valueAtCost, 0),
      low: list.filter((p) => p.stock.lowStock).length,
    };
  }, [items]);

  return (
    <Screen
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.violet} />}
      footer={
        items && items.length > 0 ? (
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {tableService ? (
              <Button variant="secondary" label={t('home.sell')} onPress={() => navigation.navigate('Sale')} style={{ flex: 1 }} />
            ) : (
              <Button variant="secondary" label={t('home.buy')} onPress={() => navigation.navigate('SupplyForm', {})} style={{ flex: 1 }} />
            )}
            {tableService ? (
              <Button variant="lime" label={t('home.tables')} onPress={() => navigation.navigate('Tables')} style={{ flex: 1.3 }} />
            ) : periodic ? (
              <Button variant="lime" label={t('home.inventory')} onPress={() => navigation.navigate('Inventory')} style={{ flex: 1.3 }} />
            ) : (
              <Button variant="lime" label={t('home.sell')} onPress={() => navigation.navigate('Sale')} style={{ flex: 1.3 }} />
            )}
          </View>
        ) : (
          <Button variant="lime" label={t('products.add')} onPress={() => navigation.navigate('ProductForm')} />
        )
      }>
      <Reveal index={0} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[{ fontSize: 13, color: colors.muted2 }, font.semibold]}>{structure?.name}</Text>
          <Text style={[{ fontSize: 26, color: colors.ink, letterSpacing: -0.4 }, font.heavy]}>{t('home.hello', { name: firstName })}</Text>
          <View style={{ flexDirection: 'row', marginTop: 6 }}>
            <SyncBadge />
          </View>
        </View>
        <Pressable onPress={() => navigation.navigate('Settings')} hitSlop={8} style={{ paddingVertical: 8 }} accessibilityRole="button">
          <Text style={[{ fontSize: 13, color: colors.violet }, font.bold]}>{t('home.settings')}</Text>
        </Pressable>
      </Reveal>

      {pending.length ? (
        <Pressable onPress={() => navigation.navigate('Outbox')} accessibilityRole="button">
          <Banner tone="warn" text={t('outbox.pending', { n: pending.length })} />
        </Pressable>
      ) : null}
      {failed.length ? (
        <Pressable onPress={() => navigation.navigate('Outbox')} accessibilityRole="button">
          <Banner text={t('outbox.failed', { n: failed.length })} />
        </Pressable>
      ) : null}
      {sum?.openGaps ? (
        <Pressable onPress={() => navigation.navigate('Gaps')} accessibilityRole="button">
          <Banner tone="warn" text={t('gaps.banner', { n: sum.openGaps })} />
        </Pressable>
      ) : null}

      <Reveal index={1} style={{ borderRadius: radius.sheet, backgroundColor: colors.ink, padding: space.xl, gap: space.lg }}>
        <Pressable onPress={() => navigation.navigate('Sales')} disabled={offline} style={{ gap: 2 }} accessibilityRole="button">
          <Text style={[{ fontSize: 13, color: colors.onInkMuted }, font.semibold]}>{`${t('sales.today')} · ${t('sales.revenue')}`}</Text>
          <Text style={[{ fontSize: 34, color: '#fff', letterSpacing: -0.6 }, font.heavy]}>{sum ? money(sum.revenue) : '—'}</Text>
          {sum ? (
            <Text style={[{ fontSize: 13, color: colors.lime }, font.bold]}>
              {[`${t('sales.margin')} ${money(sum.grossMargin)}`, `${t('sales.count')} ${qty(sum.count)}`, sum.estimatedRevenue ? t('home.estimated', { amount: money(sum.estimatedRevenue) }) : null]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          ) : null}
        </Pressable>
        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Kpi label={t('products.kpiValue')} value={money(kpis.value)} />
          <Kpi label={t('products.kpiLow')} value={qty(kpis.low)} alert={kpis.low > 0} onPress={() => setLowOnly(true)} />
        </View>
        <Pressable
          onPress={() => navigation.navigate('Customers')}
          disabled={offline}
          accessibilityRole="button"
          style={{ borderRadius: 16, backgroundColor: colors.inkSoft, padding: space.md, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={[{ fontSize: 13, color: colors.onInkMuted }, font.semibold]}>{`${t('home.receivables')} →`}</Text>
          <Text style={[{ fontSize: 18, color: sum?.receivables ? colors.lime : '#fff' }, font.heavy]}>{sum ? money(sum.receivables) : '—'}</Text>
        </Pressable>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Pressable onPress={() => navigation.navigate('Sales')} accessibilityRole="button" hitSlop={6} disabled={offline}>
            <Text style={[{ fontSize: 14, color: colors.lime }, font.bold]}>{t('sales.seeAll')}</Text>
          </Pressable>
          <Pressable onPress={() => navigation.navigate('Inventory')} accessibilityRole="button" hitSlop={6} disabled={offline}>
            <Text style={[{ fontSize: 14, color: '#E4DEF7' }, font.bold]}>{`${t('home.inventory')} →`}</Text>
          </Pressable>
          <Pressable onPress={() => navigation.navigate('Supplies')} accessibilityRole="button" hitSlop={6} disabled={offline}>
            <Text style={[{ fontSize: 14, color: '#E4DEF7' }, font.bold]}>{t('home.supplies')}</Text>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: space.xl }}>
          <Pressable onPress={() => navigation.navigate('Dashboard')} accessibilityRole="button" hitSlop={6} disabled={offline}>
            <Text style={[{ fontSize: 14, color: colors.lime }, font.bold]}>{`${t('home.dashboard')} →`}</Text>
          </Pressable>
          <Pressable onPress={() => navigation.navigate('Expenses')} accessibilityRole="button" hitSlop={6}>
            <Text style={[{ fontSize: 14, color: '#E4DEF7' }, font.bold]}>{`${t('home.expenses')} →`}</Text>
          </Pressable>
        </View>
      </Reveal>
      {offline ? <Banner tone="warn" text={t('sale.offlineCatalog')} /> : null}

      {error ? <Banner text={error} /> : null}

      {items === null && !error ? (
        <ActivityIndicator color={colors.violet} style={{ marginTop: space.xxl }} />
      ) : items && items.length === 0 ? (
        <Reveal index={2} style={{ borderRadius: radius.sheet, backgroundColor: colors.surface, padding: space.xl, gap: space.md, alignItems: 'flex-start' }}>
          <EmptyIllustration />
          <Text style={[{ fontSize: 20, color: colors.ink }, font.heavy]}>{t('products.emptyTitle')}</Text>
          <Body>{t('products.emptyBody')}</Body>
        </Reveal>
      ) : items ? (
        <>
          <Reveal index={2} style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={[{ fontSize: 18, color: colors.ink }, font.heavy]}>{t('products.title')}</Text>
              <Pressable onPress={() => navigation.navigate('ProductForm')} accessibilityRole="button" hitSlop={8}>
                <Text style={[{ fontSize: 14, color: colors.violet }, font.bold]}>{t('home.addProduct')}</Text>
              </Pressable>
            </View>
            <Field label={t('products.search')} value={q} onChangeText={setQ} placeholder={t('products.search')} returnKeyType="search" />
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Chip label={t('products.filterAll')} selected={!lowOnly} onPress={() => setLowOnly(false)} />
              <Chip label={`${t('products.filterLow')} · ${kpis.low}`} selected={lowOnly} onPress={() => setLowOnly(true)} />
            </View>
          </Reveal>
          <View style={{ gap: space.sm }}>
            {shown.length === 0 ? <Body>{t('products.noResult')}</Body> : null}
            {shown.map((p, i) => (
              <ProductRow key={p._id} p={p} index={i} onPress={() => navigation.navigate('ProductDetail', { id: p._id })} />
            ))}
          </View>
        </>
      ) : null}
    </Screen>
  );
}

function Kpi({ label, value, alert, onPress }: { label: string; value: string; alert?: boolean; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ flex: 1, borderRadius: 16, backgroundColor: colors.inkSoft, padding: space.md, gap: 2 }}>
      <Text style={[{ fontSize: 12, color: colors.onInkMuted }, font.semibold]}>{label}</Text>
      <Text style={[{ fontSize: 22, color: alert ? colors.lime : '#fff' }, font.heavy]}>{value}</Text>
    </Pressable>
  );
}

function ProductRow({ p, index, onPress }: { p: Product; index: number; onPress: () => void }) {
  const { t } = useTranslation();
  const base = p.packagings.find((x) => x.isBase)!;
  const scale = React.useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, speed: 40, bounciness: 0, useNativeDriver: true }).start();
  const status = !p.stock.initialized
    ? { text: t('products.noStock'), bg: colors.lilac, fg: colors.violet }
    : p.stock.qtyBase === 0
      ? { text: t('products.out'), bg: colors.dangerBg, fg: colors.dangerInk }
      : p.stock.lowStock
        ? { text: t('products.low'), bg: colors.warnBg, fg: colors.warnInk }
        : null;
  return (
    <Reveal index={Math.min(index, 8) + 3}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          onPress={onPress}
          onPressIn={() => to(0.98)}
          onPressOut={() => to(1)}
          accessibilityRole="button"
          style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <View style={{ width: 46, height: 46, borderRadius: 14, backgroundColor: colors.lilac, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={[{ fontSize: 18, color: colors.violet }, font.heavy]}>{p.name.trim().charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text numberOfLines={1} style={[{ fontSize: 16, color: colors.ink }, font.bold]}>
              {p.name}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
              {p.stock.initialized ? (
                <Text style={[{ fontSize: 13, color: colors.muted2 }, font.semibold]}>{`${qty(p.stock.qtyBase)} × ${p.baseUnit.label}`}</Text>
              ) : null}
              {status ? (
                <View style={{ backgroundColor: status.bg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
                  <Text style={[{ fontSize: 11, color: status.fg }, font.bold]}>{status.text}</Text>
                </View>
              ) : null}
            </View>
          </View>
          <Text style={[{ fontSize: 15, color: base.salePrice != null ? colors.ink : colors.muted2 }, base.salePrice != null ? font.heavy : font.medium]}>
            {base.salePrice != null ? money(base.salePrice) : t('products.noPrice')}
          </Text>
        </Pressable>
      </Animated.View>
    </Reveal>
  );
}

/** Petites piles de cartons, dessinées sans image. */
function EmptyIllustration() {
  const v = React.useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(v, { toValue: 1, speed: 6, bounciness: 8, useNativeDriver: true, delay: 200 } as any).start();
  }, [v]);
  const box = (w: number, c: string, i: number) => (
    <Animated.View
      key={i}
      style={{
        width: w,
        height: 22,
        borderRadius: 7,
        backgroundColor: c,
        opacity: v,
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-20 * (3 - i), 0] }) }],
      }}
    />
  );
  return <View style={{ gap: 5, marginBottom: space.sm }}>{[box(44, colors.lime, 0), box(60, colors.violet, 1), box(76, colors.ink, 2)]}</View>;
}
