import React, { useState } from 'react';
import {
  CheckCircle2,
  CloudOff,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wifi,
  XCircle,
} from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import { ConnectionTestResult, OutboxEntry, PosSettings, SyncResult } from '../types/pos';
import { formatDateTimeID, formatNumber } from '../utils/format';
import { DEFAULT_GAS_URL } from '../utils/storage';

interface PengaturanViewProps {
  settings: PosSettings;
  onSaveSettings: (next: PosSettings) => void;
  isOnline: boolean;
  isSyncing: boolean;
  isTesting: boolean;
  lastSyncedAt: string | null;
  lastTestResult: ConnectionTestResult | null;
  lastSyncResult: SyncResult | null;
  outbox: OutboxEntry[];
  cachedCounts: { products: number; resellers: number; transactions: number };
  onTestConnection: (urlOverride?: string) => Promise<void>;
  onManualSync: () => Promise<void>;
  onRetryOutboxItem: (id: string) => Promise<void>;
  onRemoveOutboxItem: (id: string) => void;
  onClearCache: () => void;
}

export const PengaturanView: React.FC<PengaturanViewProps> = ({
  settings,
  onSaveSettings,
  isOnline,
  isSyncing,
  isTesting,
  lastSyncedAt,
  lastTestResult,
  lastSyncResult,
  outbox,
  cachedCounts,
  onTestConnection,
  onManualSync,
  onRetryOutboxItem,
  onRemoveOutboxItem,
  onClearCache,
}) => {
  const [deviceId, setDeviceId] = useState(settings.deviceId);
  const [storeName, setStoreName] = useState(settings.storeName);
  const [gasUrl, setGasUrl] = useState(settings.gasUrl);
  const [autoSync, setAutoSync] = useState(settings.autoSyncOnOnline);
  const [savedFlag, setSavedFlag] = useState(false);
  const [confirmClearCache, setConfirmClearCache] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDevice = deviceId.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '') || 'KSR1';
    const cleanUrl = gasUrl.trim() || DEFAULT_GAS_URL;
    const cleanStore = storeName.trim() || 'KasoPOS';
    setDeviceId(cleanDevice);
    setGasUrl(cleanUrl);
    setStoreName(cleanStore);
    onSaveSettings({
      deviceId: cleanDevice,
      storeName: cleanStore,
      gasUrl: cleanUrl,
      autoSyncOnOnline: autoSync,
    });
    setSavedFlag(true);
    setTimeout(() => setSavedFlag(false), 2000);
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left: Device & Connection */}
      <div className="space-y-5 lg:col-span-7">
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900">Perangkat & Koneksi Server</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Simpan Device ID berbeda di tiap HP (contoh: KSR1 di HP utama, KSR2 di HP kedua).
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="cfg-device" className="block text-xs font-medium text-slate-700">
                Device ID
              </label>
              <input
                id="cfg-device"
                type="text"
                required
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                placeholder="KSR1"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm font-semibold uppercase text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
              <div className="mt-1.5 flex gap-1.5">
                {['KSR1', 'KSR2', 'KSR3'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDeviceId(preset)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="cfg-store" className="block text-xs font-medium text-slate-700">
                Nama Toko (Struk)
              </label>
              <input
                id="cfg-store"
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                placeholder="KasoPOS"
                className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="cfg-url" className="block text-xs font-medium text-slate-700">
                URL Google Apps Script Web App
              </label>
              <button
                type="button"
                onClick={() => setGasUrl(DEFAULT_GAS_URL)}
                className="text-xs font-medium text-slate-500 hover:text-slate-800 hover:underline"
              >
                Reset default
              </button>
            </div>
            <input
              id="cfg-url"
              type="url"
              required
              value={gasUrl}
              onChange={(e) => setGasUrl(e.target.value)}
              className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5">
            <div>
              <div className="text-sm font-medium text-slate-800">Auto-Sync saat online</div>
              <div className="text-xs text-slate-500">
                Otomatis kirim antrean PENDING ketika jaringan kembali terhubung
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoSync}
              onChange={(e) => setAutoSync(e.target.checked)}
              className="h-5 w-5 accent-emerald-600"
            />
          </label>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-800 whitespace-nowrap"
            >
              {savedFlag ? 'Tersimpan ✓' : 'Simpan Pengaturan'}
            </button>
            <button
              type="button"
              disabled={isTesting}
              onClick={() => void onTestConnection(gasUrl.trim())}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Wifi className="h-4 w-4" />
              <span>{isTesting ? 'Menguji…' : 'Uji Koneksi (Ping)'}</span>
            </button>
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void onManualSync()}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Menyinkronkan…' : 'Sync Manual'}</span>
            </button>
          </div>

          {/* Connection test feedback */}
          {lastTestResult && (
            <div
              className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-xs ${
                lastTestResult.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-red-200 bg-red-50 text-red-900'
              }`}
            >
              {lastTestResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold">
                  {lastTestResult.ok ? 'Ping Berhasil' : 'Ping Gagal'} ·{' '}
                  {formatDateTimeID(lastTestResult.testedAt)}
                </div>
                <div className="mt-0.5 break-words">{lastTestResult.message}</div>
              </div>
            </div>
          )}

          {lastSyncResult && (
            <div
              className={`rounded-lg border px-4 py-3 text-xs ${
                lastSyncResult.ok
                  ? 'border-slate-200 bg-slate-50 text-slate-800'
                  : 'border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              <div className="font-semibold">
                Hasil Sync · {formatDateTimeID(lastSyncResult.syncedAt)}
              </div>
              <div className="mt-0.5">{lastSyncResult.message}</div>
            </div>
          )}
        </form>

        {/* Outbox Queue */}
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Antrean Offline (Outbox)
              </h2>
              <p className="text-xs text-slate-500">
                {outbox.length === 0
                  ? 'Semua data sudah terkirim ke server.'
                  : `${outbox.length} item menunggu sinkronisasi`}
              </p>
            </div>
            {outbox.length > 0 && (
              <button
                type="button"
                disabled={isSyncing}
                onClick={() => void onManualSync()}
                className="min-h-[38px] rounded-lg bg-emerald-600 px-3 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
              >
                Kirim Semua
              </button>
            )}
          </div>

          {outbox.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              Tidak ada antrean PENDING saat ini.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {outbox.map((entry) => (
                <div key={entry.id} className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900">{entry.label}</div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        <span className="font-mono">{entry.action}</span>
                        {' · '}
                        {formatDateTimeID(entry.createdAt)}
                        {' · '}
                        <span className={entry.status === 'FAILED' ? 'text-red-600 font-medium' : 'text-amber-700 font-medium'}>
                          {entry.status}
                        </span>
                        {entry.attempts > 0 && ` (${entry.attempts}x coba)`}
                      </div>
                      {entry.lastError && (
                        <div className="mt-1 text-xs text-red-600">{entry.lastError}</div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={isSyncing}
                        onClick={() => void onRetryOutboxItem(entry.id)}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                        title="Kirim ulang item ini"
                        aria-label="Kirim ulang"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>

                      {confirmDeleteId === entry.id ? (
                        <button
                          type="button"
                          onClick={() => {
                            onRemoveOutboxItem(entry.id);
                            setConfirmDeleteId(null);
                          }}
                          className="min-h-[36px] rounded-lg bg-red-600 px-2.5 text-xs font-medium text-white hover:bg-red-700"
                        >
                          Hapus?
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-500 hover:bg-red-50 hover:text-red-600"
                          title="Hapus dari antrean"
                          aria-label="Hapus item antrean"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Right: PWA Install & Local Storage Status */}
      <div className="space-y-5 lg:col-span-5">
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Status Jaringan</h2>
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                isOnline ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <CloudOff className="h-3.5 w-3.5" />}
              <span>{isOnline ? 'Online' : 'Offline'}</span>
            </span>
          </div>
          <div className="space-y-2 border-t border-slate-100 pt-3 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Device aktif</span>
              <span className="font-mono font-semibold text-slate-900">{settings.deviceId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Sinkron terakhir</span>
              <span className="text-xs text-slate-800">
                {lastSyncedAt ? formatDateTimeID(lastSyncedAt) : 'Belum pernah'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Antrean PENDING</span>
              <span className="font-mono font-semibold tabular-nums text-slate-900">
                {formatNumber(outbox.length)}
              </span>
            </div>
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Pasang Aplikasi (PWA)</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Pasang KasoPOS di layar utama HP kasir agar terbuka cepat tanpa bilah browser dan siap dipakai saat offline.
            </p>
          </div>
          <PWAInstallButton variant="full" />
        </section>

        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Cache Data Lokal</h2>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="font-mono text-lg font-bold tabular-nums text-slate-900">
                {formatNumber(cachedCounts.products)}
              </div>
              <div className="text-xs text-slate-500">Produk</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="font-mono text-lg font-bold tabular-nums text-slate-900">
                {formatNumber(cachedCounts.resellers)}
              </div>
              <div className="text-xs text-slate-500">Reseller</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="font-mono text-lg font-bold tabular-nums text-slate-900">
                {formatNumber(cachedCounts.transactions)}
              </div>
              <div className="text-xs text-slate-500">Transaksi</div>
            </div>
          </div>

          {confirmClearCache ? (
            <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
              <p>Hapus cache produk, reseller, & transaksi lokal? Pengaturan dan antrean PENDING tetap aman.</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClearCache(false)}
                  className="min-h-[38px] flex-1 rounded-lg border border-slate-300 bg-white text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearCache();
                    setConfirmClearCache(false);
                  }}
                  className="min-h-[38px] flex-1 rounded-lg bg-red-600 font-medium text-white hover:bg-red-700"
                >
                  Ya, Bersihkan
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearCache(true)}
              className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Bersihkan Cache Lokal
            </button>
          )}
        </section>
      </div>
    </div>
  );
};
