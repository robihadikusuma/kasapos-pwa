import { OutboxEntry, PosSettings, Product, Reseller, Transaction } from '../types/pos';

export const DEFAULT_GAS_URL =
  'https://script.google.com/macros/s/AKfycbxD3oG542dYxW_Z9cMfySHl3KVcWWNxbRxJZVjHHe6EXSkue3jGvvRSkgROwb9TU-_W/exec';

const KEYS = {
  settings: 'kasopos_settings_v1',
  products: 'kasopos_products_v1',
  resellers: 'kasopos_resellers_v1',
  transactions: 'kasopos_transactions_v1',
  outbox: 'kasopos_outbox_v1',
  lastSyncedAt: 'kasopos_last_synced_v1',
} as const;

export const DEFAULT_SETTINGS: PosSettings = {
  deviceId: 'KSR1',
  gasUrl: DEFAULT_GAS_URL,
  storeName: 'KasoPOS',
  autoSyncOnOnline: true,
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function loadSettings(): PosSettings {
  const saved = readJson<Partial<PosSettings>>(KEYS.settings, {});
  return {
    deviceId: (saved.deviceId || DEFAULT_SETTINGS.deviceId).trim() || 'KSR1',
    gasUrl: (saved.gasUrl || DEFAULT_SETTINGS.gasUrl).trim() || DEFAULT_GAS_URL,
    storeName: (saved.storeName || DEFAULT_SETTINGS.storeName).trim() || 'KasoPOS',
    autoSyncOnOnline: typeof saved.autoSyncOnOnline === 'boolean' ? saved.autoSyncOnOnline : true,
  };
}

export function saveSettings(settings: PosSettings): void {
  writeJson(KEYS.settings, settings);
}

export function loadProducts(): Product[] {
  return readJson<Product[]>(KEYS.products, []);
}

export function saveProducts(products: Product[]): void {
  writeJson(KEYS.products, products);
}

export function loadResellers(): Reseller[] {
  return readJson<Reseller[]>(KEYS.resellers, []);
}

export function saveResellers(resellers: Reseller[]): void {
  writeJson(KEYS.resellers, resellers);
}

export function loadTransactions(): Transaction[] {
  return readJson<Transaction[]>(KEYS.transactions, []);
}

export function saveTransactions(transactions: Transaction[]): void {
  writeJson(KEYS.transactions, transactions);
}

export function loadOutbox(): OutboxEntry[] {
  return readJson<OutboxEntry[]>(KEYS.outbox, []);
}

export function saveOutbox(outbox: OutboxEntry[]): void {
  writeJson(KEYS.outbox, outbox);
}

export function loadLastSyncedAt(): string | null {
  try {
    return localStorage.getItem(KEYS.lastSyncedAt);
  } catch {
    return null;
  }
}

export function saveLastSyncedAt(iso: string): void {
  try {
    localStorage.setItem(KEYS.lastSyncedAt, iso);
  } catch {
    // Ignore
  }
}
