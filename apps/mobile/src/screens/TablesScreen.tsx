import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Field, Reveal, Screen, Title } from '../components/ui';
import { Card } from '../components/form';
import { useSession } from '../store/session';
import { openTab, useOpenTabs, type Tab } from '../offline/tabs';
import { SyncBadge } from './SyncBadge';
import { errorText } from './errors';
import { money, qty } from '../format';
import { colors, font, radius, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Tables'>;

const since = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

/** Plan des tables : libres, occupées (avec ce qu'elles doivent), ouverture d'une note. */
export default function TablesScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const { user, structure } = useSession();
  const { tabs } = useOpenTabs();
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const tables = structure?.settings?.tables || [];
  const byTable = new Map<string, Tab>();
  tabs.forEach((tb) => byTable.set(tb.tableLabel.toLowerCase(), tb));
  // Notes ouvertes sur un nom hors liste (« Comptoir », « Client debout »…).
  const extra = tabs.filter((tb) => !tables.some((x) => x.toLowerCase() === tb.tableLabel.toLowerCase()));
  const owed = tabs.reduce((a, tb) => a + tb.total, 0);

  const go = async (label: string) => {
    const existing = byTable.get(label.toLowerCase());
    if (existing) return navigation.navigate('Tab', { clientId: existing.clientId });
    setBusy(label);
    setError('');
    try {
      const clientId = await openTab(user!.id, label);
      navigation.navigate('Tab', { clientId });
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(null);
    }
  };

  const Tile = ({ label, tab }: { label: string; tab?: Tab }) => (
    <Pressable
      onPress={() => go(label)}
      disabled={!!busy}
      accessibilityRole="button"
      accessibilityLabel={tab ? t('tables.a11yBusy', { label, amount: money(tab.total) }) : t('tables.a11yFree', { label })}
      style={{
        width: '47%',
        flexGrow: 1,
        minHeight: 112,
        borderRadius: radius.card,
        padding: space.lg,
        gap: 4,
        backgroundColor: tab ? colors.ink : colors.surface,
        borderWidth: tab ? 0 : 1.5,
        borderColor: colors.line,
        opacity: busy === label ? 0.6 : 1,
      }}>
      <Text numberOfLines={1} style={[{ fontSize: 17, color: tab ? '#fff' : colors.ink }, font.heavy]}>
        {label}
      </Text>
      {tab ? (
        <>
          <Text style={[{ fontSize: 22, color: colors.lime, letterSpacing: -0.4 }, font.heavy]}>{money(tab.total)}</Text>
          <Text style={[{ fontSize: 12, color: colors.onInkMuted }, font.semibold]}>
            {[t('tables.items', { n: qty(tab.lines.filter((l) => !l.removed).reduce((a, l) => a + l.qty, 0)) }), t('tables.since', { min: qty(since(tab.openedAt)) }), tab.pending ? t('tables.notSent') : null]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </>
      ) : (
        <Text style={[{ fontSize: 13, color: colors.muted2, marginTop: 'auto' }, font.semibold]}>{t('tables.free')}</Text>
      )}
    </Pressable>
  );

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <BackButton onPress={() => navigation.goBack()} />
        <SyncBadge />
      </View>
      <Reveal index={0} style={{ gap: space.sm }}>
        <Title>{t('tables.title')}</Title>
        <Body>{tabs.length ? t('tables.summary', { n: qty(tabs.length), amount: money(owed) }) : t('tables.sub')}</Body>
      </Reveal>
      {error ? <Banner text={error} /> : null}
      {tables.length === 0 ? (
        <Card>
          <Body>{t('tables.noTables')}</Body>
          <Button variant="secondary" label={t('tables.setup')} onPress={() => navigation.navigate('Settings')} />
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {tables.map((label) => (
          <Tile key={label} label={label} tab={byTable.get(label.toLowerCase())} />
        ))}
        {extra.map((tb) => (
          <Tile key={tb.clientId} label={tb.tableLabel} tab={tb} />
        ))}
      </View>
      <Card>
        <Field label={t('tables.other')} value={other} onChangeText={setOther} placeholder={t('tables.otherPlaceholder')} />
        <Button
          variant="secondary"
          label={t('tables.openOther')}
          disabled={!other.trim()}
          loading={busy === other.trim()}
          onPress={async () => {
            await go(other.trim());
            setOther('');
          }}
        />
      </Card>
    </Screen>
  );
}
