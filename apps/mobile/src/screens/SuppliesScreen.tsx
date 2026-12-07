import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Reveal, Screen, Title } from '../components/ui';
import { suppliesApi, type Supply } from '../api/supplies';
import { errorText } from './errors';
import { money } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Supplies'>;

/** Historique des achats, du plus récent au plus ancien. */
export default function SuppliesScreen({ navigation, route }: Props) {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<Supply[] | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const notice = route.params?.notice;

  const load = useCallback(async () => {
    try {
      setItems((await suppliesApi.list()).items);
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
      footer={<Button variant="lime" label={t('supply.new')} onPress={() => navigation.navigate('SupplyForm', {})} />}>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.navigate('Home')} />
      </View>
      <Reveal index={0}>
        <Title>{t('supply.history')}</Title>
      </Reveal>
      {notice ? <Banner tone="success" text={notice} /> : null}
      {error ? <Banner text={error} /> : null}
      {items === null && !error ? <ActivityIndicator color={colors.violet} /> : null}
      {items && items.length === 0 ? <Body>{t('supply.historyEmpty')}</Body> : null}
      <View style={{ gap: space.sm }}>
        {items?.map((s, i) => {
          const off = s.status === 'CANCELLED';
          return (
            <Reveal key={s._id} index={Math.min(i, 8) + 1}>
              <Pressable
                onPress={() => navigation.navigate('SupplyDetail', { id: s._id })}
                accessibilityRole="button"
                style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: 6, opacity: off ? 0.6 : 1 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                  <Text style={[{ fontSize: 15, color: colors.ink }, font.heavy]}>{s.number}</Text>
                  <Text style={[{ fontSize: 15, color: colors.ink, textDecorationLine: off ? 'line-through' : 'none' }, font.heavy]}>{money(s.totals.grand)}</Text>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
                  <Text numberOfLines={1} style={[{ fontSize: 13, color: colors.muted2, flex: 1 }, font.medium]}>
                    {[new Date(s.date).toLocaleDateString(i18n.language), s.supplierName, t('supply.products', { n: s.lines.length })].filter(Boolean).join(' · ')}
                  </Text>
                  {off ? (
                    <View style={{ backgroundColor: colors.dangerBg, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
                      <Text style={[{ fontSize: 11, color: colors.dangerInk }, font.bold]}>{t('supply.cancelled')}</Text>
                    </View>
                  ) : null}
                </View>
              </Pressable>
            </Reveal>
          );
        })}
      </View>
    </Screen>
  );
}
