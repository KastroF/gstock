declare module '@gstock/shared' {
  export const USER_STATUS: Record<string, string>;
  export const STRUCTURE_STATUS: Record<string, string>;
  export const BUSINESS_TYPES: readonly string[];
  export const LANGUAGES: readonly ('fr' | 'ar')[];
  export const ERROR_CODES: Record<string, string>;
  export function normalizePhone(input: string, countryCode?: string): string | null;
  export const i18n: { fr: Record<string, any>; ar: Record<string, any> };

  export type MarginMethod = 'MARKUP_ON_COST' | 'MARGIN_ON_PRICE' | 'FIXED_PROFIT';
  export const MARGIN_METHODS: Record<MarginMethod, MarginMethod>;
  export const CHARGE_TYPES: readonly ('TRANSPORT' | 'LIVRAISON' | 'DEPLACEMENT' | 'AUTRE')[];
  export const CATALOG_KINDS: readonly ('NATURE' | 'PRESENTATION' | 'UNIT')[];
  export const DEFAULT_CATALOG: Record<'NATURE' | 'PRESENTATION' | 'UNIT', readonly string[]>;
  export function computeCost(p: { unitPrice: number; qty: number; qtyInBase: number; charges?: number[] }): {
    goods: number; charges: number; total: number; qtyBase: number; unitCostBase: number;
  };
  export type PriceInfo = { margin: number; markupRate: number | null; marginRate: number | null; belowCost: boolean };
  export function suggestPrice(p: { unitCostBase: number; qtyInBase?: number; method: MarginMethod; value: number; rounding?: number }): PriceInfo & {
    cost: number; raw: number; price: number; rounded: boolean;
  };
  export function describePrice(cost: number, price: number): PriceInfo;
  export function formatXaf(n: number, opts?: { symbol?: string }): string;
  export type AllocationMethod = 'BY_VALUE' | 'BY_QUANTITY' | 'MANUAL';
  export function allocate(total: number, weights: number[]): number[];
  export function weightedAverageCost(p: { stockQty: number; stockCost: number; inQty: number; inCost: number }): number;
  export function computeSupply(
    lines: { qty: number; qtyInBase: number; unitPrice: number; manualCharges?: number }[],
    charges?: number[],
    method?: AllocationMethod,
  ): {
    lines: { lineTotal: number; qtyBase: number; allocatedCharges: number; unitCostBase: number }[];
    totals: { goods: number; charges: number; grand: number };
  };
}
