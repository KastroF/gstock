import React, { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Field, Reveal, Screen, Title } from '../components/ui';
import { Card } from '../components/form';
import { customersApi, type Customer } from '../api/customers';
import { writeJSON } from '../offline/storage';
import { errorText } from './errors';
import { money, qty } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Customers'>;

/** Clients : qui doit combien, du plus gros au plus petit. */
export default function CustomersScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const [items, setItems] = useState<Customer[]>([]);
  const [recv, setRecv] = useState({ total: 0, debtors: 0 });
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const r = await customersApi.list();
      setItems([...r.items].sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name)));
      setRecv(r.receivables);
      await writeJSON('gstock.cache.customers', r.items); // pour la caisse hors connexion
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

  const create = async () => {
    setBusy(true);
    try {
      const { customer } = await customersApi.create({ name: name.trim(), ...(phone.trim() ? { phone: phone.trim() } : {}) });
      setAdding(false);
      setName('');
      setPhone('');
      navigation.navigate('CustomerDetail', { id: customer._id });
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  const shown = items.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <Screen>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <Reveal index={0}>
        <Title>{t('customers.title')}</Title>
      </Reveal>
      <Reveal index={1} style={{ borderRadius: radius.sheet, backgroundColor: colors.ink, padding: space.xl, gap: 4 }}>
        <Text style={[{ fontSize: 13, color: colors.onInkMuted }, font.semibold]}>{t('customers.receivables')}</Text>
        <Text style={[{ fontSize: 34, color: colors.lime, letterSpacing: -0.6 }, font.heavy]}>{money(recv.total)}</Text>
        <Text style={[{ fontSize: 13, color: '#E4DEF7' }, font.semibold]}>{t('customers.debtors', { n: qty(recv.debtors) })}</Text>
      </Reveal>
      {error ? <Banner text={error} /> : null}
      {adding ? (
        <Card>
          <Field label={t('customers.name')} value={name} onChangeText={setName} placeholder={t('customers.namePlaceholder')} autoFocus />
          <Field label={`${t('customers.phone')} (${t('common.optional')})`} value={phone} onChangeText={setPhone} placeholder={t('customers.phonePlaceholder')} keyboardType="phone-pad" />
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button variant="secondary" label={t('common.cancel')} onPress={() => setAdding(false)} style={{ flex: 1 }} />
            <Button label={t('customers.create')} onPress={create} loading={busy} disabled={!name.trim()} style={{ flex: 1 }} />
          </View>
        </Card>
      ) : (
        <Button variant="secondary" label={t('customers.add')} onPress={() => setAdding(true)} />
      )}
      <Field label={t('customers.search')} value={q} onChangeText={setQ} placeholder={t('customers.search')} />
      {shown.length === 0 ? <Body>{t('customers.empty')}</Body> : null}
      <View style={{ gap: space.sm }}>
        {shown.map((c, i) => (
          <Reveal key={c._id} index={Math.min(i, 8) + 2}>
            <Pressable
              onPress={() => navigation.navigate('CustomerDetail', { id: c._id })}
              accessibilityRole="button"
              style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={[{ fontSize: 16, color: colors.ink }, font.bold]}>
                  {c.name}
                </Text>
                {c.phone ? <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>{c.phone}</Text> : null}
              </View>
              <BalanceTag balance={c.balance} />
            </Pressable>
          </Reveal>
        ))}
      </View>
    </Screen>
  );
}

export function BalanceTag({ balance, big }: { balance: number; big?: boolean }) {
  const { t } = useTranslation();
  const tone = balance > 0 ? [colors.dangerBg, colors.dangerInk, t('customers.owes')] : balance < 0 ? [colors.successBg, colors.successInk, t('customers.credit')] : [colors.lilac, colors.violet, t('customers.settled')];
  return (
    <View style={{ alignItems: 'flex-end', gap: 2 }}>
      <Text style={[{ fontSize: big ? 30 : 16, color: tone[1] }, font.heavy]}>{balance ? money(Math.abs(balance)) : '—'}</Text>
      <View style={{ backgroundColor: tone[0], borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 }}>
        <Text style={[{ fontSize: 11, color: tone[1] }, font.bold]}>{tone[2]}</Text>
      </View>
    </View>
  );
}
