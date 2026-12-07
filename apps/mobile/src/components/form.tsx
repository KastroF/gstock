import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Chip, Field } from './ui';
import { colors, font, radius, space } from '../theme/tokens';
import { digits } from '../format';

/** Bloc blanc arrondi. */
export function Card({ children, dark, style }: { children: React.ReactNode; dark?: boolean; style?: object }) {
  return (
    <View style={[{ borderRadius: radius.card, padding: space.lg, gap: space.md, backgroundColor: dark ? colors.ink : colors.surface }, style]}>
      {children}
    </View>
  );
}

export function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={[{ fontSize: 13, color: colors.ink }, font.bold]}>{children}</Text>
      {hint ? <Text style={[{ fontSize: 12, lineHeight: 17, color: colors.muted2 }, font.medium]}>{hint}</Text> : null}
    </View>
  );
}

/** Champ numérique entier (montants, quantités) : n'accepte que des chiffres. */
export function NumberField(props: Omit<React.ComponentProps<typeof Field>, 'onChangeText' | 'value' | 'onChange'> & { value: string; onChange: (v: string) => void }) {
  const { value, onChange, ...rest } = props;
  return <Field {...rest} value={value} onChangeText={(v) => onChange(digits(v))} keyboardType="number-pad" inputMode="numeric" />;
}

export type PickerOption = { code: string; label: string };

/**
 * Choix dans une liste ouverte : des puces, plus « + Autre » qui ouvre une
 * saisie libre. `onCreate` enregistre la nouvelle valeur et renvoie son code.
 */
export function OptionPicker({
  label,
  hint,
  options,
  value,
  onChange,
  onCreate,
  otherLabel,
  error,
}: {
  label: string;
  hint?: string;
  options: PickerOption[];
  value: string | null;
  onChange: (code: string) => void;
  onCreate?: (label: string) => Promise<string>;
  otherLabel?: string;
  error?: string;
}) {
  const { t } = useTranslation();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!onCreate || !text.trim()) return;
    setBusy(true);
    try {
      onChange(await onCreate(text.trim()));
      setText('');
      setAdding(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      <Label hint={hint}>{label}</Label>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {options.map((o) => (
          <Chip key={o.code} label={o.label} selected={value === o.code} onPress={() => onChange(o.code)} />
        ))}
        {onCreate ? <Chip label={otherLabel || t('form.other')} selected={adding} onPress={() => setAdding((a) => !a)} /> : null}
      </View>
      {adding ? (
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Field label={label} value={text} onChangeText={setText} placeholder={t('form.otherPlaceholder')} autoFocus onSubmitEditing={create} returnKeyType="done" />
          </View>
          <Button label={t('common.add')} onPress={create} loading={busy} disabled={!text.trim()} style={{ minWidth: 110 }} />
        </View>
      ) : null}
      {error ? <Text style={[{ fontSize: 12, color: colors.dangerInk }, font.bold]}>{error}</Text> : null}
    </View>
  );
}

/** Interrupteur simple (case à cocher en pastille). */
export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 }}>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 7,
          borderWidth: 2,
          borderColor: value ? colors.violet : colors.line,
          backgroundColor: value ? colors.violet : colors.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        {value ? <View style={{ width: 9, height: 5, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: '#fff', transform: [{ rotate: '-45deg' }], marginTop: -2 }} /> : null}
      </View>
      <Text style={[{ fontSize: 14, color: colors.ink }, font.semibold]}>{label}</Text>
    </Pressable>
  );
}

/** Ligne « libellé ……… valeur ». */
export function Row({ label, value, strong, dark }: { label: string; value: string; strong?: boolean; dark?: boolean }) {
  const c = dark ? (strong ? '#fff' : colors.onInkMuted) : strong ? colors.ink : colors.muted;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
      <Text style={[{ fontSize: 14, color: c, flexShrink: 1 }, strong ? font.bold : font.medium]}>{label}</Text>
      <Text style={[{ fontSize: 14, color: c }, strong ? font.heavy : font.semibold]}>{value}</Text>
    </View>
  );
}
