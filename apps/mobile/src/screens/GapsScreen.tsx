import React, { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Chip, Reveal, Screen, Title } from '../components/ui';
import { Card } from '../components/form';
import { salesApi, type StockGap } from '../api/sales';
import { errorText } from './errors';
import { qty } from '../format';
import { colors, font, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Gaps'>;
const RESOLUTIONS = ['SUPPLY_FORGOTTEN', 'COUNT_ERROR', 'OTHER'];

/** Écarts nés de ventes hors connexion au-delà du stock : le commerçant les explique. */
export default function GapsScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<StockGap[]>([]);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setItems((await salesApi.gaps()).items);
    } catch (e) {
      setError(errorText(t, e));
    }
  }, [t]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const resolve = async (id: string, r: string) => {
    try {
      await salesApi.resolveGap(id, r);
      setItems((x) => x.filter((g) => g._id !== id));
    } catch (e) {
      setError(errorText(t, e));
    }
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <Reveal index={0} style={{ gap: space.sm }}>
        <Title>{t('gaps.title')}</Title>
        <Body>{t('gaps.explain')}</Body>
      </Reveal>
      {error ? <Banner text={error} /> : null}
      {items.length === 0 ? <Body>{t('gaps.empty')}</Body> : <Banner tone="warn" text={t('gaps.supplyHint')} />}
      {items.map((g, i) => (
        <Reveal key={g._id} index={i + 1}>
          <Card>
            <Text style={[{ fontSize: 16, color: colors.ink }, font.heavy]}>{g.productName}</Text>
            <Text style={[{ fontSize: 14, color: colors.warnInk }, font.bold]}>{t('gaps.missing', { qty: `${qty(g.missingBase)} × ${g.baseUnitLabel || ''}` })}</Text>
            <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>{[g.saleNumber, new Date(g.createdAt).toLocaleString(i18n.language)].filter(Boolean).join(' · ')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {RESOLUTIONS.map((r) => (
                <Chip key={r} label={t(`gaps.${r}`)} onPress={() => resolve(g._id, r)} />
              ))}
            </View>
          </Card>
        </Reveal>
      ))}
    </Screen>
  );
}
