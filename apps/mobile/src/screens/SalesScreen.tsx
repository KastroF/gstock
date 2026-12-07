import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Reveal, Screen, Title } from '../components/ui';
import { Row } from '../components/form';
import { salesApi, today, type Sale, type Summary } from '../api/sales';
import { errorText } from './errors';
import { money } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Sales'>;

/** Ventes du jour : chiffres clés et liste. */
export default function SalesScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const [sum, setSum] = useState<Summary | null>(null);
  const [items, setItems] = useState<Sale[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { from, to } = today();
    try {
      const [s, l] = await Promise.all([salesApi.summary(from, to), salesApi.list(from, to)]);
      setSum(s);
      setItems(l.items);
      setError('');
    } catch (e) {
      setError(errorText(t, e));
    }
  }, [t]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <Screen
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
          tintColor={colors.violet}
        />
      }
      footer={<Button variant="lime" label={t('sale.newSale')} onPress={() => navigation.navigate('Sale')} />}>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <Reveal index={0}>
        <Title>{t('sales.title')}</Title>
      </Reveal>
      {error ? <Banner text={error} /> : null}
      {!sum && !error ? <ActivityIndicator color={colors.violet} /> : null}
      {sum ? (
        <Reveal index={1} style={{ borderRadius: radius.sheet, backgroundColor: colors.ink, padding: space.xl, gap: space.md }}>
          <Text style={[{ color: colors.onInkMuted, fontSize: 13 }, font.semibold]}>{t('sales.revenue')}</Text>
          <Text style={[{ color: '#fff', fontSize: 34, letterSpacing: -0.6 }, font.heavy]}>{money(sum.revenue)}</Text>
          <Row dark label={t('sales.cost')} value={money(sum.cogs)} />
          <Row dark strong label={t('sales.margin')} value={money(sum.grossMargin)} />
          <Row dark label={t('sales.count')} value={String(sum.count)} />
          {Object.entries(sum.byPayment).map(([m, v]) => (
            <Row dark key={m} label={t(`sale.${m}`)} value={money(v!.amount)} />
          ))}
        </Reveal>
      ) : null}
      {items && items.length === 0 ? <Body>{t('sales.empty')}</Body> : null}
      <View style={{ gap: space.sm }}>
        {items?.map((s, i) => {
          const off = s.status === 'CANCELLED';
          return (
            <Reveal key={s._id} index={Math.min(i, 8) + 2}>
              <Pressable
                onPress={() => navigation.navigate('SaleDetail', { id: s._id })}
                accessibilityRole="button"
                style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: 4, opacity: off ? 0.6 : 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                  <Text style={[{ fontSize: 14, color: colors.ink }, font.bold]}>
                    {`${new Date(s.date).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' })} · ${s.number}`}
                  </Text>
                  <Text style={[{ fontSize: 16, color: colors.ink, textDecorationLine: off ? 'line-through' : 'none' }, font.heavy]}>{money(s.total)}</Text>
                </View>
                <Text numberOfLines={1} style={[{ fontSize: 13, color: colors.muted2 }, font.medium]}>
                  {[s.lines.map((l) => `${l.qty} × ${l.productName}`).join(', '), t(`sale.${s.payment.method}`), off ? t('sales.cancelled') : s.offline ? t('sales.offline') : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Pressable>
            </Reveal>
          );
        })}
      </View>
    </Screen>
  );
}
