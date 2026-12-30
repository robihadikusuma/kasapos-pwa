import { openDB, DBSchema, IDBPDatabase } from 'idb';
import {
  AppConfig,
  CartDraft,
  CartItem,
  ClosingLog,
  MonthlyExpense,
  PaymentMethod,
  PeriodSheetRecord,
  PriceTier,
  Product,
  Reseller,
  StockMutation,
  StoreProfile,
  SyncQueueItem,
  Transaction,
  TransactionItem,
} from './types';
import {
  buildClosingKey,
  buildPeriodSummary,
  calculateStockMapFromMutations,
  generateMutationOpId,
  generateOpeningOpId,
  generateShortUid,
  generateTransactionId,
  getCurrentPeriodJakarta,
  getJakartaParts,
  roundQty,
  roundRupiah,
  sanitizeDeviceId,
} from './calculations';

interface WarungPOSDB extends DBSchema {
  config: {
    key: string;
    value: AppConfig;
  };
  products: {
    key: string;
    value: Product;
    indexes: { 'by-barcode': string };
  };
  resellers: {
    key: string;
    value: Reseller;
  };
  transactions: {
    key: string;
    value: Transaction;
    indexes: { 'by-period': string };
  };
  transactionItems: {
    key: string;
    value: TransactionItem;
    indexes: { 'by-txId': string; 'by-period': string };
  };
  stockMutations: {
    key: string;
    value: StockMutation;
    indexes: { 'by-period': string; 'by-productId': string };
  };
  cartDraft: {
    key: string;
    value: CartDraft;
  };
  expenses: {
    key: string;
    value: MonthlyExpense;
  };
  closingLogs: {
    key: string;
    value: ClosingLog;
  };
  syncQueue: {
    key: string;
    value: SyncQueueItem;
    indexes: { 'by-period': string };
  };
  periodSheets: {
    key: string;
    value: PeriodSheetRecord;
  };
  storeProfiles: {
    key: string;
    value: StoreProfile;
    indexes: { 'by-ownerKey': string };
  };
}

const DB_NAME = 'warungpos_offline_db';
const DB_VERSION = 2;

let dbPromise: Promise<IDBPDatabase<WarungPOSDB>> | null = null;

export function getDB(): Promise<IDBPDatabase<WarungPOSDB>> {
  if (!dbPromise) {
    dbPromise = openDB<WarungPOSDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('config')) {
          db.createObjectStore('config', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('products')) {
          const store = db.createObjectStore('products', { keyPath: 'productId' });
          store.createIndex('by-barcode', 'barcode');
        }
        if (!db.objectStoreNames.contains('resellers')) {
          db.createObjectStore('resellers', { keyPath: 'resellerId' });
        }
        if (!db.objectStoreNames.contains('transactions')) {
          const store = db.createObjectStore('transactions', { keyPath: 'txId' });
          store.createIndex('by-period', 'period');
        }
        if (!db.objectStoreNames.contains('transactionItems')) {
          const store = db.createObjectStore('transactionItems', { keyPath: 'itemId' });
          store.createIndex('by-txId', 'txId');
          store.createIndex('by-period', 'period');
        }
        if (!db.objectStoreNames.contains('stockMutations')) {
          const store = db.createObjectStore('stockMutations', { keyPath: 'opId' });
          store.createIndex('by-period', 'period');
          store.createIndex('by-productId', 'productId');
        }
        if (!db.objectStoreNames.contains('cartDraft')) {
          db.createObjectStore('cartDraft', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('expenses')) {
          db.createObjectStore('expenses', { keyPath: 'period' });
        }
        if (!db.objectStoreNames.contains('closingLogs')) {
          db.createObjectStore('closingLogs', { keyPath: 'closingKey' });
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          const store = db.createObjectStore('syncQueue', { keyPath: 'queueId' });
          store.createIndex('by-period', 'period');
        }
        if (!db.objectStoreNames.contains('periodSheets')) {
          db.createObjectStore('periodSheets', { keyPath: 'period' });
        }
        if (!db.objectStoreNames.contains('storeProfiles')) {
          const store = db.createObjectStore('storeProfiles', { keyPath: 'storeId' });
          store.createIndex('by-ownerKey', 'ownerKey');
        }
      },
    });
  }
  return dbPromise;
}

export const DEFAULT_STORE_NAME = 'Warung POS';

export async function getOrCreateConfig(): Promise<AppConfig> {
  const db = await getDB();
  const existing = await db.get('config', 'app');
  if (existing) {
    // Gracefully backfill new fields for existing v1 databases
    if (
      typeof existing.storeId !== 'string' ||
      typeof existing.isDefaultStoreName !== 'boolean' ||
      typeof existing.hasCompletedStoreSetup !== 'boolean' ||
      typeof existing.activeOwnerKey !== 'string'
    ) {
      const upgraded: AppConfig = {
        ...existing,
        storeId: existing.storeId || '',
        storeName: existing.storeName || DEFAULT_STORE_NAME,
        isDefaultStoreName:
          typeof existing.isDefaultStoreName === 'boolean'
            ? existing.isDefaultStoreName
            : existing.storeName === DEFAULT_STORE_NAME,
        hasCompletedStoreSetup:
          typeof existing.hasCompletedStoreSetup === 'boolean'
            ? existing.hasCompletedStoreSetup
            : Boolean(existing.appMode && existing.storeName),
        activeOwnerKey:
          existing.activeOwnerKey ||
          (existing.googleAccountEmail ? existing.googleAccountEmail.trim().toLowerCase() : 'offline'),
      };
      await db.put('config', upgraded);
      return upgraded;
    }
    return existing;
  }

  const initial: AppConfig = {
    id: 'app',
    appMode: null,
    deviceId: 'HP1',
    storeId: '',
    storeName: DEFAULT_STORE_NAME,
    isDefaultStoreName: true,
    hasCompletedStoreSetup: false,
    activeOwnerKey: 'offline',
    defaultMinStock: 5,
    activePeriod: getCurrentPeriodJakarta(),
    txSeqByDate: {},
    hasMigratedLocalToCloud: false,
  };
  await db.put('config', initial);
  return initial;
}

export async function updateConfig(patch: Partial<AppConfig>): Promise<AppConfig> {
  const db = await getDB();
  const current = await getOrCreateConfig();
  const next: AppConfig = {
    ...current,
    ...patch,
    id: 'app',
    deviceId: sanitizeDeviceId(patch.deviceId ?? current.deviceId),
  };
  await db.put('config', next);
  return next;
}

// ---------- Store Profiles ----------

export function generateStoreId(): string {
  return `STR-${Date.now().toString(36).toUpperCase()}-${generateShortUid(4)}`;
}

export async function getAllStoreProfiles(): Promise<StoreProfile[]> {
  const db = await getDB();
  const all = await db.getAll('storeProfiles');
  return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function findExistingStoreProfile(ownerKey: string): Promise<StoreProfile | null> {
  const db = await getDB();
  const normalized = ownerKey.trim().toLowerCase() || 'offline';
  const matches = await db.getAllFromIndex('storeProfiles', 'by-ownerKey', normalized);
  if (matches.length > 0) {
    matches.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return matches[0];
  }
  return null;
}

export async function createStoreProfile(params: {
  storeName: string;
  isDefaultStoreName: boolean;
  ownerKey: string;
  activePeriod: string;
  enqueueSync: boolean;
}): Promise<{ profile: StoreProfile; config: AppConfig }> {
  const db = await getDB();
  const now = new Date().toISOString();
  const normalizedOwner = params.ownerKey.trim().toLowerCase() || 'offline';
  const profile: StoreProfile = {
    storeId: generateStoreId(),
    storeName: params.isDefaultStoreName ? DEFAULT_STORE_NAME : params.storeName.trim(),
    isDefaultStoreName: params.isDefaultStoreName,
    ownerKey: normalizedOwner,
    createdAt: now,
    updatedAt: now,
  };

  const currentConfig = await getOrCreateConfig();
  const nextConfig: AppConfig = {
    ...currentConfig,
    storeId: profile.storeId,
    storeName: profile.storeName,
    isDefaultStoreName: profile.isDefaultStoreName,
    hasCompletedStoreSetup: true,
    activeOwnerKey: normalizedOwner,
  };

  const tx = db.transaction(['storeProfiles', 'config', 'syncQueue'], 'readwrite');
  await tx.objectStore('storeProfiles').put(profile);
  await tx.objectStore('config').put(nextConfig);
  if (params.enqueueSync) {
    await tx.objectStore('syncQueue').put({
      queueId: `Q-STR-${profile.storeId}`,
      entityType: 'STORE_PROFILE',
      entityId: profile.storeId,
      period: params.activePeriod,
      action: 'UPSERT',
      createdAt: now,
      status: 'PENDING',
    });
  }
  await tx.done;

  return { profile, config: nextConfig };
}

export async function updateStoreProfileName(params: {
  storeId?: string;
  storeName: string;
  isDefaultStoreName: boolean;
  ownerKey: string;
  activePeriod: string;
  enqueueSync: boolean;
}): Promise<{ profile: StoreProfile; config: AppConfig }> {
  const db = await getDB();
  const now = new Date().toISOString();
  const normalizedOwner = params.ownerKey.trim().toLowerCase() || 'offline';
  const existing = params.storeId ? await db.get('storeProfiles', params.storeId) : undefined;

  const profile: StoreProfile = existing
    ? {
        ...existing,
        storeName: params.isDefaultStoreName ? DEFAULT_STORE_NAME : params.storeName.trim(),
        isDefaultStoreName: params.isDefaultStoreName,
        updatedAt: now,
      }
    : {
        storeId: params.storeId || generateStoreId(),
        storeName: params.isDefaultStoreName ? DEFAULT_STORE_NAME : params.storeName.trim(),
        isDefaultStoreName: params.isDefaultStoreName,
        ownerKey: normalizedOwner,
        createdAt: now,
        updatedAt: now,
      };

  const currentConfig = await getOrCreateConfig();
  const nextConfig: AppConfig = {
    ...currentConfig,
    storeId: profile.storeId,
    storeName: profile.storeName,
    isDefaultStoreName: profile.isDefaultStoreName,
    hasCompletedStoreSetup: true,
    activeOwnerKey: profile.ownerKey,
  };

  const tx = db.transaction(['storeProfiles', 'config', 'syncQueue'], 'readwrite');
  await tx.objectStore('storeProfiles').put(profile);
  await tx.objectStore('config').put(nextConfig);
  if (params.enqueueSync) {
    await tx.objectStore('syncQueue').put({
      queueId: `Q-STR-${profile.storeId}`,
      entityType: 'STORE_PROFILE',
      entityId: profile.storeId,
      period: params.activePeriod,
      action: 'UPSERT',
      createdAt: now,
      status: 'PENDING',
    });
  }
  await tx.done;

  return { profile, config: nextConfig };
}

export async function activateStoreProfile(storeId: string): Promise<AppConfig | null> {
  const db = await getDB();
  const profile = await db.get('storeProfiles', storeId);
  if (!profile) return null;
  return updateConfig({
    storeId: profile.storeId,
    storeName: profile.storeName,
    isDefaultStoreName: profile.isDefaultStoreName,
    hasCompletedStoreSetup: true,
    activeOwnerKey: profile.ownerKey,
  });
}

// ---------- Products ----------

export async function getAllProducts(includeDeleted = false): Promise<Product[]> {
  const db = await getDB();
  const all = await db.getAll('products');
  const filtered = includeDeleted ? all : all.filter((p) => !p.isDeleted);
  return filtered.sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export async function saveProductWithInitialStock(
  product: Product,
  deviceId: string,
  activePeriod: string,
  isNew: boolean,
  stockAdjustmentDelta?: number
): Promise<Product> {
  const db = await getDB();
  const now = new Date().toISOString();
  const toSave: Product = {
    ...product,
    updatedAt: now,
    period: activePeriod,
  };

  const tx = db.transaction(['products', 'stockMutations', 'syncQueue'], 'readwrite');
  await tx.objectStore('products').put(toSave);

  await tx.objectStore('syncQueue').put({
    queueId: `Q-PRD-${product.productId}`,
    entityType: 'PRODUCT',
    entityId: product.productId,
    period: activePeriod,
    action: 'UPSERT',
    createdAt: now,
    status: 'PENDING',
  });

  if (isNew && product.stokAwalBulan !== 0) {
    const openingOp: StockMutation = {
      opId: generateMutationOpId(deviceId),
      period: activePeriod,
      productId: product.productId,
      productNameSnapshot: product.name,
      mutationType: 'OPENING',
      qtyDelta: roundQty(product.stokAwalBulan),
      referenceId: 'INIT',
      deviceId: sanitizeDeviceId(deviceId),
      note: 'Stok awal produk baru',
      createdAt: now,
      syncStatus: 'PENDING',
    };
    await tx.objectStore('stockMutations').put(openingOp);
    await tx.objectStore('syncQueue').put({
      queueId: `Q-MUT-${openingOp.opId}`,
      entityType: 'STOCK_MUTATION',
      entityId: openingOp.opId,
      period: activePeriod,
      action: 'APPEND',
      createdAt: now,
      status: 'PENDING',
    });
  } else if (!isNew && stockAdjustmentDelta && stockAdjustmentDelta !== 0) {
    const adjOp: StockMutation = {
      opId: generateMutationOpId(deviceId),
      period: activePeriod,
      productId: product.productId,
      productNameSnapshot: product.name,
      mutationType: stockAdjustmentDelta > 0 ? 'RESTOCK' : 'ADJUSTMENT',
      qtyDelta: roundQty(stockAdjustmentDelta),
      referenceId: 'EDIT',
      deviceId: sanitizeDeviceId(deviceId),
      note: stockAdjustmentDelta > 0 ? 'Penambahan stok manual' : 'Koreksi stok manual',
      createdAt: now,
      syncStatus: 'PENDING',
    };
    await tx.objectStore('stockMutations').put(adjOp);
    await tx.objectStore('syncQueue').put({
      queueId: `Q-MUT-${adjOp.opId}`,
      entityType: 'STOCK_MUTATION',
      entityId: adjOp.opId,
      period: activePeriod,
      action: 'APPEND',
      createdAt: now,
      status: 'PENDING',
    });
  }

  await tx.done;
  await recalculateStocksForPeriod(activePeriod);
  return (await db.get('products', product.productId)) ?? toSave;
}

export async function recordQuickRestockMutation(params: {
  productId: string;
  qtyAdded: number;
  note?: string;
  deviceId: string;
  activePeriod: string;
}): Promise<Product> {
  const db = await getDB();
  const product = await db.get('products', params.productId);
  if (!product || product.isDeleted) {
    throw new Error('Produk tidak ditemukan atau sudah dihapus.');
  }

  const normalizedQty =
    product.unitType === 'WEIGHT'
      ? roundQty(params.qtyAdded)
      : Math.round(params.qtyAdded);

  if (!Number.isFinite(normalizedQty) || normalizedQty <= 0) {
    throw new Error('Jumlah restok harus lebih dari 0.');
  }

  const now = new Date().toISOString();
  const opId = generateMutationOpId(params.deviceId);
  const restockOp: StockMutation = {
    opId,
    period: params.activePeriod,
    productId: product.productId,
    productNameSnapshot: product.name,
    mutationType: 'RESTOCK',
    qtyDelta: normalizedQty,
    referenceId: 'RESTOCK_LAPORAN',
    deviceId: sanitizeDeviceId(params.deviceId),
    note: params.note?.trim() || 'Restok cepat dari Laporan',
    createdAt: now,
    syncStatus: 'PENDING',
  };

  const tx = db.transaction(['products', 'stockMutations', 'syncQueue'], 'readwrite');
  await tx.objectStore('stockMutations').put(restockOp);
  await tx.objectStore('syncQueue').put({
    queueId: `Q-MUT-${opId}`,
    entityType: 'STOCK_MUTATION',
    entityId: opId,
    period: params.activePeriod,
    action: 'APPEND',
    createdAt: now,
    status: 'PENDING',
  });
  await tx.objectStore('syncQueue').put({
    queueId: `Q-PRD-${product.productId}`,
    entityType: 'PRODUCT',
    entityId: product.productId,
    period: params.activePeriod,
    action: 'UPSERT',
    createdAt: now,
    status: 'PENDING',
  });
  await tx.done;

  await recalculateStocksForPeriod(params.activePeriod);
  return (await db.get('products', product.productId)) ?? product;
}

export async function softDeleteProducts(productIds: string[], activePeriod: string): Promise<void> {
  if (productIds.length === 0) return;
  const db = await getDB();
  const now = new Date().toISOString();
  const tx = db.transaction(['products', 'syncQueue'], 'readwrite');
  for (const id of productIds) {
    const p = await tx.objectStore('products').get(id);
    if (!p) continue;
    await tx.objectStore('products').put({
      ...p,
      isDeleted: true,
      updatedAt: now,
    });
    await tx.objectStore('syncQueue').put({
      queueId: `Q-PRD-${id}`,
      entityType: 'PRODUCT',
      entityId: id,
      period: activePeriod,
      action: 'UPSERT',
      createdAt: now,
      status: 'PENDING',
    });
  }
  await tx.done;
}

export async function recalculateStocksForPeriod(period: string): Promise<void> {
  const db = await getDB();
  const products = await db.getAll('products');
  const mutations = await db.getAllFromIndex('stockMutations', 'by-period', period);
  const stockMap = calculateStockMapFromMutations(products, mutations, period);

  const tx = db.transaction('products', 'readwrite');
  for (const p of products) {
    const nextStock = stockMap.get(p.productId);
    if (typeof nextStock === 'number' && p.stokAkhir !== nextStock) {
      await tx.store.put({
        ...p,
        stokAkhir: roundQty(nextStock),
      });
    }
  }
  await tx.done;
}

// ---------- Resellers ----------

export async function getAllResellers(includeDeleted = false): Promise<Reseller[]> {
  const db = await getDB();
  const all = await db.getAll('resellers');
  const filtered = includeDeleted ? all : all.filter((r) => !r.isDeleted);
  return filtered.sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export async function saveReseller(reseller: Reseller, activePeriod: string): Promise<Reseller> {
  const db = await getDB();
  const now = new Date().toISOString();
  const toSave: Reseller = { ...reseller, updatedAt: now };
  const tx = db.transaction(['resellers', 'syncQueue'], 'readwrite');
  await tx.objectStore('resellers').put(toSave);
  await tx.objectStore('syncQueue').put({
    queueId: `Q-RSL-${reseller.resellerId}`,
    entityType: 'RESELLER',
    entityId: reseller.resellerId,
    period: activePeriod,
    action: 'UPSERT',
    createdAt: now,
    status: 'PENDING',
  });
  await tx.done;
  return toSave;
}

export async function softDeleteResellers(resellerIds: string[], activePeriod: string): Promise<void> {
  if (resellerIds.length === 0) return;
  const db = await getDB();
  const now = new Date().toISOString();
  const tx = db.transaction(['resellers', 'syncQueue'], 'readwrite');
  for (const id of resellerIds) {
    const r = await tx.objectStore('resellers').get(id);
    if (!r) continue;
    await tx.objectStore('resellers').put({
      ...r,
      isDeleted: true,
      updatedAt: now,
    });
    await tx.objectStore('syncQueue').put({
      queueId: `Q-RSL-${id}`,
      entityType: 'RESELLER',
      entityId: id,
      period: activePeriod,
      action: 'UPSERT',
      createdAt: now,
      status: 'PENDING',
    });
  }
  await tx.done;
}

// ---------- Cart Draft ----------

export async function getCartDraft(): Promise<CartDraft> {
  const db = await getDB();
  const existing = await db.get('cartDraft', 'active');
  if (existing) return existing;
  return {
    id: 'active',
    priceTier: 'UMUM',
    resellerId: '',
    paymentMethod: 'Tunai',
    cashPaidInput: '',
    items: [],
    updatedAt: new Date().toISOString(),
  };
}

export async function saveCartDraft(draft: Omit<CartDraft, 'id' | 'updatedAt'>): Promise<void> {
  const db = await getDB();
  await db.put('cartDraft', {
    ...draft,
    id: 'active',
    updatedAt: new Date().toISOString(),
  });
}

// ---------- Atomic Checkout ----------

export interface CheckoutParams {
  priceTier: PriceTier;
  resellerId: string;
  paymentMethod: PaymentMethod;
  cashPaid: number;
  items: CartItem[];
}

export async function executeAtomicCheckout(params: CheckoutParams): Promise<{
  transaction: Transaction;
  items: TransactionItem[];
  mutations: StockMutation[];
}> {
  if (params.items.length === 0) {
    throw new Error('Keranjang masih kosong.');
  }

  const db = await getDB();
  const config = await getOrCreateConfig();
  const jakarta = getJakartaParts();
  const period = config.activePeriod || jakarta.period;
  const nowIso = new Date().toISOString();

  // Merge duplicate items in cart just in case
  const merged = new Map<string, number>();
  for (const item of params.items) {
    if (item.qty <= 0) continue;
    merged.set(item.productId, roundQty((merged.get(item.productId) ?? 0) + item.qty));
  }
  if (merged.size === 0) {
    throw new Error('Jumlah barang harus lebih dari 0.');
  }

  const tx = db.transaction(
    ['config', 'products', 'resellers', 'transactions', 'transactionItems', 'stockMutations', 'syncQueue', 'cartDraft'],
    'readwrite'
  );

  // Recalculate fresh stock inside the transaction
  const allProducts = await tx.objectStore('products').getAll();
  const productMap = new Map(allProducts.map((p) => [p.productId, p]));
  const periodMutations = await tx.objectStore('stockMutations').index('by-period').getAll(period);
  const stockMap = calculateStockMapFromMutations(allProducts, periodMutations, period);

  let resellerName = 'Umum';
  let resolvedResellerId = '';
  if (params.priceTier === 'RESELLER' && params.resellerId) {
    const r = await tx.objectStore('resellers').get(params.resellerId);
    if (r && !r.isDeleted) {
      resellerName = r.name;
      resolvedResellerId = r.resellerId;
    }
  }

  // Validate stock & compute totals
  let subtotalUmum = 0;
  let totalAmount = 0;
  let totalHpp = 0;
  let totalDiscountReseller = 0;

  const linePayloads: Array<{
    product: Product;
    qty: number;
    hargaDipakai: number;
    diskonReseller: number;
    lineSubtotal: number;
    lineHpp: number;
    lineProfit: number;
  }> = [];

  for (const [productId, qty] of merged.entries()) {
    const product = productMap.get(productId);
    if (!product || product.isDeleted) {
      throw new Error('Ada produk di keranjang yang sudah dihapus.');
    }
    const available = stockMap.get(productId) ?? product.stokAkhir;
    if (qty > available + 1e-6) {
      const unitLabel = product.unitType === 'WEIGHT' ? 'kg' : 'pcs';
      throw new Error(`Stok "${product.name}" tidak cukup (tersisa ${roundQty(available)} ${unitLabel}).`);
    }
    const hargaUmum = product.hargaJualAkhir;
    const isReseller = params.priceTier === 'RESELLER';
    const hargaDipakai = isReseller ? product.hargaReseller : hargaUmum;
    const diskonPerUnit = isReseller ? product.resellerDiscountNominal : 0;

    const lineUmum = roundRupiah(hargaUmum * qty);
    const lineSubtotal = roundRupiah(hargaDipakai * qty);
    const lineHpp = roundRupiah(product.hppPerUnit * qty);
    const lineProfit = roundRupiah(lineSubtotal - lineHpp);
    const lineDiskon = roundRupiah(diskonPerUnit * qty);

    subtotalUmum += lineUmum;
    totalAmount += lineSubtotal;
    totalHpp += lineHpp;
    totalDiscountReseller += lineDiskon;

    linePayloads.push({
      product,
      qty,
      hargaDipakai,
      diskonReseller: diskonPerUnit,
      lineSubtotal,
      lineHpp,
      lineProfit,
    });
  }

  subtotalUmum = roundRupiah(subtotalUmum);
  totalAmount = roundRupiah(totalAmount);
  totalHpp = roundRupiah(totalHpp);
  totalDiscountReseller = roundRupiah(totalDiscountReseller);
  const grossProfit = roundRupiah(totalAmount - totalHpp);

  const cashPaid = params.paymentMethod === 'Tunai' ? roundRupiah(params.cashPaid) : totalAmount;
  if (params.paymentMethod === 'Tunai' && cashPaid < totalAmount) {
    throw new Error('Nominal uang tunai kurang dari total belanja.');
  }
  const changeAmount = params.paymentMethod === 'Tunai' ? roundRupiah(Math.max(0, cashPaid - totalAmount)) : 0;

  // Next sequence ID per date
  const dateCompact = jakarta.dateCompact;
  const currentSeq = (config.txSeqByDate?.[dateCompact] ?? 0) + 1;
  const txId = generateTransactionId(config.deviceId, dateCompact, currentSeq);

  const newConfig: AppConfig = {
    ...config,
    txSeqByDate: {
      ...(config.txSeqByDate || {}),
      [dateCompact]: currentSeq,
    },
  };
  await tx.objectStore('config').put(newConfig);

  const transaction: Transaction = {
    txId,
    period,
    createdAt: nowIso,
    dateJakarta: jakarta.dateTimeLabel,
    deviceId: sanitizeDeviceId(config.deviceId),
    priceTier: params.priceTier,
    resellerId: resolvedResellerId,
    resellerName,
    paymentMethod: params.paymentMethod,
    subtotal: subtotalUmum,
    totalDiscountReseller,
    totalAmount,
    totalHpp,
    grossProfit,
    cashPaid,
    changeAmount,
    itemCount: linePayloads.length,
    syncStatus: 'PENDING',
  };
  await tx.objectStore('transactions').put(transaction);
  await tx.objectStore('syncQueue').put({
    queueId: `Q-TX-${txId}`,
    entityType: 'TRANSACTION',
    entityId: txId,
    period,
    action: 'APPEND',
    createdAt: nowIso,
    status: 'PENDING',
  });

  const savedItems: TransactionItem[] = [];
  const savedMutations: StockMutation[] = [];

  for (let i = 0; i < linePayloads.length; i++) {
    const line = linePayloads[i];
    const itemId = `${txId}-I${String(i + 1).padStart(2, '0')}`;
    const txItem: TransactionItem = {
      itemId,
      txId,
      period,
      productId: line.product.productId,
      productNameSnapshot: line.product.name,
      barcodeSnapshot: line.product.barcode,
      unitTypeSnapshot: line.product.unitType,
      unitLabelSnapshot: line.product.unitType === 'WEIGHT' ? 'kg' : 'pcs',
      qty: line.qty,
      hppPerUnitSnapshot: line.product.hppPerUnit,
      hargaUmumSnapshot: line.product.hargaJualAkhir,
      hargaDipakaiSnapshot: line.hargaDipakai,
      diskonResellerPerUnitSnapshot: line.diskonReseller,
      subtotal: line.lineSubtotal,
      totalHpp: line.lineHpp,
      labaKotor: line.lineProfit,
    };
    await tx.objectStore('transactionItems').put(txItem);
    await tx.objectStore('syncQueue').put({
      queueId: `Q-TXI-${itemId}`,
      entityType: 'TRANSACTION_ITEM',
      entityId: itemId,
      period,
      action: 'APPEND',
      createdAt: nowIso,
      status: 'PENDING',
    });
    savedItems.push(txItem);

    const opId = generateMutationOpId(config.deviceId);
    const saleMut: StockMutation = {
      opId,
      period,
      productId: line.product.productId,
      productNameSnapshot: line.product.name,
      mutationType: 'SALE',
      qtyDelta: roundQty(-line.qty),
      referenceId: txId,
      deviceId: sanitizeDeviceId(config.deviceId),
      note: `Penjualan ${params.priceTier === 'RESELLER' ? `(${resellerName})` : 'Umum'}`,
      createdAt: nowIso,
      syncStatus: 'PENDING',
    };
    await tx.objectStore('stockMutations').put(saleMut);
    await tx.objectStore('syncQueue').put({
      queueId: `Q-MUT-${opId}`,
      entityType: 'STOCK_MUTATION',
      entityId: opId,
      period,
      action: 'APPEND',
      createdAt: nowIso,
      status: 'PENDING',
    });
    savedMutations.push(saleMut);

    const nextStock = roundQty((stockMap.get(line.product.productId) ?? line.product.stokAkhir) - line.qty);
    await tx.objectStore('products').put({
      ...line.product,
      stokAkhir: nextStock,
    });
  }

  // Clear cart draft atomically
  await tx.objectStore('cartDraft').put({
    id: 'active',
    priceTier: 'UMUM',
    resellerId: '',
    paymentMethod: 'Tunai',
    cashPaidInput: '',
    items: [],
    updatedAt: nowIso,
  });

  await tx.done;

  return {
    transaction,
    items: savedItems,
    mutations: savedMutations,
  };
}

// ---------- Queries ----------

export async function getTransactionsByPeriod(period: string): Promise<Transaction[]> {
  const db = await getDB();
  const list = await db.getAllFromIndex('transactions', 'by-period', period);
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getTransactionItemsByPeriod(period: string): Promise<TransactionItem[]> {
  const db = await getDB();
  return db.getAllFromIndex('transactionItems', 'by-period', period);
}

export async function getStockMutationsByPeriod(period: string): Promise<StockMutation[]> {
  const db = await getDB();
  const list = await db.getAllFromIndex('stockMutations', 'by-period', period);
  return list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getExpenseForPeriod(period: string): Promise<MonthlyExpense> {
  const db = await getDB();
  const existing = await db.get('expenses', period);
  if (existing) return existing;
  return {
    period,
    amount: 0,
    notes: '',
    updatedAt: new Date().toISOString(),
  };
}

export async function saveExpenseForPeriod(period: string, amount: number, notes: string): Promise<MonthlyExpense> {
  const db = await getDB();
  const now = new Date().toISOString();
  const record: MonthlyExpense = {
    period,
    amount: roundRupiah(Math.max(0, amount)),
    notes: notes.trim(),
    updatedAt: now,
  };
  const tx = db.transaction(['expenses', 'syncQueue'], 'readwrite');
  await tx.objectStore('expenses').put(record);
  await tx.objectStore('syncQueue').put({
    queueId: `Q-EXP-${period}`,
    entityType: 'EXPENSE',
    entityId: period,
    period,
    action: 'UPSERT',
    createdAt: now,
    status: 'PENDING',
  });
  await tx.done;
  return record;
}

export async function getClosingLogForTargetPeriod(toPeriod: string): Promise<ClosingLog | null> {
  const db = await getDB();
  const all = await db.getAll('closingLogs');
  return all.find((c) => c.toPeriod === toPeriod) ?? null;
}

export async function getAllClosingLogs(): Promise<ClosingLog[]> {
  const db = await getDB();
  return db.getAll('closingLogs');
}

export async function getAllPeriodSheets(): Promise<PeriodSheetRecord[]> {
  const db = await getDB();
  return db.getAll('periodSheets');
}

export async function getPeriodSheet(period: string): Promise<PeriodSheetRecord | undefined> {
  const db = await getDB();
  return db.get('periodSheets', period);
}

export async function savePeriodSheet(record: PeriodSheetRecord): Promise<void> {
  const db = await getDB();
  await db.put('periodSheets', record);
}

export async function getPendingSyncQueue(): Promise<SyncQueueItem[]> {
  const db = await getDB();
  return db.getAll('syncQueue');
}

export async function removeFromSyncQueue(queueIds: string[]): Promise<void> {
  if (queueIds.length === 0) return;
  const db = await getDB();
  const tx = db.transaction('syncQueue', 'readwrite');
  for (const id of queueIds) {
    await tx.store.delete(id);
  }
  await tx.done;
}

export async function queueAllLocalDataForCloudMigration(activePeriod: string): Promise<number> {
  const db = await getDB();
  const now = new Date().toISOString();
  const [products, resellers, transactions, items, mutations, expense, config] = await Promise.all([
    db.getAll('products'),
    db.getAll('resellers'),
    db.getAllFromIndex('transactions', 'by-period', activePeriod),
    db.getAllFromIndex('transactionItems', 'by-period', activePeriod),
    db.getAllFromIndex('stockMutations', 'by-period', activePeriod),
    db.get('expenses', activePeriod),
    getOrCreateConfig(),
  ]);

  const tx = db.transaction('syncQueue', 'readwrite');
  let count = 0;

  if (config.storeId) {
    await tx.store.put({
      queueId: `Q-STR-${config.storeId}`,
      entityType: 'STORE_PROFILE',
      entityId: config.storeId,
      period: activePeriod,
      action: 'UPSERT',
      createdAt: now,
      status: 'PENDING',
    });
    count++;
  }

  for (const p of products) {
    await tx.store.put({
      queueId: `Q-PRD-${p.productId}`,
      entityType: 'PRODUCT',
      entityId: p.productId,
      period: activePeriod,
      action: 'UPSERT',
      createdAt: now,
      status: 'PENDING',
    });
    count++;
  }
  for (const r of resellers) {
    await tx.store.put({
      queueId: `Q-RSL-${r.resellerId}`,
      entityType: 'RESELLER',
      entityId: r.resellerId,
      period: activePeriod,
      action: 'UPSERT',
      createdAt: now,
      status: 'PENDING',
    });
    count++;
  }
  for (const t of transactions) {
    await tx.store.put({
      queueId: `Q-TX-${t.txId}`,
      entityType: 'TRANSACTION',
      entityId: t.txId,
      period: activePeriod,
      action: 'APPEND',
      createdAt: now,
      status: 'PENDING',
    });
    count++;
  }
  for (const item of items) {
    await tx.store.put({
      queueId: `Q-TXI-${item.itemId}`,
      entityType: 'TRANSACTION_ITEM',
      entityId: item.itemId,
      period: activePeriod,
      action: 'APPEND',
      createdAt: now,
      status: 'PENDING',
    });
    count++;
  }
  for (const m of mutations) {
    await tx.store.put({
      queueId: `Q-MUT-${m.opId}`,
      entityType: 'STOCK_MUTATION',
      entityId: m.opId,
      period: activePeriod,
      action: 'APPEND',
      createdAt: now,
      status: 'PENDING',
    });
    count++;
  }
  if (expense && expense.amount > 0) {
    await tx.store.put({
      queueId: `Q-EXP-${activePeriod}`,
      entityType: 'EXPENSE',
      entityId: activePeriod,
      period: activePeriod,
      action: 'UPSERT',
      createdAt: now,
      status: 'PENDING',
    });
    count++;
  }
  await tx.done;
  return count;
}

// ---------- Idempotent Monthly Rotation & Carry-Over ----------

export async function performLocalPeriodRotation(
  fromPeriod: string,
  toPeriod: string
): Promise<{ alreadyClosed: boolean; closingLog: ClosingLog }> {
  const closingKey = buildClosingKey(fromPeriod, toPeriod);
  const db = await getDB();
  const existingLog = await db.get('closingLogs', closingKey);
  if (existingLog) {
    await updateConfig({ activePeriod: toPeriod });
    return { alreadyClosed: true, closingLog: existingLog };
  }

  const config = await getOrCreateConfig();
  const now = new Date().toISOString();
  const [products, prevTransactions, prevMutations, prevExpense, prevClosing] = await Promise.all([
    db.getAll('products'),
    db.getAllFromIndex('transactions', 'by-period', fromPeriod),
    db.getAllFromIndex('stockMutations', 'by-period', fromPeriod),
    getExpenseForPeriod(fromPeriod),
    getClosingLogForTargetPeriod(fromPeriod),
  ]);

  const stockMap = calculateStockMapFromMutations(products, prevMutations, fromPeriod);
  const prevSummary = buildPeriodSummary(
    fromPeriod,
    prevTransactions,
    prevExpense.amount,
    prevClosing?.snapshot ?? null
  );

  const snapshot = {
    fromPeriod,
    closingKey,
    modalHpp: prevSummary.modalHpp,
    omzet: prevSummary.omzet,
    labaKotor: prevSummary.labaKotor,
    bebanOperasional: prevSummary.bebanOperasional,
    labaBersih: prevSummary.labaBersih,
    closedAt: now,
    closedByDevice: sanitizeDeviceId(config.deviceId),
  };

  const closingLog: ClosingLog = {
    closingKey,
    fromPeriod,
    toPeriod,
    snapshot,
    createdAt: now,
    deviceId: sanitizeDeviceId(config.deviceId),
  };

  const tx = db.transaction(['products', 'stockMutations', 'closingLogs', 'config', 'syncQueue'], 'readwrite');

  for (const p of products) {
    const endingStock = roundQty(stockMap.get(p.productId) ?? p.stokAkhir);
    const updatedProduct: Product = {
      ...p,
      stokAwalBulan: endingStock,
      stokAkhir: endingStock,
      period: toPeriod,
      updatedAt: now,
    };
    await tx.objectStore('products').put(updatedProduct);

    if (!p.isDeleted) {
      const openOpId = generateOpeningOpId(closingKey, p.productId);
      const alreadyExists = await tx.objectStore('stockMutations').get(openOpId);
      if (!alreadyExists) {
        const openingMut: StockMutation = {
          opId: openOpId,
          period: toPeriod,
          productId: p.productId,
          productNameSnapshot: p.name,
          mutationType: 'OPENING',
          qtyDelta: endingStock,
          referenceId: closingKey,
          deviceId: sanitizeDeviceId(config.deviceId),
          note: `Carry-over saldo akhir ${fromPeriod}`,
          createdAt: now,
          syncStatus: 'PENDING',
        };
        await tx.objectStore('stockMutations').put(openingMut);
        await tx.objectStore('syncQueue').put({
          queueId: `Q-MUT-${openOpId}`,
          entityType: 'STOCK_MUTATION',
          entityId: openOpId,
          period: toPeriod,
          action: 'APPEND',
          createdAt: now,
          status: 'PENDING',
        });
      }
      await tx.objectStore('syncQueue').put({
        queueId: `Q-PRD-${p.productId}`,
        entityType: 'PRODUCT',
        entityId: p.productId,
        period: toPeriod,
        action: 'UPSERT',
        createdAt: now,
        status: 'PENDING',
      });
    }
  }

  await tx.objectStore('closingLogs').put(closingLog);
  await tx.objectStore('syncQueue').put({
    queueId: `Q-CLS-${closingKey}`,
    entityType: 'CLOSING',
    entityId: closingKey,
    period: toPeriod,
    action: 'APPEND',
    createdAt: now,
    status: 'PENDING',
  });

  await tx.objectStore('config').put({
    ...config,
    activePeriod: toPeriod,
  });

  await tx.done;
  return { alreadyClosed: false, closingLog };
}

export async function getAvailablePeriods(): Promise<string[]> {
  const db = await getDB();
  const [config, txs, muts, logs] = await Promise.all([
    getOrCreateConfig(),
    db.getAll('transactions'),
    db.getAll('stockMutations'),
    db.getAll('closingLogs'),
  ]);
  const set = new Set<string>([config.activePeriod, getCurrentPeriodJakarta()]);
  for (const t of txs) set.add(t.period);
  for (const m of muts) set.add(m.period);
  for (const l of logs) {
    set.add(l.fromPeriod);
    set.add(l.toPeriod);
  }
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}

export async function getExportBundleForPeriod(period: string) {
  const db = await getDB();
  const [config, products, resellers, transactions, items, mutations, expense, closingLog] =
    await Promise.all([
      getOrCreateConfig(),
      getAllProducts(false),
      getAllResellers(false),
      getTransactionsByPeriod(period),
      getTransactionItemsByPeriod(period),
      getStockMutationsByPeriod(period),
      getExpenseForPeriod(period),
      getClosingLogForTargetPeriod(period),
    ]);

  // Ensure stocks reflect this period's mutations accurately
  const stockMap = calculateStockMapFromMutations(products, mutations, period);
  const productsWithPeriodStock = products.map((p) => ({
    ...p,
    stokAkhir: roundQty(stockMap.get(p.productId) ?? p.stokAkhir),
  }));

  const summary = buildPeriodSummary(
    period,
    transactions,
    expense.amount,
    closingLog?.snapshot ?? null
  );

  // Also grab any extra deleted products that have historical rows in DB? Keep active products cleanly.
  const allSyncPending = await db.count('syncQueue');

  return {
    config,
    period,
    summary,
    products: productsWithPeriodStock,
    resellers,
    transactions,
    items,
    mutations,
    expense,
    closingLog,
    pendingCount: allSyncPending,
    queueNonce: generateShortUid(4),
  };
}

export async function upsertPulledRecords(payload: {
  products: Product[];
  resellers: Reseller[];
  transactions: Transaction[];
  items: TransactionItem[];
  mutations: StockMutation[];
  activePeriod: string;
}): Promise<{
  mergedProducts: number;
  mergedResellers: number;
  mergedTransactions: number;
  mergedMutations: number;
}> {
  const db = await getDB();
  let mergedProducts = 0;
  let mergedResellers = 0;
  let mergedTransactions = 0;
  let mergedMutations = 0;

  const tx = db.transaction(
    ['products', 'resellers', 'transactions', 'transactionItems', 'stockMutations'],
    'readwrite'
  );

  // Products: LWW on metadata using updatedAt (stock recalculated after)
  for (const remote of payload.products) {
    const local = await tx.objectStore('products').get(remote.productId);
    if (!local || (remote.updatedAt && remote.updatedAt > (local.updatedAt || ''))) {
      await tx.objectStore('products').put({
        ...remote,
        stokAkhir: local?.stokAkhir ?? remote.stokAkhir,
      });
      mergedProducts++;
    }
  }

  // Resellers: LWW on metadata using updatedAt
  for (const remote of payload.resellers) {
    const local = await tx.objectStore('resellers').get(remote.resellerId);
    if (!local || (remote.updatedAt && remote.updatedAt > (local.updatedAt || ''))) {
      await tx.objectStore('resellers').put(remote);
      mergedResellers++;
    }
  }

  // Transactions: append-only deduplicated by txId
  for (const remote of payload.transactions) {
    const local = await tx.objectStore('transactions').get(remote.txId);
    if (!local) {
      await tx.objectStore('transactions').put({ ...remote, syncStatus: 'SYNCED' });
      mergedTransactions++;
    }
  }

  // TransactionItems: append-only deduplicated by itemId
  for (const remote of payload.items) {
    const local = await tx.objectStore('transactionItems').get(remote.itemId);
    if (!local) {
      await tx.objectStore('transactionItems').put(remote);
    }
  }

  // StockMutations: append-only deduplicated by opId
  for (const remote of payload.mutations) {
    const local = await tx.objectStore('stockMutations').get(remote.opId);
    if (!local) {
      await tx.objectStore('stockMutations').put({ ...remote, syncStatus: 'SYNCED' });
      mergedMutations++;
    }
  }

  await tx.done;
  await recalculateStocksForPeriod(payload.activePeriod);

  return { mergedProducts, mergedResellers, mergedTransactions, mergedMutations };
}

export async function markTransactionsAndMutationsSynced(txIds: string[], opIds: string[]): Promise<void> {
  const db = await getDB();
  const tx = db.transaction(['transactions', 'stockMutations'], 'readwrite');
  for (const id of txIds) {
    const row = await tx.objectStore('transactions').get(id);
    if (row) await tx.objectStore('transactions').put({ ...row, syncStatus: 'SYNCED' });
  }
  for (const id of opIds) {
    const row = await tx.objectStore('stockMutations').get(id);
    if (row) await tx.objectStore('stockMutations').put({ ...row, syncStatus: 'SYNCED' });
  }
  await tx.done;
}
