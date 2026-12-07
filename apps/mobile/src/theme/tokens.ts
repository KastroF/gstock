import i18n from 'i18next';

/** Jetons du système de design G-STOCK (palette violet, décision D3). */
export const colors = {
  violet: '#3B1E8F',
  violetSoft: '#4C2FA3',
  ink: '#1A0F3D',
  inkSoft: '#2A1C5C',
  inkLine: '#3A2E66',
  paper: '#F7F5F0',
  surface: '#FFFFFF',
  lilac: '#EDE8FA',
  line: '#E6E1F2',
  muted: '#4A4166',
  muted2: '#5B5378',
  onInkMuted: '#BDB3E0',
  lime: '#C6F432',
  success: '#127A4A',
  successBg: '#E3F4EA',
  successInk: '#0E5E39',
  warnBg: '#FDF0E1',
  warnInk: '#8A3F06',
  danger: '#C2272D',
  dangerBg: '#FBE5E6',
  dangerInk: '#9B1D22',
};

export const radius = { field: 14, card: 20, sheet: 28, pill: 999 };
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
export const touch = 48;

/**
 * Typographie : Manrope (latin) et IBM Plex Sans Arabic (arabe), embarquées
 * dans l'app (assets/fonts). La famille suit la langue courante : chaque
 * `font.x` est relu à chaque rendu, donc un changement de langue s'applique
 * sans redémarrer. Pas de fontWeight avec une police personnalisée : sur
 * Android, il ferait retomber sur la police système.
 */
const FAMILIES = {
  latin: { regular: 'Manrope-Regular', medium: 'Manrope-Medium', semibold: 'Manrope-SemiBold', bold: 'Manrope-Bold', heavy: 'Manrope-ExtraBold' },
  arabic: {
    regular: 'IBMPlexSansArabic-Regular',
    medium: 'IBMPlexSansArabic-Medium',
    semibold: 'IBMPlexSansArabic-SemiBold',
    bold: 'IBMPlexSansArabic-Bold',
    heavy: 'IBMPlexSansArabic-Bold',
  },
};

type Weight = keyof typeof FAMILIES.latin;
const family = (w: Weight) => ({ fontFamily: (i18n.language === 'ar' ? FAMILIES.arabic : FAMILIES.latin)[w] });

export const font = {
  get regular() {
    return family('regular');
  },
  get medium() {
    return family('medium');
  },
  get semibold() {
    return family('semibold');
  },
  get bold() {
    return family('bold');
  },
  get heavy() {
    return family('heavy');
  },
};

export const motion = { fast: 160, base: 260, slow: 420 };
