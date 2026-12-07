import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Chip, Field, Reveal, Screen, Title } from '../components/ui';
import { Pressable, Text } from 'react-native';
import { colors, font } from '../theme/tokens';
import { Card, Label, Toggle } from '../components/form';
import { readoutEnabled, setReadout, say } from '../voice/speech';
import { patch } from '../api/client';
import { useSession } from '../store/session';
import { errorText } from './errors';
import { space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Settings'>;

export default function SettingsScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const { structure, language, chooseLanguage, reload, logout } = useSession();
  const mode = structure?.settings?.stockMode || 'REALTIME';
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const tables = structure?.settings?.tables || [];
  const [newTable, setNewTable] = useState('');
  const [readout, setReadoutState] = useState(true);
  useEffect(() => {
    readoutEnabled().then(setReadoutState);
  }, []);
  const toggleReadout = async (v: boolean) => {
    setReadoutState(v);
    await setReadout(v);
    if (v) say(t('settings.readout'), i18n.language);
  };

  const saveTables = async (next: string[]) => {
    setError('');
    try {
      await patch('/settings', { tables: next });
      await reload();
      setNotice(t('settings.saved'));
    } catch (e) {
      setError(errorText(t, e));
    }
  };
  const addTable = () => {
    const v = newTable.trim();
    if (!v || tables.some((x) => x.toLowerCase() === v.toLowerCase())) return;
    saveTables([...tables, v]);
    setNewTable('');
  };
  const quickSix = () => {
    const next = [...tables];
    let n = 1;
    while (next.length < tables.length + 6) {
      const label = `${t('settings.tableWord')} ${n++}`;
      if (!next.some((x) => x.toLowerCase() === label.toLowerCase())) next.push(label);
    }
    saveTables(next);
  };

  const setMode = async (m: string) => {
    setError('');
    try {
      await patch('/settings', { stockMode: m });
      await reload();
      setNotice(t('settings.saved'));
    } catch (e) {
      setError(errorText(t, e));
    }
  };

  return (
    <Screen footer={<Button variant="ghost" label={t('common.logout')} onPress={logout} />}>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <Reveal index={0}>
        <Title>{t('settings.title')}</Title>
      </Reveal>
      {notice ? <Banner tone="success" text={notice} /> : null}
      {error ? <Banner text={error} /> : null}
      <Reveal index={1}>
        <Card>
          <Label>{t('settings.stockMode')}</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {['REALTIME', 'PERIODIC'].map((m) => (
              <Chip key={m} label={t(`settings.${m}`)} selected={mode === m} onPress={() => setMode(m)} />
            ))}
          </View>
          <Body>{t(`settings.hint_${mode}`)}</Body>
        </Card>
      </Reveal>
      <Reveal index={2}>
        <Card>
          <Label hint={t('settings.tablesHint')}>{t('settings.tables')}</Label>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            {tables.map((x) => (
              <Pressable
                key={x}
                onPress={() => saveTables(tables.filter((y) => y !== x))}
                accessibilityRole="button"
                accessibilityLabel={t('settings.tableRemove', { label: x })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.lilac, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={[{ fontSize: 14, color: colors.violet }, font.bold]}>{x}</Text>
                <Text style={[{ fontSize: 14, color: colors.muted2 }, font.bold]}>×</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label={t('settings.tableAdd')} value={newTable} onChangeText={setNewTable} placeholder={t('settings.tablePlaceholder')} onSubmitEditing={addTable} returnKeyType="done" />
            </View>
            <Button label={t('settings.tableAdd')} onPress={addTable} disabled={!newTable.trim()} style={{ minWidth: 100 }} />
          </View>
          <Button variant="ghost" label={t('settings.tablesQuick')} onPress={quickSix} />
        </Card>
      </Reveal>
      <Reveal index={3}>
        <Card>
          <Label>{t('settings.language')}</Label>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Chip label="Français" selected={language === 'fr'} onPress={() => chooseLanguage('fr')} />
            <Chip label="العربية" selected={language === 'ar'} onPress={() => chooseLanguage('ar')} />
          </View>
        </Card>
      </Reveal>
      <Reveal index={4}>
        <Card>
          <Label hint={t('settings.readoutHint')}>{t('settings.readout')}</Label>
          <Toggle label={t('settings.readout')} value={readout} onChange={toggleReadout} />
        </Card>
      </Reveal>
    </Screen>
  );
}
