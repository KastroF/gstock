import React from 'react';
import {
  ActivityIndicator,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { colors, font, radius, space, touch } from '../theme/tokens';
import { isRTL } from '../i18n';

/**
 * Écran de base. `direction: rtl` sur la racine retourne toute la mise en
 * page en arabe (rangées, marges start/end) sans redémarrer l'app.
 */
export function Screen({
  children,
  dark,
  scroll = true,
  footer,
}: {
  children: React.ReactNode;
  dark?: boolean;
  scroll?: boolean;
  footer?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { i18n } = useTranslation();
  const bg = dark ? colors.ink : colors.paper;
  const body = (
    <View style={[styles.body, { paddingTop: insets.top + space.lg }]}>{children}</View>
  );
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: bg, direction: isRTL(i18n.language) ? 'rtl' : 'ltr' }}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      {scroll ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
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

export function Title({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return <Text style={[styles.title, dark && { color: '#fff' }]} accessibilityRole="header">{children}</Text>;
}

export function Body({ children, dark, style }: { children: React.ReactNode; dark?: boolean; style?: any }) {
  return <Text style={[styles.text, dark && { color: '#CFC7EA' }, style]}>{children}</Text>;
}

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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading, busy: loading }}
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.button, v.box, (disabled || loading) && { opacity: 0.5 }, pressed && { opacity: 0.85 }, style]}>
      {loading ? <ActivityIndicator color={v.text.color} /> : <Text style={[styles.buttonText, v.text]}>{label}</Text>}
    </Pressable>
  );
}

const buttonVariants = {
  primary: { box: { backgroundColor: colors.violet }, text: { color: '#fff' } },
  secondary: { box: { backgroundColor: colors.surface, borderWidth: 1.5, borderColor: '#D9D2EE' }, text: { color: colors.violet } },
  lime: { box: { backgroundColor: colors.lime }, text: { color: colors.ink } },
  ghost: { box: { backgroundColor: 'transparent' }, text: { color: colors.violet } },
  ghostOnDark: { box: { backgroundColor: 'transparent' }, text: { color: '#E4DEF7' } },
};

type FieldProps = TextInputProps & { label: string; hint?: string; error?: string };

export function Field({ label, hint, error, style, ...input }: FieldProps) {
  const { i18n } = useTranslation();
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted2}
        style={[
          styles.input,
          input.multiline && { minHeight: 110, paddingTop: 12, textAlignVertical: 'top' },
          { textAlign: isRTL(i18n.language) ? 'right' : 'left' },
          error ? { borderColor: colors.danger } : null,
          style,
        ]}
        {...input}
      />
      {error ? <Text style={styles.error}>{error}</Text> : hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected ? { backgroundColor: colors.violet } : { backgroundColor: colors.lilac }]}>
      <Text style={[styles.chipText, { color: selected ? '#fff' : colors.violet }]}>{label}</Text>
    </Pressable>
  );
}

export function Banner({ text, tone = 'danger' }: { text: string; tone?: 'danger' | 'success' | 'warn' }) {
  const t = {
    danger: [colors.dangerBg, colors.dangerInk],
    success: [colors.successBg, colors.successInk],
    warn: [colors.warnBg, colors.warnInk],
  }[tone];
  return (
    <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: t[0] }]}>
      <Text style={[styles.bannerText, { color: t[1] }]}>{text}</Text>
    </View>
  );
}

export function Logo({ size = 44 }: { size?: number }) {
  // Trois couches empilées, dessinées sans dépendance SVG.
  const w = size * 0.5;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: colors.violet, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: w, height: size * 0.08, borderRadius: 4, backgroundColor: colors.lime }} />
      ))}
    </View>
  );
}

export function BackButton({ onPress, dark }: { onPress: () => void; dark?: boolean }) {
  const { t, i18n } = useTranslation();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      onPress={onPress}
      hitSlop={8}
      style={[styles.back, dark ? { borderWidth: 1, borderColor: colors.inkLine } : { backgroundColor: colors.surface }]}>
      <Text style={{ fontSize: 22, color: dark ? '#fff' : colors.ink, transform: [{ scaleX: isRTL(i18n.language) ? -1 : 1 }] }}>‹</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: space.xl, paddingBottom: space.xl, gap: space.xl },
  footer: { paddingHorizontal: space.xl, paddingTop: space.md, gap: space.md },
  title: { fontSize: 28, lineHeight: 34, color: colors.ink, letterSpacing: -0.4, ...font.heavy },
  text: { fontSize: 15, lineHeight: 22, color: colors.muted, ...font.regular },
  button: { minHeight: 56, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.xl },
  buttonText: { fontSize: 17, ...font.heavy },
  label: { fontSize: 13, color: colors.ink, ...font.bold },
  input: {
    minHeight: touch + 4,
    borderRadius: radius.field,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    paddingHorizontal: space.lg,
    fontSize: 16,
    color: colors.ink,
  },
  hint: { fontSize: 12, color: colors.muted2 },
  error: { fontSize: 12, color: colors.dangerInk, ...font.bold },
  chip: { minHeight: 44, paddingHorizontal: space.lg, borderRadius: radius.pill, justifyContent: 'center' },
  chipText: { fontSize: 14, ...font.bold },
  banner: { borderRadius: 14, padding: space.md },
  bannerText: { fontSize: 14, lineHeight: 20, ...font.semibold },
  back: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
