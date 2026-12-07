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
 * Polices : Manrope (latin) et IBM Plex Sans Arabic seront embarquées au
 * sprint 0bis (fichiers .ttf + react-native-asset). En attendant, la police
 * système est utilisée ; seules les graisses changent.
 */
export const font = {
  regular: { fontWeight: '500' as const },
  semibold: { fontWeight: '600' as const },
  bold: { fontWeight: '700' as const },
  heavy: { fontWeight: '800' as const },
};
