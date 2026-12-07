import { TFunction } from 'i18next';
import { ApiError } from '../api/client';

/** Message traduit d'une erreur d'API (code stable renvoyé par le serveur). */
export function errorText(t: TFunction, e: unknown): string {
  const code = e instanceof ApiError ? e.code : 'INTERNAL';
  return t(`errors.${code}`, { defaultValue: t('errors.INTERNAL') });
}

/** Erreurs par champ (« business.name » → message traduit). */
export function fieldErrors(t: TFunction, e: unknown): Record<string, string> {
  if (!(e instanceof ApiError) || !e.details?.fields) return {};
  return Object.fromEntries(
    Object.entries(e.details.fields).map(([k, v]) => [k, t(`errors.${v}`, { defaultValue: t('errors.required') })]),
  );
}
