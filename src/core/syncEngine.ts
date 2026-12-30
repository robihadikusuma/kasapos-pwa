import {
  buildPeriodSummary,
  buildSalesRankingsByUnit,
  buildStockPriorityRows,
  getSpreadsheetNameForPeriod,
} from './calculations';
import {
  getAllProducts,
  getAllResellers,
  getClosingLogForTargetPeriod,
  getExpenseForPeriod,
  getOrCreateConfig,
  getPendingSyncQueue,
  getPeriodSheet,
  getStockMutationsByPeriod,
  getTransactionItemsByPeriod,
  getTransactionsByPeriod,
  markTransactionsAndMutationsSynced,
  recalculateStocksForPeriod,
  removeFromSyncQueue,
  savePeriodSheet,
  updateConfig,
  upsertPulledRecords,
} from './db';
import {
  buildSummaryRows,
  HEADERS,
  mutationToRow,
  productToRow,
  resellerToRow,
  rowToMutation,
  rowToProduct,
  rowToReseller,
  rowToTx,
  rowToTxItem,
  salesRankingToRow,
  SHEET_TABS,
  stockPriorityToRow,
  txItemToRow,
  txToRow,
} from './sheetsSchema';
import { PeriodSheetRecord, Product, Reseller, StockMutation, Transaction, TransactionItem } from './types';

export interface SyncResult {
  spreadsheetId: string;
  spreadsheetName: string;
  webViewLink?: string;
  pulledProducts: number;
  pulledResellers: number;
  pulledTransactions: number;
  pulledMutations: number;
  pushedCount: number;
  syncedAt: string;
}

class GoogleApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function googleFetch(url: string, accessToken: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new GoogleApiError('Sesi Google berakhir. Silakan masuk ulang untuk melanjutkan sinkronisasi.', 401);
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new GoogleApiError(
      `Gagal menghubungi Google API (${res.status}). ${errText.slice(0, 120)}`,
      res.status
    );
  }
  return res.json();
}

export async function findOrCreateMonthlySpreadsheet(
  period: string,
  accessToken: string
): Promise<PeriodSheetRecord> {
  const name = getSpreadsheetNameForPeriod(period);
  const cached = await getPeriodSheet(period);

  if (cached?.spreadsheetId) {
    try {
      // Verify file still exists and isn't trashed
      const meta = await googleFetch(
        `https://www.googleapis.com/drive/v3/files/${cached.spreadsheetId}?fields=id,name,trashed,webViewLink`,
        accessToken
      );
      if (meta?.id && !meta.trashed) {
        await ensureSpreadsheetTabsAndHeaders(cached.spreadsheetId, accessToken);
        return {
          ...cached,
          webViewLink: meta.webViewLink || cached.webViewLink,
        };
      }
    } catch (err) {
      if (err instanceof GoogleApiError && err.status === 401) throw err;
      // File removed or inaccessible — fall through to search/create
    }
  }

  // Search Drive by exact name to avoid creating duplicates across devices
  const query = encodeURIComponent(
    `name = '${name}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`
  );
  const listRes = await googleFetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,webViewLink)&pageSize=5`,
    accessToken
  );

  if (Array.isArray(listRes?.files) && listRes.files.length > 0) {
    const found = listRes.files[0];
    const record: PeriodSheetRecord = {
      period,
      spreadsheetId: found.id,
      spreadsheetName: found.name,
      webViewLink: found.webViewLink,
    };
    await ensureSpreadsheetTabsAndHeaders(found.id, accessToken);
    await savePeriodSheet(record);
    return record;
  }

  // Create new spreadsheet with all 6 tabs
  const createBody = {
    properties: {
      title: name,
      locale: 'id_ID',
      timeZone: 'Asia/Jakarta',
    },
    sheets: SHEET_TABS.map((title) => ({
      properties: {
        title,
        gridProperties: {
          frozenRowCount: 1,
        },
      },
    })),
  };

  const created = await googleFetch(
    'https://sheets.googleapis.com/v4/spreadsheets',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(createBody),
    }
  );

  const spreadsheetId: string = created.spreadsheetId;
  await ensureSpreadsheetTabsAndHeaders(spreadsheetId, accessToken);

  const record: PeriodSheetRecord = {
    period,
    spreadsheetId,
    spreadsheetName: name,
    webViewLink: created.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
  };
  await savePeriodSheet(record);
  return record;
}

async function ensureSpreadsheetTabsAndHeaders(
  spreadsheetId: string,
  accessToken: string
): Promise<void> {
  const meta = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}?fields=sheets.properties.title`,
    accessToken
  );
  const existingTitles = new Set<string>(
    (meta?.sheets ?? []).map((s: { properties?: { title?: string } }) => s.properties?.title || '')
  );

  const missingTabs = SHEET_TABS.filter((t) => !existingTitles.has(t));
  if (missingTabs.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missingTabs.map((title) => ({
            addSheet: {
              properties: {
                title,
                gridProperties: { frozenRowCount: 1 },
              },
            },
          })),
        }),
      }
    );
  }

  // Ensure header rows exist on data & analytics tabs
  const valueRanges = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?ranges=${[
      'Produk!A1:A1',
      'Reseller!A1:A1',
      'Transaksi!A1:A1',
      'Detail_Transaksi!A1:A1',
      'Mutasi_Stok!A1:A1',
      'Ranking_Penjualan!A1:A1',
      'Prioritas_Stok!A1:A1',
    ]
      .map(encodeURIComponent)
      .join('&ranges=')}`,
    accessToken
  );

  const updates: Array<{ range: string; values: string[][] }> = [];
  const checkList: Array<{ key: keyof typeof HEADERS; tab: string }> = [
    { key: 'Produk', tab: 'Produk' },
    { key: 'Reseller', tab: 'Reseller' },
    { key: 'Transaksi', tab: 'Transaksi' },
    { key: 'Detail_Transaksi', tab: 'Detail_Transaksi' },
    { key: 'Mutasi_Stok', tab: 'Mutasi_Stok' },
    { key: 'Ranking_Penjualan', tab: 'Ranking_Penjualan' },
    { key: 'Prioritas_Stok', tab: 'Prioritas_Stok' },
  ];
  checkList.forEach((item, idx) => {
    const val = valueRanges?.valueRanges?.[idx]?.values?.[0]?.[0];
    if (!val) {
      updates.push({
        range: `${item.tab}!A1`,
        values: [HEADERS[item.key]],
      });
    }
  });

  if (updates.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: updates,
        }),
      }
    );
  }
}

async function readSheetData(
  spreadsheetId: string,
  accessToken: string
): Promise<{
  products: Product[];
  resellers: Reseller[];
  transactions: Transaction[];
  items: TransactionItem[];
  mutations: StockMutation[];
}> {
  const ranges = [
    'Produk!A2:W5000',
    'Reseller!A2:G5000',
    'Transaksi!A2:Q10000',
    'Detail_Transaksi!A2:P20000',
    'Mutasi_Stok!A2:J20000',
  ];
  const res = await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values:batchGet?ranges=${ranges
      .map(encodeURIComponent)
      .join('&ranges=')}`,
    accessToken
  );

  const vr = res?.valueRanges ?? [];
  const prodRows: string[][] = vr[0]?.values ?? [];
  const rslRows: string[][] = vr[1]?.values ?? [];
  const txRows: string[][] = vr[2]?.values ?? [];
  const itemRows: string[][] = vr[3]?.values ?? [];
  const mutRows: string[][] = vr[4]?.values ?? [];

  return {
    products: prodRows.map(rowToProduct).filter((x): x is Product => Boolean(x)),
    resellers: rslRows.map(rowToReseller).filter((x): x is Reseller => Boolean(x)),
    transactions: txRows.map(rowToTx).filter((x): x is Transaction => Boolean(x)),
    items: itemRows.map(rowToTxItem).filter((x): x is TransactionItem => Boolean(x)),
    mutations: mutRows.map(rowToMutation).filter((x): x is StockMutation => Boolean(x)),
  };
}

/**
 * Multi-Android safe sync protocol:
 * 1) Pull remote rows from Database_Pos_laporan_YYYY-MM
 * 2) Merge locally (Produk & Reseller: LWW via updatedAt; Transaksi/Detail/Mutasi: append-only dedupe ID)
 * 3) Recalculate stok from Mutasi_Stok
 * 4) Push merged metadata + missing append-only rows + updated Ringkasan_Bulan
 * 5) Clear processed PENDING queue
 */
export async function syncWithGoogleSheets(
  period: string,
  accessToken: string
): Promise<SyncResult> {
  if (!navigator.onLine) {
    throw new Error('Perangkat sedang offline. Data tetap tersimpan aman di antrean lokal.');
  }

  const config = await getOrCreateConfig();
  const sheet = await findOrCreateMonthlySpreadsheet(period, accessToken);

  // 1. PULL
  const remote = await readSheetData(sheet.spreadsheetId, accessToken);

  // 2. MERGE LOCALLY (and recalculate stocks)
  const mergeStats = await upsertPulledRecords({
    ...remote,
    activePeriod: period,
  });

  // 3. Re-read fresh local state after merge & stock recalculation
  const [localProducts, localResellers, localTxs, localItems, localMuts, expense, closingLog, pendingQueue] =
    await Promise.all([
      getAllProducts(true),
      getAllResellers(true),
      getTransactionsByPeriod(period),
      getTransactionItemsByPeriod(period),
      getStockMutationsByPeriod(period),
      getExpenseForPeriod(period),
      getClosingLogForTargetPeriod(period),
      getPendingSyncQueue(),
    ]);

  // Double-check stock recalculation
  await recalculateStocksForPeriod(period);
  const finalProducts = await getAllProducts(true);

  const remoteTxIds = new Set(remote.transactions.map((t) => t.txId));
  const remoteItemIds = new Set(remote.items.map((i) => i.itemId));
  const remoteOpIds = new Set(remote.mutations.map((m) => m.opId));

  const newTxsToPush = localTxs.filter((t) => !remoteTxIds.has(t.txId));
  const newItemsToPush = localItems.filter((i) => !remoteItemIds.has(i.itemId));
  const newMutsToPush = localMuts.filter((m) => !remoteOpIds.has(m.opId));

  // Clear and rewrite master metadata sheets (Produk, Reseller, Ringkasan_Bulan) after LWW merge
  const summary = buildPeriodSummary(
    period,
    localTxs,
    expense.amount,
    closingLog?.snapshot ?? null
  );

  const summaryRows = buildSummaryRows(
    config.storeName || 'Warung POS',
    summary,
    expense.notes,
    {
      storeId: config.storeId,
      isDefaultStoreName: config.isDefaultStoreName,
    }
  );
  const productRows = [HEADERS.Produk, ...finalProducts.map((p) => productToRow(p, config.defaultMinStock))];
  const resellerRows = [HEADERS.Reseller, ...localResellers.map(resellerToRow)];

  const activeProducts = finalProducts.filter((p) => !p.isDeleted);
  const salesRanking = buildSalesRankingsByUnit(activeProducts, localItems, 'qty');
  const rankingRows = [
    HEADERS.Ranking_Penjualan,
    ...salesRanking.unitRows.map(salesRankingToRow),
    ...salesRanking.weightRows.map(salesRankingToRow),
  ];

  const stockPriority = buildStockPriorityRows(activeProducts, config.defaultMinStock);
  const priorityRows = [
    HEADERS.Prioritas_Stok,
    ...stockPriority.map(stockPriorityToRow),
  ];

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: [
          'Ringkasan_Bulan!A1:Z100',
          'Produk!A1:W5000',
          'Reseller!A1:G5000',
          'Ranking_Penjualan!A1:H5000',
          'Prioritas_Stok!A1:I5000',
        ],
      }),
    }
  );

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: [
          { range: 'Ringkasan_Bulan!A1', values: summaryRows },
          { range: 'Produk!A1', values: productRows },
          { range: 'Reseller!A1', values: resellerRows },
          { range: 'Ranking_Penjualan!A1', values: rankingRows },
          { range: 'Prioritas_Stok!A1', values: priorityRows },
        ],
      }),
    }
  );

  // Append-only pushes for deduplicated Transaksi, Detail_Transaksi, Mutasi_Stok
  const appendOps: Array<Promise<unknown>> = [];
  if (newTxsToPush.length > 0) {
    appendOps.push(
      googleFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}/values/Transaksi!A1:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ values: newTxsToPush.map(txToRow) }),
        }
      )
    );
  }
  if (newItemsToPush.length > 0) {
    appendOps.push(
      googleFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}/values/Detail_Transaksi!A1:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ values: newItemsToPush.map(txItemToRow) }),
        }
      )
    );
  }
  if (newMutsToPush.length > 0) {
    appendOps.push(
      googleFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${sheet.spreadsheetId}/values/Mutasi_Stok!A1:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({ values: newMutsToPush.map(mutationToRow) }),
        }
      )
    );
  }
  await Promise.all(appendOps);

  // Mark synced locally & clear processed queue
  await markTransactionsAndMutationsSynced(
    localTxs.map((t) => t.txId),
    localMuts.map((m) => m.opId)
  );
  const queueIdsToRemove = pendingQueue
    .filter(
      (q) =>
        q.period === period ||
        q.entityType === 'PRODUCT' ||
        q.entityType === 'RESELLER' ||
        q.entityType === 'STORE_PROFILE'
    )
    .map((q) => q.queueId);
  await removeFromSyncQueue(queueIdsToRemove);

  const syncedAt = new Date().toISOString();
  await savePeriodSheet({ ...sheet, lastSyncedAt: syncedAt });
  await updateConfig({ lastSyncedAt: syncedAt, hasMigratedLocalToCloud: true });

  return {
    spreadsheetId: sheet.spreadsheetId,
    spreadsheetName: sheet.spreadsheetName,
    webViewLink: sheet.webViewLink,
    pulledProducts: mergeStats.mergedProducts,
    pulledResellers: mergeStats.mergedResellers,
    pulledTransactions: mergeStats.mergedTransactions,
    pulledMutations: mergeStats.mergedMutations,
    pushedCount: newTxsToPush.length + newItemsToPush.length + newMutsToPush.length + (queueIdsToRemove.length > 0 ? 1 : 0),
    syncedAt,
  };
}
