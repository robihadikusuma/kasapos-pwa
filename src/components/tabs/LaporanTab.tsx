import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Loader2,
  PackagePlus,
  X,
} from 'lucide-react';
import {
  buildPeriodSummary,
  buildSalesRankingsByUnit,
  buildStockPriorityRows,
  calculateStockMapFromMutations,
  formatNumber,
  formatQtyWithUnit,
  formatRupiah,
  generatePeriodLabelID,
  getProductStatus,
  getTodayDateJakarta,
  roundQty,
  SalesRankingRow,
  SalesSortKey,
  StockPriorityRow,
} from '../../core/calculations';
import { exportReportPDF, exportReportXLSX } from '../../core/exporter';
import {
  ClosingLog,
  MonthlyExpense,
  Product,
  Reseller,
  StockMutation,
  Transaction,
  TransactionItem,
} from '../../core/types';

interface Props {
  period: string;
  activePeriod: string;
  availablePeriods: string[];
  onChangePeriod: (period: string) => void;
  products: Product[];
  resellers: Reseller[];
  transactions: Transaction[];
  items: TransactionItem[];
  mutations: StockMutation[];
  expense: MonthlyExpense;
  closingLog: ClosingLog | null;
  defaultMinStock: number;
  onQuickRestock: (productId: string, qty: number, note: string) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

type ReportTab =
  | 'Ringkasan_Bulan'
  | 'Ranking_Penjualan'
  | 'Prioritas_Stok'
  | 'Produk'
  | 'Reseller'
  | 'Transaksi'
  | 'Detail_Transaksi'
  | 'Mutasi_Stok';

const TABS: Array<{ id: ReportTab; label: string }> = [
  { id: 'Ringkasan_Bulan', label: 'Ringkasan_Bulan' },
  { id: 'Ranking_Penjualan', label: 'Ranking_Penjualan' },
  { id: 'Prioritas_Stok', label: 'Prioritas_Stok' },
  { id: 'Produk', label: 'Produk' },
  { id: 'Reseller', label: 'Reseller' },
  { id: 'Transaksi', label: 'Transaksi' },
  { id: 'Detail_Transaksi', label: 'Detail_Transaksi' },
  { id: 'Mutasi_Stok', label: 'Mutasi_Stok' },
];

export const LaporanTab: React.FC<Props> = ({
  period,
  activePeriod,
  availablePeriods,
  onChangePeriod,
  products,
  resellers,
  transactions,
  items,
  mutations,
  expense,
  closingLog,
  defaultMinStock,
  onQuickRestock,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<ReportTab>('Ringkasan_Bulan');
  const [scope, setScope] = useState<'monthly' | 'daily'>('monthly');
  const [exporting, setExporting] = useState<'xlsx' | 'pdf' | null>(null);

  const [salesSortBy, setSalesSortBy] = useState<SalesSortKey>('qty');
  const [stockFilter, setStockFilter] = useState<'all' | 'restock'>('all');

  const [restockTarget, setRestockTarget] = useState<StockPriorityRow | null>(null);
  const [restockQtyInput, setRestockQtyInput] = useState('');
  const [restockNoteInput, setRestockNoteInput] = useState('');
  const [isSavingRestock, setIsSavingRestock] = useState(false);

  const todayIso = getTodayDateJakarta();

  const summary = useMemo(
    () =>
      buildPeriodSummary(
        period,
        transactions,
        expense.amount,
        closingLog?.snapshot ?? null
      ),
    [period, transactions, expense.amount, closingLog]
  );

  const visibleTxs = useMemo(() => {
    return scope === 'daily'
      ? transactions.filter((t) => t.dateJakarta.startsWith(todayIso))
      : transactions;
  }, [transactions, scope, todayIso]);

  const txIdSet = useMemo(() => new Set(visibleTxs.map((t) => t.txId)), [visibleTxs]);

  const visibleItems = useMemo(() => {
    return scope === 'daily' ? items.filter((i) => txIdSet.has(i.txId)) : items;
  }, [items, scope, txIdSet]);

  const visibleMutations = useMemo(() => {
    return scope === 'daily'
      ? mutations.filter((m) => m.createdAt.startsWith(todayIso) || txIdSet.has(m.referenceId))
      : mutations;
  }, [mutations, scope, todayIso, txIdSet]);

  const productsWithPeriodStock = useMemo(() => {
    const stockMap = calculateStockMapFromMutations(products, mutations, period);
    return products.map((p) => ({
      ...p,
      stokAkhir: roundQty(stockMap.get(p.productId) ?? p.stokAkhir),
    }));
  }, [products, mutations, period]);

  const salesRankings = useMemo(
    () => buildSalesRankingsByUnit(products, visibleItems, salesSortBy),
    [products, visibleItems, salesSortBy]
  );

  const allStockPriority = useMemo(
    () => buildStockPriorityRows(productsWithPeriodStock, defaultMinStock),
    [productsWithPeriodStock, defaultMinStock]
  );

  const stockCounts = useMemo(() => {
    let habis = 0;
    let menipis = 0;
    let aman = 0;
    for (const row of allStockPriority) {
      if (row.status === 'HABIS') habis++;
      else if (row.status === 'MENIPIS') menipis++;
      else aman++;
    }
    return { habis, menipis, aman, needRestock: habis + menipis };
  }, [allStockPriority]);

  const visibleStockPriority = useMemo(
    () =>
      stockFilter === 'restock'
        ? allStockPriority.filter((r) => r.needsRestock)
        : allStockPriority,
    [allStockPriority, stockFilter]
  );

  const openRestockModal = (row: StockPriorityRow) => {
    setRestockTarget(row);
    const suggested =
      row.minStock > 0
        ? Math.max(row.unitType === 'WEIGHT' ? 1 : 1, Math.ceil(row.minStock * 2 - Math.max(0, row.stokAkhir)))
        : row.unitType === 'WEIGHT'
        ? 1
        : 10;
    setRestockQtyInput(String(suggested));
    setRestockNoteInput('');
  };

  const handleSubmitRestock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restockTarget || isSavingRestock) return;
    const raw = Number(restockQtyInput.replace(',', '.'));
    if (!Number.isFinite(raw) || raw <= 0) {
      onToast('warning', 'Masukkan jumlah restok yang lebih dari 0.');
      return;
    }
    const qty = restockTarget.unitType === 'WEIGHT' ? roundQty(raw) : Math.round(raw);
    if (qty <= 0) {
      onToast('warning', 'Jumlah restok harus lebih dari 0.');
      return;
    }
    setIsSavingRestock(true);
    try {
      await onQuickRestock(restockTarget.productId, qty, restockNoteInput.trim());
      onToast(
        'success',
        `Restok ${restockTarget.productName} +${formatQtyWithUnit(qty, restockTarget.unitType)} tercatat.`
      );
      setRestockTarget(null);
      setRestockQtyInput('');
      setRestockNoteInput('');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyimpan restok.');
    } finally {
      setIsSavingRestock(false);
    }
  };

  const handleExport = async (type: 'xlsx' | 'pdf') => {
    if (exporting) return;
    setExporting(type);
    try {
      const filename =
        type === 'xlsx'
          ? await exportReportXLSX(period, scope)
          : await exportReportPDF(period, scope);
      onToast('success', `Berhasil mengunduh ${filename}`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Gagal mengekspor ${type}.`);
    } finally {
      setExporting(null);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Header + Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#14201C]">Laporan &amp; Export</h2>
          <p className="text-xs text-[#52605B] mt-0.5">
            Periode {generatePeriodLabelID(period)} ({period}) · Format ekspor hanya .xlsx dan .pdf
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={period}
            onChange={(e) => onChangePeriod(e.target.value)}
            className="min-h-[42px] rounded-xl border border-[#E2E7EB] bg-white px-3 text-sm font-mono text-[#14201C] focus:border-[#0F6B4D] focus:outline-none"
            aria-label="Pilih periode laporan"
          >
            {availablePeriods.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70">
            <button
              type="button"
              onClick={() => setScope('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg min-h-[34px] transition ${
                scope === 'monthly' ? 'bg-white text-[#14201C] shadow-xs' : 'text-[#52605B]'
              }`}
            >
              Bulanan
            </button>
            <button
              type="button"
              onClick={() => setScope('daily')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg min-h-[34px] transition ${
                scope === 'daily' ? 'bg-white text-[#14201C] shadow-xs' : 'text-[#52605B]'
              }`}
            >
              Hari Ini
            </button>
          </div>

          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport('xlsx')}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#0F6B4D] px-4 text-xs font-semibold text-white hover:bg-[#0B543C] disabled:opacity-60 whitespace-nowrap"
          >
            {exporting === 'xlsx' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            <span>Export .xlsx</span>
          </button>

          <button
            type="button"
            disabled={exporting !== null}
            onClick={() => handleExport('pdf')}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-[#E2E7EB] bg-white px-4 text-xs font-semibold text-[#14201C] hover:border-[#0F6B4D] hover:text-[#0F6B4D] disabled:opacity-60 whitespace-nowrap"
          >
            {exporting === 'pdf' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileText className="h-4 w-4 text-red-700" />
            )}
            <span>Export .pdf</span>
          </button>
        </div>
      </div>

      {/* Tab Selector matching Sheets & XLSX schema */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition min-h-[38px] ${
              activeTab === t.id
                ? 'bg-[#14201C] text-white'
                : 'bg-white border border-[#E2E7EB] text-[#52605B] hover:text-[#14201C]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'Ringkasan_Bulan' && (
        <div className="space-y-4">
          {/* Primary KPI Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Omzet Penjualan', value: formatRupiah(summary.omzet), sub: `${summary.txCount} transaksi` },
              { label: 'Modal (HPP)', value: formatRupiah(summary.modalHpp), sub: 'Snapshot HPP terjual' },
              { label: 'Laba Kotor', value: formatRupiah(summary.labaKotor), sub: 'Omzet - Modal HPP' },
              {
                label: 'Laba Bersih',
                value: formatRupiah(summary.labaBersih),
                sub: `Beban ${formatRupiah(summary.bebanOperasional)}`,
                highlight: true,
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className={`rounded-2xl border p-4 ${
                  kpi.highlight
                    ? 'border-[#0F6B4D]/30 bg-[#E8F3EE]'
                    : 'border-[#E2E7EB] bg-white'
                }`}
              >
                <p className="text-xs text-[#52605B]">{kpi.label}</p>
                <p
                  className={`mt-1.5 font-display text-lg sm:text-xl font-bold font-mono tabular-nums ${
                    kpi.highlight ? 'text-[#0F6B4D]' : 'text-[#14201C]'
                  }`}
                >
                  {kpi.value}
                </p>
                <p className="mt-0.5 text-[11px] text-[#52605B] tabular-nums">{kpi.sub}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Breakdown */}
            <div className="rounded-2xl border border-[#E2E7EB] bg-white p-5 space-y-4">
              <h3 className="font-display text-sm font-bold text-[#14201C]">
                Rincian Metode Bayar &amp; Tipe Pembeli
              </h3>
              <div className="divide-y divide-[#E2E7EB] text-sm tabular-nums">
                {(['Tunai', 'QRIS', 'Transfer'] as const).map((m) => (
                  <div key={m} className="py-2.5 flex items-center justify-between">
                    <div>
                      <span className="font-medium text-[#14201C]">{m}</span>
                      <span className="ml-2 text-xs text-[#52605B]">
                        {summary.byPaymentMethod[m].count} tx
                      </span>
                    </div>
                    <span className="font-mono font-semibold text-[#14201C]">
                      {formatRupiah(summary.byPaymentMethod[m].total)}
                    </span>
                  </div>
                ))}
                <div className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-medium text-[#14201C]">Pembeli Umum</span>
                    <span className="ml-2 text-xs text-[#52605B]">
                      {summary.byPriceTier.UMUM.count} tx
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-[#14201C]">
                    {formatRupiah(summary.byPriceTier.UMUM.total)}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <div>
                    <span className="font-medium text-[#0F6B4D]">Reseller</span>
                    <span className="ml-2 text-xs text-[#52605B]">
                      {summary.byPriceTier.RESELLER.count} tx
                    </span>
                  </div>
                  <span className="font-mono font-semibold text-[#0F6B4D]">
                    {formatRupiah(summary.byPriceTier.RESELLER.total)}
                  </span>
                </div>
              </div>
            </div>

            {/* Saldo Awal / Carry-Over Bulan Lalu */}
            <div className="rounded-2xl border border-[#E2E7EB] bg-white p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-[#14201C]">
                Saldo Awal / Rekap Bulan Lalu
              </h3>
              {summary.carryOver ? (
                <div className="divide-y divide-[#E2E7EB] text-sm tabular-nums">
                  <div className="py-2 flex justify-between text-xs text-[#52605B]">
                    <span>Kunci Carry-Over</span>
                    <span className="font-mono text-[#14201C]">{summary.carryOver.closingKey}</span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-[#52605B]">Modal (HPP)</span>
                    <span className="font-mono font-semibold">
                      {formatRupiah(summary.carryOver.modalHpp)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-[#52605B]">Laba Kotor</span>
                    <span className="font-mono font-semibold">
                      {formatRupiah(summary.carryOver.labaKotor)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="text-[#52605B]">Beban Operasional</span>
                    <span className="font-mono font-semibold">
                      {formatRupiah(summary.carryOver.bebanOperasional)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className="font-semibold text-[#14201C]">Laba Bersih</span>
                    <span className="font-mono font-bold text-[#0F6B4D]">
                      {formatRupiah(summary.carryOver.labaBersih)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#52605B] leading-relaxed py-4">
                  Belum ada carry-over dari bulan sebelumnya untuk periode {period}. Saat masuk bulan baru atau menjalankan &ldquo;Tutup Buku &amp; Carry-Over Manual&rdquo; di Pengaturan, rekap bulan lalu akan otomatis disalin ke blok ini.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'Ranking_Penjualan' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-[#E2E7EB] bg-white p-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#14201C]">
                Rincian Penjualan Item (Terbanyak &rarr; Terkecil)
              </h3>
              <p className="text-xs text-[#52605B] mt-0.5">
                Dihitung dari Detail_Transaksi {scope === 'daily' ? `hari ini (${todayIso})` : `periode ${period}`}, termasuk produk dengan penjualan 0.
              </p>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 self-start sm:self-auto">
              {(
                [
                  { id: 'qty', label: 'Qty Terjual' },
                  { id: 'omzet', label: 'Omzet' },
                  { id: 'laba', label: 'Laba' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSalesSortBy(opt.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg min-h-[34px] whitespace-nowrap shrink-0 transition ${
                    salesSortBy === opt.id
                      ? 'bg-white text-[#14201C] shadow-xs'
                      : 'text-[#52605B] hover:text-[#14201C]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <SalesRankingTable
            title="Satuan (UNIT / pcs)"
            subtitle={`${salesRankings.unitRows.length} produk terdaftar`}
            rows={salesRankings.unitRows}
            emptyText="Belum ada produk satuan (pcs) di master Produk."
            highlightSort={salesSortBy}
          />

          <SalesRankingTable
            title="Timbangan (KG)"
            subtitle={`${salesRankings.weightRows.length} produk terdaftar`}
            rows={salesRankings.weightRows}
            emptyText="Belum ada produk timbangan (kg) di master Produk."
            highlightSort={salesSortBy}
          />
        </div>
      )}

      {activeTab === 'Prioritas_Stok' && (
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 rounded-2xl border border-[#E2E7EB] bg-white p-4">
            <div>
              <h3 className="font-display text-sm font-bold text-[#14201C]">
                Prioritas Stok Produk (Patokan Restok)
              </h3>
              <p className="text-xs text-[#52605B] mt-0.5">
                Urutan paling mendesak berdasarkan rasio sisa stok terhadap batas minimum masing-masing produk.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs tabular-nums">
                <span className="font-semibold text-red-700">
                  HABIS: {stockCounts.habis}
                </span>
                <span className="font-semibold text-amber-800">
                  MENIPIS: {stockCounts.menipis}
                </span>
                <span className="font-semibold text-[#0F6B4D]">
                  AMAN: {stockCounts.aman}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 self-start md:self-auto">
              <button
                type="button"
                onClick={() => setStockFilter('all')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg min-h-[34px] whitespace-nowrap shrink-0 transition ${
                  stockFilter === 'all'
                    ? 'bg-white text-[#14201C] shadow-xs'
                    : 'text-[#52605B] hover:text-[#14201C]'
                }`}
              >
                Semua Produk ({allStockPriority.length})
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('restock')}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg min-h-[34px] whitespace-nowrap shrink-0 transition ${
                  stockFilter === 'restock'
                    ? 'bg-white text-red-700 shadow-xs'
                    : 'text-[#52605B] hover:text-[#14201C]'
                }`}
              >
                Perlu Restok Saja ({stockCounts.needRestock})
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-[#E2E7EB] bg-white overflow-x-auto">
            <table className="w-full text-left text-xs tabular-nums min-w-[740px]">
              <thead className="bg-[#F6F7F8] border-b border-[#E2E7EB] text-[#52605B]">
                <tr>
                  <th className="px-4 py-3 font-semibold text-center w-16">Rank</th>
                  <th className="px-3 py-3 font-semibold">Nama Produk</th>
                  <th className="px-3 py-3 font-semibold text-center">Satuan</th>
                  <th className="px-3 py-3 font-semibold text-right">Stok Akhir</th>
                  <th className="px-3 py-3 font-semibold text-right">Batas Min</th>
                  <th className="px-3 py-3 font-semibold text-right">Rasio</th>
                  <th className="px-3 py-3 font-semibold text-center">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E7EB]">
                {visibleStockPriority.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[#52605B]">
                      {stockFilter === 'restock'
                        ? 'Semua stok produk saat ini dalam kondisi AMAN.'
                        : 'Belum ada produk aktif terdaftar.'}
                    </td>
                  </tr>
                ) : (
                  visibleStockPriority.map((row) => (
                    <tr key={row.productId} className="hover:bg-[#F6F7F8]/60">
                      <td className="px-4 py-2.5 text-center font-mono font-semibold text-[#52605B]">
                        #{row.rank}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-[#14201C]">{row.productName}</div>
                        {row.barcode && (
                          <div className="text-[11px] font-mono text-[#52605B]">{row.barcode}</div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono text-[#52605B]">
                        {row.unitLabel}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-bold ${
                          row.status === 'HABIS'
                            ? 'text-red-700'
                            : row.status === 'MENIPIS'
                            ? 'text-amber-800'
                            : 'text-[#14201C]'
                        }`}
                      >
                        {formatQtyWithUnit(row.stokAkhir, row.unitType)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#52605B]">
                        {row.minStock > 0
                          ? formatQtyWithUnit(row.minStock, row.unitType)
                          : 'Belum diatur'}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#52605B]">
                        {row.stockRatio !== null
                          ? `${formatNumber(roundQty(row.stockRatio * 100), 1)}%`
                          : '-'}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <span
                          className={`inline-flex items-center justify-center rounded-md border px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                            row.status === 'HABIS'
                              ? 'border-red-200 bg-red-50 text-red-700'
                              : row.status === 'MENIPIS'
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-[#0F6B4D]/25 bg-[#E8F3EE] text-[#0F6B4D]'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => openRestockModal(row)}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#0F6B4D]/30 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0F6B4D] hover:bg-[#E8F3EE] min-h-[34px] whitespace-nowrap shrink-0 transition"
                        >
                          <PackagePlus className="h-3.5 w-3.5" />
                          <span>Restok</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'Produk' && (
        <div className="rounded-2xl border border-[#E2E7EB] bg-white overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums min-w-[680px]">
            <thead className="bg-[#F6F7F8] border-b border-[#E2E7EB] text-[#52605B]">
              <tr>
                <th className="px-4 py-3 font-semibold">Produk</th>
                <th className="px-3 py-3 font-semibold">Kode</th>
                <th className="px-3 py-3 font-semibold text-right">HPP</th>
                <th className="px-3 py-3 font-semibold text-right">Jual Umum</th>
                <th className="px-3 py-3 font-semibold text-right">Reseller</th>
                <th className="px-3 py-3 font-semibold text-right">Stok Awal</th>
                <th className="px-3 py-3 font-semibold text-right">Stok Akhir</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E7EB]">
              {products.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-[#52605B]">
                    Belum ada produk.
                  </td>
                </tr>
              ) : (
                products.map((p) => {
                  const status = getProductStatus(p, defaultMinStock);
                  return (
                    <tr key={p.productId}>
                      <td className="px-4 py-2.5 font-semibold text-[#14201C]">{p.name}</td>
                      <td className="px-3 py-2.5 font-mono text-[#52605B]">{p.barcode}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{formatRupiah(p.hppPerUnit)}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{formatRupiah(p.hargaJualAkhir)}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-[#0F6B4D]">{formatRupiah(p.hargaReseller)}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{formatQtyWithUnit(p.stokAwalBulan, p.unitType)}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold">{formatQtyWithUnit(p.stokAkhir, p.unitType)}</td>
                      <td
                        className={`px-4 py-2.5 font-semibold ${
                          status === 'Habis'
                            ? 'text-red-700'
                            : status === 'Menipis'
                            ? 'text-amber-700'
                            : 'text-[#0F6B4D]'
                        }`}
                      >
                        {status}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'Reseller' && (
        <div className="rounded-2xl border border-[#E2E7EB] bg-white overflow-x-auto">
          <table className="w-full text-left text-xs min-w-[540px]">
            <thead className="bg-[#F6F7F8] border-b border-[#E2E7EB] text-[#52605B]">
              <tr>
                <th className="px-4 py-3 font-semibold">ID</th>
                <th className="px-3 py-3 font-semibold">Nama</th>
                <th className="px-3 py-3 font-semibold">No. WA</th>
                <th className="px-4 py-3 font-semibold">Alamat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E7EB]">
              {resellers.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-8 text-center text-[#52605B]">
                    Belum ada reseller.
                  </td>
                </tr>
              ) : (
                resellers.map((r) => (
                  <tr key={r.resellerId}>
                    <td className="px-4 py-2.5 font-mono text-[#0F6B4D]">{r.resellerId}</td>
                    <td className="px-3 py-2.5 font-semibold text-[#14201C]">{r.name}</td>
                    <td className="px-3 py-2.5 font-mono text-[#52605B]">{r.whatsapp || '-'}</td>
                    <td className="px-4 py-2.5 text-[#52605B]">{r.address || '-'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'Transaksi' && (
        <div className="rounded-2xl border border-[#E2E7EB] bg-white overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums min-w-[680px]">
            <thead className="bg-[#F6F7F8] border-b border-[#E2E7EB] text-[#52605B]">
              <tr>
                <th className="px-4 py-3 font-semibold">txId</th>
                <th className="px-3 py-3 font-semibold">Waktu</th>
                <th className="px-3 py-3 font-semibold">Pembeli</th>
                <th className="px-3 py-3 font-semibold">Bayar</th>
                <th className="px-3 py-3 font-semibold text-right">Total</th>
                <th className="px-3 py-3 font-semibold text-right">Laba Kotor</th>
                <th className="px-4 py-3 font-semibold">Sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E7EB]">
              {visibleTxs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#52605B]">
                    Belum ada transaksi pada filter ini.
                  </td>
                </tr>
              ) : (
                visibleTxs.map((t) => (
                  <tr key={t.txId}>
                    <td className="px-4 py-2.5 font-mono text-[#14201C]">{t.txId}</td>
                    <td className="px-3 py-2.5 font-mono text-[#52605B]">{t.dateJakarta.slice(0, 16)}</td>
                    <td className="px-3 py-2.5 text-[#14201C]">
                      {t.priceTier === 'RESELLER' ? `Reseller (${t.resellerName})` : 'Umum'}
                    </td>
                    <td className="px-3 py-2.5 text-[#52605B]">{t.paymentMethod}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold">{formatRupiah(t.totalAmount)}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-[#0F6B4D]">{formatRupiah(t.grossProfit)}</td>
                    <td className={`px-4 py-2.5 font-semibold ${t.syncStatus === 'SYNCED' ? 'text-[#0F6B4D]' : 'text-amber-700'}`}>
                      {t.syncStatus}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'Detail_Transaksi' && (
        <div className="rounded-2xl border border-[#E2E7EB] bg-white overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums min-w-[680px]">
            <thead className="bg-[#F6F7F8] border-b border-[#E2E7EB] text-[#52605B]">
              <tr>
                <th className="px-4 py-3 font-semibold">txId</th>
                <th className="px-3 py-3 font-semibold">Produk (Snapshot)</th>
                <th className="px-3 py-3 font-semibold text-right">Qty</th>
                <th className="px-3 py-3 font-semibold text-right">HPP Snapshot</th>
                <th className="px-3 py-3 font-semibold text-right">Harga Dipakai</th>
                <th className="px-4 py-3 font-semibold text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E7EB]">
              {visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#52605B]">
                    Belum ada detail transaksi.
                  </td>
                </tr>
              ) : (
                visibleItems.map((i) => (
                  <tr key={i.itemId}>
                    <td className="px-4 py-2.5 font-mono text-[#52605B]">{i.txId}</td>
                    <td className="px-3 py-2.5 font-semibold text-[#14201C]">{i.productNameSnapshot}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{formatQtyWithUnit(i.qty, i.unitTypeSnapshot)}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{formatRupiah(i.hppPerUnitSnapshot)}</td>
                    <td className="px-3 py-2.5 text-right font-mono">{formatRupiah(i.hargaDipakaiSnapshot)}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold">{formatRupiah(i.subtotal)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'Mutasi_Stok' && (
        <div className="rounded-2xl border border-[#E2E7EB] bg-white overflow-x-auto">
          <table className="w-full text-left text-xs tabular-nums min-w-[680px]">
            <thead className="bg-[#F6F7F8] border-b border-[#E2E7EB] text-[#52605B]">
              <tr>
                <th className="px-4 py-3 font-semibold">opId</th>
                <th className="px-3 py-3 font-semibold">Produk</th>
                <th className="px-3 py-3 font-semibold">Tipe</th>
                <th className="px-3 py-3 font-semibold text-right">Delta</th>
                <th className="px-3 py-3 font-semibold">Referensi</th>
                <th className="px-4 py-3 font-semibold">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E7EB]">
              {visibleMutations.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[#52605B]">
                    Belum ada mutasi stok pada filter ini.
                  </td>
                </tr>
              ) : (
                visibleMutations.map((m) => (
                  <tr key={m.opId}>
                    <td className="px-4 py-2.5 font-mono text-[#52605B]">{m.opId}</td>
                    <td className="px-3 py-2.5 font-semibold text-[#14201C]">{m.productNameSnapshot}</td>
                    <td className="px-3 py-2.5 font-mono">{m.mutationType}</td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-bold ${
                        m.qtyDelta < 0 ? 'text-red-700' : 'text-[#0F6B4D]'
                      }`}
                    >
                      {m.qtyDelta > 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#52605B]">{m.referenceId}</td>
                    <td className="px-4 py-2.5 text-[#52605B]">{m.note}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Quick RESTOCK Modal */}
      {restockTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="restock-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white border border-[#E2E7EB] shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E7EB] px-5 py-3.5">
              <div>
                <h3
                  id="restock-modal-title"
                  className="font-display text-base font-bold text-[#14201C]"
                >
                  Catat Mutasi RESTOCK
                </h3>
                <p className="text-xs text-[#52605B] mt-0.5">{restockTarget.productName}</p>
              </div>
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#52605B] hover:bg-slate-100"
                aria-label="Tutup dialog restok"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitRestock} className="p-5 space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] p-3 text-xs tabular-nums">
                <div>
                  <span className="text-[#52605B] block">Stok Saat Ini</span>
                  <span className="font-mono font-bold text-[#14201C] text-sm">
                    {formatQtyWithUnit(restockTarget.stokAkhir, restockTarget.unitType)}
                  </span>
                </div>
                <div>
                  <span className="text-[#52605B] block">Batas Minimum</span>
                  <span className="font-mono font-bold text-[#14201C] text-sm">
                    {restockTarget.minStock > 0
                      ? formatQtyWithUnit(restockTarget.minStock, restockTarget.unitType)
                      : 'Belum diatur'}
                  </span>
                </div>
              </div>

              {period !== activePeriod && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Mutasi RESTOCK akan dicatat ke periode aktif{' '}
                  <span className="font-mono font-bold">{activePeriod}</span>.
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
                  Jumlah Tambahan Stok ({restockTarget.unitLabel})
                </label>
                <input
                  type="number"
                  min={restockTarget.unitType === 'WEIGHT' ? '0.001' : '1'}
                  step={restockTarget.unitType === 'WEIGHT' ? 'any' : '1'}
                  required
                  autoFocus
                  value={restockQtyInput}
                  onChange={(e) => setRestockQtyInput(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] px-3 text-sm font-mono text-[#14201C] focus:border-[#0F6B4D] focus:outline-none"
                  placeholder={restockTarget.unitType === 'WEIGHT' ? 'Contoh: 2.5' : 'Contoh: 12'}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
                  Catatan (Opsional)
                </label>
                <input
                  type="text"
                  value={restockNoteInput}
                  onChange={(e) => setRestockNoteInput(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] px-3 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:outline-none"
                  placeholder="Contoh: Belanja pasar / kiriman distributor"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRestockTarget(null)}
                  disabled={isSavingRestock}
                  className="min-h-[42px] rounded-xl border border-[#E2E7EB] bg-white px-4 text-xs font-semibold text-[#52605B] hover:text-[#14201C]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSavingRestock}
                  className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[#0F6B4D] px-4 text-xs font-semibold text-white hover:bg-[#0B543C] disabled:opacity-60"
                >
                  {isSavingRestock && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Simpan Restok</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

interface SalesRankingTableProps {
  title: string;
  subtitle: string;
  rows: SalesRankingRow[];
  emptyText: string;
  highlightSort: SalesSortKey;
}

const SalesRankingTable: React.FC<SalesRankingTableProps> = ({
  title,
  subtitle,
  rows,
  emptyText,
  highlightSort,
}) => (
  <div className="rounded-2xl border border-[#E2E7EB] bg-white overflow-hidden">
    <div className="flex items-center justify-between border-b border-[#E2E7EB] bg-[#F6F7F8]/60 px-4 py-3">
      <h4 className="font-display text-sm font-bold text-[#14201C]">{title}</h4>
      <span className="text-[11px] font-medium text-[#52605B] tabular-nums">{subtitle}</span>
    </div>
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs tabular-nums min-w-[680px]">
        <thead className="bg-[#F6F7F8] border-b border-[#E2E7EB] text-[#52605B]">
          <tr>
            <th className="px-4 py-2.5 font-semibold text-center w-20">Peringkat</th>
            <th className="px-3 py-2.5 font-semibold">Nama Produk</th>
            <th className="px-3 py-2.5 font-semibold text-center">Satuan</th>
            <th
              className={`px-3 py-2.5 font-semibold text-right ${
                highlightSort === 'qty' ? 'text-[#0F6B4D]' : ''
              }`}
            >
              Total Terjual
            </th>
            <th
              className={`px-3 py-2.5 font-semibold text-right ${
                highlightSort === 'omzet' ? 'text-[#0F6B4D]' : ''
              }`}
            >
              Total Omzet
            </th>
            <th
              className={`px-3 py-2.5 font-semibold text-right ${
                highlightSort === 'laba' ? 'text-[#0F6B4D]' : ''
              }`}
            >
              Total Laba
            </th>
            <th className="px-4 py-2.5 font-semibold text-right">Jumlah Struk</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#E2E7EB]">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-4 py-8 text-center text-[#52605B]">
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((r) => {
              const isZero = r.totalSold <= 0;
              return (
                <tr
                  key={r.productId}
                  className={isZero ? 'text-[#52605B]/80' : 'text-[#14201C]'}
                >
                  <td className="px-4 py-2.5 text-center font-mono font-semibold">
                    #{r.rank}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className={isZero ? 'font-medium' : 'font-semibold'}>
                      {r.productName}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono text-[#52605B]">
                    {r.unitLabel}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono ${
                      highlightSort === 'qty' && !isZero ? 'font-bold text-[#0F6B4D]' : ''
                    }`}
                  >
                    {formatQtyWithUnit(r.totalSold, r.unitType)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono ${
                      highlightSort === 'omzet' && !isZero ? 'font-bold text-[#0F6B4D]' : ''
                    }`}
                  >
                    {formatRupiah(r.totalOmzet)}
                  </td>
                  <td
                    className={`px-3 py-2.5 text-right font-mono ${
                      highlightSort === 'laba' && !isZero ? 'font-bold text-[#0F6B4D]' : ''
                    }`}
                  >
                    {formatRupiah(r.totalLaba)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">
                    {r.receiptCount}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  </div>
);

