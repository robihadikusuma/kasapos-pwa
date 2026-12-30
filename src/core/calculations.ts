import {
  LastEditedField,
  PackLabel,
  PeriodSummary,
  Product,
  ResellerDiscountType,
  StockMutation,
  Transaction,
  TransactionItem,
  UnitType,
  CarryOverSnapshot,
} from './types';

export const JAKARTA_TZ = 'Asia/Jakarta';

/**
 * Consistent centralized Rupiah rounding.
 */
export function roundRupiah(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value);
}

/**
 * Consistent decimal quantity rounding (3 decimals for kg weights).
 */
export function roundQty(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

export function formatRupiah(value: number): string {
  const rounded = roundRupiah(value);
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(rounded);
}

export function formatNumber(value: number, maxDecimals = 3): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxDecimals,
  }).format(value);
}

export function formatQtyWithUnit(qty: number, unitType: UnitType): string {
  const label = unitType === 'WEIGHT' ? 'kg' : 'pcs';
  return `${formatNumber(roundQty(qty), unitType === 'WEIGHT' ? 3 : 0)} ${label}`;
}

export function getJakartaParts(date: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour,
    minute: map.minute,
    second: map.second,
    period: `${map.year}-${map.month}`,
    dateCompact: `${map.year}${map.month}${map.day}`,
    dateIso: `${map.year}-${map.month}-${map.day}`,
    dateTimeLabel: `${map.year}-${map.month}-${map.day} ${hour}:${map.minute}:${map.second} WIB`,
  };
}

export function getCurrentPeriodJakarta(): string {
  return getJakartaParts().period;
}

export function getTodayCompactJakarta(): string {
  return getJakartaParts().dateCompact;
}

export function getTodayDateJakarta(): string {
  return getJakartaParts().dateIso;
}

export function getSpreadsheetNameForPeriod(period: string): string {
  return `Database_Pos_laporan_${period}`;
}

export function getPreviousPeriod(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return period;
  const d = new Date(Date.UTC(y, m - 2, 1));
  const py = d.getUTCFullYear();
  const pm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${py}-${pm}`;
}

export function getNextPeriod(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return period;
  const d = new Date(Date.UTC(y, m, 1));
  const ny = d.getUTCFullYear();
  const nm = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${ny}-${nm}`;
}

export function buildClosingKey(fromPeriod: string, toPeriod: string): string {
  return `${fromPeriod}->${toPeriod}`;
}

export function generatePeriodLabelID(period: string): string {
  const [y, m] = period.split('-').map(Number);
  if (!y || !m) return period;
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  return `${months[m - 1] ?? m} ${y}`;
}

export function sanitizeDeviceId(raw: string): string {
  const cleaned = raw.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return cleaned || 'HP1';
}

export function generateShortUid(length = 6): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(length);
    crypto.getRandomValues(arr);
    for (let i = 0; i < length; i++) {
      out += chars[arr[i] % chars.length];
    }
    return out;
  }
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function generateInternalBarcode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `INT-${num}`;
}

export function generateProductId(deviceId: string): string {
  return `PRD-${sanitizeDeviceId(deviceId)}-${Date.now().toString(36).toUpperCase()}-${generateShortUid(3)}`;
}

export function generateResellerId(existingIds: string[]): string {
  let maxNum = 0;
  for (const id of existingIds) {
    const m = /^RSL-(\d+)$/i.exec(id);
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `RSL-${String(maxNum + 1).padStart(3, '0')}`;
}

export function generateTransactionId(deviceId: string, dateCompact: string, seq: number): string {
  return `TX-${sanitizeDeviceId(deviceId)}-${dateCompact}-${String(seq).padStart(4, '0')}`;
}

export function generateMutationOpId(deviceId: string): string {
  const uuidPart =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 12).toUpperCase()
      : `${Date.now().toString(36).toUpperCase()}-${generateShortUid(6)}`;
  return `OP-${sanitizeDeviceId(deviceId)}-${uuidPart}`;
}

export function generateOpeningOpId(closingKey: string, productId: string): string {
  return `OP-OPEN-${closingKey}-${productId}`;
}

export function normalizeWhatsApp(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = '62' + digits.slice(1);
  } else if (digits.startsWith('8')) {
    digits = '62' + digits;
  } else if (!digits.startsWith('62')) {
    // Keep digits as-is if international number
  }
  return digits;
}

export interface PricingInput {
  unitType: UnitType;
  packLabel: PackLabel;
  unitMultiplier: number;
  hppPack: number;
  planProfit: number;
  hargaJualAkhir: number;
  lastEditedField: LastEditedField;
  resellerDiscountType: ResellerDiscountType;
  resellerDiscountValue: number;
}

export interface PricingOutput {
  unitMultiplier: number;
  hppPerUnit: number;
  planProfit: number;
  hargaJualAkhir: number;
  maxResellerDiscountNominal: number;
  resellerDiscountType: ResellerDiscountType;
  resellerDiscountValue: number;
  resellerDiscountNominal: number;
  hargaReseller: number;
  isResellerDiscountLocked: boolean;
  wasDiscountClamped: boolean;
}

/**
 * Centralized 2-way pricing calculation (anti infinite loop via lastEditedField).
 * Enforces reseller discount strictly <= 50% of profit per unit/kg.
 * If profit <= 0, locks reseller discount to 0.
 */
export function calculateProductPricing(input: PricingInput): PricingOutput {
  const safeMultiplier =
    input.unitType === 'WEIGHT' || input.packLabel === 'Satuan'
      ? 1
      : Math.max(1, Math.round(Number(input.unitMultiplier) || 1));

  const safeHppPack = Math.max(0, Number(input.hppPack) || 0);
  const hppPerUnit = roundRupiah(safeHppPack / safeMultiplier);

  let planProfit = Number(input.planProfit) || 0;
  let hargaJualAkhir = Number(input.hargaJualAkhir) || 0;

  if (input.lastEditedField === 'profit') {
    planProfit = roundRupiah(planProfit);
    hargaJualAkhir = Math.max(0, roundRupiah(hppPerUnit + planProfit));
  } else {
    hargaJualAkhir = Math.max(0, roundRupiah(hargaJualAkhir));
    planProfit = roundRupiah(hargaJualAkhir - hppPerUnit);
  }

  const isResellerDiscountLocked = planProfit <= 0;
  const maxResellerDiscountNominal = isResellerDiscountLocked
    ? 0
    : roundRupiah(planProfit * 0.5);

  let safeType = input.resellerDiscountType;
  let safeVal = Math.max(0, Number(input.resellerDiscountValue) || 0);
  let wasDiscountClamped = false;
  let nominal = 0;

  if (isResellerDiscountLocked) {
    safeVal = 0;
    nominal = 0;
  } else if (safeType === 'PERCENT') {
    if (safeVal > 50) {
      safeVal = 50;
      wasDiscountClamped = true;
    }
    nominal = roundRupiah(planProfit * (safeVal / 100));
    if (nominal > maxResellerDiscountNominal) {
      nominal = maxResellerDiscountNominal;
      wasDiscountClamped = true;
    }
  } else {
    safeVal = roundRupiah(safeVal);
    if (safeVal > maxResellerDiscountNominal) {
      safeVal = maxResellerDiscountNominal;
      wasDiscountClamped = true;
    }
    nominal = safeVal;
  }

  const hargaReseller = Math.max(0, roundRupiah(hargaJualAkhir - nominal));

  return {
    unitMultiplier: safeMultiplier,
    hppPerUnit,
    planProfit,
    hargaJualAkhir,
    maxResellerDiscountNominal,
    resellerDiscountType: safeType,
    resellerDiscountValue: safeVal,
    resellerDiscountNominal: nominal,
    hargaReseller,
    isResellerDiscountLocked,
    wasDiscountClamped,
  };
}

/**
 * Recalculates stock per product for a specific period from Mutasi_Stok (append-only source of truth).
 * Falls back to product.stokAwalBulan if no mutations exist at all for that product in the period.
 */
export function calculateStockMapFromMutations(
  products: Product[],
  mutations: StockMutation[],
  period?: string
): Map<string, number> {
  const map = new Map<string, number>();
  const filtered = period ? mutations.filter((m) => m.period === period) : mutations;
  const seenProductsWithMutation = new Set<string>();

  for (const mut of filtered) {
    seenProductsWithMutation.add(mut.productId);
    const prev = map.get(mut.productId) ?? 0;
    map.set(mut.productId, roundQty(prev + mut.qtyDelta));
  }

  for (const p of products) {
    if (!seenProductsWithMutation.has(p.productId)) {
      map.set(p.productId, roundQty(p.stokAwalBulan));
    }
  }

  return map;
}

export function buildPeriodSummary(
  period: string,
  transactions: Transaction[],
  expenseAmount: number,
  carryOver: CarryOverSnapshot | null
): PeriodSummary {
  const periodTx = transactions.filter((t) => t.period === period);
  let omzet = 0;
  let modalHpp = 0;
  let labaKotor = 0;

  const byPaymentMethod: PeriodSummary['byPaymentMethod'] = {
    Tunai: { count: 0, total: 0 },
    QRIS: { count: 0, total: 0 },
    Transfer: { count: 0, total: 0 },
  };

  const byPriceTier: PeriodSummary['byPriceTier'] = {
    UMUM: { count: 0, total: 0 },
    RESELLER: { count: 0, total: 0 },
  };

  for (const tx of periodTx) {
    omzet += tx.totalAmount;
    modalHpp += tx.totalHpp;
    labaKotor += tx.grossProfit;

    if (byPaymentMethod[tx.paymentMethod]) {
      byPaymentMethod[tx.paymentMethod].count += 1;
      byPaymentMethod[tx.paymentMethod].total += tx.totalAmount;
    }
    if (byPriceTier[tx.priceTier]) {
      byPriceTier[tx.priceTier].count += 1;
      byPriceTier[tx.priceTier].total += tx.totalAmount;
    }
  }

  omzet = roundRupiah(omzet);
  modalHpp = roundRupiah(modalHpp);
  labaKotor = roundRupiah(labaKotor);
  const bebanOperasional = roundRupiah(Math.max(0, expenseAmount));
  const labaBersih = roundRupiah(labaKotor - bebanOperasional);

  return {
    period,
    carryOver,
    omzet,
    modalHpp,
    labaKotor,
    bebanOperasional,
    labaBersih,
    txCount: periodTx.length,
    byPaymentMethod,
    byPriceTier,
  };
}

export function getProductStatus(product: Product, defaultMinStock: number): 'Habis' | 'Menipis' | 'Aman' {
  const threshold = product.minStock > 0 ? product.minStock : defaultMinStock;
  if (product.stokAkhir <= 0) return 'Habis';
  if (threshold > 0 && product.stokAkhir <= threshold) return 'Menipis';
  return 'Aman';
}

export type SalesSortKey = 'qty' | 'omzet' | 'laba';

export interface SalesRankingRow {
  rank: number;
  productId: string;
  productName: string;
  barcode: string;
  unitType: UnitType;
  unitLabel: 'pcs' | 'kg';
  totalSold: number;
  totalOmzet: number;
  totalLaba: number;
  receiptCount: number;
}

/**
 * Builds item sales rankings strictly from Detail_Transaksi (not stock deltas),
 * including ALL active master products (even 0 sales) so slow/non-moving items stay visible.
 * Split by unit type (UNIT / pcs vs WEIGHT / kg) so rankings never mix units.
 */
export function buildSalesRankingsByUnit(
  products: Product[],
  items: TransactionItem[],
  sortBy: SalesSortKey = 'qty'
): { unitRows: SalesRankingRow[]; weightRows: SalesRankingRow[] } {
  type Acc = {
    productId: string;
    productName: string;
    barcode: string;
    unitType: UnitType;
    unitLabel: 'pcs' | 'kg';
    totalSold: number;
    totalOmzet: number;
    totalLaba: number;
    txIds: Set<string>;
  };

  const map = new Map<string, Acc>();

  for (const p of products) {
    if (p.isDeleted) continue;
    map.set(p.productId, {
      productId: p.productId,
      productName: p.name,
      barcode: p.barcode,
      unitType: p.unitType,
      unitLabel: p.unitType === 'WEIGHT' ? 'kg' : 'pcs',
      totalSold: 0,
      totalOmzet: 0,
      totalLaba: 0,
      txIds: new Set<string>(),
    });
  }

  for (const item of items) {
    const entry = map.get(item.productId);
    if (!entry) continue;
    entry.totalSold = roundQty(entry.totalSold + (Number(item.qty) || 0));
    entry.totalOmzet = roundRupiah(entry.totalOmzet + (Number(item.subtotal) || 0));
    entry.totalLaba = roundRupiah(entry.totalLaba + (Number(item.labaKotor) || 0));
    if (item.txId) {
      entry.txIds.add(item.txId);
    }
  }

  const compare = (a: Acc, b: Acc): number => {
    const primaryA = sortBy === 'qty' ? a.totalSold : sortBy === 'omzet' ? a.totalOmzet : a.totalLaba;
    const primaryB = sortBy === 'qty' ? b.totalSold : sortBy === 'omzet' ? b.totalOmzet : b.totalLaba;
    if (primaryB !== primaryA) return primaryB - primaryA;
    if (b.totalOmzet !== a.totalOmzet) return b.totalOmzet - a.totalOmzet;
    return a.productName.localeCompare(b.productName, 'id');
  };

  const toRanked = (list: Acc[]): SalesRankingRow[] =>
    list.sort(compare).map((r, idx) => ({
      rank: idx + 1,
      productId: r.productId,
      productName: r.productName,
      barcode: r.barcode,
      unitType: r.unitType,
      unitLabel: r.unitLabel,
      totalSold: r.totalSold,
      totalOmzet: r.totalOmzet,
      totalLaba: r.totalLaba,
      receiptCount: r.txIds.size,
    }));

  const unitAcc: Acc[] = [];
  const weightAcc: Acc[] = [];
  for (const entry of map.values()) {
    if (entry.unitType === 'WEIGHT') {
      weightAcc.push(entry);
    } else {
      unitAcc.push(entry);
    }
  }

  return {
    unitRows: toRanked(unitAcc),
    weightRows: toRanked(weightAcc),
  };
}

export type StockPriorityStatus = 'HABIS' | 'MENIPIS' | 'AMAN';

export interface StockPriorityRow {
  rank: number;
  productId: string;
  productName: string;
  barcode: string;
  unitType: UnitType;
  unitLabel: 'pcs' | 'kg';
  stokAkhir: number;
  minStock: number;
  stockRatio: number | null;
  status: StockPriorityStatus;
  needsRestock: boolean;
}

const STATUS_URGENCY_ORDER: Record<StockPriorityStatus, number> = {
  HABIS: 0,
  MENIPIS: 1,
  AMAN: 2,
};

/**
 * Ranks all active products by restock urgency (most urgent first):
 * 1) Status group: HABIS (<= 0) < MENIPIS (<= minStock) < AMAN
 * 2) Within group: remaining stock ratio (stokAkhir / minStock), falling back to raw stokAkhir when minStock is unset (<= 0)
 * 3) Alphabetical productName tie-breaker
 */
export function buildStockPriorityRows(
  products: Product[],
  defaultMinStock: number
): StockPriorityRow[] {
  const rows: Omit<StockPriorityRow, 'rank'>[] = [];

  for (const p of products) {
    if (p.isDeleted) continue;
    const stokAkhir = roundQty(p.stokAkhir);
    const effectiveMin =
      p.minStock > 0 ? p.minStock : defaultMinStock > 0 ? defaultMinStock : 0;

    let status: StockPriorityStatus = 'AMAN';
    if (stokAkhir <= 0) {
      status = 'HABIS';
    } else if (effectiveMin > 0 && stokAkhir <= effectiveMin) {
      status = 'MENIPIS';
    }

    const stockRatio = effectiveMin > 0 ? stokAkhir / effectiveMin : null;

    rows.push({
      productId: p.productId,
      productName: p.name,
      barcode: p.barcode,
      unitType: p.unitType,
      unitLabel: p.unitType === 'WEIGHT' ? 'kg' : 'pcs',
      stokAkhir,
      minStock: effectiveMin,
      stockRatio,
      status,
      needsRestock: status !== 'AMAN',
    });
  }

  rows.sort((a, b) => {
    const orderDiff = STATUS_URGENCY_ORDER[a.status] - STATUS_URGENCY_ORDER[b.status];
    if (orderDiff !== 0) return orderDiff;

    if (a.stockRatio !== null && b.stockRatio !== null) {
      if (Math.abs(a.stockRatio - b.stockRatio) > 1e-9) {
        return a.stockRatio - b.stockRatio;
      }
    } else if (a.stokAkhir !== b.stokAkhir) {
      return a.stokAkhir - b.stokAkhir;
    }

    if (a.stokAkhir !== b.stokAkhir) {
      return a.stokAkhir - b.stokAkhir;
    }

    return a.productName.localeCompare(b.productName, 'id');
  });

  return rows.map((r, idx) => ({
    ...r,
    rank: idx + 1,
  }));
}



