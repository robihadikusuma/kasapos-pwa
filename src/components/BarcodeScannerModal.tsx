import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { Camera, RefreshCw, X } from 'lucide-react';
import { playScanBeep } from '../utils/format';

interface BarcodeScannerModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onDetected: (code: string) => void;
  continuous?: boolean;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.CODE_93,
  Html5QrcodeSupportedFormats.ITF,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  open,
  title = 'Scan Kamera',
  subtitle = 'Arahkan kamera belakang ke barcode produk',
  onClose,
  onDetected,
  continuous = false,
}) => {
  const reactId = useId().replace(/:/g, '');
  const readerId = `qr-reader-${reactId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef<{ code: string; time: number }>({ code: '', time: 0 });
  const mountedRef = useRef(true);
  const onDetectedRef = useRef(onDetected);
  const onCloseRef = useRef(onClose);

  onDetectedRef.current = onDetected;
  onCloseRef.current = onClose;

  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const [lastDetected, setLastDetected] = useState<string | null>(null);

  const stopScanner = async () => {
    const instance = scannerRef.current;
    if (!instance) return;
    scannerRef.current = null;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // Ignore stop errors if stream already ended
    }
    try {
      instance.clear();
    } catch {
      // Ignore clear errors
    }
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void stopScanner();
    };
  }, []);

  useEffect(() => {
    if (!open) {
      void stopScanner();
      setManualCode('');
      setCameraError(null);
      setLastDetected(null);
      return;
    }

    let cancelled = false;

    const startCamera = async (preferredId?: string) => {
      await stopScanner();
      if (cancelled || !mountedRef.current) return;

      setStarting(true);
      setCameraError(null);

      try {
        await new Promise((r) => setTimeout(r, 80));
        if (cancelled || !document.getElementById(readerId)) return;

        const instance = new Html5Qrcode(readerId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        scannerRef.current = instance;

        const onScanSuccess = (decodedText: string) => {
          const clean = decodedText.trim();
          if (!clean) return;
          const now = Date.now();
          if (clean === lastScanRef.current.code && now - lastScanRef.current.time < 1600) {
            return;
          }
          lastScanRef.current = { code: clean, time: now };
          playScanBeep(true);
          setLastDetected(clean);
          onDetectedRef.current(clean);
          if (!continuous) {
            void stopScanner();
            onCloseRef.current();
          }
        };

        const config = {
          fps: 12,
          qrbox: (viewWidth: number, viewHeight: number) => {
            const w = Math.min(Math.floor(viewWidth * 0.82), 320);
            const h = Math.min(Math.floor(viewHeight * 0.45), 180);
            return { width: Math.max(180, w), height: Math.max(110, h) };
          },
          aspectRatio: 4 / 3,
        };

        const cameraConfig: string | MediaTrackConstraints = preferredId
          ? preferredId
          : { facingMode: 'environment' };

        await instance.start(cameraConfig, config, onScanSuccess, () => {
          // Hanya baca barcode yang terdekode oleh kamera; jangan pernah generate kode saat gagal baca frame.
        });

        try {
          const list = await Html5Qrcode.getCameras();
          if (mountedRef.current && !cancelled) {
            setCameras(
              list.map((c) => ({ id: c.id, label: c.label || `Kamera ${c.id.slice(0, 6)}` }))
            );
          }
        } catch {
          // Camera enumeration optional
        }
      } catch (err) {
        if (!cancelled && mountedRef.current) {
          const msg = err instanceof Error ? err.message : String(err);
          if (/permission|denied|notallowed/i.test(msg)) {
            setCameraError(
              'Izin kamera ditolak. Aktifkan izin kamera pada browser Anda atau tutup scanner untuk mengisi barcode secara manual.'
            );
          } else if (/notfound|device/i.test(msg)) {
            setCameraError(
              'Kamera tidak ditemukan di perangkat ini. Tutup scanner untuk mengisi barcode secara manual.'
            );
          } else {
            setCameraError(
              'Tidak dapat membuka kamera. Pastikan halaman dibuka lewat HTTPS dan kamera tidak sedang dipakai aplikasi lain.'
            );
          }
        }
      } finally {
        if (!cancelled && mountedRef.current) {
          setStarting(false);
        }
      }
    };

    void startCamera(selectedCameraId || undefined);

    return () => {
      cancelled = true;
      void stopScanner();
    };
  }, [open, selectedCameraId, readerId, continuous]);

  if (!open) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    playScanBeep(true);
    onDetectedRef.current(clean);
    if (!continuous) {
      onCloseRef.current();
    } else {
      setManualCode('');
      setLastDetected(clean);
    }
  };

  const handleSwitchCamera = () => {
    if (cameras.length < 2) return;
    const idx = cameras.findIndex((c) => c.id === selectedCameraId);
    const next = cameras[(idx + 1) % cameras.length];
    setSelectedCameraId(next.id);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl">
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-slate-900">{title}</h2>
            <p className="truncate text-xs text-slate-500">{subtitle}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {cameras.length > 1 && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
                title="Ganti kamera"
                aria-label="Ganti kamera"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              aria-label="Tutup scanner"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="relative bg-slate-950">
          <div
            id={readerId}
            className="min-h-[260px] w-full overflow-hidden [&_video]:w-full [&_video]:object-cover"
          />

          {starting && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 text-sm text-slate-200">
              <Camera className="h-6 w-6 text-emerald-400" />
              <span>Menyiapkan kamera…</span>
            </div>
          )}

          {cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/95 p-6 text-center">
              <Camera className="h-8 w-8 text-slate-400" />
              <p className="text-sm leading-relaxed text-slate-200">{cameraError}</p>
            </div>
          )}

          {lastDetected && continuous && (
            <div className="absolute inset-x-3 bottom-3 rounded-lg bg-emerald-600/95 px-3 py-2 text-center text-xs font-medium text-white shadow">
              Terbaca: <span className="font-mono">{lastDetected}</span>
            </div>
          )}
        </div>

        <div className="space-y-3 p-5">
          <form onSubmit={handleManualSubmit} className="flex items-stretch gap-2">
            <input
              type="text"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="Atau ketik barcode manual…"
              className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!manualCode.trim()}
              className="min-h-[44px] rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Pakai
            </button>
          </form>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-slate-500">EAN-13 · Code 128 · QR</span>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] rounded-lg px-4 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap"
            >
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
