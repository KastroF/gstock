import React, { useCallback, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Button, Chip, Eyebrow, Reveal, Screen, Title } from '../components/ui';
import { Card, NumberField } from '../components/form';
import { customersApi, type Customer, type CustomerEntry } from '../api/customers';
import { newKey } from '../api/supplies';
import { BalanceTag } from './CustomersScreen';
import { errorText } from './errors';
import { money, toInt } from '../format';
import { colors, font, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'CustomerDetail'>;
const METHODS = ['CASH', 'MOBILE_MONEY', 'CARD'];

/** Fiche client : dette, remboursements, historique. */
export default function CustomerDetailScreen({ navigation, route }: Props) {
  const { t, i18n } = useTranslation();
  const [c, setC] = useState<Customer | null>(null);
  const [entries, setEntries] = useState<CustomerEntry[]>([]);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const key = useRef(newKey());

  const load = useCallback(async () => {
    try {
      const r = await customersApi.get(route.params.id);
      setC(r.customer);
      setEntries(r.entries);
    } catch (e) {
      setError(errorText(t, e));
    }
  }, [route.params.id, t]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const pay = async () => {
    setBusy(true);
    setError('');
    try {
      await customersApi.pay(route.params.id, { amount: toInt(amount)!, method, idempotencyKey: key.current });
      key.current = newKey();
      setAmount('');
      setNotice(t('customers.paid'));
      await load();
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
      {c ? (
        <>
          <Reveal index={0} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.md }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Title>{c.name}</Title>
              {c.phone ? <Text style={[{ fontSize: 14, color: colors.muted2 }, font.semibold]}>{c.phone}</Text> : null}
            </View>
            <BalanceTag balance={c.balance} big />
          </Reveal>

          {c.balance > 0 ? (
            <Reveal index={1}>
              <Card>
                <Eyebrow>{t('customers.pay')}</Eyebrow>
                <NumberField label={t('customers.amount')} value={amount} onChange={setAmount} placeholder={t('customers.amountPlaceholder')} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  <Chip label={t('customers.all', { amount: money(c.balance) })} selected={toInt(amount) === c.balance} onPress={() => setAmount(String(c.balance))} />
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
                  {METHODS.map((m) => (
                    <Chip key={m} label={t(`sale.${m}`)} selected={method === m} onPress={() => setMethod(m)} />
                  ))}
                </View>
                <Button label={t('customers.pay')} onPress={pay} loading={busy} disabled={!toInt(amount) || toInt(amount)! > c.balance} />
              </Card>
            </Reveal>
          ) : null}

          <Reveal index={2} style={{ gap: space.sm }}>
            <Eyebrow>{t('customers.history')}</Eyebrow>
            {entries.map((e) => (
              <View key={e._id} style={{ backgroundColor: colors.surface, borderRadius: 16, padding: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[{ fontSize: 14, color: colors.ink }, font.bold]}>
                    {[t(`customers.${e.type}`), e.saleNumber, e.method ? t(`sale.${e.method}`) : null].filter(Boolean).join(' · ')}
                  </Text>
                  <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>
                    {`${new Date(e.at).toLocaleString(i18n.language)} · ${t('customers.balanceAfter', { amount: money(e.balanceAfter) })}`}
                  </Text>
                </View>
                <Text style={[{ fontSize: 15, color: e.amount > 0 ? colors.dangerInk : colors.successInk }, font.heavy]}>
                  {`${e.amount > 0 ? '+' : '−'}${money(Math.abs(e.amount))}`}
                </Text>
              </View>
            ))}
          </Reveal>
        </>
      ) : null}
    </Screen>
  );
}
