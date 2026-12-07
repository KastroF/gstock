import React from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSync } from '../offline/sync';
import { qty } from '../format';
import { colors, font } from '../theme/tokens';

/** « Synchronisé il y a 1 min » / « Hors connexion · 3 en attente ». */
export function SyncBadge({ dark }: { dark?: boolean }) {
  const { t } = useTranslation();
  const { online, lastSyncAt, pending } = useSync();
  const min = lastSyncAt ? Math.max(0, Math.round((Date.now() - new Date(lastSyncAt).getTime()) / 60000)) : null;
  const off = !online;
  const text = off
    ? pending
      ? t('sync.offlinePending', { n: qty(pending) })
      : t('sync.offline')
    : pending
      ? t('sync.sending', { n: qty(pending) })
      : min == null
        ? t('sync.never')
        : min < 1
          ? t('sync.now')
          : t('sync.ago', { min: qty(min) });
  const bg = off ? colors.warnBg : dark ? colors.inkSoft : colors.lilac;
  const fg = off ? colors.warnInk : dark ? '#E4DEF7' : colors.violet;
  return (
    <View accessibilityRole="text" accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: bg, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: off ? colors.warnInk : colors.success }} />
      <Text style={[{ fontSize: 12, color: fg }, font.bold]}>{text}</Text>
    </View>
  );
}
