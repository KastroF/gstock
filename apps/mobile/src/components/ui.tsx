import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { colors, font, motion, radius, space, touch } from '../theme/tokens';
import { isRTL } from '../i18n';

/* ───────────────────────── Animations ───────────────────────── */

/**
 * Apparition douce (fondu + léger glissement vers le haut). `index` décale
 * les éléments d'un écran les uns après les autres.
 */
export function Reveal({ children, index = 0, style }: { children: React.ReactNode; index?: number; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: motion.slow,
      delay: 60 + index * 70,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [v, index]);
  return (
    <Animated.View
      style={[
        style,
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] },
      ]}>
      {children}
    </Animated.View>
  );
}

/** Pulsation continue (indicateur « en attente »). */
export function Pulse({ color, size = 10 }: { color: string; size?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size,
          backgroundColor: color,
          opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.6] }) }],
        }}
      />
      <View style={{ width: size, height: size, borderRadius: size, backgroundColor: color }} />
    </View>
  );
}

/** Légère réduction à l'appui : retour tactile sur tout élément cliquable. */
function usePressScale() {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (value: number) =>
    Animated.spring(scale, { toValue: value, speed: 40, bounciness: value === 1 ? 6 : 0, useNativeDriver: true }).start();
  return { scale, onPressIn: () => to(0.97), onPressOut: () => to(1) };
}

/* ───────────────────────── Mise en page ───────────────────────── */

/**
 * Écran de base. `direction: rtl` sur la racine retourne toute la mise en
 * page en arabe (rangées, marges start/end) sans redémarrer l'app.
 */
export function Screen({
  children,
  dark,
  scroll = true,
  footer,
  refreshControl,
}: {
  children: React.ReactNode;
  dark?: boolean;
  scroll?: boolean;
  footer?: React.ReactNode;
  refreshControl?: React.ReactElement<any>;
}) {
  const insets = useSafeAreaInsets();
  const { i18n } = useTranslation();
  const bg = dark ? colors.ink : colors.paper;
  const body = <View style={[styles.body, { paddingTop: insets.top + space.lg }]}>{children}</View>;
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: bg, direction: isRTL(i18n.language) ? 'rtl' : 'ltr' }}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      {scroll ? (
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          refreshControl={refreshControl}>
          {body}
        </ScrollView>
      ) : (
        body
      )}
      {footer ? (
        <View style={[styles.footer, { paddingBottom: insets.bottom + space.lg, backgroundColor: bg }]}>{footer}</View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/* ───────────────────────── Texte ───────────────────────── */

export function Title({ children, dark, style }: { children: React.ReactNode; dark?: boolean; style?: StyleProp<TextStyle> }) {
  return (
    <Text accessibilityRole="header" style={[styles.title, font.heavy, dark && { color: '#fff' }, style]}>
      {children}
    </Text>
  );
}

export function Body({ children, dark, style }: { children: React.ReactNode; dark?: boolean; style?: StyleProp<TextStyle> }) {
  return <Text style={[styles.text, font.medium, dark && { color: '#CFC7EA' }, style]}>{children}</Text>;
}

/** Petit libellé de section en capitales espacées. */
export function Eyebrow({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return <Text style={[styles.eyebrow, font.bold, dark && { color: colors.onInkMuted }]}>{children}</Text>;
}

/* ───────────────────────── Boutons ───────────────────────── */

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'lime' | 'ghost' | 'ghostOnDark';
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({ label, onPress, variant = 'primary', loading, disabled, style }: ButtonProps) {
  const v = buttonVariants[variant];
  const press = usePressScale();
  const off = disabled || loading;
  return (
    <Animated.View style={[{ transform: [{ scale: press.scale }] }, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!off, busy: !!loading }}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        disabled={off}
        style={[styles.button, v.box, off && { opacity: 0.45 }]}>
        {loading ? <ActivityIndicator color={v.text.color} /> : <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.buttonText, font.heavy, v.text]}>{label}</Text>}
      </Pressable>
    </Animated.View>
  );
}

const buttonVariants = {
  primary: { box: { backgroundColor: colors.violet }, text: { color: '#fff' } },
  secondary: { box: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: '#D9D2EE' }, text: { color: colors.violet } },
  lime: { box: { backgroundColor: colors.lime }, text: { color: colors.ink } },
  ghost: { box: { backgroundColor: 'transparent', minHeight: 48 }, text: { color: colors.violet } },
  ghostOnDark: { box: { backgroundColor: 'transparent', minHeight: 48 }, text: { color: '#E4DEF7' } },
};

/* ───────────────────────── Champs ───────────────────────── */

type FieldProps = TextInputProps & {
  label: string;
  hint?: string;
  error?: string;
  /** Texte fixe avant la saisie (ex. « +241 »). */
  prefix?: string;
  /** Mot de passe : ajoute « Afficher / Masquer ». */
  password?: boolean;
};

export function Field({ label, hint, error, prefix, password, style, onFocus, onBlur, ...input }: FieldProps) {
  const { t, i18n } = useTranslation();
  const rtl = isRTL(i18n.language);
  const focus = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const [hidden, setHidden] = useState(true);

  const animateFocus = (to: number) =>
    Animated.timing(focus, { toValue: to, duration: motion.fast, useNativeDriver: false }).start();

  // Secousse brève quand une erreur apparaît.
  useEffect(() => {
    if (!error) return;
    shake.setValue(0);
    Animated.sequence(
      [6, -6, 4, -4, 0].map((x) => Animated.timing(shake, { toValue: x, duration: 45, useNativeDriver: true })),
    ).start();
  }, [error, shake]);

  const borderColor = error
    ? colors.danger
    : focus.interpolate({ inputRange: [0, 1], outputRange: [colors.line, colors.violet] });
  const bg = focus.interpolate({ inputRange: [0, 1], outputRange: [colors.surface, '#FFFFFF'] });

  return (
    <Animated.View style={{ gap: 8, transform: [{ translateX: shake }] }}>
      <Text style={[styles.label, font.bold]}>{label}</Text>
      <Animated.View
        style={[
          styles.inputBox,
          { borderColor, backgroundColor: bg },
          input.multiline && { minHeight: 120, alignItems: 'flex-start', paddingVertical: 12 },
        ]}>
        {prefix ? (
          <View style={styles.prefix}>
            <Text style={[styles.prefixText, font.bold]}>{prefix}</Text>
          </View>
        ) : null}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor="#A49DBB"
          selectionColor={colors.violet}
          secureTextEntry={password ? hidden : input.secureTextEntry}
          onFocus={(e) => {
            animateFocus(1);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            animateFocus(0);
            onBlur?.(e);
          }}
          style={[
            styles.input,
            font.semibold,
            input.multiline && { textAlignVertical: 'top', minHeight: 96 },
            { textAlign: rtl ? 'right' : 'left' },
            style,
          ]}
          {...input}
        />
        {password ? (
          <Pressable accessibilityRole="button" onPress={() => setHidden((h) => !h)} hitSlop={10} style={styles.reveal}>
            <Text style={[styles.revealText, font.bold]}>{hidden ? t('common.show') : t('common.hide')}</Text>
          </Pressable>
        ) : null}
      </Animated.View>
      {error ? (
        <Text style={[styles.error, font.bold]}>{error}</Text>
      ) : hint ? (
        <Text style={[styles.hint, font.medium]}>{hint}</Text>
      ) : null}
    </Animated.View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  const press = usePressScale();
  return (
    <Animated.View style={{ transform: [{ scale: press.scale }] }}>
      <Pressable
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        style={[styles.chip, selected ? styles.chipOn : styles.chipOff]}>
        <Text style={[styles.chipText, font.bold, { color: selected ? '#fff' : colors.violet }]}>{label}</Text>
      </Pressable>
    </Animated.View>
  );
}

export function Banner({ text, tone = 'danger' }: { text: string; tone?: 'danger' | 'success' | 'warn' }) {
  const tones = {
    danger: [colors.dangerBg, colors.dangerInk],
    success: [colors.successBg, colors.successInk],
    warn: [colors.warnBg, colors.warnInk],
  }[tone];
  return (
    <Reveal>
      <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: tones[0] }]}>
        <Text style={[styles.bannerText, font.semibold, { color: tones[1] }]}>{text}</Text>
      </View>
    </Reveal>
  );
}

/** Logo : trois couches empilées (le stock), dessinées sans dépendance SVG. */
export function Logo({ size = 44, animated }: { size?: number; animated?: boolean }) {
  const bars = useRef([0, 1, 2].map(() => new Animated.Value(animated ? 0 : 1))).current;
  useEffect(() => {
    if (!animated) return;
    Animated.stagger(
      110,
      bars.map((b) => Animated.spring(b, { toValue: 1, speed: 12, bounciness: 10, useNativeDriver: true })),
    ).start();
  }, [animated, bars]);
  const w = size * 0.52;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: colors.violet, alignItems: 'center', justifyContent: 'center', gap: size * 0.07 }}>
      {bars.map((b, i) => (
        <Animated.View
          key={i}
          style={{
            width: w - i * size * 0.06,
            height: size * 0.085,
            borderRadius: 4,
            backgroundColor: colors.lime,
            opacity: b,
            transform: [{ translateY: b.interpolate({ inputRange: [0, 1], outputRange: [-size * 0.2, 0] }) }],
          }}
        />
      ))}
    </View>
  );
}

export function BackButton({ onPress, dark }: { onPress: () => void; dark?: boolean }) {
  const { t, i18n } = useTranslation();
  const press = usePressScale();
  return (
    <Animated.View style={{ transform: [{ scale: press.scale }] }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        onPress={onPress}
        onPressIn={press.onPressIn}
        onPressOut={press.onPressOut}
        hitSlop={8}
        style={[styles.back, dark ? { borderWidth: 1, borderColor: colors.inkLine } : { backgroundColor: colors.surface }]}>
        {/* Chevron dessiné : retourné en arabe. */}
        <View style={{ transform: [{ scaleX: isRTL(i18n.language) ? -1 : 1 }] }}>
          <View style={[styles.chevron, { borderColor: dark ? '#fff' : colors.ink }]} />
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** Barre de progression des étapes, animée. */
export function Steps({ current, total }: { current: number; total: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {Array.from({ length: total }, (_, i) => (
        <StepBar key={i} on={i < current} />
      ))}
    </View>
  );
}

function StepBar({ on }: { on: boolean }) {
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: on ? 1 : 0, duration: motion.base, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [on, v]);
  return (
    <View style={{ flex: 1, height: 6, borderRadius: 9, backgroundColor: colors.lilac, overflow: 'hidden' }}>
      <Animated.View
        style={{ height: 6, borderRadius: 9, backgroundColor: colors.violet, width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.xl },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, gap: space.sm },
  title: { fontSize: 30, lineHeight: 38, color: colors.ink, letterSpacing: -0.6 },
  text: { fontSize: 15, lineHeight: 23, color: colors.muted },
  eyebrow: { fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.muted2 },
  button: { minHeight: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl },
  buttonText: { fontSize: 16, letterSpacing: 0.1 },
  label: { fontSize: 13, color: colors.ink },
  inputBox: {
    minHeight: touch + 6,
    borderRadius: 16,
    borderWidth: 1.5,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  input: { flex: 1, fontSize: 16, color: colors.ink, paddingVertical: Platform.OS === 'ios' ? 14 : 10 },
  prefix: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: colors.lilac },
  prefixText: { fontSize: 14, color: colors.violet },
  reveal: { paddingVertical: 6 },
  revealText: { fontSize: 13, color: colors.violet },
  hint: { fontSize: 12, lineHeight: 17, color: colors.muted2 },
  error: { fontSize: 12, color: colors.dangerInk },
  chip: { minHeight: 44, paddingHorizontal: 18, borderRadius: radius.pill, justifyContent: 'center', borderWidth: 1.5 },
  chipOn: { backgroundColor: colors.violet, borderColor: colors.violet },
  chipOff: { backgroundColor: colors.surface, borderColor: colors.line },
  chipText: { fontSize: 14 },
  banner: { borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14 },
  bannerText: { fontSize: 14, lineHeight: 20 },
  back: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  chevron: { width: 10, height: 10, borderLeftWidth: 2.2, borderBottomWidth: 2.2, transform: [{ rotate: '45deg' }], marginLeft: 4 },
});
