import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Store, X } from 'lucide-react';
import { DEFAULT_STORE_NAME } from '../core/db';

interface Props {
  open: boolean;
  mode: 'onboarding' | 'create';
  initialValue?: string;
  accountHint?: string;
  allowCancel?: boolean;
  onSave: (payload: { storeName: string; isDefaultStoreName: boolean }) => Promise<void> | void;
  onCancel?: () => void;
}

export const StoreNameModal: React.FC<Props> = ({
  open,
  mode,
  initialValue = '',
  accountHint,
  allowCancel = false,
  onSave,
  onCancel,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [nameInput, setNameInput] = useState(initialValue);
  const [showEmptyWarning, setShowEmptyWarning] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setNameInput(initialValue);
      setShowEmptyWarning(false);
      setValidationError(null);
      setIsSaving(false);
      const t = window.setTimeout(() => {
        inputRef.current?.focus();
      }, 60);
      return () => window.clearTimeout(t);
    }
  }, [open, initialValue]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const trimmed = nameInput.trim();
    if (!trimmed) {
      setValidationError(null);
      setShowEmptyWarning(true);
      return;
    }

    if (trimmed.length < 2) {
      setShowEmptyWarning(false);
      setValidationError(
        `Nama toko minimal 2 karakter, atau kosongkan untuk memakai nama default '${DEFAULT_STORE_NAME}'.`
      );
      return;
    }

    setIsSaving(true);
    try {
      await onSave({ storeName: trimmed, isDefaultStoreName: false });
    } finally {
      setIsSaving(false);
    }
  };

  const handleUseDefault = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      await onSave({ storeName: DEFAULT_STORE_NAME, isDefaultStoreName: true });
    } finally {
      setIsSaving(false);
    }
  };

  const handleBackToInput = () => {
    setShowEmptyWarning(false);
    setValidationError(null);
    window.setTimeout(() => inputRef.current?.focus(), 20);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-name-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-[#E2E7EB]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F3EE] text-[#0F6B4D]">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h3 id="store-name-modal-title" className="font-display text-base font-bold text-[#14201C]">
                {mode === 'create' ? 'Buat Toko Baru' : 'Nama Toko Anda'}
              </h3>
              {accountHint && (
                <p className="text-xs text-[#52605B] mt-0.5 truncate max-w-[230px]">
                  {accountHint}
                </p>
              )}
            </div>
          </div>

          {allowCancel && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              disabled={isSaving}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#52605B] hover:bg-slate-100"
              aria-label="Tutup"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <p className="mt-3 text-sm text-[#52605B] leading-relaxed">
          {mode === 'create'
            ? 'Profil toko baru akan dibuat dengan ID toko berbeda sehingga profil toko sebelumnya tetap tersimpan.'
            : 'Nama ini akan tampil di header aplikasi, struk belanja, laporan Excel (.xlsx), dan PDF (.pdf).'}
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="modal-store-name" className="block text-xs font-semibold text-[#14201C] mb-1.5">
              Nama Warung / Toko
            </label>
            <input
              ref={inputRef}
              id="modal-store-name"
              type="text"
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                if (showEmptyWarning) setShowEmptyWarning(false);
                if (validationError) setValidationError(null);
              }}
              placeholder="Contoh: Warung Berkah Jaya"
              className="w-full min-h-[46px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
            />
          </div>

          {validationError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {validationError}
            </div>
          )}

          {showEmptyWarning ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
              <div className="flex items-start gap-2.5 text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                <p className="text-sm font-medium leading-snug">
                  Nama toko kosong. Jika dilanjutkan, sistem akan memakai nama default &apos;{DEFAULT_STORE_NAME}&apos;.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleUseDefault}
                  className="flex-1 min-h-[44px] rounded-xl bg-[#0F6B4D] px-4 text-xs font-semibold text-white hover:bg-[#0B543C] disabled:opacity-60 whitespace-nowrap"
                >
                  Pakai Default (&apos;{DEFAULT_STORE_NAME}&apos;)
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={handleBackToInput}
                  className="min-h-[44px] rounded-xl border border-amber-300 bg-white px-4 text-xs font-semibold text-amber-900 hover:bg-amber-100/60 whitespace-nowrap"
                >
                  Kembali Mengisi
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-end gap-2.5 pt-1">
              {allowCancel && onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  disabled={isSaving}
                  className="min-h-[44px] rounded-xl border border-[#E2E7EB] bg-white px-4 text-sm font-semibold text-[#14201C] hover:bg-slate-50"
                >
                  Batal
                </button>
              )}
              <button
                type="submit"
                disabled={isSaving}
                className="min-h-[44px] flex-1 sm:flex-none rounded-xl bg-[#0F6B4D] px-6 text-sm font-semibold text-white hover:bg-[#0B543C] disabled:opacity-60"
              >
                {isSaving ? 'Menyimpan...' : 'Simpan Nama Toko'}
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
