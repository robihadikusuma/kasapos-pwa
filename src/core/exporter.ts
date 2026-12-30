import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  buildSalesRankingsByUnit,
  buildStockPriorityRows,
  formatNumber,
  formatQtyWithUnit,
  formatRupiah,
  generatePeriodLabelID,
  getTodayDateJakarta,
  roundQty,
} from './calculations';
import { getExportBundleForPeriod } from './db';
import {
  buildSummaryRows,
  HEADERS,
  mutationToRow,
  productToRow,
  resellerToRow,
  salesRankingToRow,
  stockPriorityToRow,
  txItemToRow,
  txToRow,
} from './sheetsSchema';

function buildFilename(scope: 'monthly' | 'daily', period: string, ext: 'xlsx' | 'pdf'): string {
  const stamp = scope === 'daily' ? getTodayDateJakarta() : period;
  return `Laporan_Warung_${stamp}.${ext}`;
}

export async function exportReportXLSX(
  period: string,
  scope: 'monthly' | 'daily' = 'monthly'
): Promise<string> {
  const bundle = await getExportBundleForPeriod(period);
  const todayIso = getTodayDateJakarta();

  const filteredTxs =
    scope === 'daily'
      ? bundle.transactions.filter((t) => t.dateJakarta.startsWith(todayIso))
      : bundle.transactions;
  const txIdSet = new Set(filteredTxs.map((t) => t.txId));
  const filteredItems =
    scope === 'daily'
      ? bundle.items.filter((i) => txIdSet.has(i.txId))
      : bundle.items;
  const filteredMuts =
    scope === 'daily'
      ? bundle.mutations.filter((m) => m.createdAt.startsWith(todayIso) || txIdSet.has(m.referenceId))
      : bundle.mutations;

  const wb = XLSX.utils.book_new();

  // 1. Ringkasan_Bulan
  const summaryRows = buildSummaryRows(
    bundle.config.storeName || 'Warung POS',
    bundle.summary,
    bundle.expense.notes,
    {
      storeId: bundle.config.storeId,
      isDefaultStoreName: bundle.config.isDefaultStoreName,
    }
  );
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 24 }, { wch: 28 }, { wch: 22 }, { wch: 30 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan_Bulan');

  // 2. Produk
  const prodAoA = [
    HEADERS.Produk,
    ...bundle.products.map((p) => productToRow(p, bundle.config.defaultMinStock)),
  ];
  const wsProduk = XLSX.utils.aoa_to_sheet(prodAoA);
  wsProduk['!cols'] = [{ wch: 22 }, { wch: 16 }, { wch: 28 }, { wch: 10 }, { wch: 12 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, wsProduk, 'Produk');

  // 3. Reseller
  const rslAoA = [HEADERS.Reseller, ...bundle.resellers.map(resellerToRow)];
  const wsReseller = XLSX.utils.aoa_to_sheet(rslAoA);
  wsReseller['!cols'] = [{ wch: 12 }, { wch: 24 }, { wch: 30 }, { wch: 18 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, wsReseller, 'Reseller');

  // 4. Transaksi
  const txAoA = [HEADERS.Transaksi, ...filteredTxs.map(txToRow)];
  const wsTx = XLSX.utils.aoa_to_sheet(txAoA);
  wsTx['!cols'] = [{ wch: 24 }, { wch: 10 }, { wch: 24 }, { wch: 22 }, { wch: 10 }, { wch: 10 }, { wch: 12 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsTx, 'Transaksi');

  // 5. Detail_Transaksi
  const itemAoA = [HEADERS.Detail_Transaksi, ...filteredItems.map(txItemToRow)];
  const wsDetail = XLSX.utils.aoa_to_sheet(itemAoA);
  wsDetail['!cols'] = [{ wch: 26 }, { wch: 24 }, { wch: 10 }, { wch: 20 }, { wch: 26 }];
  XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail_Transaksi');

  // 6. Mutasi_Stok
  const mutAoA = [HEADERS.Mutasi_Stok, ...filteredMuts.map(mutationToRow)];
  const wsMut = XLSX.utils.aoa_to_sheet(mutAoA);
  wsMut['!cols'] = [{ wch: 24 }, { wch: 10 }, { wch: 22 }, { wch: 26 }, { wch: 14 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(wb, wsMut, 'Mutasi_Stok');

  // 7. Ranking_Penjualan (all active products incl. 0 sales, ranked independently per unit group)
  const salesRanking = buildSalesRankingsByUnit(bundle.products, filteredItems, 'qty');
  const rankingAoA = [
    HEADERS.Ranking_Penjualan,
    ...salesRanking.unitRows.map(salesRankingToRow),
    ...salesRanking.weightRows.map(salesRankingToRow),
  ];
  const wsRanking = XLSX.utils.aoa_to_sheet(rankingAoA);
  wsRanking['!cols'] = [
    { wch: 11 },
    { wch: 22 },
    { wch: 28 },
    { wch: 10 },
    { wch: 14 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
  ];
  XLSX.utils.book_append_sheet(wb, wsRanking, 'Ranking_Penjualan');

  // 8. Prioritas_Stok (all active products sorted by restock urgency ratio)
  const stockPriority = buildStockPriorityRows(bundle.products, bundle.config.defaultMinStock);
  const priorityAoA = [
    HEADERS.Prioritas_Stok,
    ...stockPriority.map(stockPriorityToRow),
  ];
  const wsPriority = XLSX.utils.aoa_to_sheet(priorityAoA);
  wsPriority['!cols'] = [
    { wch: 11 },
    { wch: 22 },
    { wch: 28 },
    { wch: 10 },
    { wch: 13 },
    { wch: 15 },
    { wch: 16 },
    { wch: 11 },
    { wch: 13 },
  ];
  XLSX.utils.book_append_sheet(wb, wsPriority, 'Prioritas_Stok');

  const filename = buildFilename(scope, period, 'xlsx');
  XLSX.writeFile(wb, filename);
  return filename;
}

export async function exportReportPDF(
  period: string,
  scope: 'monthly' | 'daily' = 'monthly'
): Promise<string> {
  const bundle = await getExportBundleForPeriod(period);
  const todayIso = getTodayDateJakarta();

  const filteredTxs =
    scope === 'daily'
      ? bundle.transactions.filter((t) => t.dateJakarta.startsWith(todayIso))
      : bundle.transactions;
  const txIdSet = new Set(filteredTxs.map((t) => t.txId));
  const filteredItems =
    scope === 'daily'
      ? bundle.items.filter((i) => txIdSet.has(i.txId))
      : bundle.items;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const brand: [number, number, number] = [15, 107, 77];

  // Header
  doc.setFillColor(...brand);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text(bundle.config.storeName || 'Warung POS', 14, 11);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  const subtitle =
    scope === 'daily'
      ? `Laporan Harian · ${todayIso} · Perangkat ${bundle.config.deviceId}`
      : `Laporan Bulanan · ${generatePeriodLabelID(period)} (${period}) · Perangkat ${bundle.config.deviceId}`;
  doc.text(subtitle, 14, 18);

  let y = 34;

  // 1. Ringkasan Keuangan
  doc.setTextColor(20, 32, 28);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('1. Ringkasan Keuangan', 14, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    head: [['Indikator', 'Nilai']],
    body: [
      ['Jumlah Transaksi', `${bundle.summary.txCount} transaksi`],
      ['Omzet Penjualan', formatRupiah(bundle.summary.omzet)],
      ['Modal (HPP)', formatRupiah(bundle.summary.modalHpp)],
      ['Laba Kotor', formatRupiah(bundle.summary.labaKotor)],
      ['Beban Operasional', formatRupiah(bundle.summary.bebanOperasional)],
      ['Laba Bersih', formatRupiah(bundle.summary.labaBersih)],
      ['Tunai / QRIS / Transfer', `${formatRupiah(bundle.summary.byPaymentMethod.Tunai.total)} / ${formatRupiah(bundle.summary.byPaymentMethod.QRIS.total)} / ${formatRupiah(bundle.summary.byPaymentMethod.Transfer.total)}`],
      ['Penjualan Umum / Reseller', `${formatRupiah(bundle.summary.byPriceTier.UMUM.total)} / ${formatRupiah(bundle.summary.byPriceTier.RESELLER.total)}`],
    ],
    theme: 'grid',
    headStyles: { fillColor: brand, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } },
    margin: { left: 14, right: 14 },
  });

  // 2. Rekap Bulan Lalu (Carry-Over)
  const docWithTable = doc as jsPDF & { lastAutoTable?: { finalY: number } };
  y = (docWithTable.lastAutoTable?.finalY ?? y + 40) + 8;

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('2. Saldo Awal / Rekap Bulan Lalu', 14, y);
  y += 3;

  const co = bundle.summary.carryOver;
  autoTable(doc, {
    startY: y,
    head: [['Periode Asal', 'Modal (HPP)', 'Laba Kotor', 'Beban', 'Laba Bersih']],
    body: co
      ? [
          [
            co.fromPeriod,
            formatRupiah(co.modalHpp),
            formatRupiah(co.labaKotor),
            formatRupiah(co.bebanOperasional),
            formatRupiah(co.labaBersih),
          ],
        ]
      : [['Belum ada carry-over', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [71, 85, 105], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5 },
    margin: { left: 14, right: 14 },
  });

  const salesRanking = buildSalesRankingsByUnit(bundle.products, filteredItems, 'qty');
  const stockPriority = buildStockPriorityRows(bundle.products, bundle.config.defaultMinStock);

  // 3A. Rincian Penjualan Item — UNIT / pcs
  y = (docWithTable.lastAutoTable?.finalY ?? y + 20) + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setTextColor(20, 32, 28);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('3A. Rincian Penjualan Item — Satuan (UNIT / pcs)', 14, y);
  y += 3;

  const unitRankBody = salesRanking.unitRows.map((r) => [
    `#${r.rank}`,
    r.productName,
    r.unitLabel,
    formatQtyWithUnit(r.totalSold, r.unitType),
    formatRupiah(r.totalOmzet),
    formatRupiah(r.totalLaba),
    String(r.receiptCount),
  ]);

  autoTable(doc, {
    startY: y,
    head: [['Rank', 'Nama Produk', 'Satuan', 'Total Terjual', 'Total Omzet', 'Total Laba', 'Struk']],
    body:
      unitRankBody.length > 0
        ? unitRankBody
        : [['-', 'Belum ada produk satuan (pcs).', 'pcs', '0 pcs', 'Rp 0', 'Rp 0', '0']],
    theme: 'striped',
    headStyles: { fillColor: brand, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 12 },
      2: { halign: 'center', cellWidth: 14 },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', cellWidth: 14 },
    },
    margin: { left: 14, right: 14 },
  });

  // 3B. Rincian Penjualan Item — KG / Timbangan
  y = (docWithTable.lastAutoTable?.finalY ?? y + 20) + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setTextColor(20, 32, 28);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('3B. Rincian Penjualan Item — Timbangan (KG)', 14, y);
  y += 3;

  const weightRankBody = salesRanking.weightRows.map((r) => [
    `#${r.rank}`,
    r.productName,
    r.unitLabel,
    formatQtyWithUnit(r.totalSold, r.unitType),
    formatRupiah(r.totalOmzet),
    formatRupiah(r.totalLaba),
    String(r.receiptCount),
  ]);

  autoTable(doc, {
    startY: y,
    head: [['Rank', 'Nama Produk', 'Satuan', 'Total Terjual', 'Total Omzet', 'Total Laba', 'Struk']],
    body:
      weightRankBody.length > 0
        ? weightRankBody
        : [['-', 'Belum ada produk timbangan (kg).', 'kg', '0 kg', 'Rp 0', 'Rp 0', '0']],
    theme: 'striped',
    headStyles: { fillColor: [15, 76, 117], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 12 },
      2: { halign: 'center', cellWidth: 14 },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
      6: { halign: 'right', cellWidth: 14 },
    },
    margin: { left: 14, right: 14 },
  });

  // 4. Prioritas Stok Produk / Patokan Restok
  y = (docWithTable.lastAutoTable?.finalY ?? y + 25) + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setTextColor(20, 32, 28);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('4. Prioritas Stok Produk (Patokan Restok)', 14, y);
  y += 3;

  const stockPriorityBody = stockPriority.map((r) => [
    `#${r.rank}`,
    r.productName,
    r.unitLabel,
    formatQtyWithUnit(r.stokAkhir, r.unitType),
    r.minStock > 0 ? formatQtyWithUnit(r.minStock, r.unitType) : 'Belum diatur',
    r.stockRatio !== null ? `${formatNumber(roundQty(r.stockRatio * 100), 1)}%` : '-',
    r.status,
  ]);

  autoTable(doc, {
    startY: y,
    head: [['Rank', 'Nama Produk', 'Satuan', 'Stok Akhir', 'Batas Min', 'Rasio', 'Status']],
    body:
      stockPriorityBody.length > 0
        ? stockPriorityBody
        : [['-', 'Belum ada produk terdaftar.', '-', '-', '-', '-', '-']],
    theme: 'grid',
    headStyles: { fillColor: [180, 83, 9], fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    columnStyles: {
      0: { halign: 'center', cellWidth: 12 },
      2: { halign: 'center', cellWidth: 14 },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right', cellWidth: 16 },
      6: { halign: 'center', cellWidth: 20, fontStyle: 'bold' },
    },
    didParseCell(data) {
      if (data.section === 'body' && data.column.index === 6) {
        const val = String(data.cell.raw ?? '');
        if (val === 'HABIS') {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fillColor = [254, 242, 242];
        } else if (val === 'MENIPIS') {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fillColor = [255, 251, 235];
        } else if (val === 'AMAN') {
          data.cell.styles.textColor = [15, 107, 77];
          data.cell.styles.fillColor = [232, 243, 238];
        }
      }
    },
    margin: { left: 14, right: 14 },
  });

  // 5. Daftar Transaksi
  y = (docWithTable.lastAutoTable?.finalY ?? y + 25) + 8;
  if (y > 235) {
    doc.addPage();
    y = 18;
  }
  doc.setTextColor(20, 32, 28);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('5. Daftar Transaksi', 14, y);
  y += 3;

  const txTableRows = filteredTxs.map((t) => [
    t.txId,
    t.dateJakarta.slice(0, 16),
    t.priceTier === 'RESELLER' ? `Reseller (${t.resellerName})` : 'Umum',
    t.paymentMethod,
    formatRupiah(t.totalAmount),
  ]);

  autoTable(doc, {
    startY: y,
    head: [['ID Transaksi', 'Waktu', 'Pembeli', 'Bayar', 'Total']],
    body: txTableRows.length > 0 ? txTableRows : [['Belum ada transaksi.', '-', '-', '-', '-']],
    theme: 'striped',
    headStyles: { fillColor: brand, fontSize: 8 },
    bodyStyles: { fontSize: 8 },
    columnStyles: { 4: { halign: 'right' } },
    margin: { left: 14, right: 14 },
  });

  const filename = buildFilename(scope, period, 'pdf');
  doc.save(filename);
  return filename;
}
