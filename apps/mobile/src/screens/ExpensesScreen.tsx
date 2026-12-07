import React, { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Chip, Field, Reveal, Screen, Title } from '../components/ui';
import { Card, NumberField, OptionPicker } from '../components/form';
import { productsApi, type Option } from '../api/products';
import { reportsApi, monthStart, dayStart, type Expense } from '../api/reports';
import { newKey } from '../api/supplies';
import { submit } from '../offline/outbox';
import { readJSON, writeJSON } from '../offline/storage';
import { useSession } from '../store/session';
import { errorText, fieldErrors } from './errors';
import { money, optionLabel, toInt } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';
import { VoiceAssist, type Filled } from '../voice/VoiceAssist';
import { say, spokenAmount } from '../voice/speech';
import type { ExpenseVoice } from '../voice/types';

type Props = NativeStackScreenProps<RootParams, 'Expenses'>;
const METHODS = ['CASH', 'MOBILE_MONEY', 'CARD'];
const CACHE = 'gstock.cache.expenseCategories';

/** Dépenses du mois + saisie rapide (aussi hors connexion). */
export default function ExpensesScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const { user } = useSession();
  const [items, setItems] = useState<Expense[]>([]);
  const [cats, setCats] = useState<Option[]>([]);
  const [adding, setAdding] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [method, setMethod] = useState('CASH');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'warn' } | null>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const key = useRef(newKey());

  const load = useCallback(async () => {
    try {
      const [list, opts] = await Promise.all([reportsApi.expenses(monthStart(), dayStart(1)), productsApi.options()]);
      setItems(list.items);
      setCats(opts.EXPENSE_CATEGORY);
      await writeJSON(CACHE, opts.EXPENSE_CATEGORY);
      setError('');
    } catch (e) {
      setCats(await readJSON<Option[]>(CACHE, []));
      setError(errorText(t, e));
    }
  }, [t]);
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const save = async () => {
    setBusy(true);
    setError('');
    setErrors({});
    try {
      const r = await submit(
        'expense',
        '/expenses',
        { idempotencyKey: key.current, categoryCode: category, amount: toInt(amount), paymentMethod: method, ...(label.trim() ? { label: label.trim() } : {}) },
        user!.id,
      );
      say(t('voice.expenseSaved', { amount: spokenAmount(toInt(amount) || 0, i18n.language) }), i18n.language);
      key.current = newKey();
      setAdding(false);
      setAmount('');
      setLabel('');
      setCategory(null);
      setNotice(r.queued ? { text: t('expenses.queued'), tone: 'warn' } : { text: t('expenses.saved'), tone: 'success' });
      if (!r.queued) await load();
    } catch (e) {
      setErrors(fieldErrors(t, e));
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  };

  // Note vocale : « facture d'électricité, quinze mille » → formulaire ouvert et pré-rempli.
  const fromVoice = (f: ExpenseVoice): Filled => {
    setAdding(true);
    setNotice(null);
    if (f.categoryCode) setCategory(f.categoryCode);
    if (f.amount) setAmount(String(f.amount));
    if (f.label) setLabel(f.label);
    return { summary: [f.categoryCode ? catLabel(f.categoryCode) : null, f.label, f.amount ? money(f.amount) : null].filter(Boolean).join(', ') };
  };

  const cancel = async (id: string) => {
    try {
      await reportsApi.cancelExpense(id, reason.trim());
      setCancelling(null);
      setReason('');
      await load();
    } catch (e) {
      setError(errorText(t, e));
    }
  };

  const total = items.filter((e) => e.status === 'ACTIVE').reduce((a, e) => a + e.amount, 0);
  const catLabel = (code: string) => optionLabel('EXPENSE_CATEGORY', code, cats.find((c) => c.code === code)?.label);

  return (
    <Screen>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <Reveal index={0} style={{ gap: space.sm }}>
        <Title>{t('expenses.title')}</Title>
        <Body>{t('expenses.sub')}</Body>
      </Reveal>
      <Reveal index={1} style={{ borderRadius: radius.sheet, backgroundColor: colors.ink, padding: space.xl, gap: 4 }}>
        <Text style={[{ fontSize: 13, color: colors.onInkMuted }, font.semibold]}>{t('expenses.total')}</Text>
        <Text style={[{ fontSize: 34, color: colors.lime, letterSpacing: -0.6 }, font.heavy]}>{money(total)}</Text>
      </Reveal>
      {notice ? <Banner tone={notice.tone} text={notice.text} /> : null}
      {error ? <Banner text={error} /> : null}

      <VoiceAssist kind="expense" onResult={fromVoice} />

      {adding ? (
        <Card>
          <OptionPicker
            label={t('expenses.category')}
            options={cats.map((c) => ({ code: c.code, label: optionLabel('EXPENSE_CATEGORY', c.code, c.label) }))}
            value={category}
            onChange={setCategory}
            onCreate={async (l) => (await productsApi.addOption('EXPENSE_CATEGORY', l)).code}
            otherLabel={t('expenses.categoryNew')}
            error={errors.categoryCode}
          />
          <NumberField label={t('expenses.amount')} value={amount} onChange={setAmount} placeholder={t('expenses.amountPlaceholder')} error={errors.amount} />
          <Field label={`${t('expenses.label')} (${t('common.optional')})`} value={label} onChangeText={setLabel} placeholder={t('expenses.labelPlaceholder')} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {METHODS.map((m) => (
              <Chip key={m} label={t(`sale.${m}`)} selected={method === m} onPress={() => setMethod(m)} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button variant="secondary" label={t('common.cancel')} onPress={() => setAdding(false)} style={{ flex: 1 }} />
            <Button variant="lime" label={t('expenses.save')} onPress={save} loading={busy} disabled={!category || !toInt(amount)} style={{ flex: 1.4 }} />
          </View>
        </Card>
      ) : (
        <Button variant="secondary" label={t('expenses.add')} onPress={() => setAdding(true)} />
      )}

      <Text style={[{ fontSize: 16, color: colors.ink }, font.heavy]}>{t('expenses.thisMonth')}</Text>
      {items.length === 0 ? <Body>{t('expenses.empty')}</Body> : null}
      <View style={{ gap: space.sm }}>
        {items.map((e) => {
          const off = e.status === 'CANCELLED';
          return (
            <View key={e._id} style={{ backgroundColor: colors.surface, borderRadius: radius.card, padding: space.lg, gap: space.sm, opacity: off ? 0.55 : 1 }}>
              <Pressable onLongPress={() => !off && setCancelling(e._id)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text numberOfLines={1} style={[{ fontSize: 15, color: colors.ink }, font.bold]}>
                    {e.label || catLabel(e.categoryCode)}
                  </Text>
                  <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>
                    {[catLabel(e.categoryCode), new Date(e.date).toLocaleDateString(i18n.language), t(`sale.${e.paymentMethod}`), off ? t('expenses.cancelled') : null].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text style={[{ fontSize: 16, color: colors.ink, textDecorationLine: off ? 'line-through' : 'none' }, font.heavy]}>{money(e.amount)}</Text>
              </Pressable>
              {!off && cancelling !== e._id ? (
                <Pressable onPress={() => setCancelling(e._id)} hitSlop={6} accessibilityRole="button">
                  <Text style={[{ fontSize: 12, color: colors.muted2 }, font.bold]}>{t('expenses.cancel')}</Text>
                </Pressable>
              ) : null}
              {cancelling === e._id ? (
                <View style={{ gap: space.sm }}>
                  <Field label={t('expenses.cancelReason')} value={reason} onChangeText={setReason} autoFocus />
                  <View style={{ flexDirection: 'row', gap: space.sm }}>
                    <Button variant="secondary" label={t('common.back')} onPress={() => setCancelling(null)} style={{ flex: 1 }} />
                    <Button label={t('expenses.cancel')} onPress={() => cancel(e._id)} disabled={reason.trim().length < 3} style={{ flex: 1.4 }} />
                  </View>
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}
