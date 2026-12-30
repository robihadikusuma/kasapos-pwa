import React, { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, Keyboard, X } from 'lucide-react';

interface Props {
  open: boolean;
  title?: string;
  onDetected: (code: string) => void;
  onClose: () => void;
}

export const BarcodeScannerModal: React.FC<Props> = ({
  open,
  title = 'Scan Barcode Produk',
  onDetected,
  onClose,
}) => {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const regionId = useRef(`qr-reader-${Math.random().toString(36).slice(2, 8)}`).current;
  const [error, setError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setError(null);
    setManualCode('');
    setIsStarting(true);

    const startScanner = async () => {
      try {
        const instance = new Html5Qrcode(regionId);
        scannerRef.current = instance;
        await instance.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 240, height: 150 },
          },
          (decodedText) => {
            if (!cancelled && decodedText) {
              const cleaned = decodedText.trim();
              if (cleaned) {
                cancelled = true;
                instance
                  .stop()
                  .catch(() => {})
                  .finally(() => {
                    onDetected(cleaned);
                  });
              }
            }
          },
          () => {
            // Ignore per-frame decode misses
          }
        );
      } catch {
        if (!cancelled) {
          setError(
            'Kamera tidak dapat diakses. Pastikan izin kamera diaktifkan atau ketik kode barcode secara manual di bawah.'
          );
        }
      } finally {
        if (!cancelled) setIsStarting(false);
      }
    };

    const timer = window.setTimeout(startScanner, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      const current = scannerRef.current;
      scannerRef.current = null;
      if (current) {
        current
          .stop()
          .then(() => current.clear())
          .catch(() => {
            try {
              current.clear();
            } catch {
              // ignore cleanup errors
            }
          });
      }
    };
  }, [open, regionId, onDetected]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.trim();
    if (!cleaned) return;
    onDetected(cleaned);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-[#0F6B4D]" />
            <h3 className="text-base font-bold text-[#14201C]">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-[#52605B] hover:bg-slate-100"
            aria-label="Tutup scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-[#E2E7EB] bg-slate-900 min-h-[220px] flex flex-col items-center justify-center relative">
          <div id={regionId} className="w-full" />
          {isStarting && (
            <div className="absolute inset-0 flex items-center justify-center bg-slate-900/90 text-sm text-white">
              Menyiapkan kamera...
            </div>
          )}
          {error && (
            <div className="p-5 text-center text-sm text-slate-200 leading-relaxed">
              {error}
            </div>
          )}
        </div>

        <form onSubmit={handleManualSubmit} className="mt-4">
          <label className="block text-xs font-medium text-[#52605B] mb-1.5">
            Atau masukkan kode barcode / kode internal manual
          </label>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Keyboard className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52605B]" />
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Contoh: 8991234567890"
                className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] pl-9 pr-3 text-sm font-mono text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#0F6B4D] px-4 text-sm font-semibold text-white hover:bg-[#0B543C] whitespace-nowrap"
            >
              Pakai
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
