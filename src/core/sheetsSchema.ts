import {
  PackLabel,
  PeriodSummary,
  Product,
  Reseller,
  ResellerDiscountType,
  StockMutation,
  StockMutationType,
  Transaction,
  TransactionItem,
  UnitType,
  LastEditedField,
  PaymentMethod,
  PriceTier,
} from './types';
import {
  getProductStatus,
  roundQty,
  SalesRankingRow,
  StockPriorityRow,
} from './calculations';

export const SHEET_TABS = [
  'Ringkasan_Bulan',
  'Produk',
  'Reseller',
  'Transaksi',
  'Detail_Transaksi',
  'Mutasi_Stok',
  'Ranking_Penjualan',
  'Prioritas_Stok',
] as const;

export const HEADERS = {
  Produk: [
    'productId',
    'barcode',
    'name',
    'unitType',
    'packLabel',
    'unitMultiplier',
    'hppPack',
    'hppPerUnit',
    'planProfit',
    'hargaJualAkhir',
    'lastEditedField',
    'resellerDiscountType',
    'resellerDiscountValue',
    'resellerDiscountNominal',
    'hargaReseller',
    'stokAwalBulan',
    'stokAkhir',
    'minStock',
    'status',
    'isDeleted',
    'createdAt',
    'updatedAt',
    'period',
  ],
  Reseller: [
    'resellerId',
    'name',
    'address',
    'whatsapp',
    'isDeleted',
    'createdAt',
    'updatedAt',
  ],
  Transaksi: [
    'txId',
    'period',
    'createdAt',
    'dateJakarta',
    'deviceId',
    'priceTier',
    'resellerId',
    'resellerName',
    'paymentMethod',
    'subtotal',
    'totalDiscountReseller',
    'totalAmount',
    'totalHpp',
    'grossProfit',
    'cashPaid',
    'changeAmount',
    'itemCount',
  ],
  Detail_Transaksi: [
    'itemId',
    'txId',
    'period',
    'productId',
    'productNameSnapshot',
    'barcodeSnapshot',
    'unitTypeSnapshot',
    'unitLabelSnapshot',
    'qty',
    'hppPerUnitSnapshot',
    'hargaUmumSnapshot',
    'hargaDipakaiSnapshot',
    'diskonResellerPerUnitSnapshot',
    'subtotal',
    'totalHpp',
    'labaKotor',
  ],
  Mutasi_Stok: [
    'opId',
    'period',
    'productId',
    'productNameSnapshot',
    'mutationType',
    'qtyDelta',
    'referenceId',
    'deviceId',
    'note',
    'createdAt',
  ],
  Ranking_Penjualan: [
    'Peringkat',
    'productId',
    'Nama Produk',
    'Satuan',
    'Total Terjual',
    'Total Omzet',
    'Total Laba',
    'Jumlah Struk',
  ],
  Prioritas_Stok: [
    'Peringkat',
    'productId',
    'Nama Produk',
    'Satuan',
    'Stok Akhir',
    'Batas Minimum',
    'Rasio Stok (%)',
    'Status',
    'Perlu Restok',
  ],
};

export function buildSummaryRows(
  storeName: string,
  summary: PeriodSummary,
  expenseNotes: string,
  storeMeta?: { storeId?: string; isDefaultStoreName?: boolean }
): Array<Array<string | number>> {
  const co = summary.carryOver;
  return [
    ['Kategori', 'Metrik', 'Nilai', 'Keterangan'],
    ['Identitas', 'storeId', storeMeta?.storeId ?? '', ''],
    ['Identitas', 'Nama Toko', storeName, storeMeta?.isDefaultStoreName ? 'Default' : 'Kustom'],
    ['Identitas', 'isDefaultStoreName', storeMeta?.isDefaultStoreName ? 'TRUE' : 'FALSE', ''],
    ['Identitas', 'Periode', summary.period, 'Zona waktu Asia/Jakarta'],
    ['Identitas', 'closingKey', co?.closingKey ?? '', co ? `Carry-over dari ${co.fromPeriod}` : 'Belum ada carry-over'],
    ['Saldo Awal / Bulan Lalu', 'Periode Sebelumnya', co?.fromPeriod ?? '-', ''],
    ['Saldo Awal / Bulan Lalu', 'Omzet Bulan Lalu', co?.omzet ?? 0, ''],
    ['Saldo Awal / Bulan Lalu', 'Modal (HPP) Bulan Lalu', co?.modalHpp ?? 0, ''],
    ['Saldo Awal / Bulan Lalu', 'Laba Kotor Bulan Lalu', co?.labaKotor ?? 0, ''],
    ['Saldo Awal / Bulan Lalu', 'Beban Operasional Bulan Lalu', co?.bebanOperasional ?? 0, ''],
    ['Saldo Awal / Bulan Lalu', 'Laba Bersih Bulan Lalu', co?.labaBersih ?? 0, co ? `Ditutup oleh ${co.closedByDevice}` : ''],
    ['Rekap Bulan Berjalan', 'Jumlah Transaksi', summary.txCount, ''],
    ['Rekap Bulan Berjalan', 'Omzet Penjualan', summary.omzet, 'Total nilai belanja'],
    ['Rekap Bulan Berjalan', 'Modal (HPP)', summary.modalHpp, 'Snapshot HPP saat transaksi'],
    ['Rekap Bulan Berjalan', 'Laba Kotor', summary.labaKotor, 'Omzet - Modal HPP'],
    ['Rekap Bulan Berjalan', 'Beban Operasional', summary.bebanOperasional, expenseNotes],
    ['Rekap Bulan Berjalan', 'Laba Bersih', summary.labaBersih, 'Laba Kotor - Beban Operasional'],
    ['Breakdown Metode Bayar', 'Tunai', summary.byPaymentMethod.Tunai.total, `${summary.byPaymentMethod.Tunai.count} transaksi`],
    ['Breakdown Metode Bayar', 'QRIS', summary.byPaymentMethod.QRIS.total, `${summary.byPaymentMethod.QRIS.count} transaksi`],
    ['Breakdown Metode Bayar', 'Transfer', summary.byPaymentMethod.Transfer.total, `${summary.byPaymentMethod.Transfer.count} transaksi`],
    ['Breakdown Tipe Pembeli', 'Umum', summary.byPriceTier.UMUM.total, `${summary.byPriceTier.UMUM.count} transaksi`],
    ['Breakdown Tipe Pembeli', 'Reseller', summary.byPriceTier.RESELLER.total, `${summary.byPriceTier.RESELLER.count} transaksi`],
  ];
}

export function productToRow(p: Product, defaultMinStock: number): Array<string | number | boolean> {
  return [
    p.productId,
    p.barcode,
    p.name,
    p.unitType,
    p.packLabel,
    p.unitMultiplier,
    p.hppPack,
    p.hppPerUnit,
    p.planProfit,
    p.hargaJualAkhir,
    p.lastEditedField,
    p.resellerDiscountType,
    p.resellerDiscountValue,
    p.resellerDiscountNominal,
    p.hargaReseller,
    p.stokAwalBulan,
    p.stokAkhir,
    p.minStock,
    getProductStatus(p, defaultMinStock),
    p.isDeleted ? 'TRUE' : 'FALSE',
    p.createdAt,
    p.updatedAt,
    p.period,
  ];
}

export function rowToProduct(row: string[]): Product | null {
  if (!row || !row[0]) return null;
  return {
    productId: String(row[0]),
    barcode: String(row[1] ?? ''),
    name: String(row[2] ?? ''),
    unitType: (row[3] === 'WEIGHT' ? 'WEIGHT' : 'UNIT') as UnitType,
    packLabel: (row[4] === '1 Renceng' || row[4] === '1 Karton' ? row[4] : 'Satuan') as PackLabel,
    unitMultiplier: Number(row[5]) || 1,
    hppPack: Number(row[6]) || 0,
    hppPerUnit: Number(row[7]) || 0,
    planProfit: Number(row[8]) || 0,
    hargaJualAkhir: Number(row[9]) || 0,
    lastEditedField: (row[10] === 'hargaJual' ? 'hargaJual' : 'profit') as LastEditedField,
    resellerDiscountType: (row[11] === 'NOMINAL' ? 'NOMINAL' : 'PERCENT') as ResellerDiscountType,
    resellerDiscountValue: Number(row[12]) || 0,
    resellerDiscountNominal: Number(row[13]) || 0,
    hargaReseller: Number(row[14]) || 0,
    stokAwalBulan: Number(row[15]) || 0,
    stokAkhir: Number(row[16]) || 0,
    minStock: Number(row[17]) || 5,
    isDeleted: String(row[19] ?? '').toUpperCase() === 'TRUE',
    createdAt: String(row[20] ?? ''),
    updatedAt: String(row[21] ?? ''),
    period: String(row[22] ?? ''),
  };
}

export function resellerToRow(r: Reseller): Array<string> {
  return [
    r.resellerId,
    r.name,
    r.address,
    r.whatsapp,
    r.isDeleted ? 'TRUE' : 'FALSE',
    r.createdAt,
    r.updatedAt,
  ];
}

export function rowToReseller(row: string[]): Reseller | null {
  if (!row || !row[0]) return null;
  return {
    resellerId: String(row[0]),
    name: String(row[1] ?? ''),
    address: String(row[2] ?? ''),
    whatsapp: String(row[3] ?? ''),
    isDeleted: String(row[4] ?? '').toUpperCase() === 'TRUE',
    createdAt: String(row[5] ?? ''),
    updatedAt: String(row[6] ?? ''),
  };
}

export function txToRow(t: Transaction): Array<string | number> {
  return [
    t.txId,
    t.period,
    t.createdAt,
    t.dateJakarta,
    t.deviceId,
    t.priceTier,
    t.resellerId,
    t.resellerName,
    t.paymentMethod,
    t.subtotal,
    t.totalDiscountReseller,
    t.totalAmount,
    t.totalHpp,
    t.grossProfit,
    t.cashPaid,
    t.changeAmount,
    t.itemCount,
  ];
}

export function rowToTx(row: string[]): Transaction | null {
  if (!row || !row[0]) return null;
  return {
    txId: String(row[0]),
    period: String(row[1] ?? ''),
    createdAt: String(row[2] ?? ''),
    dateJakarta: String(row[3] ?? ''),
    deviceId: String(row[4] ?? ''),
    priceTier: (row[5] === 'RESELLER' ? 'RESELLER' : 'UMUM') as PriceTier,
    resellerId: String(row[6] ?? ''),
    resellerName: String(row[7] ?? 'Umum'),
    paymentMethod: (row[8] === 'QRIS' || row[8] === 'Transfer' ? row[8] : 'Tunai') as PaymentMethod,
    subtotal: Number(row[9]) || 0,
    totalDiscountReseller: Number(row[10]) || 0,
    totalAmount: Number(row[11]) || 0,
    totalHpp: Number(row[12]) || 0,
    grossProfit: Number(row[13]) || 0,
    cashPaid: Number(row[14]) || 0,
    changeAmount: Number(row[15]) || 0,
    itemCount: Number(row[16]) || 0,
    syncStatus: 'SYNCED',
  };
}

export function txItemToRow(i: TransactionItem): Array<string | number> {
  return [
    i.itemId,
    i.txId,
    i.period,
    i.productId,
    i.productNameSnapshot,
    i.barcodeSnapshot,
    i.unitTypeSnapshot,
    i.unitLabelSnapshot,
    i.qty,
    i.hppPerUnitSnapshot,
    i.hargaUmumSnapshot,
    i.hargaDipakaiSnapshot,
    i.diskonResellerPerUnitSnapshot,
    i.subtotal,
    i.totalHpp,
    i.labaKotor,
  ];
}

export function rowToTxItem(row: string[]): TransactionItem | null {
  if (!row || !row[0]) return null;
  return {
    itemId: String(row[0]),
    txId: String(row[1] ?? ''),
    period: String(row[2] ?? ''),
    productId: String(row[3] ?? ''),
    productNameSnapshot: String(row[4] ?? ''),
    barcodeSnapshot: String(row[5] ?? ''),
    unitTypeSnapshot: (row[6] === 'WEIGHT' ? 'WEIGHT' : 'UNIT') as UnitType,
    unitLabelSnapshot: String(row[7] ?? 'pcs'),
    qty: Number(row[8]) || 0,
    hppPerUnitSnapshot: Number(row[9]) || 0,
    hargaUmumSnapshot: Number(row[10]) || 0,
    hargaDipakaiSnapshot: Number(row[11]) || 0,
    diskonResellerPerUnitSnapshot: Number(row[12]) || 0,
    subtotal: Number(row[13]) || 0,
    totalHpp: Number(row[14]) || 0,
    labaKotor: Number(row[15]) || 0,
  };
}

export function mutationToRow(m: StockMutation): Array<string | number> {
  return [
    m.opId,
    m.period,
    m.productId,
    m.productNameSnapshot,
    m.mutationType,
    m.qtyDelta,
    m.referenceId,
    m.deviceId,
    m.note,
    m.createdAt,
  ];
}

export function rowToMutation(row: string[]): StockMutation | null {
  if (!row || !row[0]) return null;
  const mt = String(row[4] ?? 'ADJUSTMENT');
  const mutationType: StockMutationType =
    mt === 'OPENING' || mt === 'SALE' || mt === 'RESTOCK' ? mt : 'ADJUSTMENT';
  return {
    opId: String(row[0]),
    period: String(row[1] ?? ''),
    productId: String(row[2] ?? ''),
    productNameSnapshot: String(row[3] ?? ''),
    mutationType,
    qtyDelta: Number(row[5]) || 0,
    referenceId: String(row[6] ?? ''),
    deviceId: String(row[7] ?? ''),
    note: String(row[8] ?? ''),
    createdAt: String(row[9] ?? ''),
    syncStatus: 'SYNCED',
  };
}

export function salesRankingToRow(r: SalesRankingRow): Array<string | number> {
  return [
    r.rank,
    r.productId,
    r.productName,
    r.unitLabel,
    r.totalSold,
    r.totalOmzet,
    r.totalLaba,
    r.receiptCount,
  ];
}

export function stockPriorityToRow(r: StockPriorityRow): Array<string | number> {
  const ratioPct = r.stockRatio !== null ? roundQty(r.stockRatio * 100) : '-';
  return [
    r.rank,
    r.productId,
    r.productName,
    r.unitLabel,
    r.stokAkhir,
    r.minStock,
    ratioPct,
    r.status,
    r.needsRestock ? 'YA' : 'TIDAK',
  ];
}

