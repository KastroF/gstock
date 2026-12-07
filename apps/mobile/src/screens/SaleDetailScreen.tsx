import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Eyebrow, Field, Reveal, Screen, Title } from '../components/ui';
import { Card, Row } from '../components/form';
import { salesApi, type Sale } from '../api/sales';
import { errorText } from './errors';
import { money, qty } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'SaleDetail'>;

export default function SaleDetailScreen({ navigation, route }: Props) {
  const { t, i18n } = useTranslation();
  const [s, setS] = useState<Sale | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    salesApi
      .get(route.params.id)
      .then((r) => setS(r.sale))
      .catch((e) => setError(errorText(t, e)));
  }, [route.params.id, t]);

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      setS((await salesApi.cancel(route.params.id, reason.trim())).sale);
      setCancelling(false);
      setNotice(t('sales.cancelDone'));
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
            <Body>{[new Date(s.date).toLocaleString(i18n.language), s.offline ? t('sales.offline') : null].filter(Boolean).join(' · ')}</Body>
            {s.status === 'CANCELLED' ? <Banner text={`${t('sales.cancelled')} — ${s.cancelReason || ''}`} /> : null}
          </Reveal>
          <Reveal index={1}>
            <Card>
              {s.lines.map((l) => (
                <View key={l._id} style={{ gap: 2 }}>
                  <Row strong label={`${qty(l.qty)} × ${l.productName}`} value={money(l.lineTotal)} />
                  <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>
                    {`${money(l.unitPrice)} × ${l.packagingLabel}`}
                    {l.catalogPrice != null && l.catalogPrice !== l.unitPrice ? ` · ${t('sale.priceChanged', { price: money(l.catalogPrice) })}` : ''}
                  </Text>
                  {l.shortageBase ? <Text style={[{ fontSize: 12, color: colors.warnInk }, font.bold]}>{t('sales.shortage', { qty: qty(l.shortageBase) })}</Text> : null}
                </View>
              ))}
            </Card>
          </Reveal>
          <Reveal index={2}>
            <Card dark style={{ borderRadius: radius.sheet, padding: space.xl }}>
              {s.discount ? <Row dark label={t('sale.discount')} value={`− ${money(s.discount)}`} /> : null}
              <Row dark strong label={t('sale.total')} value={money(s.total)} />
              <Row dark label={t('sales.cost')} value={money(s.cogs)} />
              <Row dark strong label={t('sales.margin')} value={money(s.grossMargin)} />
              <Row dark label={t('sales.paidBy')} value={[t(`sale.${s.payment.method}`), s.payment.customerName].filter(Boolean).join(' · ')} />
              {s.payment.change != null ? <Row dark label={t('sale.change')} value={money(s.payment.change)} /> : null}
            </Card>
          </Reveal>
          {s.status === 'COMPLETED' ? (
            cancelling ? (
              <Card>
                <Eyebrow>{t('sales.cancel')}</Eyebrow>
                <Body>{t('sales.cancelHint')}</Body>
                <Field label={t('sales.cancelReason')} value={reason} onChangeText={setReason} placeholder={t('sales.cancelReasonPlaceholder')} autoFocus />
                <View style={{ flexDirection: 'row', gap: space.sm }}>
                  <Button variant="secondary" label={t('common.cancel')} onPress={() => setCancelling(false)} style={{ flex: 1 }} />
                  <Button label={t('sales.cancelConfirm')} onPress={cancel} loading={busy} disabled={reason.trim().length < 3} style={{ flex: 1 }} />
                </View>
              </Card>
            ) : (
              <Button variant="ghost" label={t('sales.cancel')} onPress={() => setCancelling(true)} />
            )
          ) : null}
        </>
      )}
    </Screen>
  );
}
