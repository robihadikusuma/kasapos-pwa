export type TabId = 'kasir' | 'produk' | 'reseller' | 'laporan' | 'pengaturan';

export type CustomerType = 'UMUM' | 'RESELLER';

export type PaymentMethod = 'Tunai' | 'QRIS' | 'Transfer';

export interface Product {
  Barcode: string;
  Nama_Produk: string;
  Harga_Modal: number;
  Harga_Umum: number;
  Harga_Reseller: number;
  Stok: number;
  updatedAt?: string;
}

export interface UpsertProductPayload {
  Barcode: string;
  Nama_Produk: string;
  Harga_Modal: number;
  Harga_Umum: number;
  Harga_Reseller: number;
  Stok?: number;
  stock_delta?: number;
  mode?: 'create' | 'add_stock' | 'update_price' | 'update_all';
  device_id: string;
}

export interface Reseller {
  ID_Reseller: string;
  Nama_Reseller: string;
  No_HP: string;
  updatedAt?: string;
}

export interface CartItem {
  Barcode: string;
  Nama_Produk: string;
  Harga_Modal: number;
  Harga_Umum: number;
  Harga_Reseller: number;
  qty: number;
  stokTersedia: number;
}

export interface TransactionItem {
  Barcode: string;
  Nama_Produk: string;
  qty: number;
  harga_satuan: number;
  harga_modal: number;
  subtotal: number;
  hpp_subtotal: number;
}

export interface Transaction {
  Tx_ID: string;
  Timestamp: string; // ISO string
  Device_ID: string;
  Tipe_Pembeli: CustomerType;
  ID_Reseller: string;
  Nama_Reseller: string;
  Metode_Bayar: PaymentMethod;
  Total_Qty: number;
  Omzet: number;
  Modal_HPP: number;
  Laba_Kotor: number;
  Bayar: number;
  Kembalian: number;
  Catatan?: string;
  Items: TransactionItem[];
  syncStatus: 'SYNCED' | 'PENDING' | 'FAILED';
}

export type OutboxActionType = 'checkout' | 'upsert_product' | 'upsert_reseller';

export interface OutboxEntry {
  id: string;
  action: OutboxActionType;
  createdAt: string;
  attempts: number;
  lastError?: string;
  status: 'PENDING' | 'FAILED';
  label: string;
  txId?: string;
  payload: Record<string, unknown>;
}

export interface PosSettings {
  deviceId: string;
  gasUrl: string;
  storeName: string;
  autoSyncOnOnline: boolean;
}

export interface ConnectionTestResult {
  ok: boolean;
  message: string;
  latencyMs: number;
  testedAt: string;
  raw?: unknown;
}

export interface SyncResult {
  ok: boolean;
  sentCount: number;
  failedCount: number;
  pulledProducts: number;
  pulledResellers: number;
  pulledTransactions: number;
  message: string;
  syncedAt: string;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}
