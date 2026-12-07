import React, { useState } from 'react';
import { View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { BackButton, Banner, Body, Button, Field, Reveal, Screen, Title } from '../components/ui';
import { useSession } from '../store/session';
import { errorText } from './errors';
import type { AuthStackParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<AuthStackParams, 'Login'>;

export default function LoginScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const { login } = useSession();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!phone || !password) return;
    setBusy(true);
    setError('');
    try {
      await login(phone, password);
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        <>
          <Button label={t('login.submit')} onPress={submit} loading={busy} disabled={!phone || !password} />
          <Button variant="ghost" label={t('login.noAccount')} onPress={() => navigation.replace('Register')} />
        </>
      }>
      <BackButton onPress={() => navigation.goBack()} />
      <Reveal index={0}>
        <View style={{ gap: 6 }}>
          <Title>{t('login.title')}</Title>
          <Body>{t('login.subtitle')}</Body>
        </View>
      </Reveal>
      <View style={{ gap: 18 }}>
        <Reveal index={1}>
          <Field
            label={t('login.phone')}
            prefix="+241"
            placeholder={t('login.phonePlaceholder')}
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
          />
        </Reveal>
        <Reveal index={2}>
          <Field
            label={t('login.password')}
            placeholder={t('login.passwordPlaceholder')}
            value={password}
            onChangeText={setPassword}
            password
            autoComplete="password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />
        </Reveal>
        {error ? <Banner text={error} /> : null}
      </View>
    </Screen>
  );
}
