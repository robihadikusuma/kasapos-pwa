import React, { useState } from 'react';
import { Check, Copy, Printer, X } from 'lucide-react';
import { Transaction } from '../types/pos';
import { formatDateTimeID, formatRupiah } from '../utils/format';

interface ReceiptModalProps {
  transaction: Transaction | null;
  storeName: string;
  onClose: () => void;
}

export const ReceiptModal: React.FC<ReceiptModalProps> = ({ transaction, storeName, onClose }) => {
  const [copied, setCopied] = useState(false);

  if (!transaction) return null;

  const buildWaText = () => {
    const lines = [
      `*${storeName}*`,
      `No: ${transaction.Tx_ID}`,
      `Waktu: ${formatDateTimeID(transaction.Timestamp)}`,
      `Kasir: ${transaction.Device_ID}`,
      `Tipe: ${transaction.Tipe_Pembeli}${transaction.Nama_Reseller ? ` (${transaction.Nama_Reseller})` : ''}`,
      '------------------------',
      ...transaction.Items.map(
        (it) => `${it.Nama_Produk}\n${it.qty} x ${formatRupiah(it.harga_satuan)} = ${formatRupiah(it.subtotal)}`
      ),
      '------------------------',
      `Total (${transaction.Total_Qty} item): *${formatRupiah(transaction.Omzet)}*`,
      `Bayar (${transaction.Metode_Bayar}): ${formatRupiah(transaction.Bayar)}`,
      `Kembali: ${formatRupiah(transaction.Kembalian)}`,
      '',
      'Terima kasih atas kunjungan Anda.',
    ];
    return lines.join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildWaText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Struk Transaksi"
    >
      <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Transaksi Tersimpan</h2>
            <p className="text-xs text-slate-500">
              {transaction.syncStatus === 'SYNCED'
                ? 'Sudah terkirim ke Google Sheets'
                : 'Masuk antrean PENDING (akan dikirim saat Sync)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Tutup struk"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-50 p-5">
          <div
            id="thermal-receipt-print"
            className="mx-auto rounded-xl border border-slate-200 bg-white p-5 font-mono text-xs text-slate-800"
          >
            <div className="text-center">
              <div className="font-sans text-base font-bold text-slate-900">{storeName}</div>
              <div className="mt-1 text-[11px] text-slate-500">{formatDateTimeID(transaction.Timestamp)}</div>
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Tx ID</span>
                <span className="text-right font-semibold text-slate-900">{transaction.Tx_ID}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Perangkat</span>
                <span>{transaction.Device_ID}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Pelanggan</span>
                <span className="text-right">
                  {transaction.Tipe_Pembeli === 'RESELLER'
                    ? `Reseller · ${transaction.Nama_Reseller || transaction.ID_Reseller}`
                    : 'Umum'}
                </span>
              </div>
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-2.5">
              {transaction.Items.map((item) => (
                <div key={`${item.Barcode}-${item.harga_satuan}`}>
                  <div className="font-sans text-xs font-medium text-slate-900">{item.Nama_Produk}</div>
                  <div className="mt-0.5 flex justify-between text-[11px] tabular-nums text-slate-600">
                    <span>
                      {item.qty} x {formatRupiah(item.harga_satuan)}
                    </span>
                    <span className="font-medium text-slate-900">{formatRupiah(item.subtotal)}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="my-3 border-t border-dashed border-slate-300" />

            <div className="space-y-1.5 tabular-nums">
              <div className="flex justify-between text-sm font-bold text-slate-900">
                <span>Total ({transaction.Total_Qty})</span>
                <span>{formatRupiah(transaction.Omzet)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-600">
                <span>Bayar ({transaction.Metode_Bayar})</span>
                <span>{formatRupiah(transaction.Bayar)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-slate-600">
                <span>Kembalian</span>
                <span>{formatRupiah(transaction.Kembalian)}</span>
              </div>
            </div>

            {transaction.Catatan && (
              <>
                <div className="my-3 border-t border-dashed border-slate-300" />
                <div className="text-[11px] text-slate-600">Catatan: {transaction.Catatan}</div>
              </>
            )}

            <div className="mt-4 border-t border-dashed border-slate-300 pt-3 text-center text-[11px] text-slate-500">
              Terima kasih telah berbelanja
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-slate-200 bg-white p-4 sm:flex sm:items-center sm:justify-between">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            <span>{copied ? 'Disalin' : 'Salin Struk'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Printer className="h-4 w-4" />
            <span>Cetak</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="col-span-2 flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 whitespace-nowrap"
          >
            Transaksi Baru
          </button>
        </div>
      </div>
    </div>
  );
};
