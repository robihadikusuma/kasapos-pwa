import {
  ConnectionTestResult,
  CustomerType,
  PaymentMethod,
  Product,
  Reseller,
  Transaction,
  TransactionItem,
  UpsertProductPayload,
} from '../types/pos';

function buildUrl(baseUrl: string, params: Record<string, string>): string {
  const cleanBase = baseUrl.trim();
  const u = new URL(cleanBase);
  Object.entries(params).forEach(([k, v]) => {
    u.searchParams.set(k, v);
  });
  return u.toString();
}

function getField(row: Record<string, unknown>, candidates: string[]): unknown {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    if (cand in row && row[cand] !== undefined && row[cand] !== null) return row[cand];
    const lower = cand.toLowerCase();
    const matched = keys.find((k) => k.toLowerCase() === lower);
    if (matched && row[matched] !== undefined && row[matched] !== null) return row[matched];
  }
  return undefined;
}

function toNum(val: unknown, fallback = 0): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const cleaned = val.replace(/[^0-9.-]/g, '');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toStr(val: unknown, fallback = ''): string {
  if (val === undefined || val === null) return fallback;
  return String(val).trim();
}

function normalizeProduct(row: Record<string, unknown>): Product | null {
  const barcode = toStr(getField(row, ['Barcode', 'barcode', 'kode', 'sku', 'code']));
  if (!barcode) return null;
  const nama = toStr(
    getField(row, ['Nama_Produk', 'nama_produk', 'nama', 'name', 'product_name', 'title']),
    barcode
  );
  return {
    Barcode: barcode,
    Nama_Produk: nama,
    Harga_Modal: toNum(getField(row, ['Harga_Modal', 'harga_modal', 'modal', 'hpp', 'cost', 'buy_price'])),
    Harga_Umum: toNum(getField(row, ['Harga_Umum', 'harga_umum', 'umum', 'harga', 'price', 'retail_price'])),
    Harga_Reseller: toNum(
      getField(row, ['Harga_Reseller', 'harga_reseller', 'reseller_price', 'grosir', 'harga_grosir'])
    ),
    Stok: toNum(getField(row, ['Stok', 'stok', 'stock', 'qty', 'jumlah'])),
    updatedAt: toStr(getField(row, ['Updated_At', 'updated_at', 'updatedAt', 'timestamp'])) || undefined,
  };
}

function normalizeReseller(row: Record<string, unknown>): Reseller | null {
  const id = toStr(getField(row, ['ID_Reseller', 'id_reseller', 'id', 'kode_reseller', 'reseller_id']));
  const nama = toStr(getField(row, ['Nama_Reseller', 'nama_reseller', 'nama', 'name']));
  if (!id && !nama) return null;
  return {
    ID_Reseller: id || nama,
    Nama_Reseller: nama || id,
    No_HP: toStr(getField(row, ['No_HP', 'no_hp', 'hp', 'phone', 'telepon', 'wa', 'whatsapp'])),
    updatedAt: toStr(getField(row, ['Updated_At', 'updated_at', 'updatedAt'])) || undefined,
  };
}

function parseItems(rawItems: unknown): TransactionItem[] {
  if (!rawItems) return [];
  let arr: unknown[] = [];
  if (Array.isArray(rawItems)) {
    arr = rawItems;
  } else if (typeof rawItems === 'string') {
    try {
      const parsed = JSON.parse(rawItems);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      return [];
    }
  }
  return arr
    .filter((x): x is Record<string, unknown> => Boolean(x) && typeof x === 'object')
    .map((item) => {
      const qty = toNum(getField(item, ['qty', 'Qty', 'jumlah', 'quantity']), 1);
      const hargaSatuan = toNum(
        getField(item, ['harga_satuan', 'harga', 'price', 'Harga_Satuan', 'unit_price']),
        0
      );
      const hargaModal = toNum(
        getField(item, ['harga_modal', 'modal', 'hpp', 'Harga_Modal', 'cost']),
        0
      );
      const subtotal = toNum(getField(item, ['subtotal', 'Subtotal', 'total']), qty * hargaSatuan);
      const hppSubtotal = toNum(
        getField(item, ['hpp_subtotal', 'modal_subtotal', 'total_modal', 'hpp']),
        qty * hargaModal
      );
      return {
        Barcode: toStr(getField(item, ['Barcode', 'barcode', 'kode'])),
        Nama_Produk: toStr(getField(item, ['Nama_Produk', 'nama_produk', 'nama', 'name']), '-'),
        qty,
        harga_satuan: hargaSatuan,
        harga_modal: hargaModal,
        subtotal,
        hpp_subtotal: hppSubtotal,
      };
    });
}

function normalizeTransaction(row: Record<string, unknown>): Transaction | null {
  const txId = toStr(getField(row, ['Tx_ID', 'tx_id', 'id', 'no_transaksi', 'invoice']));
  if (!txId) return null;
  const rawType = toStr(getField(row, ['Tipe_Pembeli', 'tipe_pembeli', 'tipe', 'customer_type', 'type']), 'UMUM').toUpperCase();
  const tipe: CustomerType = rawType.includes('RESELLER') ? 'RESELLER' : 'UMUM';
  const rawMethod = toStr(getField(row, ['Metode_Bayar', 'metode_bayar', 'payment_method', 'metode']), 'Tunai');
  let metode: PaymentMethod = 'Tunai';
  if (/qris/i.test(rawMethod)) metode = 'QRIS';
  else if (/transfer|bank|tf/i.test(rawMethod)) metode = 'Transfer';

  const items = parseItems(getField(row, ['Items', 'items', 'Items_JSON', 'items_json', 'detail', 'cart']));
  const computedQty = items.reduce((s, it) => s + it.qty, 0);
  const computedOmzet = items.reduce((s, it) => s + it.subtotal, 0);
  const computedModal = items.reduce((s, it) => s + it.hpp_subtotal, 0);

  const omzet = toNum(
    getField(row, ['Omzet', 'omzet', 'Total', 'total', 'total_harga', 'grand_total', 'subtotal']),
    computedOmzet
  );
  const modal = toNum(
    getField(row, ['Modal_HPP', 'modal_hpp', 'Modal', 'modal', 'HPP', 'hpp', 'total_modal', 'total_hpp']),
    computedModal
  );
  const laba = toNum(
    getField(row, ['Laba_Kotor', 'laba_kotor', 'Laba', 'laba', 'profit', 'margin']),
    omzet - modal
  );
  const totalQty = toNum(getField(row, ['Total_Qty', 'total_qty', 'qty', 'jumlah_item']), computedQty);
  const tsRaw = toStr(getField(row, ['Timestamp', 'timestamp', 'Tanggal', 'tanggal', 'created_at', 'date']));
  const parsedDate = tsRaw ? new Date(tsRaw) : new Date();
  const isoTs = Number.isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString();

  return {
    Tx_ID: txId,
    Timestamp: isoTs,
    Device_ID: toStr(getField(row, ['Device_ID', 'device_id', 'device', 'kasir']), 'KSR1'),
    Tipe_Pembeli: tipe,
    ID_Reseller: toStr(getField(row, ['ID_Reseller', 'id_reseller', 'reseller_id'])),
    Nama_Reseller: toStr(getField(row, ['Nama_Reseller', 'nama_reseller', 'reseller_name'])),
    Metode_Bayar: metode,
    Total_Qty: totalQty,
    Omzet: omzet,
    Modal_HPP: modal,
    Laba_Kotor: laba,
    Bayar: toNum(getField(row, ['Bayar', 'bayar', 'paid', 'uang_diterima']), omzet),
    Kembalian: toNum(getField(row, ['Kembalian', 'kembalian', 'change']), 0),
    Catatan: toStr(getField(row, ['Catatan', 'catatan', 'note', 'notes'])) || undefined,
    Items: items,
    syncStatus: 'SYNCED',
  };
}

function extractArray(container: Record<string, unknown>, keys: string[]): Record<string, unknown>[] {
  for (const key of keys) {
    const val = container[key];
    if (Array.isArray(val)) {
      return val.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
    }
  }
  const nested = container.data;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const nestedObj = nested as Record<string, unknown>;
    for (const key of keys) {
      const val = nestedObj[key];
      if (Array.isArray(val)) {
        return val.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object');
      }
    }
  }
  return [];
}

async function fetchJsonWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 15000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      ...init,
      redirect: 'follow',
      signal: controller.signal,
    });
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${text.slice(0, 120) || res.statusText}`);
    }
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(`Respons server bukan JSON valid: ${text.slice(0, 120)}`);
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Koneksi timeout (>15 detik). Periksa jaringan atau URL Web App.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function pingGas(gasUrl: string): Promise<ConnectionTestResult> {
  const start = performance.now();
  const testedAt = new Date().toISOString();
  try {
    const url = buildUrl(gasUrl, { action: 'ping', _ts: String(Date.now()) });
    const data = await fetchJsonWithTimeout(url, { method: 'GET' });
    const latencyMs = Math.round(performance.now() - start);
    const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    const explicitlyFailed = obj.ok === false || obj.status === 'error' || obj.success === false;
    if (explicitlyFailed) {
      return {
        ok: false,
        message: toStr(obj.message || obj.error, 'Server mengembalikan status error.'),
        latencyMs,
        testedAt,
        raw: data,
      };
    }
    const serverMsg = toStr(obj.message || obj.status, 'Terhubung ke Google Apps Script');
    return {
      ok: true,
      message: `${serverMsg} (${latencyMs} ms)`,
      latencyMs,
      testedAt,
      raw: data,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - start);
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Gagal menghubungi server.',
      latencyMs,
      testedAt,
    };
  }
}

export interface PulledData {
  products: Product[];
  resellers: Reseller[];
  transactions: Transaction[];
  hasProductsKey: boolean;
  hasResellersKey: boolean;
  hasTransactionsKey: boolean;
  raw: unknown;
}

export async function fetchAllFromGas(gasUrl: string): Promise<PulledData> {
  // Try plain GET first (standard GAS doGet dump), fallback to action=get_all if empty or failed
  let data: unknown;
  try {
    const url = buildUrl(gasUrl, { _ts: String(Date.now()) });
    data = await fetchJsonWithTimeout(url, { method: 'GET' });
  } catch {
    const url = buildUrl(gasUrl, { action: 'get_all', _ts: String(Date.now()) });
    data = await fetchJsonWithTimeout(url, { method: 'GET' });
  }

  const root = (data && typeof data === 'object' && !Array.isArray(data) ? data : {}) as Record<string, unknown>;
  const dataObj =
    root.data && typeof root.data === 'object' && !Array.isArray(root.data)
      ? (root.data as Record<string, unknown>)
      : root;

  const productKeys = ['products', 'Products', 'produk', 'Produk', 'items', 'inventory'];
  const resellerKeys = ['resellers', 'Resellers', 'reseller', 'Reseller', 'customers'];
  const txKeys = ['transactions', 'Transactions', 'transaksi', 'Transaksi', 'sales', 'orders', 'history'];

  const hasProductsKey = productKeys.some((k) => Array.isArray(root[k]) || Array.isArray(dataObj[k]));
  const hasResellersKey = resellerKeys.some((k) => Array.isArray(root[k]) || Array.isArray(dataObj[k]));
  const hasTransactionsKey = txKeys.some((k) => Array.isArray(root[k]) || Array.isArray(dataObj[k]));

  const products = extractArray(root, productKeys)
    .map(normalizeProduct)
    .filter((p): p is Product => p !== null);

  const resellers = extractArray(root, resellerKeys)
    .map(normalizeReseller)
    .filter((r): r is Reseller => r !== null);

  const transactions = extractArray(root, txKeys)
    .map(normalizeTransaction)
    .filter((t): t is Transaction => t !== null);

  // If plain GET didn't include products/resellers/transactions, attempt ?action=sync / ?action=get_all
  if (!hasProductsKey && !hasResellersKey && !hasTransactionsKey) {
    try {
      const altUrl = buildUrl(gasUrl, { action: 'get_all', _ts: String(Date.now()) });
      const altData = await fetchJsonWithTimeout(altUrl, { method: 'GET' });
      const altRoot = (altData && typeof altData === 'object' && !Array.isArray(altData) ? altData : {}) as Record<string, unknown>;
      const altObj =
        altRoot.data && typeof altRoot.data === 'object' && !Array.isArray(altRoot.data)
          ? (altRoot.data as Record<string, unknown>)
          : altRoot;
      const hp = productKeys.some((k) => Array.isArray(altRoot[k]) || Array.isArray(altObj[k]));
      const hr = resellerKeys.some((k) => Array.isArray(altRoot[k]) || Array.isArray(altObj[k]));
      const ht = txKeys.some((k) => Array.isArray(altRoot[k]) || Array.isArray(altObj[k]));
      if (hp || hr || ht) {
        return {
          products: extractArray(altRoot, productKeys).map(normalizeProduct).filter((p): p is Product => p !== null),
          resellers: extractArray(altRoot, resellerKeys).map(normalizeReseller).filter((r): r is Reseller => r !== null),
          transactions: extractArray(altRoot, txKeys).map(normalizeTransaction).filter((t): t is Transaction => t !== null),
          hasProductsKey: hp,
          hasResellersKey: hr,
          hasTransactionsKey: ht,
          raw: altData,
        };
      }
    } catch {
      // Keep original result
    }
  }

  return {
    products,
    resellers,
    transactions,
    hasProductsKey,
    hasResellersKey,
    hasTransactionsKey,
    raw: data,
  };
}

/**
 * Send POST using text/plain;charset=utf-8 to avoid CORS preflight OPTIONS on Google Apps Script.
 */
export async function postToGas(
  gasUrl: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; data: unknown; message?: string }> {
  const data = await fetchJsonWithTimeout(gasUrl.trim(), {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify(payload),
  });

  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const failed = obj.ok === false || obj.status === 'error' || obj.success === false;
  if (failed) {
    throw new Error(toStr(obj.message || obj.error, 'Google Apps Script menolak permintaan.'));
  }
  return {
    ok: true,
    data,
    message: toStr(obj.message) || undefined,
  };
}

export function buildUpsertProductRequest(payload: UpsertProductPayload): Record<string, unknown> {
  return {
    action: 'upsert_product',
    Barcode: payload.Barcode,
    Nama_Produk: payload.Nama_Produk,
    Harga_Modal: payload.Harga_Modal,
    Harga_Umum: payload.Harga_Umum,
    Harga_Reseller: payload.Harga_Reseller,
    ...(typeof payload.Stok === 'number' ? { Stok: payload.Stok } : {}),
    ...(typeof payload.stock_delta === 'number' ? { stock_delta: payload.stock_delta } : {}),
    mode: payload.mode || 'update_all',
    device_id: payload.device_id,
    barcode: payload.Barcode,
    nama_produk: payload.Nama_Produk,
    harga_modal: payload.Harga_Modal,
    harga_umum: payload.Harga_Umum,
    harga_reseller: payload.Harga_Reseller,
  };
}

export function buildUpsertResellerRequest(reseller: Reseller, deviceId: string): Record<string, unknown> {
  return {
    action: 'upsert_reseller',
    ID_Reseller: reseller.ID_Reseller,
    Nama_Reseller: reseller.Nama_Reseller,
    No_HP: reseller.No_HP,
    device_id: deviceId,
    id_reseller: reseller.ID_Reseller,
    nama_reseller: reseller.Nama_Reseller,
    no_hp: reseller.No_HP,
  };
}

export function buildCheckoutRequest(tx: Transaction): Record<string, unknown> {
  return {
    action: 'checkout',
    Tx_ID: tx.Tx_ID,
    Timestamp: tx.Timestamp,
    Device_ID: tx.Device_ID,
    Tipe_Pembeli: tx.Tipe_Pembeli,
    ID_Reseller: tx.ID_Reseller,
    Nama_Reseller: tx.Nama_Reseller,
    Metode_Bayar: tx.Metode_Bayar,
    Total_Qty: tx.Total_Qty,
    Omzet: tx.Omzet,
    Modal_HPP: tx.Modal_HPP,
    Laba_Kotor: tx.Laba_Kotor,
    Bayar: tx.Bayar,
    Kembalian: tx.Kembalian,
    Catatan: tx.Catatan || '',
    Items: tx.Items,
    // Common lowercase aliases for flexible GAS scripts
    tx_id: tx.Tx_ID,
    device_id: tx.Device_ID,
    tipe_pembeli: tx.Tipe_Pembeli,
    id_reseller: tx.ID_Reseller,
    nama_reseller: tx.Nama_Reseller,
    total: tx.Omzet,
    items: tx.Items,
  };
}
