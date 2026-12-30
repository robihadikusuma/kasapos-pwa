import React from 'react';
import { Store, WifiOff, Cloud, CheckCircle2, PlusCircle } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface Props {
  isSigningIn: boolean;
  notice: string | null;
  hasExistingProfile?: boolean;
  existingStoreName?: string;
  onChooseOffline: () => void;
  onChooseGoogle: () => void;
  onCreateNewStore: () => void;
}

export const OnboardingScreen: React.FC<Props> = ({
  isSigningIn,
  notice,
  hasExistingProfile = false,
  existingStoreName,
  onChooseOffline,
  onChooseGoogle,
  onCreateNewStore,
}) => {
  return (
    <div className="min-h-screen bg-[#F6F7F8] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl border border-[#E2E7EB] overflow-hidden shadow-sm">
        {/* Brand column */}
        <div className="lg:col-span-5 bg-[#0F6B4D] text-white p-7 sm:p-9 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15">
                <Store className="h-6 w-6 text-white" />
              </div>
              <span className="font-display text-xl font-bold tracking-tight">WarungPOS</span>
            </div>

            <h1 className="mt-7 font-display text-2xl sm:text-3xl font-bold leading-tight text-balance">
              Kasir warung cepat, tetap jalan tanpa internet.
            </h1>
            <p className="mt-3 text-sm text-emerald-100 leading-relaxed">
              Simpan produk, reseller, transaksi, dan mutasi stok langsung di perangkat Anda. Ekspor laporan Excel dan PDF siap cetak kapan saja.
            </p>
          </div>

          <ul className="mt-8 space-y-2.5 text-sm text-emerald-50">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-200" />
              <span>Transaksi &amp; keranjang tahan reload (IndexedDB)</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-200" />
              <span>Hitung otomatis HPP, profit &amp; batas diskon reseller</span>
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-200" />
              <span>Ekspor .xlsx 6 tab &amp; .pdf siap kirim WhatsApp</span>
            </li>
          </ul>
        </div>

        {/* Action column */}
        <div className="lg:col-span-7 p-7 sm:p-9 flex flex-col justify-center">
          <div>
            <h2 className="font-display text-xl font-bold text-[#14201C]">
              Pilih Mode Penggunaan
            </h2>
            <p className="mt-1.5 text-sm text-[#52605B] leading-relaxed">
              Anda dapat beralih mode kapan saja lewat tab Atur dan mengunggah data lokal ke cloud dalam satu klik.
            </p>
          </div>

          {hasExistingProfile && existingStoreName && (
            <div className="mt-4 rounded-xl border border-[#0F6B4D]/25 bg-[#E8F3EE] px-4 py-3 text-xs text-[#14201C]">
              Profil toko tersimpan terdeteksi:{' '}
              <strong className="text-[#0F6B4D]">{existingStoreName}</strong>. Masuk akan langsung memakai nama ini tanpa perlu mengisi ulang.
            </div>
          )}

          {notice && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              {notice}
            </div>
          )}

          <div className="mt-6 space-y-3.5">
            <button
              type="button"
              onClick={onChooseOffline}
              disabled={isSigningIn}
              className="w-full min-h-[54px] flex items-center justify-center gap-2.5 rounded-xl bg-[#0F6B4D] px-5 py-3 text-sm sm:text-base font-semibold text-white hover:bg-[#0B543C] active:scale-[0.98] transition disabled:opacity-60"
            >
              <WifiOff className="h-5 w-5 shrink-0" />
              <span>Masuk Mode Offline (Tanpa Akun Google)</span>
            </button>

            <div className="relative py-1 flex items-center gap-3 text-xs text-[#52605B]">
              <div className="h-px flex-1 bg-[#E2E7EB]" />
              <span>atau sinkronisasi cloud opsional</span>
              <div className="h-px flex-1 bg-[#E2E7EB]" />
            </div>

            <GoogleSignInButton
              onClick={onChooseGoogle}
              loading={isSigningIn}
              label="Hubungkan Akun Google (Cloud Sheets)"
              className="w-full"
            />

            <button
              type="button"
              onClick={onCreateNewStore}
              disabled={isSigningIn}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-[#E2E7EB] bg-white px-4 py-2.5 text-sm font-semibold text-[#14201C] hover:border-[#0F6B4D] hover:text-[#0F6B4D] transition disabled:opacity-60"
            >
              <PlusCircle className="h-4 w-4 text-[#0F6B4D]" />
              <span>Buat Toko Baru</span>
            </button>

            <div className="rounded-xl bg-[#F6F7F8] border border-[#E2E7EB] p-3.5 flex items-start gap-2.5 text-xs text-[#52605B] leading-relaxed">
              <Cloud className="h-4 w-4 text-[#0F6B4D] shrink-0 mt-0.5" />
              <span>
                Mode Google akan meminta izin akses <strong className="text-[#14201C]">Google Drive</strong> dan <strong className="text-[#14201C]">Google Sheets</strong> untuk membuat serta menyinkronkan file bulanan <span className="font-mono text-[#14201C]">Database_Pos_laporan_YYYY-MM</span> di banyak HP Android.
              </span>
            </div>
          </div>

          <div className="mt-6">
            <PWAInstallButton />
          </div>
        </div>
      </div>
    </div>
  );
};
