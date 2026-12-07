import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Chip, Eyebrow, Reveal, Screen, Title } from '../components/ui';
import { Card, Row } from '../components/form';
import { reportsApi, dayStart, monthStart, type Dashboard } from '../api/reports';
import { errorText } from './errors';
import { money, optionLabel, pct, qty } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Dashboard'>;
type Period = 'today' | 'week' | 'month' | 'last30';

const ranges: Record<Period, () => [Date, Date]> = {
  today: () => [dayStart(), dayStart(1)],
  week: () => [dayStart(-6), dayStart(1)],
  month: () => [monthStart(), dayStart(1)],
  last30: () => [dayStart(-29), dayStart(1)],
};

/** Tableau de bord : tous les chiffres viennent du serveur, l'écran ne fait qu'afficher. */
export default function DashboardScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<Period>('week');
  const [d, setD] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(
    async (p: Period) => {
      setLoading(true);
      try {
        const [from, to] = ranges[p]();
        setD(await reportsApi.dashboard(from, to));
        setError('');
      } catch (e) {
        setError(errorText(t, e));
      } finally {
        setLoading(false);
      }
    },
    [t],
  );
  useFocusEffect(
    useCallback(() => {
      load(period);
    }, [load, period]),
  );

  const c = d?.current;
  const change = d?.changes.result;
  const maxDay = Math.max(1, ...(d?.series || []).map((s) => s.revenue));
  const maxTop = Math.max(1, ...(d?.topProducts || []).map((p) => p.revenue));
  const maxCat = Math.max(1, ...(d?.expensesByCategory || []).map((x) => x.amount));
  const empty = c && !c.revenue && !c.estimatedRevenue && !c.expenses && !c.losses;

  return (
    <Screen>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <Reveal index={0}>
        <Title>{t('dashboard.title')}</Title>
      </Reveal>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {(['today', 'week', 'month', 'last30'] as Period[]).map((p) => (
          <Chip key={p} label={t(`dashboard.${p}`)} selected={period === p} onPress={() => setPeriod(p)} />
        ))}
      </View>
      {error ? <Banner text={error} /> : null}
      {!d && loading ? <ActivityIndicator color={colors.violet} /> : null}

      {d && c ? (
        <>
          {/* Résultat */}
          <Reveal index={1} style={{ borderRadius: radius.sheet, backgroundColor: colors.ink, padding: space.xl, gap: space.sm, opacity: loading ? 0.6 : 1 }}>
            <Text style={[{ fontSize: 13, color: colors.onInkMuted }, font.semibold]}>{t('dashboard.result')}</Text>
            <Text style={[{ fontSize: 36, color: c.result >= 0 ? colors.lime : '#FF8A8F', letterSpacing: -0.8 }, font.heavy]}>
              {`${c.result < 0 ? '−' : ''}${money(Math.abs(c.result))}`}
            </Text>
            <Text style={[{ fontSize: 12, color: colors.onInkMuted }, font.medium]}>{t('dashboard.resultHint')}</Text>
            <Text style={[{ fontSize: 13, color: '#E4DEF7' }, font.bold]}>
              {change == null ? t('dashboard.noPrev') : t('dashboard.vsPrev', { pct: `${change > 0 ? '+' : ''}${pct(change)}` })}
            </Text>
            <View style={{ height: 1, backgroundColor: colors.inkLine, marginVertical: space.sm }} />
            <Row dark label={t('dashboard.revenue')} value={money(c.revenue)} />
            {c.estimatedRevenue ? <Row dark label={t('dashboard.estimated')} value={money(c.estimatedRevenue)} /> : null}
            <Row dark label={`− ${t('dashboard.cogs')}`} value={money(c.cogs)} />
            <Row dark strong label={`= ${t('dashboard.grossMargin')}`} value={money(c.grossMargin)} />
            <Row dark label={`− ${t('dashboard.expenses')}`} value={money(c.expenses)} />
            <Row dark label={`− ${t('dashboard.losses')}`} value={money(c.losses)} />
          </Reveal>

          {empty ? <Body>{t('dashboard.empty')}</Body> : null}

          {/* Courbe jour par jour */}
          {d.series.length > 1 ? (
            <Reveal index={2}>
              <Card>
                <Eyebrow>{t('dashboard.chart')}</Eyebrow>
                <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 120, gap: d.series.length > 14 ? 2 : 6 }}>
                  {d.series.map((s) => (
                    <View key={s.day} style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
                      <View
                        accessibilityLabel={`${s.day} ${money(s.revenue)}`}
                        style={{ height: `${Math.max(2, (s.revenue / maxDay) * 100)}%`, borderRadius: 4, backgroundColor: s.revenue ? colors.violet : colors.line }}
                      />
                    </View>
                  ))}
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={[{ fontSize: 11, color: colors.muted2 }, font.medium]}>{d.series[0].day.slice(5)}</Text>
                  <Text style={[{ fontSize: 11, color: colors.muted2 }, font.medium]}>{d.series[d.series.length - 1].day.slice(5)}</Text>
                </View>
              </Card>
            </Reveal>
          ) : null}

          {/* Indicateurs */}
          <Reveal index={3} style={{ flexDirection: 'row', gap: space.sm }}>
            <Tile label={t('dashboard.sales')} value={qty(c.count)} />
            <Tile label={t('dashboard.receivables')} value={money(d.receivables.total)} onPress={() => navigation.navigate('Customers')} alert={d.receivables.total > 0} />
          </Reveal>
          <Reveal index={4} style={{ flexDirection: 'row', gap: space.sm }}>
            <Tile label={t('dashboard.stockValue')} value={money(d.stock.value)} />
            <Tile label={t('dashboard.outOfStock')} value={qty(d.stock.outOfStock)} alert={d.stock.outOfStock > 0} />
          </Reveal>

          {d.topProducts.length ? (
            <Reveal index={5}>
              <Card>
                <Eyebrow>{t('dashboard.top')}</Eyebrow>
                {d.topProducts.map((p) => (
                  <Bar key={p.productId} label={p.name} value={money(p.revenue)} sub={`${t('dashboard.grossMargin')} ${money(p.margin)}`} ratio={p.revenue / maxTop} color={colors.violet} />
                ))}
              </Card>
            </Reveal>
          ) : null}

          {d.expensesByCategory.length ? (
            <Reveal index={6}>
              <Card>
                <Pressable onPress={() => navigation.navigate('Expenses')} accessibilityRole="button">
                  <Eyebrow>{`${t('dashboard.byCategory')} →`}</Eyebrow>
                </Pressable>
                {d.expensesByCategory.map((x) => (
                  <Bar key={x.categoryCode} label={optionLabel('EXPENSE_CATEGORY', x.categoryCode)} value={money(x.amount)} ratio={x.amount / maxCat} color={colors.warnInk} />
                ))}
              </Card>
            </Reveal>
          ) : null}

          {Object.keys(d.byPayment).length ? (
            <Reveal index={7}>
              <Card>
                <Eyebrow>{t('dashboard.byPayment')}</Eyebrow>
                {Object.entries(d.byPayment).map(([m, v]) => (
                  <Row key={m} label={`${t(`sale.${m}`)} · ${qty(v.count)}`} value={money(v.amount)} />
                ))}
              </Card>
            </Reveal>
          ) : null}

          <Reveal index={8}>
            <Card>
              <Eyebrow>{t('dashboard.restock')}</Eyebrow>
              {d.stock.toRestock.length === 0 ? <Body>{t('dashboard.nothingToRestock')}</Body> : null}
              {d.stock.toRestock.map((p) => (
                <Pressable key={p.productId} onPress={() => navigation.navigate('ProductDetail', { id: p.productId })} accessibilityRole="button">
                  <Row label={p.name} value={`${qty(p.qtyBase)} × ${p.baseUnit}`} />
                </Pressable>
              ))}
            </Card>
          </Reveal>
        </>
      ) : null}
    </Screen>
  );
}

function Tile({ label, value, alert, onPress }: { label: string; value: string; alert?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={{ flex: 1, backgroundColor: alert ? colors.warnBg : colors.surface, borderRadius: radius.card, padding: space.lg, gap: 4 }}>
      <Text numberOfLines={2} style={[{ fontSize: 12, color: alert ? colors.warnInk : colors.muted2 }, font.semibold]}>
        {label}
      </Text>
      <Text adjustsFontSizeToFit numberOfLines={1} style={[{ fontSize: 20, color: alert ? colors.warnInk : colors.ink }, font.heavy]}>
        {value}
      </Text>
    </Pressable>
  );
}

function Bar({ label, value, sub, ratio, color }: { label: string; value: string; sub?: string; ratio: number; color: string }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <Text numberOfLines={1} style={[{ fontSize: 14, color: colors.ink, flex: 1 }, font.bold]}>
          {label}
        </Text>
        <Text style={[{ fontSize: 14, color: colors.ink }, font.heavy]}>{value}</Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.lilac, overflow: 'hidden' }}>
        <View style={{ width: `${Math.max(2, ratio * 100)}%`, height: '100%', backgroundColor: color, borderRadius: 4 }} />
      </View>
      {sub ? <Text style={[{ fontSize: 11, color: colors.muted2 }, font.medium]}>{sub}</Text> : null}
    </View>
  );
}
