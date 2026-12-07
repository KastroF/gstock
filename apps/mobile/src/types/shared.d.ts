declare module '@gstock/shared' {
  export const USER_STATUS: Record<string, string>;
  export const STRUCTURE_STATUS: Record<string, string>;
  export const BUSINESS_TYPES: readonly string[];
  export const LANGUAGES: readonly ('fr' | 'ar')[];
  export const ERROR_CODES: Record<string, string>;
  export function normalizePhone(input: string, countryCode?: string): string | null;
  export const i18n: { fr: Record<string, any>; ar: Record<string, any> };
}
