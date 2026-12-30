export type AppMode = 'offline' | 'google' | null;

export type UnitType = 'UNIT' | 'WEIGHT';
export type PackLabel = 'Satuan' | '1 Renceng' | '1 Karton';
export type ResellerDiscountType = 'PERCENT' | 'NOMINAL';
export type LastEditedField = 'profit' | 'hargaJual';
export type PriceTier = 'UMUM' | 'RESELLER';
export type PaymentMethod = 'Tunai' | 'QRIS' | 'Transfer';
export type StockMutationType = 'OPENING' | 'SALE' | 'ADJUSTMENT' | 'RESTOCK';
export type SyncEntityType = 'PRODUCT' | 'RESELLER' | 'TRANSACTION' | 'TRANSACTION_ITEM' | 'STOCK_MUTATION' | 'EXPENSE' | 'CLOSING' | 'SUMMARY' | 'STORE_PROFILE';
export type SyncStatus = 'PENDING' | 'SYNCED' | 'FAILED';

export interface Product {
  productId: string;
  barcode: string;
  name: string;
  unitType: UnitType;
  packLabel: PackLabel;
  unitMultiplier: number; // 1 for Satuan / Kg, >1 for Renceng / Karton
  hppPack: number; // Modal per kemasan/kg
  hppPerUnit: number; // Rounded HPP per pcs atau per kg
  planProfit: number; // Profit per pcs atau per kg
  hargaJualAkhir: number; // Harga umum per pcs atau per kg
  lastEditedField: LastEditedField;
  resellerDiscountType: ResellerDiscountType;
  resellerDiscountValue: number; // % (0..50) or nominal Rupiah (0..50% profit)
  resellerDiscountNominal: number; // Effective computed nominal discount per unit/kg
  hargaReseller: number; // hargaJualAkhir - resellerDiscountNominal
  stokAwalBulan: number; // In pcs or kg
  stokAkhir: number; // Calculated from Mutasi_Stok
  minStock: number; // Alert threshold
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
  period: string; // Active period snapshot when stokAwalBulan was set
}

export interface Reseller {
  resellerId: string; // RSL-xxx
  name: string;
  address: string;
  whatsapp: string; // Normalized 628xxxxxxxxxx
  isDeleted: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Transaction {
  txId: string; // TX-<deviceId>-<YYYYMMDD>-<SEQ>
  period: string; // YYYY-MM
  createdAt: string; // ISO string
  dateJakarta: string; // YYYY-MM-DD HH:mm:ss WIB
  deviceId: string;
  priceTier: PriceTier;
  resellerId: string;
  resellerName: string;
  paymentMethod: PaymentMethod;
  subtotal: number;
  totalDiscountReseller: number;
  totalAmount: number;
  totalHpp: number;
  grossProfit: number;
  cashPaid: number; // Only relevant for Tunai
  changeAmount: number; // Only relevant for Tunai
  itemCount: number;
  syncStatus: SyncStatus;
}

export interface TransactionItem {
  itemId: string;
  txId: string;
  period: string;
  productId: string;
  productNameSnapshot: string;
  barcodeSnapshot: string;
  unitTypeSnapshot: UnitType;
  unitLabelSnapshot: string; // 'pcs' | 'kg'
  qty: number; // pcs integer or kg decimal
  hppPerUnitSnapshot: number;
  hargaUmumSnapshot: number;
  hargaDipakaiSnapshot: number;
  diskonResellerPerUnitSnapshot: number;
  subtotal: number;
  totalHpp: number;
  labaKotor: number;
}

export interface StockMutation {
  opId: string; // OP-<deviceId>-<UUID> or deterministic OP-OPEN-<closingKey>-<productId>
  period: string; // YYYY-MM
  productId: string;
  productNameSnapshot: string;
  mutationType: StockMutationType;
  qtyDelta: number; // + for OPENING/RESTOCK, - for SALE
  referenceId: string; // txId or closingKey or 'INIT'
  deviceId: string;
  note: string;
  createdAt: string;
  syncStatus: SyncStatus;
}

export interface CartItem {
  productId: string;
  qty: number; // pcs or kg decimal
}

export interface CartDraft {
  id: 'active';
  priceTier: PriceTier;
  resellerId: string;
  paymentMethod: PaymentMethod;
  cashPaidInput: string;
  items: CartItem[];
  updatedAt: string;
}

export interface MonthlyExpense {
  period: string; // YYYY-MM
  amount: number;
  notes: string;
  updatedAt: string;
}

export interface CarryOverSnapshot {
  fromPeriod: string;
  closingKey: string; // YYYY-MM_prev->YYYY-MM_next
  modalHpp: number;
  omzet: number;
  labaKotor: number;
  bebanOperasional: number;
  labaBersih: number;
  closedAt: string;
  closedByDevice: string;
}

export interface ClosingLog {
  closingKey: string;
  fromPeriod: string;
  toPeriod: string;
  snapshot: CarryOverSnapshot;
  createdAt: string;
  deviceId: string;
}

export interface PeriodSummary {
  period: string;
  carryOver: CarryOverSnapshot | null;
  omzet: number;
  modalHpp: number;
  labaKotor: number;
  bebanOperasional: number;
  labaBersih: number;
  txCount: number;
  byPaymentMethod: Record<PaymentMethod, { count: number; total: number }>;
  byPriceTier: Record<PriceTier, { count: number; total: number }>;
}

export interface SyncQueueItem {
  queueId: string;
  entityType: SyncEntityType;
  entityId: string;
  period: string;
  action: 'UPSERT' | 'APPEND';
  createdAt: string;
  status: 'PENDING' | 'FAILED';
  lastError?: string;
}

export interface PeriodSheetRecord {
  period: string; // YYYY-MM
  spreadsheetId: string;
  spreadsheetName: string; // Database_Pos_laporan_YYYY-MM
  lastSyncedAt?: string;
  webViewLink?: string;
}

export interface StoreProfile {
  storeId: string; // STR-<UID>
  storeName: string;
  isDefaultStoreName: boolean;
  ownerKey: string; // 'offline' | lowercase Google email
  createdAt: string;
  updatedAt: string;
}

export interface AppConfig {
  id: 'app';
  appMode: AppMode;
  deviceId: string;
  storeId: string;
  storeName: string;
  isDefaultStoreName: boolean;
  hasCompletedStoreSetup: boolean;
  activeOwnerKey: string;
  defaultMinStock: number;
  activePeriod: string; // YYYY-MM (Asia/Jakarta)
  googleAccountEmail?: string;
  googleAccountName?: string;
  lastSyncedAt?: string;
  txSeqByDate: Record<string, number>; // { '20261228': 5 }
  hasMigratedLocalToCloud: boolean;
}

export type ActiveTab = 'kasir' | 'produk' | 'reseller' | 'laporan' | 'pengaturan';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  text: string;
}
