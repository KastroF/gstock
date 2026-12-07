import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Body, Logo, Screen, Title } from '../components/ui';
import { useSession } from '../store/session';
import { colors, font, radius } from '../theme/tokens';
import { Language } from '../i18n';

/** Premier écran : choix de la langue, avant tout le reste. */
export default function LanguageScreen() {
  const { t } = useTranslation();
  const { chooseLanguage } = useSession();
  const options: { code: Language; label: string; sample: string }[] = [
    { code: 'fr', label: 'Français', sample: 'Bonjour' },
    { code: 'ar', label: 'العربية', sample: 'مرحبًا' },
  ];
  return (
    <Screen>
      <Logo />
      <View style={{ gap: 8 }}>
        <Title>{t('language.title')}</Title>
        <Text style={{ fontSize: 22, color: colors.muted, ...font.bold }}>اختر لغتك</Text>
        <Body>{t('language.subtitle')}</Body>
      </View>
      <View style={{ gap: 12 }}>
        {options.map((o) => (
          <Pressable
            key={o.code}
            accessibilityRole="button"
            onPress={() => chooseLanguage(o.code)}
            style={({ pressed }) => ({
              minHeight: 80,
              borderRadius: radius.card,
              backgroundColor: pressed ? colors.lilac : colors.surface,
              borderWidth: 1.5,
              borderColor: colors.line,
              paddingHorizontal: 20,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
            })}>
            <Text style={{ fontSize: 22, color: colors.ink, ...font.heavy }}>{o.label}</Text>
            <Text style={{ fontSize: 15, color: colors.muted2, ...font.semibold }}>{o.sample}</Text>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
