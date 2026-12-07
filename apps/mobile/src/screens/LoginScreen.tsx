import React, { useState } from 'react';
import { View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { BackButton, Banner, Button, Field, Screen, Title } from '../components/ui';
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
          <Button variant="ghost" label={t('login.noAccount')} onPress={() => navigation.replace('Register')} style={{ minHeight: 48 }} />
        </>
      }>
      <BackButton onPress={() => navigation.goBack()} />
      <Title>{t('login.title')}</Title>
      <View style={{ gap: 16 }}>
        <Field label={t('login.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" />
        <Field label={t('login.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" onSubmitEditing={submit} />
        {error ? <Banner text={error} /> : null}
      </View>
    </Screen>
  );
}
