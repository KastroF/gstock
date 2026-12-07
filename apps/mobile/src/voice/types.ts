export type VoiceKind = 'sale' | 'supply' | 'expense' | 'inventory' | 'product';

/** Un article reconnu : le produit du commerce (ou null s'il n'a pas été trouvé). */
export type VoiceItem = {
  heard: string;
  productId: string | null;
  productName: string | null;
  packagingId: string | null;
  packagingLabel: string | null;
  qtyInBase: number;
  qty: number | null;
};

export type SaleVoice = { items: VoiceItem[] };
export type InventoryVoice = { items: (VoiceItem & { countedBase: number | null })[] };
export type SupplyVoice = {
  supplier: string | null;
  items: (VoiceItem & { unitPrice: number | null })[];
  transport: number | null;
  otherFees: number | null;
};
export type ExpenseVoice = { categoryCode: string | null; amount: number | null; label: string | null };
export type ProductVoice = {
  name: string | null;
  content: string | null;
  natureCode: string | null;
  sellUnitCode: string | null;
  boughtInBulk: boolean | null;
  bulkPresentationCode: string | null;
  unitsPerBulk: number | null;
  purchasePrice: number | null;
  purchasePriceIsForBulk: boolean | null;
  unitSalePrice: number | null;
  bulkSalePrice: number | null;
  initialQty: number | null;
  initialQtyIsBulk: boolean | null;
};

export type VoiceFields = {
  sale: SaleVoice;
  inventory: InventoryVoice;
  supply: SupplyVoice;
  expense: ExpenseVoice;
  product: ProductVoice;
};
