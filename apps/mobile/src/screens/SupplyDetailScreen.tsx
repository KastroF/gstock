import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Eyebrow, Field, Reveal, Screen, Title } from '../components/ui';
import { Card, Row } from '../components/form';
import { suppliesApi, type Supply } from '../api/supplies';
import { errorText } from './errors';
import { money, qty } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'SupplyDetail'>;

/** Détail d'un achat ; annulation par mouvements correctifs avec motif. */
export default function SupplyDetailScreen({ navigation, route }: Props) {
  const { t, i18n } = useTranslation();
  const [s, setS] = useState<Supply | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    suppliesApi
      .get(route.params.id)
      .then((r) => setS(r.supply))
      .catch((e) => setError(errorText(t, e)));
  }, [route.params.id, t]);

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      setS((await suppliesApi.cancel(route.params.id, reason.trim())).supply);
      setCancelling(false);
      setNotice(t('supply.cancelDone'));
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      {notice ? <Banner tone="success" text={notice} /> : null}
      {error ? <Banner text={error} /> : null}
      {!s ? (
        !error ? <ActivityIndicator color={colors.violet} /> : null
      ) : (
        <>
          <Reveal index={0} style={{ gap: space.sm }}>
            <Title>{s.number}</Title>
            <Body>{[new Date(s.date).toLocaleString(i18n.language), s.supplierName].filter(Boolean).join(' · ')}</Body>
            {s.status === 'CANCELLED' ? <Banner text={`${t('supply.cancelled')} — ${s.cancelReason || ''}`} /> : null}
          </Reveal>

          {s.lines.map((l, i) => (
            <Reveal key={l._id} index={i + 1}>
              <Card>
                <Text style={[{ fontSize: 16, color: colors.ink }, font.heavy]}>{l.productName}</Text>
                <Row label={`${qty(l.qty)} × ${l.packagingLabel}`} value={money(l.lineTotal)} />
                {l.allocatedCharges ? <Row label={t('supply.fees')} value={`+ ${money(l.allocatedCharges)}`} /> : null}
                <Row label={t('supply.unitCost')} value={money(l.unitCostBase)} strong />
                {l.avgCostAfter != null ? <Row label={t('supply.avg')} value={`${money(l.avgCostBefore)} → ${money(l.avgCostAfter)}`} /> : null}
              </Card>
            </Reveal>
          ))}

          <Reveal index={s.lines.length + 1}>
            <Card dark style={{ borderRadius: radius.sheet, padding: space.xl }}>
              <Row dark label={t('supply.totalGoods')} value={money(s.totals.goods)} />
              {s.charges.map((c) => (
                <Row dark key={c.type} label={t(`catalog.CHARGE.${c.type}`)} value={`+ ${money(c.amount)}`} />
              ))}
              {s.charges.length && s.lines.length > 1 ? <Row dark label={t('supply.allocation')} value={t(`supply.${s.allocationMethod}`)} /> : null}
              <View style={{ height: 1, backgroundColor: colors.inkLine }} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[{ color: '#fff', fontSize: 15 }, font.bold]}>{t('supply.total')}</Text>
                <Text style={[{ color: colors.lime, fontSize: 26 }, font.heavy]}>{money(s.totals.grand)}</Text>
              </View>
            </Card>
          </Reveal>

          {s.status === 'POSTED' ? (
            cancelling ? (
              <Card>
                <Eyebrow>{t('supply.cancel')}</Eyebrow>
                <Body>{t('supply.cancelHint')}</Body>
                <Field label={t('supply.cancelReason')} value={reason} onChangeText={setReason} placeholder={t('supply.cancelReasonPlaceholder')} autoFocus />
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <Button variant="secondary" label={t('common.cancel')} onPress={() => setCancelling(false)} style={{ flex: 1 }} />
                  <Button label={t('supply.cancelConfirm')} onPress={cancel} loading={busy} disabled={reason.trim().length < 3} style={{ flex: 1 }} />
                </View>
              </Card>
            ) : (
              <Button variant="ghost" label={t('supply.cancel')} onPress={() => setCancelling(true)} />
            )
          ) : null}
        </>
      )}
    </Screen>
  );
}
