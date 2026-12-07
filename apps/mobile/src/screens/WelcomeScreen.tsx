import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { Body, Button, Eyebrow, Logo, Reveal, Screen } from '../components/ui';
import { useSession } from '../store/session';
import { colors, font } from '../theme/tokens';
import type { AuthStackParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<AuthStackParams, 'Welcome'>;

export default function WelcomeScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const { language, chooseLanguage } = useSession();
  const features = [t('welcome.f1'), t('welcome.f2'), t('welcome.f3')];
  return (
    <Screen
      dark
      footer={
        <Reveal index={6}>
          <View style={{ gap: 4 }}>
            <Button variant="lime" label={t('welcome.signUp')} onPress={() => navigation.navigate('Register')} />
            <Button variant="ghostOnDark" label={t('welcome.signIn')} onPress={() => navigation.navigate('Login')} />
          </View>
        </Reveal>
      }>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Logo animated />
        <Pressable
          accessibilityRole="button"
          onPress={() => chooseLanguage(language === 'ar' ? 'fr' : 'ar')}
          style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1, borderColor: colors.inkLine, justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 14, ...(language === 'ar' ? font.bold : { fontFamily: 'IBMPlexSansArabic-Bold' }) }}>
            {language === 'ar' ? 'Français' : 'العربية'}
          </Text>
        </Pressable>
      </View>

      <View style={{ flex: 1, justifyContent: 'flex-end', gap: 18, paddingBottom: 8 }}>
        <Reveal index={1}>
          <Eyebrow dark>{t('welcome.eyebrow')}</Eyebrow>
        </Reveal>
        <Reveal index={2}>
          <Text style={{ color: '#fff', fontSize: 40, lineHeight: 48, letterSpacing: -1, ...font.heavy }}>{t('welcome.headline')}</Text>
        </Reveal>
        <Reveal index={3}>
          <Body dark style={{ fontSize: 17, lineHeight: 26 }}>
            {t('welcome.tagline')}
          </Body>
        </Reveal>
        <Reveal index={4}>
          <View style={{ gap: 12, marginTop: 6 }}>
            {features.map((f) => (
              <View key={f} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 22, height: 22, borderRadius: 8, backgroundColor: colors.inkSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ width: 8, height: 8, borderRadius: 3, backgroundColor: colors.lime }} />
                </View>
                <Text style={{ color: '#E4DEF7', fontSize: 15, ...font.semibold }}>{f}</Text>
              </View>
            ))}
          </View>
        </Reveal>
      </View>
    </Screen>
  );
}
