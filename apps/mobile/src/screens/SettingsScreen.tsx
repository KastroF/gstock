import React, { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Banner, Body, Button, Chip, Reveal, Screen, Title } from '../components/ui';
import { Card, Label } from '../components/form';
import { patch } from '../api/client';
import { useSession } from '../store/session';
import { errorText } from './errors';
import { space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Settings'>;

export default function SettingsScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const { structure, language, chooseLanguage, reload, logout } = useSession();
  const mode = structure?.settings?.stockMode || 'REALTIME';
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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
          <Label>{t('settings.language')}</Label>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Chip label="Français" selected={language === 'fr'} onPress={() => chooseLanguage('fr')} />
            <Chip label="العربية" selected={language === 'ar'} onPress={() => chooseLanguage('ar')} />
          </View>
        </Card>
      </Reveal>
    </Screen>
  );
}
