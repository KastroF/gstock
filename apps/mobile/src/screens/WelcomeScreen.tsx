import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Body, Button, Logo, Screen } from '../components/ui';
import { useSession } from '../store/session';
import { colors, font } from '../theme/tokens';
import type { AuthStackParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<AuthStackParams, 'Welcome'>;

export default function WelcomeScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const { language, chooseLanguage } = useSession();
  return (
    <Screen
      dark
      footer={
        <>
          <Button variant="lime" label={t('welcome.signUp')} onPress={() => navigation.navigate('Register')} />
          <Button variant="ghostOnDark" label={t('welcome.signIn')} onPress={() => navigation.navigate('Login')} style={{ minHeight: 48 }} />
        </>
      }>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo />
        <Pressable
          accessibilityRole="button"
          onPress={() => chooseLanguage(language === 'ar' ? 'fr' : 'ar')}
          style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: colors.inkLine, justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 14, ...font.bold }}>{language === 'ar' ? 'Français' : 'العربية'}</Text>
        </Pressable>
      </View>
      <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
        <Text style={{ color: '#fff', fontSize: 44, letterSpacing: -1, ...font.heavy }}>G-STOCK</Text>
        <Body dark style={{ fontSize: 18, lineHeight: 27 }}>
          {t('welcome.tagline')}
        </Body>
      </View>
    </Screen>
  );
}
