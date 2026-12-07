import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { post, ApiError } from '../api/client';
import { errorText } from '../screens/errors';
import { colors, font, radius, space } from '../theme/tokens';
import { listen, VoiceError, type Listening } from './recognizer';
import { say, stopSpeaking } from './speech';
import { dropNote, keepNote, pendingNotes, type PendingNote } from './pending';
import type { VoiceFields, VoiceKind } from './types';

/** Ce que l'écran a rempli : une phrase lue et affichée, et les mots non reconnus. */
export type Filled = { summary: string; missing?: string[] };

type State =
  | { s: 'idle' }
  | { s: 'listening'; partial: string }
  | { s: 'thinking'; text: string }
  | { s: 'done'; text: string; filled: Filled }
  | { s: 'error'; message: string; tone: 'danger' | 'warn' };

/**
 * Assistant vocal d'un formulaire : le commerçant parle, le téléphone transcrit,
 * le serveur comprend, l'écran se pré-remplit. Rien n'est enregistré : le
 * commerçant vérifie puis valide comme d'habitude.
 */
export function VoiceAssist<K extends VoiceKind>({
  kind,
  onResult,
  dark,
}: {
  kind: K;
  onResult: (fields: VoiceFields[K]) => Filled;
  dark?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState<State>({ s: 'idle' });
  const [pending, setPending] = useState<PendingNote | null>(null);
  const session = useRef<Listening | null>(null);
  const alive = useRef(true);
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    alive.current = true;
    pendingNotes(kind).then((n) => alive.current && setPending(n[0] || null));
    return () => {
      alive.current = false;
      session.current?.stop();
      stopSpeaking();
    };
  }, [kind]);

  useEffect(() => {
    if (state.s !== 'listening') {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [state.s, pulse]);

  const set = (s: State) => alive.current && setState(s);

  const analyse = async (text: string, note?: PendingNote) => {
    set({ s: 'thinking', text });
    try {
      const r = await post<{ fields: VoiceFields[K] }>('/voice/parse', { kind, text, lang: i18n.language });
      if (!alive.current) return;
      const filled = onResult(r.fields);
      if (note) {
        await dropNote(note.id);
        setPending(null);
      }
      set({ s: 'done', text, filled });
      const spoken = [filled.summary || t('voice.nothingFilled'), filled.missing?.length ? t('voice.notFound', { what: filled.missing.join(', ') }) : '']
        .filter(Boolean)
        .join('. ');
      say(spoken, i18n.language);
    } catch (e) {
      if (e instanceof ApiError && e.status === 0) {
        if (!note) await keepNote(kind, text);
        set({ s: 'error', tone: 'warn', message: t('voice.savedOffline') });
        say(t('voice.savedOffline'), i18n.language);
      } else {
        const message = errorText(t, e);
        set({ s: 'error', tone: 'danger', message });
        say(message, i18n.language);
      }
    }
  };

  const press = async () => {
    if (state.s === 'listening') {
      session.current?.stop();
      return;
    }
    if (state.s === 'thinking') return;
    stopSpeaking();
    set({ s: 'listening', partial: '' });
    try {
      session.current = await listen(i18n.language, (partial) => set({ s: 'listening', partial }));
      const text = await session.current.done;
      session.current = null;
      await analyse(text);
    } catch (e) {
      session.current = null;
      const reason = e instanceof VoiceError ? e.reason : 'unavailable';
      set({ s: 'error', tone: 'warn', message: t(`voice.${reason}`) });
    }
  };

  const ink = dark ? '#fff' : colors.ink;
  const soft = dark ? colors.onInkMuted : colors.muted;
  const listening = state.s === 'listening';
  const ring = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.35] });

  const status = (() => {
    switch (state.s) {
      case 'idle':
        return { title: t('voice.title'), body: `${t('voice.tap')} ${t(`voice.examples.${kind as VoiceKind}` as const)}` };
      case 'listening':
        return { title: t('voice.listening'), body: state.partial ? `« ${state.partial} »` : t('voice.speakNow') };
      case 'thinking':
        return { title: t('voice.thinking'), body: `« ${state.text} »` };
      case 'done':
        return {
          title: state.filled.summary ? t('voice.understood') : t('voice.nothingFilled'),
          body: [state.filled.summary, t('voice.check')].filter(Boolean).join('\n'),
        };
      case 'error':
        return { title: state.message, body: t('voice.retry') };
    }
  })();

  return (
    <View style={{ gap: space.sm }}>
      {pending && state.s !== 'thinking' ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => analyse(pending.text, pending)}
          style={{ backgroundColor: colors.warnBg, borderRadius: radius.field, padding: space.md, gap: 2 }}>
          <Text style={[{ color: colors.warnInk, fontSize: 13 }, font.semibold]}>{t('voice.pending', { text: pending.text })}</Text>
          <Text style={[{ color: colors.warnInk, fontSize: 14 }, font.heavy]}>{t('voice.usePending')}</Text>
        </Pressable>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          padding: space.md,
          borderRadius: radius.card,
          backgroundColor: dark ? colors.inkSoft : colors.lilac,
        }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={listening ? t('voice.stop') : t('voice.title')}
          accessibilityState={{ busy: state.s === 'thinking' }}
          onPress={press}
          hitSlop={8}
          style={{ width: 64, height: 64, alignItems: 'center', justifyContent: 'center' }}>
          {listening ? (
            <Animated.View
              style={{
                position: 'absolute',
                width: 64,
                height: 64,
                borderRadius: 32,
                backgroundColor: colors.danger,
                opacity: 0.25,
                transform: [{ scale: ring }],
              }}
            />
          ) : null}
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: listening ? colors.danger : colors.violet,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: state.s === 'thinking' ? 0.6 : 1,
            }}>
            {listening ? <View style={{ width: 20, height: 20, borderRadius: 4, backgroundColor: '#fff' }} /> : <MicIcon />}
          </View>
        </Pressable>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[{ color: state.s === 'error' && state.tone === 'danger' ? colors.dangerInk : ink, fontSize: 15 }, font.heavy]}>
            {status.title}
          </Text>
          <Text style={[{ color: soft, fontSize: 13, lineHeight: 18 }, font.medium]}>{status.body}</Text>
          {state.s === 'done' && state.filled.missing?.length ? (
            <Text style={[{ color: colors.warnInk, fontSize: 13 }, font.bold]}>{t('voice.notFound', { what: state.filled.missing.join(', ') })}</Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** Micro dessiné sans dépendance d'icônes. */
function MicIcon() {
  return (
    <View style={{ alignItems: 'center' }}>
      <View style={{ width: 14, height: 22, borderRadius: 7, backgroundColor: '#fff' }} />
      <View style={{ width: 22, height: 12, marginTop: -8, borderBottomLeftRadius: 11, borderBottomRightRadius: 11, borderWidth: 2.5, borderTopWidth: 0, borderColor: '#fff' }} />
      <View style={{ width: 2.5, height: 5, backgroundColor: '#fff' }} />
    </View>
  );
}

/** « 2 × Régab, 1 × Carton de 24 Lait Nido » — articles reconnus, lisibles et prononçables. */
export function itemsSummary(items: { productName: string | null; packagingLabel: string | null; qty: number | null }[]) {
  return items
    .filter((i) => i.productName)
    .map((i) => `${i.qty ?? 1} × ${i.packagingLabel ? `${i.packagingLabel} ` : ''}${i.productName}`)
    .join(', ');
}

export const missingOf = (items: { productId: string | null; heard: string }[]) => items.filter((i) => !i.productId).map((i) => `« ${i.heard} »`);
