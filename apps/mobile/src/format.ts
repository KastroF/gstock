import i18n from 'i18next';
import { formatXaf } from '@gstock/shared';

/**
 * Montant affiché : « 1 350 F ». Les marques d'isolement (LRI … PDI) gardent
 * les chiffres dans l'ordre même au milieu d'une phrase arabe.
 */
export const money = (n: number | null | undefined) =>
  n == null ? '—' : `⁦${formatXaf(n, { symbol: i18n.t('common.currency') })}⁩`;

/** Nombre lisible (espaces fines entre milliers), isolé du sens d'écriture. */
export const qty = (n: number) => `⁦${formatXaf(n, { symbol: '' })}⁩`;

/** Pourcentage arrondi à 0,1 : « 16,7 % ». */
export const pct = (n: number | null | undefined) =>
  n == null ? '—' : `⁦${(Math.round(n * 10) / 10).toString().replace('.', ',')} %⁩`;

/**
 * Saisie numérique : garde les chiffres, y compris les chiffres arabes
 * orientaux (٠١٢…) que certains claviers produisent.
 */
export function digits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\D/g, '')
    .slice(0, 10);
}

export const toInt = (s: string) => (s === '' ? null : parseInt(s, 10));

/** Libellé d'une valeur de liste : traduction du code, sinon le libellé saisi par le commerçant. */
export const optionLabel = (kind: string, code: string, label?: string | null) =>
  label || i18n.t(`catalog.${kind}.${code}`, { defaultValue: code });
