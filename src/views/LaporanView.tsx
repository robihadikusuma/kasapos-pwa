import React, { useMemo, useState } from 'react';
import { Calendar, Download, FileText, Receipt } from 'lucide-react';
import { CustomerType, Transaction } from '../types/pos';
import {
  downloadCsv,
  formatDateTimeID,
  formatNumber,
  formatRupiah,
  getDateKeyFromIso,
  getMonthKeyFromIso,
  toLocalDateKey,
  toLocalMonthKey,
} from '../utils/format';

interface LaporanViewProps {
  transactions: Transaction[];
  onOpenReceipt: (tx: Transaction) => void;
}

type ReportMode = 'harian' | 'bulanan';
type SyncFilter = 'ALL' | 'SYNCED' | 'PENDING';

export const LaporanView: React.FC<LaporanViewProps> = ({ transactions, onOpenReceipt }) => {
  const [mode, setMode] = useState<ReportMode>('harian');
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateKey());
  const [selectedMonth, setSelectedMonth] = useState(() => toLocalMonthKey());
  const [customerFilter, setCustomerFilter] = useState<'ALL' | CustomerType>('ALL');
  const [syncFilter, setSyncFilter] = useState<SyncFilter>('ALL');

  const filteredTx = useMemo(() => {
    return transactions
      .filter((tx) => {
        if (mode === 'harian') {
          if (getDateKeyFromIso(tx.Timestamp) !== selectedDate) return false;
        } else {
          if (getMonthKeyFromIso(tx.Timestamp) !== selectedMonth) return false;
        }
        if (customerFilter !== 'ALL' && tx.Tipe_Pembeli !== customerFilter) return false;
        if (syncFilter === 'SYNCED' && tx.syncStatus !== 'SYNCED') return false;
        if (syncFilter === 'PENDING' && tx.syncStatus === 'SYNCED') return false;
        return true;
      })
      .sort((a, b) => new Date(b.Timestamp).getTime() - new Date(a.Timestamp).getTime());
  }, [transactions, mode, selectedDate, selectedMonth, customerFilter, syncFilter]);

  const summary = useMemo(() => {
    let omzet = 0;
    let modal = 0;
    let laba = 0;
    let qty = 0;
    let pendingCount = 0;
    let umumOmzet = 0;
    let resellerOmzet = 0;

    for (const tx of filteredTx) {
      omzet += tx.Omzet;
      modal += tx.Modal_HPP;
      laba += tx.Laba_Kotor;
      qty += tx.Total_Qty;
      if (tx.syncStatus !== 'SYNCED') pendingCount += 1;
      if (tx.Tipe_Pembeli === 'RESELLER') resellerOmzet += tx.Omzet;
      else umumOmzet += tx.Omzet;
    }

    const marginPct = omzet > 0 ? (laba / omzet) * 100 : 0;
    return {
      omzet,
      modal,
      laba,
      qty,
      txCount: filteredTx.length,
      pendingCount,
      marginPct,
      umumOmzet,
      resellerOmzet,
    };
  }, [filteredTx]);

  const chartSeries = useMemo(() => {
    if (mode === 'harian') {
      const buckets = new Map<number, { label: string; omzet: number; laba: number }>();
      for (let h = 6; h <= 22; h += 2) {
        buckets.set(h, { label: `${String(h).padStart(2, '0')}`, omzet: 0, laba: 0 });
      }
      for (const tx of filteredTx) {
        const d = new Date(tx.Timestamp);
        if (Number.isNaN(d.getTime())) continue;
        const h = Math.min(22, Math.max(6, Math.floor(d.getHours() / 2) * 2));
        const b = buckets.get(h);
        if (b) {
          b.omzet += tx.Omzet;
          b.laba += tx.Laba_Kotor;
        }
      }
      return Array.from(buckets.values());
    } else {
      const [y, m] = selectedMonth.split('-').map(Number);
      const daysInMonth = y && m ? new Date(y, m, 0).getDate() : 30;
      const arr: Array<{ label: string; omzet: number; laba: number }> = [];
      for (let day = 1; day <= daysInMonth; day++) {
        arr.push({ label: String(day), omzet: 0, laba: 0 });
      }
      for (const tx of filteredTx) {
        const d = new Date(tx.Timestamp);
        if (Number.isNaN(d.getTime())) continue;
        const idx = d.getDate() - 1;
        if (arr[idx]) {
          arr[idx].omzet += tx.Omzet;
          arr[idx].laba += tx.Laba_Kotor;
        }
      }
      return arr;
    }
  }, [filteredTx, mode, selectedMonth]);

  const maxOmzet = useMemo(
    () => Math.max(1, ...chartSeries.map((c) => c.omzet)),
    [chartSeries]
  );

  const handleExportCsv = () => {
    const headers = [
      'Tx_ID',
      'Timestamp',
      'Device_ID',
      'Tipe_Pembeli',
      'ID_Reseller',
      'Nama_Reseller',
      'Metode_Bayar',
      'Total_Qty',
      'Omzet',
      'Modal_HPP',
      'Laba_Kotor',
      'Status_Sync',
      'Items',
    ];
    const rows = filteredTx.map((tx) => [
      tx.Tx_ID,
      tx.Timestamp,
      tx.Device_ID,
      tx.Tipe_Pembeli,
      tx.ID_Reseller,
      tx.Nama_Reseller,
      tx.Metode_Bayar,
      tx.Total_Qty,
      tx.Omzet,
      tx.Modal_HPP,
      tx.Laba_Kotor,
      tx.syncStatus,
      tx.Items.map((i) => `${i.Nama_Produk} x${i.qty}`).join('; '),
    ]);
    const periodLabel = mode === 'harian' ? selectedDate : selectedMonth;
    downloadCsv(`laporan-kasopos-${mode}-${periodLabel}.csv`, headers, rows);
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setMode('harian')}
              className={`min-h-[38px] rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'harian' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Harian
            </button>
            <button
              type="button"
              onClick={() => setMode('bulanan')}
              className={`min-h-[38px] rounded-md px-3.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                mode === 'bulanan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Bulanan
            </button>
          </div>

          <div className="relative flex items-center">
            <Calendar className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
            {mode === 'harian' ? (
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white pr-3 pl-9 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                aria-label="Pilih tanggal laporan"
              />
            ) : (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="min-h-[42px] rounded-lg border border-slate-300 bg-white pr-3 pl-9 font-mono text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                aria-label="Pilih bulan laporan"
              />
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value as 'ALL' | CustomerType)}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-emerald-600 focus:outline-none"
            aria-label="Filter tipe pelanggan"
          >
            <option value="ALL">Semua Pelanggan</option>
            <option value="UMUM">Umum saja</option>
            <option value="RESELLER">Reseller saja</option>
          </select>

          <select
            value={syncFilter}
            onChange={(e) => setSyncFilter(e.target.value as SyncFilter)}
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 focus:border-emerald-600 focus:outline-none"
            aria-label="Filter status sync"
          >
            <option value="ALL">Semua Status</option>
            <option value="SYNCED">Terkirim</option>
            <option value="PENDING">Pending Offline</option>
          </select>

          <button
            type="button"
            disabled={filteredTx.length === 0}
            onClick={handleExportCsv}
            className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Omzet</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {formatRupiah(summary.omzet)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Umum {formatRupiah(summary.umumOmzet)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Modal (HPP)</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {formatRupiah(summary.modal)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Reseller {formatRupiah(summary.resellerOmzet)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Laba Kotor</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-emerald-700 sm:text-2xl">
            {formatRupiah(summary.laba)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            Margin {summary.marginPct.toFixed(1)}%
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Transaksi</div>
          <div className="mt-1.5 font-mono text-xl font-bold tabular-nums text-slate-900 sm:text-2xl">
            {formatNumber(summary.txCount)}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatNumber(summary.qty)} item
            {summary.pendingCount > 0 ? ` · ${summary.pendingCount} pending` : ''}
          </div>
        </div>
      </div>

      {/* Simple Precision Bar Chart */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              {mode === 'harian' ? `Distribusi Omzet per 2 Jam (${selectedDate})` : `Tren Omzet Harian (${selectedMonth})`}
            </h2>
            <p className="text-xs text-slate-500">Batang gelap = Omzet · hijau = Laba kotor</p>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto pb-1">
          <div className="flex h-40 min-w-[360px] items-end gap-1.5 border-b border-slate-200 px-1">
            {chartSeries.map((pt) => {
              const omzetPct = pt.omzet > 0 ? Math.max(6, (pt.omzet / maxOmzet) * 100) : 0;
              const labaPct = pt.laba > 0 ? Math.max(4, (pt.laba / maxOmzet) * 100) : 0;
              return (
                <div
                  key={pt.label}
                  className="group relative flex flex-1 flex-col items-center justify-end h-full"
                  title={`${pt.label}: Omzet ${formatRupiah(pt.omzet)} · Laba ${formatRupiah(pt.laba)}`}
                >
                  <div className="flex h-full w-full items-end justify-center gap-[2px]">
                    <div
                      className="w-full max-w-[16px] rounded-t-sm bg-slate-800 transition-opacity group-hover:opacity-80"
                      style={{ height: `${omzetPct}%` }}
                    />
                    <div
                      className="w-full max-w-[10px] rounded-t-sm bg-emerald-600 transition-opacity group-hover:opacity-80"
                      style={{ height: `${labaPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 flex min-w-[360px] gap-1.5 px-1">
            {chartSeries.map((pt, idx) => (
              <div
                key={`lbl-${pt.label}`}
                className="flex-1 text-center font-mono text-[10px] text-slate-500"
              >
                {mode === 'bulanan' && chartSeries.length > 16
                  ? idx % 2 === 0 || idx === chartSeries.length - 1
                    ? pt.label
                    : ''
                  : pt.label}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Transaction Ledger */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold text-slate-900">Rincian Transaksi</h2>
          <span className="text-xs text-slate-500 tabular-nums">{filteredTx.length} baris</span>
        </div>

        {filteredTx.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <FileText className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-3 text-sm text-slate-600">
              Belum ada transaksi pada periode {mode === 'harian' ? selectedDate : selectedMonth}.
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Tx ID / Waktu</th>
                    <th className="px-4 py-3">Pelanggan</th>
                    <th className="px-4 py-3 text-right">Qty</th>
                    <th className="px-4 py-3 text-right">Omzet</th>
                    <th className="px-4 py-3 text-right">Modal (HPP)</th>
                    <th className="px-4 py-3 text-right">Laba</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Struk</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTx.map((tx) => (
                    <tr key={tx.Tx_ID} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-medium text-slate-900">{tx.Tx_ID}</div>
                        <div className="text-xs text-slate-500">
                          {formatDateTimeID(tx.Timestamp)} · {tx.Device_ID}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-xs font-medium text-slate-800">
                          {tx.Tipe_Pembeli === 'RESELLER'
                            ? `Reseller · ${tx.Nama_Reseller || tx.ID_Reseller}`
                            : 'Umum'}
                        </div>
                        <div className="text-xs text-slate-500">{tx.Metode_Bayar}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(tx.Total_Qty)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-slate-900 whitespace-nowrap">
                        {formatRupiah(tx.Omzet)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {formatRupiah(tx.Modal_HPP)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-emerald-700 whitespace-nowrap">
                        {formatRupiah(tx.Laba_Kotor)}
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">
                        <span
                          className={
                            tx.syncStatus === 'SYNCED'
                              ? 'text-emerald-700'
                              : tx.syncStatus === 'FAILED'
                                ? 'font-medium text-red-600'
                                : 'font-medium text-amber-700'
                          }
                        >
                          {tx.syncStatus === 'SYNCED'
                            ? 'Terkirim'
                            : tx.syncStatus === 'FAILED'
                              ? 'Gagal Sync'
                              : 'PENDING'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenReceipt(tx)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          <span>Lihat</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="divide-y divide-slate-100 md:hidden">
              {filteredTx.map((tx) => (
                <button
                  key={tx.Tx_ID}
                  type="button"
                  onClick={() => onOpenReceipt(tx)}
                  className="flex w-full items-start justify-between gap-3 p-4 text-left hover:bg-slate-50"
                >
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs font-semibold text-slate-900">
                      {tx.Tx_ID}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {formatDateTimeID(tx.Timestamp)} ·{' '}
                      {tx.Tipe_Pembeli === 'RESELLER'
                        ? tx.Nama_Reseller || 'Reseller'
                        : 'Umum'}
                    </div>
                    <div className="mt-1 text-xs text-slate-500 tabular-nums">
                      {tx.Total_Qty} item · Laba{' '}
                      <span className="font-mono text-emerald-700">
                        {formatRupiah(tx.Laba_Kotor)}
                      </span>
                      {' · '}
                      <span
                        className={
                          tx.syncStatus === 'SYNCED' ? 'text-emerald-700' : 'font-medium text-amber-700'
                        }
                      >
                        {tx.syncStatus === 'SYNCED' ? 'Terkirim' : 'PENDING'}
                      </span>
                    </div>
                  </div>
                  <div className="font-mono text-sm font-bold tabular-nums text-slate-900 whitespace-nowrap shrink-0">
                    {formatRupiah(tx.Omzet)}
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
