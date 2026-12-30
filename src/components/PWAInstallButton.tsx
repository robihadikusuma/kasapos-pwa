import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface Props {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<Props> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-lg bg-[#0F6B4D] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0B543C] active:scale-[0.98] transition whitespace-nowrap shrink-0 min-h-[38px]'
            : 'inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F6B4D] px-4 py-3 text-sm font-semibold text-white hover:bg-[#0B543C] active:scale-[0.98] transition min-h-[46px]'
        }
      >
        <Download className="h-4 w-4" />
        <span>{compact ? 'Pasang' : 'Pasang Aplikasi di HP (PWA)'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            compact
              ? 'inline-flex items-center gap-1.5 rounded-lg border border-[#E2E7EB] bg-white px-3 py-2 text-xs font-semibold text-[#14201C] hover:bg-slate-50 whitespace-nowrap shrink-0 min-h-[38px]'
              : 'inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#E2E7EB] bg-white px-4 py-3 text-sm font-semibold text-[#14201C] hover:bg-slate-50 min-h-[46px]'
          }
        >
          <Download className="h-4 w-4" />
          <span>Pasang di iPhone/iPad</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
              <div className="flex items-start justify-between gap-4">
                <h3 className="text-base font-bold text-[#14201C]">Pasang di Layar Utama</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-[#52605B] hover:bg-slate-100"
                  aria-label="Tutup"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <ol className="mt-3 space-y-2 text-sm text-[#52605B] list-decimal list-inside leading-relaxed">
                <li>Ketuk ikon <strong className="text-[#14201C]">Bagikan (Share)</strong> di bilah Safari.</li>
                <li>Gulir ke bawah lalu pilih <strong className="text-[#14201C]">Tambahkan ke Layar Utama</strong>.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#0F6B4D] py-2.5 text-sm font-semibold text-white hover:bg-[#0B543C] min-h-[44px]"
              >
                Mengerti
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
