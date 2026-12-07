import React, { useEffect, useState } from 'react';
import { AppState, RefreshControl, ScrollView, StatusBar, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Banner, Button, Field, Logo, Pulse, Reveal } from '../components/ui';
import { useSession } from '../store/session';
import { colors, font, radius, space } from '../theme/tokens';
import { isRTL } from '../i18n';
import { errorText } from './errors';

/**
 * Suivi de la demande : en attente, informations demandées, refusée ou
 * suspendue. Dès que l'équipe valide, l'actualisation ouvre l'espace commercial.
 */
export default function PendingScreen() {
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const { structure, user, reload, answerInfoRequest, logout } = useSession();
  const [refreshing, setRefreshing] = useState(false);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const status = structure?.status || 'PENDING';

  // Vérification automatique : dès que l'équipe valide, l'espace commercial
  // s'ouvre sans geste (toutes les 15 s, et au retour dans l'app).
  useEffect(() => {
    if (status === 'REJECTED') return;
    const check = () => reload().catch(() => {});
    const timer = setInterval(check, 15000);
    const sub = AppState.addEventListener('change', (state) => state === 'active' && check());
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [status, reload]);

  async function refresh() {
    setRefreshing(true);
    setError('');
    try {
      await reload();
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setRefreshing(false);
    }
  }

  async function sendAnswer() {
    setBusy(true);
    setError('');
    try {
      await answerInfoRequest(answer);
      setAnswer('');
    } catch (e) {
      setError(errorText(t, e));
    } finally {
      setBusy(false);
    }
  }

  const tone = status === 'REJECTED' || status === 'SUSPENDED' ? colors.dangerBg : colors.warnBg;
  const toneInk = status === 'REJECTED' || status === 'SUSPENDED' ? colors.dangerInk : colors.warnInk;
  const reason = status === 'REJECTED' ? structure?.rejectionReason : status === 'SUSPENDED' ? structure?.suspensionReason : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.paper, direction: isRTL(i18n.language) ? 'rtl' : 'ltr' }}
      contentContainerStyle={{ flexGrow: 1, padding: space.xl, paddingTop: insets.top + space.lg, paddingBottom: insets.bottom + space.xl, gap: space.xl }}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.violet} />}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Logo size={40} animated />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 13, color: colors.muted2, ...font.semibold }}>{user?.fullName}</Text>
          <Text style={{ fontSize: 17, color: colors.ink, ...font.heavy }}>{structure?.name}</Text>
        </View>
      </View>

      <Reveal index={1}>
      <View style={{ borderRadius: radius.sheet, backgroundColor: colors.surface, padding: space.xl, gap: space.md }}>
        <View style={{ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: tone }}>
          {status === 'PENDING' ? <Pulse color={toneInk} size={8} /> : null}
          <Text style={{ fontSize: 12, color: toneInk, ...font.bold }}>
            {status === 'PENDING' ? t('pending.waiting') : t(`pending.${status}_title`)}
          </Text>
        </View>
        <Text style={{ fontSize: 28, lineHeight: 36, letterSpacing: -0.5, color: colors.ink, ...font.heavy }}>{t(`pending.${status}_title`)}</Text>
        <Text style={{ fontSize: 15, lineHeight: 23, color: colors.muted, ...font.medium }}>{t(`pending.${status}_body`)}</Text>
        {structure?.createdAt ? (
          <Text style={{ fontSize: 13, color: colors.muted2, ...font.medium }}>
            {t('pending.submittedOn', { date: new Date(structure.createdAt).toLocaleDateString(i18n.language === 'ar' ? 'ar' : 'fr-FR') })}
          </Text>
        ) : null}
        {reason ? (
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 13, color: colors.ink, ...font.bold }}>{t('pending.reason')}</Text>
            <Text style={{ fontSize: 15, color: colors.ink, ...font.semibold }}>{reason}</Text>
          </View>
        ) : null}
      </View>
      </Reveal>

      {status === 'INFO_REQUESTED' && structure?.infoRequest ? (
        <Reveal index={2} style={{ gap: space.lg }}>
          <View style={{ borderRadius: radius.card, backgroundColor: colors.ink, padding: space.lg, gap: 6 }}>
            <Text style={{ fontSize: 12, color: colors.onInkMuted, ...font.bold }}>{t('pending.adminMessage')}</Text>
            <Text style={{ fontSize: 16, lineHeight: 23, color: '#fff', ...font.semibold }}>{structure.infoRequest.message}</Text>
          </View>
          <Field label={t('pending.answer')} placeholder={t('pending.answerPlaceholder')} value={answer} onChangeText={setAnswer} multiline />
          <Button label={t('pending.sendAnswer')} onPress={sendAnswer} loading={busy} disabled={!answer.trim()} />
        </Reveal>
      ) : null}

      {error ? <Banner text={error} /> : null}

      <View style={{ marginTop: 'auto', gap: space.md }}>
        <Button variant="secondary" label={t('pending.refresh')} onPress={refresh} loading={refreshing} />
        <Button variant="ghost" label={t('common.logout')} onPress={logout} />
      </View>
    </ScrollView>
  );
}
