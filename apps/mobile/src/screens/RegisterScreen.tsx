import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';
import { BUSINESS_TYPES, normalizePhone } from '@gstock/shared';
import { BackButton, Banner, Body, Button, Chip, Field, Reveal, Screen, Steps, Title } from '../components/ui';
import { useSession } from '../store/session';
import { colors, font } from '../theme/tokens';
import { errorText, fieldErrors } from './errors';
import type { AuthStackParams } from '../navigation/RootNavigator';

type Form = {
  fullName: string;
  phone: string;
  password: string;
  name: string;
  businessType: string;
  businessTypeOther: string;
  district: string;
  city: string;
  description: string;
};

const STEP1: (keyof Form)[] = ['fullName', 'phone', 'password'];

/**
 * Inscription en 2 étapes. Pas de code par SMS ni d'appel (décision D1) :
 * le compte est créé à l'envoi et attend la validation de l'équipe.
 */
type Props = NativeStackScreenProps<AuthStackParams, 'Register'>;

export default function RegisterScreen({ navigation }: Props) {
  const { t } = useTranslation();
  const { register } = useSession();
  const [step, setStep] = useState<1 | 2>(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [f, setF] = useState<Form>({
    fullName: '',
    phone: '',
    password: '',
    name: '',
    businessType: '',
    businessTypeOther: '',
    district: '',
    city: '',
    description: '',
  });
  const set = (k: keyof Form) => (v: string) => {
    setF((s) => ({ ...s, [k]: v }));
    setErrors((e) => ({ ...e, [k]: '', [`business.${k}`]: '' }));
  };

  function checkStep1() {
    const e: Record<string, string> = {};
    if (!f.fullName.trim()) e.fullName = t('errors.required');
    if (!normalizePhone(f.phone)) e.phone = t('errors.INVALID_PHONE');
    if (f.password.length < 6) e.password = t('errors.passwordTooShort');
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit() {
    const e: Record<string, string> = {};
    if (!f.name.trim()) e['business.name'] = t('errors.required');
    if (!f.businessType) e['business.businessType'] = t('errors.required');
    if (f.businessType === 'AUTRE' && !f.businessTypeOther.trim()) e['business.businessTypeOther'] = t('errors.required');
    if (!f.district.trim()) e['business.district'] = t('errors.required');
    if (!f.city.trim()) e['business.city'] = t('errors.required');
    setErrors(e);
    if (Object.keys(e).length) return;

    setBusy(true);
    setError('');
    try {
      await register({
        fullName: f.fullName,
        phone: f.phone,
        password: f.password,
        business: {
          name: f.name,
          businessType: f.businessType,
          businessTypeOther: f.businessType === 'AUTRE' ? f.businessTypeOther : undefined,
          district: f.district,
          city: f.city,
          description: f.description,
        },
      });
    } catch (err) {
      const fe = fieldErrors(t, err);
      setErrors(fe);
      // Numéro déjà pris ou invalide : retour à l'étape où il se corrige.
      if (STEP1.some((k) => fe[k])) setStep(1);
      setError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      footer={
        step === 1 ? (
          <Button label={t('common.continue')} onPress={() => checkStep1() && setStep(2)} />
        ) : (
          <Button label={t('register.submit')} onPress={submit} loading={busy} />
        )
      }>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <BackButton onPress={() => (step === 2 ? setStep(1) : navigation.goBack())} />
        <View style={{ flex: 1, gap: 8 }}>
          <Text style={{ fontSize: 12, color: colors.muted2, ...font.bold }}>
            {t('register.stepOf', { current: step, total: 2 })} · {step === 1 ? t('register.stepOwner') : t('register.stepBusiness')}
          </Text>
          <Steps current={step} total={2} />
        </View>
      </View>
      <Reveal key={`title-${step}`}>
        <View style={{ gap: 6 }}>
          <Title>{t('register.title')}</Title>
          <Body>{step === 1 ? t('register.ownerSubtitle') : t('register.businessSubtitle')}</Body>
        </View>
      </Reveal>

      {step === 1 ? (
        <View key="step1" style={{ gap: 18 }}>
          <Reveal index={1}>
            <Field
              label={t('register.fullName')}
              placeholder={t('register.fullNamePlaceholder')}
              value={f.fullName}
              onChangeText={set('fullName')}
              error={errors.fullName}
              autoComplete="name"
              autoCapitalize="words"
            />
          </Reveal>
          <Reveal index={2}>
            <Field
              label={t('register.phone')}
              prefix="+241"
              placeholder={t('register.phonePlaceholder')}
              hint={t('register.phoneHint')}
              value={f.phone}
              onChangeText={set('phone')}
              error={errors.phone}
              keyboardType="phone-pad"
              autoComplete="tel"
            />
          </Reveal>
          <Reveal index={3}>
            <Field
              label={t('register.password')}
              placeholder={t('register.passwordPlaceholder')}
              value={f.password}
              onChangeText={set('password')}
              error={errors.password}
              password
              autoComplete="new-password"
              textContentType="newPassword"
            />
          </Reveal>
        </View>
      ) : (
        <View key="step2" style={{ gap: 18 }}>
          <Reveal index={1}>
            <Field
              label={t('register.businessName')}
              placeholder={t('register.businessNamePlaceholder')}
              value={f.name}
              onChangeText={set('name')}
              error={errors['business.name']}
              autoCapitalize="words"
            />
          </Reveal>
          <Reveal index={2}>
            <View style={{ gap: 10 }}>
              <Text style={{ fontSize: 13, color: colors.ink, ...font.bold }}>{t('register.businessType')}</Text>
              <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {BUSINESS_TYPES.map((bt) => (
                  <Chip key={bt} label={t(`businessTypes.${bt}`)} selected={f.businessType === bt} onPress={() => set('businessType')(bt)} />
                ))}
              </View>
              {errors['business.businessType'] ? (
                <Text style={{ fontSize: 12, color: colors.dangerInk, ...font.bold }}>{errors['business.businessType']}</Text>
              ) : null}
            </View>
          </Reveal>
          {f.businessType === 'AUTRE' ? (
            <Reveal>
              <Field
                label={t('register.businessTypeOther')}
                placeholder={t('register.businessTypeOtherPlaceholder')}
                value={f.businessTypeOther}
                onChangeText={set('businessTypeOther')}
                error={errors['business.businessTypeOther']}
              />
            </Reveal>
          ) : null}
          <Reveal index={3}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Field
                  label={t('register.district')}
                  placeholder={t('register.districtPlaceholder')}
                  value={f.district}
                  onChangeText={set('district')}
                  error={errors['business.district']}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Field
                  label={t('register.city')}
                  placeholder={t('register.cityPlaceholder')}
                  value={f.city}
                  onChangeText={set('city')}
                  error={errors['business.city']}
                />
              </View>
            </View>
          </Reveal>
          <Reveal index={4}>
            <Field
              label={`${t('register.description')} (${t('common.optional')})`}
              placeholder={t('register.descriptionHint')}
              value={f.description}
              onChangeText={set('description')}
              multiline
            />
          </Reveal>
        </View>
      )}
      {error ? <Banner text={error} /> : null}
    </Screen>
  );
}
