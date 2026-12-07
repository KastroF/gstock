import React from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { BackButton, Body, Button, Chip, Reveal, Screen, Title } from '../components/ui';
import { Card } from '../components/form';
import { discard, flush, retry, useOutbox } from '../offline/outbox';
import { useSession } from '../store/session';
import { colors, font, space } from '../theme/tokens';
import type { RootParams } from '../navigation/RootNavigator';

type Props = NativeStackScreenProps<RootParams, 'Outbox'>;

/** Opérations gardées sur le téléphone, en attente d'envoi ou refusées. */
export default function OutboxScreen({ navigation }: Props) {
  const { t, i18n } = useTranslation();
  const { user } = useSession();
  const { items, pending } = useOutbox(user?.id);
  return (
    <Screen footer={pending.length ? <Button label={t('outbox.sendNow')} onPress={() => flush(user!.id)} /> : null}>
      <View style={{ flexDirection: 'row' }}>
        <BackButton onPress={() => navigation.goBack()} />
      </View>
      <Reveal index={0}>
        <Title>{t('outbox.title')}</Title>
      </Reveal>
      {items.length === 0 ? <Body>—</Body> : null}
      {items.map((it, i) => (
        <Reveal key={it.id} index={i + 1}>
          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={[{ fontSize: 15, color: colors.ink }, font.heavy]}>{t(`outbox.${it.kind}`)}</Text>
              <Text style={[{ fontSize: 12, color: it.status === 'failed' ? colors.dangerInk : colors.warnInk }, font.bold]}>
                {it.status === 'failed' ? t('outbox.statusFailed') : t('outbox.statusPending')}
              </Text>
            </View>
            <Text style={[{ fontSize: 12, color: colors.muted2 }, font.medium]}>{new Date(it.createdAt).toLocaleString(i18n.language)}</Text>
            {it.error ? (
              <Text style={[{ fontSize: 13, color: colors.dangerInk }, font.semibold]}>
                {[it.details?.productName, t(`errors.${it.error}`, { defaultValue: t('errors.INTERNAL') })].filter(Boolean).join(' : ')}
              </Text>
            ) : null}
            {it.status === 'failed' ? (
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Chip label={t('outbox.retry')} onPress={() => retry(it.id).then(() => flush(user!.id))} />
                <Chip label={t('outbox.discard')} onPress={() => discard(it.id)} />
              </View>
            ) : null}
          </Card>
        </Reveal>
      ))}
    </Screen>
  );
}
