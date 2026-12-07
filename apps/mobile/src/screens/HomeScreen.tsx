import React from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Body, Button, Reveal, Screen } from '../components/ui';
import { useSession } from '../store/session';
import { colors, font, radius, space } from '../theme/tokens';

/** Espace commercial (commerce validé). Les modules arrivent aux sprints suivants. */
export default function HomeScreen() {
  const { t } = useTranslation();
  const { user, structure, logout } = useSession();
  const firstName = user?.fullName.split(' ')[0] || '';
  return (
    <Screen footer={<Button variant="ghost" label={t('common.logout')} onPress={logout} />}>
      <Reveal index={0} style={{ gap: 2 }}>
        <Text style={{ fontSize: 13, color: colors.muted2, ...font.semibold }}>{structure?.name}</Text>
        <Text style={{ fontSize: 24, color: colors.ink, letterSpacing: -0.3, ...font.heavy }}>{t('home.hello', { name: firstName })}</Text>
      </Reveal>
      <Reveal index={1} style={{ borderRadius: radius.sheet, backgroundColor: colors.violet, padding: space.xl }}>
        <Body dark style={{ color: '#fff', fontSize: 16 }}>
          {t('home.comingSoon')}
        </Body>
      </Reveal>
    </Screen>
  );
}
