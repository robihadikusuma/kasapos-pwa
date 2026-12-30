import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  CloudUpload,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  LogOut,
  PlusCircle,
  RefreshCw,
  CalendarClock,
  Save,
  Store,
} from 'lucide-react';
import {
  buildClosingKey,
  formatRupiah,
  generatePeriodLabelID,
  getNextPeriod,
  getSpreadsheetNameForPeriod,
} from '../../core/calculations';
import { DEFAULT_STORE_NAME } from '../../core/db';
import { exportReportPDF, exportReportXLSX } from '../../core/exporter';
import { AppConfig, MonthlyExpense, PeriodSheetRecord, StoreProfile } from '../../core/types';
import { ConfirmModal } from '../ConfirmModal';
import { GoogleSignInButton } from '../GoogleSignInButton';
import { PWAInstallButton } from '../PWAInstallButton';

interface Props {
  config: AppConfig;
  storeProfiles: StoreProfile[];
  expense: MonthlyExpense;
  grossProfitThisPeriod: number;
  pendingCount: number;
  isOnline: boolean;
  hasAccessToken: boolean;
  isSyncing: boolean;
  isSigningIn: boolean;
  activeSheet: PeriodSheetRecord | undefined;
  onSaveConfig: (patch: Partial<AppConfig>) => Promise<void>;
  onUpdateStoreName: (payload: { storeName: string; isDefaultStoreName: boolean }) => Promise<void>;
  onOpenCreateStoreModal: () => void;
  onSwitchStoreProfile: (storeId: string) => Promise<void>;
  onSaveExpense: (amount: number, notes: string) => Promise<void>;
  onConnectGoogle: () => Promise<void>;
  onDisconnectGoogle: () => Promise<void>;
  onSyncNow: () => Promise<void>;
  onMigrateLocalToCloud: () => Promise<void>;
  onManualClosePeriod: (fromPeriod: string, toPeriod: string) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

export const PengaturanTab: React.FC<Props> = ({
  config,
  storeProfiles,
  expense,
  grossProfitThisPeriod,
  pendingCount,
  isOnline,
  hasAccessToken,
  isSyncing,
  isSigningIn,
  activeSheet,
  onSaveConfig,
  onUpdateStoreName,
  onOpenCreateStoreModal,
  onSwitchStoreProfile,
  onSaveExpense,
  onConnectGoogle,
  onDisconnectGoogle,
  onSyncNow,
  onMigrateLocalToCloud,
  onManualClosePeriod,
  onToast,
}) => {
  const storeInputRef = useRef<HTMLInputElement | null>(null);
  const [deviceId, setDeviceId] = useState(config.deviceId);
  const [storeNameInput, setStoreNameInput] = useState(config.storeName);
  const [showEmptyStoreWarning, setShowEmptyStoreWarning] = useState(false);
  const [storeValidationError, setStoreValidationError] = useState<string | null>(null);
  const [isSavingStore, setIsSavingStore] = useState(false);

  const [defaultMinStock, setDefaultMinStock] = useState(String(config.defaultMinStock));
  const [expenseAmount, setExpenseAmount] = useState(String(expense.amount));
  const [expenseNotes, setExpenseNotes] = useState(expense.notes);

  const [showSyncConfirm, setShowSyncConfirm] = useState(false);
  const [showMigrateConfirm, setShowMigrateConfirm] = useState(false);
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);

  useEffect(() => {
    setDeviceId(config.deviceId);
    setDefaultMinStock(String(config.defaultMinStock));
  }, [config.deviceId, config.defaultMinStock]);

  useEffect(() => {
    setStoreNameInput(config.storeName);
    setShowEmptyStoreWarning(false);
    setStoreValidationError(null);
  }, [config.storeName, config.storeId]);

  useEffect(() => {
    setExpenseAmount(String(expense.amount));
    setExpenseNotes(expense.notes);
  }, [expense.amount, expense.notes, expense.period]);

  const nextPeriod = getNextPeriod(config.activePeriod);
  const closingKeyPreview = buildClosingKey(config.activePeriod, nextPeriod);
  const parsedExpense = Math.max(0, Math.round(Number(expenseAmount) || 0));
  const netProfitPreview = Math.round(grossProfitThisPeriod - parsedExpense);

  const handleSaveStoreNameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingStore) return;

    const trimmed = storeNameInput.trim();
    if (!trimmed) {
      setStoreValidationError(null);
      setShowEmptyStoreWarning(true);
      return;
    }

    if (trimmed.length < 2) {
      setShowEmptyStoreWarning(false);
      setStoreValidationError(
        `Nama warung minimal 2 karakter, atau kosongkan untuk memakai nama default '${DEFAULT_STORE_NAME}'.`
      );
      return;
    }

    setIsSavingStore(true);
    try {
      await onUpdateStoreName({ storeName: trimmed, isDefaultStoreName: false });
    } finally {
      setIsSavingStore(false);
    }
  };

  const handleUseDefaultStoreName = async () => {
    if (isSavingStore) return;
    setIsSavingStore(true);
    try {
      await onUpdateStoreName({ storeName: DEFAULT_STORE_NAME, isDefaultStoreName: true });
      setShowEmptyStoreWarning(false);
    } finally {
      setIsSavingStore(false);
    }
  };

  const handleSaveIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveConfig({
      deviceId,
      defaultMinStock: Math.max(0, Number(defaultMinStock) || 5),
    });
    onToast('success', 'Pengaturan perangkat & stok minimum disimpan.');
  };

  const handleSaveExpenseForm = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveExpense(parsedExpense, expenseNotes);
    onToast('success', `Beban operasional periode ${config.activePeriod} diperbarui.`);
  };

  const handleExport = async (type: 'xlsx' | 'pdf') => {
    try {
      const file =
        type === 'xlsx'
          ? await exportReportXLSX(config.activePeriod, 'monthly')
          : await exportReportPDF(config.activePeriod, 'monthly');
      onToast('success', `Berhasil mengunduh ${file}`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : `Gagal ekspor ${type}.`);
    }
  };

  return (
    <div className="space-y-4 pb-8 max-w-4xl">
      <div>
        <h2 className="font-display text-xl font-bold text-[#14201C]">Pengaturan &amp; Sinkronisasi</h2>
        <p className="text-xs text-[#52605B] mt-0.5">
          Perangkat {config.deviceId} · Periode aktif {generatePeriodLabelID(config.activePeriod)} ({config.activePeriod})
        </p>
      </div>

      {/* PWA Install Prompt if available */}
      <PWAInstallButton />

      {/* Edit Nama Warung & Profil Toko */}
      <form
        onSubmit={handleSaveStoreNameSubmit}
        className="rounded-2xl border border-[#E2E7EB] bg-white p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F3EE] text-[#0F6B4D]">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-base font-bold text-[#14201C]">
                  Edit Nama Warung
                </h3>
                {config.isDefaultStoreName && (
                  <span className="inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    Default
                  </span>
                )}
              </div>
              <p className="text-xs text-[#52605B] mt-0.5">
                {config.storeId ? (
                  <>
                    ID Toko: <span className="font-mono text-[#14201C]">{config.storeId}</span> ·{' '}
                  </>
                ) : null}
                Tampil di header aplikasi, struk, export .xlsx, dan .pdf.
                {config.appMode === 'google' && ' Perubahan masuk antrean sync PENDING.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenCreateStoreModal}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3 text-xs font-semibold text-[#0F6B4D] hover:bg-[#E8F3EE] self-start whitespace-nowrap"
          >
            <PlusCircle className="h-4 w-4" />
            <span>Buat Toko Baru</span>
          </button>
        </div>

        <div className="space-y-2.5">
          <label htmlFor="settings-store-name" className="block text-xs font-semibold text-[#14201C]">
            Nama Warung / Toko
          </label>
          <input
            ref={storeInputRef}
            id="settings-store-name"
            type="text"
            value={storeNameInput}
            onChange={(e) => {
              setStoreNameInput(e.target.value);
              if (showEmptyStoreWarning) setShowEmptyStoreWarning(false);
              if (storeValidationError) setStoreValidationError(null);
            }}
            placeholder="Contoh: Warung Maju Jaya"
            className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
          />
        </div>

        {storeValidationError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {storeValidationError}
          </div>
        )}

        {showEmptyStoreWarning ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <p className="text-sm font-medium leading-snug">
                Nama toko kosong. Jika dilanjutkan, sistem akan memakai nama default &apos;{DEFAULT_STORE_NAME}&apos;.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isSavingStore}
                onClick={handleUseDefaultStoreName}
                className="min-h-[42px] rounded-xl bg-[#0F6B4D] px-4 text-xs font-semibold text-white hover:bg-[#0B543C] disabled:opacity-60 whitespace-nowrap"
              >
                Pakai Default (&apos;{DEFAULT_STORE_NAME}&apos;)
              </button>
              <button
                type="button"
                disabled={isSavingStore}
                onClick={() => {
                  setShowEmptyStoreWarning(false);
                  window.setTimeout(() => storeInputRef.current?.focus(), 20);
                }}
                className="min-h-[42px] rounded-xl border border-amber-300 bg-white px-4 text-xs font-semibold text-amber-900 hover:bg-amber-100/60 whitespace-nowrap"
              >
                Kembali Mengisi
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={isSavingStore}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#0F6B4D] px-5 text-xs font-semibold text-white hover:bg-[#0B543C] disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{isSavingStore ? 'Menyimpan...' : 'Simpan Nama Warung'}</span>
            </button>

            {storeProfiles.length > 1 && (
              <div className="flex items-center gap-2 text-xs text-[#52605B]">
                <span className="whitespace-nowrap">Ganti profil toko:</span>
                <select
                  value={config.storeId}
                  onChange={(e) => onSwitchStoreProfile(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3 text-xs font-semibold text-[#14201C] focus:border-[#0F6B4D] focus:outline-none"
                >
                  {storeProfiles.map((sp) => (
                    <option key={sp.storeId} value={sp.storeId}>
                      {sp.storeName} {sp.isDefaultStoreName ? '(Default)' : ''} · {sp.storeId}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
      </form>

      {/* Google Cloud Sheets Connection & Sync */}
      <section className="rounded-2xl border border-[#E2E7EB] bg-white p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F3EE] text-[#0F6B4D]">
              <Cloud className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-[#14201C]">
                Sinkronisasi Google Sheets
              </h3>
              <p className="text-xs text-[#52605B] mt-0.5">
                {config.appMode === 'google' && config.googleAccountEmail
                  ? `Terhubung: ${config.googleAccountEmail}`
                  : 'Saat ini berjalan di Mode Offline (IndexedDB lokal).'}
              </p>
              <p className="text-xs text-[#52605B] mt-1 tabular-nums">
                Antrean menunggu sinkronisasi:{' '}
                <strong className={pendingCount > 0 ? 'text-amber-700' : 'text-[#0F6B4D]'}>
                  {pendingCount} PENDING
                </strong>
                {config.lastSyncedAt && (
                  <>
                    {' '}
                    · Terakhir sinkron:{' '}
                    {new Date(config.lastSyncedAt).toLocaleString('id-ID', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </>
                )}
              </p>
            </div>
          </div>

          {activeSheet?.webViewLink && (
            <a
              href={activeSheet.webViewLink}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3 text-xs font-semibold text-[#0F6B4D] hover:bg-[#E8F3EE] self-start whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Buka Sheet</span>
            </a>
          )}
        </div>

        <div className="rounded-xl bg-[#F6F7F8] border border-[#E2E7EB] p-3 text-xs text-[#52605B]">
          File bulanan target:{' '}
          <span className="font-mono font-semibold text-[#14201C]">
            {getSpreadsheetNameForPeriod(config.activePeriod)}
          </span>
          {activeSheet?.spreadsheetId && (
            <span className="block mt-0.5 font-mono text-[11px] truncate">
              ID tersimpan: {activeSheet.spreadsheetId}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {config.appMode === 'google' && hasAccessToken ? (
            <>
              <button
                type="button"
                disabled={isSyncing || !isOnline}
                onClick={() => setShowSyncConfirm(true)}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#0F6B4D] px-4 text-sm font-semibold text-white hover:bg-[#0B543C] disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
                <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronisasi Sekarang'}</span>
              </button>

              {!config.hasMigratedLocalToCloud && (
                <button
                  type="button"
                  disabled={isSyncing || !isOnline}
                  onClick={() => setShowMigrateConfirm(true)}
                  className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-[#0F6B4D] bg-white px-4 text-sm font-semibold text-[#0F6B4D] hover:bg-[#E8F3EE] disabled:opacity-50"
                >
                  <CloudUpload className="h-4 w-4" />
                  <span>Unggah Data Lokal ke Cloud</span>
                </button>
              )}

              <button
                type="button"
                onClick={onConnectGoogle}
                disabled={isSigningIn}
                className="min-h-[44px] rounded-xl border border-[#E2E7EB] bg-white px-4 text-xs font-semibold text-[#14201C] hover:bg-slate-50"
              >
                Ganti Akun
              </button>

              <button
                type="button"
                onClick={onDisconnectGoogle}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#E2E7EB] bg-white px-4 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Ke Mode Offline</span>
              </button>
            </>
          ) : (
            <div className="space-y-2.5 w-full">
              <GoogleSignInButton
                onClick={onConnectGoogle}
                loading={isSigningIn}
                label={
                  config.appMode === 'google'
                    ? 'Masuk Ulang Akun Google untuk Sinkronisasi'
                    : 'Hubungkan Akun Google (Cloud Sheets)'
                }
              />
              {config.appMode === 'google' && !hasAccessToken && (
                <p className="text-xs text-amber-800">
                  Sesi akses Google perlu diperbarui setelah halaman dimuat ulang. Data lokal tetap bisa dipakai penuh tanpa internet.
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Device Identity & Min Stock */}
      <form
        onSubmit={handleSaveIdentity}
        className="rounded-2xl border border-[#E2E7EB] bg-white p-5 space-y-4"
      >
        <h3 className="font-display text-base font-bold text-[#14201C]">
          Identitas Perangkat &amp; Stok Minimum
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
              Device ID (unik tiap HP)
            </label>
            <input
              type="text"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              placeholder="HP1"
              className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm font-mono uppercase text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
              Batas Stok Min. Default
            </label>
            <input
              type="number"
              min="0"
              value={defaultMinStock}
              onChange={(e) => setDefaultMinStock(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm font-mono tabular-nums text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#14201C] px-5 text-xs font-semibold text-white hover:bg-slate-800"
        >
          <Save className="h-4 w-4" />
          <span>Simpan Perangkat</span>
        </button>
      </form>

      {/* Beban Operasional */}
      <form
        onSubmit={handleSaveExpenseForm}
        className="rounded-2xl border border-[#E2E7EB] bg-white p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-[#14201C]">
              Beban Operasional ({config.activePeriod})
            </h3>
            <p className="text-xs text-[#52605B] mt-0.5">
              Laba Bersih = Laba Kotor ({formatRupiah(grossProfitThisPeriod)}) − Beban Operasional
            </p>
          </div>
          <div className="text-right tabular-nums">
            <span className="text-[11px] text-[#52605B] block">Estimasi Laba Bersih</span>
            <span className="font-mono font-bold text-base text-[#0F6B4D]">
              {formatRupiah(netProfitPreview)}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
              Total Beban Operasional (Rp)
            </label>
            <input
              type="number"
              min="0"
              value={expenseAmount}
              onChange={(e) => setExpenseAmount(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm font-mono tabular-nums text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
              Catatan (listrik, kantong plastik, dll.)
            </label>
            <input
              type="text"
              value={expenseNotes}
              onChange={(e) => setExpenseNotes(e.target.value)}
              placeholder="Contoh: Listrik & plastik bulan ini"
              className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        <button
          type="submit"
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[#0F6B4D] px-5 text-xs font-semibold text-white hover:bg-[#0B543C]"
        >
          <Save className="h-4 w-4" />
          <span>Simpan Beban Operasional</span>
        </button>
      </form>

      {/* Tutup Buku & Export */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-2xl border border-[#E2E7EB] bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-[#0F6B4D]" />
            <h3 className="font-display text-base font-bold text-[#14201C]">
              Tutup Buku &amp; Carry-Over
            </h3>
          </div>
          <p className="text-xs text-[#52605B] leading-relaxed">
            Salin stok akhir bulan <strong className="text-[#14201C]">{config.activePeriod}</strong> menjadi stok awal bulan <strong className="text-[#14201C]">{nextPeriod}</strong> beserta rekap Modal, Laba Kotor, Beban, dan Laba Bersih. Dilindungi kunci idempoten <span className="font-mono">{closingKeyPreview}</span>.
          </p>
          <button
            type="button"
            onClick={() => setShowCloseConfirm(true)}
            className="min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-4 text-xs font-semibold text-[#14201C] hover:border-[#0F6B4D] hover:text-[#0F6B4D]"
          >
            Tutup Buku &amp; Carry-Over Manual
          </button>
        </section>

        <section className="rounded-2xl border border-[#E2E7EB] bg-white p-5 space-y-3">
          <h3 className="font-display text-base font-bold text-[#14201C]">
            Export Laporan Lokal
          </h3>
          <p className="text-xs text-[#52605B] leading-relaxed">
            Unduh arsip periode <strong className="text-[#14201C]">{config.activePeriod}</strong> dalam format Excel (.xlsx 6 tab) atau PDF siap cetak/kirim WhatsApp.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => handleExport('xlsx')}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#0F6B4D] px-4 text-xs font-semibold text-white hover:bg-[#0B543C]"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Export .xlsx</span>
            </button>
            <button
              type="button"
              onClick={() => handleExport('pdf')}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-[#E2E7EB] bg-white px-4 text-xs font-semibold text-[#14201C] hover:border-[#0F6B4D]"
            >
              <FileText className="h-4 w-4 text-red-700" />
              <span>Export .pdf</span>
            </button>
          </div>
        </section>
      </div>

      {/* Confirm Modals for Cloud & Closing actions */}
      <ConfirmModal
        open={showSyncConfirm}
        title="Sinkronkan dengan Google Sheets?"
        description={`Aplikasi akan menarik data terbaru dari "${getSpreadsheetNameForPeriod(config.activePeriod)}", menggabungkannya dengan perangkat ini (anti-duplikat), menghitung ulang stok, lalu mengunggah ${pendingCount} antrean lokal.`}
        confirmLabel="Ya, Sinkronkan"
        loading={isSyncing}
        onConfirm={async () => {
          setShowSyncConfirm(false);
          await onSyncNow();
        }}
        onCancel={() => setShowSyncConfirm(false)}
      />

      <ConfirmModal
        open={showMigrateConfirm}
        title="Unggah Data Lokal ke Cloud?"
        description={`Seluruh produk, reseller, transaksi, detail, mutasi stok, profil toko, dan beban operasional periode ${config.activePeriod} akan dimasukkan ke antrean dan diunggah ke Google Sheets "${getSpreadsheetNameForPeriod(config.activePeriod)}".`}
        confirmLabel="Ya, Unggah Semua"
        loading={isSyncing}
        onConfirm={async () => {
          setShowMigrateConfirm(false);
          await onMigrateLocalToCloud();
        }}
        onCancel={() => setShowMigrateConfirm(false)}
      />

      <ConfirmModal
        open={showCloseConfirm}
        title={`Tutup Buku ${config.activePeriod} -> ${nextPeriod}?`}
        description={`Stok akhir tiap produk akan disalin menjadi stok awal bulan ${nextPeriod} (baris OPENING di Mutasi_Stok), dan rekap bulan ${config.activePeriod} disalin ke Saldo Awal bulan berikutnya. Kunci anti-duplikat: ${closingKeyPreview}.`}
        confirmLabel="Ya, Tutup Buku"
        onConfirm={async () => {
          setShowCloseConfirm(false);
          await onManualClosePeriod(config.activePeriod, nextPeriod);
        }}
        onCancel={() => setShowCloseConfirm(false)}
      />
    </div>
  );
};
