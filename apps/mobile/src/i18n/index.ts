import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { i18n as resources } from '@gstock/shared';

export type Language = 'fr' | 'ar';

i18n.use(initReactI18next).init({
  resources: { fr: { translation: resources.fr }, ar: { translation: resources.ar } },
  lng: 'fr',
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export const isRTL = (lng: string) => lng === 'ar';

export default i18n;
