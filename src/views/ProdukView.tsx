import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Edit3,
  Hash,
  PackagePlus,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Product, UpsertProductPayload } from '../types/pos';
import { formatNumber, formatRupiah, generateInternalBarcode } from '../utils/format';

interface ProdukViewProps {
  products: Product[];
  deviceId: string;
  initialBarcode?: string;
  initialOpenForm?: boolean;
  onClearInitialIntent: () => void;
  onOpenScannerForForm: () => void;
  scannedBarcodeForForm: string | null;
  onClearScannedBarcode: () => void;
  onUpsertProduct: (payload: UpsertProductPayload) => Promise<boolean>;
}

type StockFilter = 'semua' | 'menipis' | 'habis';
type DuplicateAction = 'add_stock' | 'update_price';
type DiscountMode = 'percent' | 'rupiah';

export const ProdukView: React.FC<ProdukViewProps> = ({
  products,
  deviceId,
  initialBarcode,
  initialOpenForm,
  onClearInitialIntent,
  onOpenScannerForForm,
  scannedBarcodeForForm,
  onClearScannedBarcode,
  onUpsertProduct,
}) => {
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState<StockFilter>('semua');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form state
  const [barcode, setBarcode] = useState('');
  const [namaProduk, setNamaProduk] = useState('');
  const [hargaModal, setHargaModal] = useState('');
  const [planProfit, setPlanProfit] = useState('');
  const [discountMode, setDiscountMode] = useState<DiscountMode>('percent');
  const [resellerDiscountInput, setResellerDiscountInput] = useState('');
  const [stok, setStok] = useState('');
  const [stockDelta, setStockDelta] = useState('1');
  const [duplicateAction, setDuplicateAction] = useState<DuplicateAction>('add_stock');
  const [editingOriginalBarcode, setEditingOriginalBarcode] = useState<string | null>(null);

  const existingBarcodesSet = useMemo(
    () => new Set(products.map((p) => p.Barcode)),
    [products]
  );

  const duplicateProduct = useMemo(() => {
    const clean = barcode.trim().toLowerCase();
    if (!clean) return null;
    return products.find((p) => p.Barcode.toLowerCase() === clean) || null;
  }, [products, barcode]);

  const fillFromProduct = (p: Product) => {
    const modal = Math.max(0, Math.round(p.Harga_Modal));
    const derivedProfit = Math.max(0, Math.round(p.Harga_Umum - modal));
    const derivedDiscount = Math.max(0, Math.round(p.Harga_Umum - p.Harga_Reseller));
    setBarcode(p.Barcode);
    setNamaProduk(p.Nama_Produk);
    setHargaModal(String(modal));
    setPlanProfit(String(derivedProfit));
    setDiscountMode('rupiah');
    setResellerDiscountInput(derivedDiscount > 0 ? String(derivedDiscount) : '');
    setStok(String(p.Stok));
  };

  const resetForm = (prefillBarcode = '') => {
    setBarcode(prefillBarcode);
    setNamaProduk('');
    setHargaModal('');
    setPlanProfit('');
    setDiscountMode('percent');
    setResellerDiscountInput('');
    setStok('0');
    setStockDelta('1');
    setDuplicateAction('add_stock');
    setEditingOriginalBarcode(null);
  };

  useEffect(() => {
    if (initialOpenForm) {
      resetForm(initialBarcode || '');
      if (initialBarcode) {
        const match = products.find(
          (p) => p.Barcode.toLowerCase() === initialBarcode.toLowerCase()
        );
        if (match) {
          fillFromProduct(match);
          setEditingOriginalBarcode(match.Barcode);
          setDuplicateAction('add_stock');
        }
      }
      setFormOpen(true);
      onClearInitialIntent();
    }
  }, [initialOpenForm, initialBarcode]);

  useEffect(() => {
    if (scannedBarcodeForForm) {
      const clean = scannedBarcodeForForm.trim();
      const match = products.find(
        (p) => p.Barcode.toLowerCase() === clean.toLowerCase()
      );
      if (match) {
        fillFromProduct(match);
        setEditingOriginalBarcode(match.Barcode);
        setDuplicateAction('add_stock');
        setStockDelta('1');
      } else {
        setBarcode(clean);
        setEditingOriginalBarcode(null);
      }
      setFormOpen(true);
      onClearScannedBarcode();
    }
  }, [scannedBarcodeForForm, products, onClearScannedBarcode]);

  // Whenever typed barcode matches an existing product (and user hasn't picked update yet), load values for convenience
  useEffect(() => {
    if (duplicateProduct && editingOriginalBarcode !== duplicateProduct.Barcode) {
      fillFromProduct(duplicateProduct);
      setDuplicateAction('add_stock');
      setStockDelta('1');
      setEditingOriginalBarcode(duplicateProduct.Barcode);
    } else if (!duplicateProduct && editingOriginalBarcode) {
      setEditingOriginalBarcode(null);
    }
  }, [duplicateProduct, editingOriginalBarcode]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (stockFilter === 'habis' && p.Stok > 0) return false;
      if (stockFilter === 'menipis' && (p.Stok <= 0 || p.Stok > 5)) return false;
      if (!q) return true;
      return (
        p.Nama_Produk.toLowerCase().includes(q) ||
        p.Barcode.toLowerCase().includes(q)
      );
    });
  }, [products, search, stockFilter]);

  const counts = useMemo(() => {
    const habis = products.filter((p) => p.Stok <= 0).length;
    const menipis = products.filter((p) => p.Stok > 0 && p.Stok <= 5).length;
    return { all: products.length, menipis, habis };
  }, [products]);

  const parsedModal = Math.max(0, Math.round(Number(hargaModal) || 0));
  const parsedPlanProfit = Math.max(0, Math.round(Number(planProfit) || 0));
  const rawDiscountVal = Math.max(0, Number(resellerDiscountInput) || 0);
  const computedHargaUmum = Math.round(parsedModal + parsedPlanProfit);

  const requestedDiscount =
    parsedPlanProfit <= 0 || rawDiscountVal <= 0
      ? 0
      : discountMode === 'percent'
        ? parsedPlanProfit * (rawDiscountVal / 100)
        : rawDiscountVal;

  const maxAllowedDiscount = parsedPlanProfit > 0 ? Math.floor(0.6 * parsedPlanProfit) : 0;
  const isDiscountClamped =
    parsedPlanProfit <= 0
      ? rawDiscountVal > 0
      : requestedDiscount > 0.6 * parsedPlanProfit;

  const finalDiscount =
    parsedPlanProfit <= 0
      ? 0
      : Math.min(Math.round(requestedDiscount), maxAllowedDiscount);

  const computedHargaReseller = Math.round(parsedModal + (parsedPlanProfit - finalDiscount));
  const resellerMargin = computedHargaReseller - parsedModal;
  const parsedStok = Number(stok) || 0;
  const parsedDelta = Number(stockDelta) || 0;

  const handleDiscountModeChange = (nextMode: DiscountMode) => {
    if (nextMode === discountMode) return;
    if (resellerDiscountInput.trim() === '' || parsedPlanProfit <= 0) {
      setDiscountMode(nextMode);
      return;
    }
    const clampedValue = finalDiscount;
    if (nextMode === 'percent') {
      const pct = Math.min(60, Math.round((clampedValue / parsedPlanProfit) * 1000) / 10);
      setResellerDiscountInput(pct > 0 ? String(pct) : '');
    } else {
      setResellerDiscountInput(clampedValue > 0 ? String(clampedValue) : '');
    }
    setDiscountMode(nextMode);
  };

  const openCreateModal = () => {
    resetForm('');
    setFormOpen(true);
  };

  const openEditModal = (product: Product, action: DuplicateAction) => {
    fillFromProduct(product);
    setEditingOriginalBarcode(product.Barcode);
    setDuplicateAction(action);
    setStockDelta('1');
    setFormOpen(true);
  };

  const handleGenerateCode = () => {
    const nextCode = generateInternalBarcode(existingBarcodesSet);
    setBarcode(nextCode);
    setEditingOriginalBarcode(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanBarcode = barcode.trim();
    if (!cleanBarcode) return;

    setSaving(true);
    try {
      let payload: UpsertProductPayload;
      if (duplicateProduct) {
        if (duplicateAction === 'add_stock') {
          payload = {
            Barcode: duplicateProduct.Barcode,
            Nama_Produk: duplicateProduct.Nama_Produk,
            Harga_Modal: duplicateProduct.Harga_Modal,
            Harga_Umum: duplicateProduct.Harga_Umum,
            Harga_Reseller: duplicateProduct.Harga_Reseller,
            stock_delta: parsedDelta,
            Stok: duplicateProduct.Stok + parsedDelta,
            mode: 'add_stock',
            device_id: deviceId,
          };
        } else {
          payload = {
            Barcode: duplicateProduct.Barcode,
            Nama_Produk: namaProduk.trim() || duplicateProduct.Nama_Produk,
            Harga_Modal: parsedModal,
            Harga_Umum: computedHargaUmum,
            Harga_Reseller: computedHargaReseller,
            stock_delta: 0,
            Stok: duplicateProduct.Stok,
            mode: 'update_price',
            device_id: deviceId,
          };
        }
      } else {
        payload = {
          Barcode: cleanBarcode,
          Nama_Produk: namaProduk.trim(),
          Harga_Modal: parsedModal,
          Harga_Umum: computedHargaUmum,
          Harga_Reseller: computedHargaReseller,
          Stok: Math.max(0, parsedStok),
          stock_delta: Math.max(0, parsedStok),
          mode: 'create',
          device_id: deviceId,
        };
      }

      const ok = await onUpsertProduct(payload);
      if (ok) {
        setFormOpen(false);
        resetForm('');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama produk atau barcode…"
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            {([
              { id: 'semua', label: `Semua (${counts.all})` },
              { id: 'menipis', label: `Menipis (${counts.menipis})` },
              { id: 'habis', label: `Habis (${counts.habis})` },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStockFilter(tab.id)}
                className={`min-h-[36px] rounded-md px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  stockFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenScannerForForm}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Camera className="h-4 w-4" />
            <span>Scan Kamera</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Produk</span>
          </button>
        </div>
      </div>

      {/* Product Table (Desktop) & Cards (Mobile) */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filteredProducts.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm text-slate-600">
              {products.length === 0
                ? 'Belum ada data produk. Tambah produk pertama atau tekan Sync.'
                : 'Tidak ada produk yang sesuai filter.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">Barcode</th>
                    <th className="px-4 py-3">Nama Produk</th>
                    <th className="px-4 py-3 text-right">Harga Modal</th>
                    <th className="px-4 py-3 text-right">Harga Umum</th>
                    <th className="px-4 py-3 text-right">Harga Reseller</th>
                    <th className="px-4 py-3 text-right">Stok</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((p) => {
                    const marginUmum = p.Harga_Umum - p.Harga_Modal;
                    const stockOut = p.Stok <= 0;
                    const stockLow = p.Stok > 0 && p.Stok <= 5;
                    return (
                      <tr key={p.Barcode} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {p.Barcode}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">{p.Nama_Produk}</div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            Laba umum {formatRupiah(marginUmum)}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          {formatRupiah(p.Harga_Modal)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-medium tabular-nums text-slate-900 whitespace-nowrap">
                          {formatRupiah(p.Harga_Umum)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700 whitespace-nowrap">
                          {formatRupiah(p.Harga_Reseller)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            stockOut ? 'text-red-600' : stockLow ? 'text-amber-700' : 'text-slate-900'
                          }`}
                        >
                          {formatNumber(p.Stok)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(p, 'add_stock')}
                              className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              + Stok
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(p, 'update_price')}
                              className="min-h-[34px] rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              Edit
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile List */}
            <div className="divide-y divide-slate-100 md:hidden">
              {filteredProducts.map((p) => {
                const stockOut = p.Stok <= 0;
                const stockLow = p.Stok > 0 && p.Stok <= 5;
                return (
                  <div key={p.Barcode} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900">
                          {p.Nama_Produk}
                        </div>
                        <div className="font-mono text-xs text-slate-500">{p.Barcode}</div>
                      </div>
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums whitespace-nowrap ${
                          stockOut ? 'text-red-600' : stockLow ? 'text-amber-700' : 'text-slate-900'
                        }`}
                      >
                        Stok {formatNumber(p.Stok)}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                      <div>
                        <div className="text-slate-500">Modal</div>
                        <div className="font-mono text-slate-700">{formatRupiah(p.Harga_Modal)}</div>
                      </div>
                      <div>
                        <div className="text-slate-500">Umum</div>
                        <div className="font-mono font-semibold text-slate-900">
                          {formatRupiah(p.Harga_Umum)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Reseller</div>
                        <div className="font-mono font-medium text-emerald-700">
                          {formatRupiah(p.Harga_Reseller)}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(p, 'add_stock')}
                        className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <PackagePlus className="h-3.5 w-3.5" />
                        <span>Tambah Stok</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(p, 'update_price')}
                        className="flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit Harga</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Add / Edit / Duplicate-Guard Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Form Produk"
        >
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {duplicateProduct ? 'Barcode Sudah Terdaftar' : 'Tambah Produk Baru'}
                </h2>
                <p className="text-xs text-slate-500">
                  {duplicateProduct
                    ? 'Pilih tambah stok (stock_delta) atau edit harga tanpa duplikat'
                    : 'Isi lengkap atau generate kode internal INT-'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Tutup form produk"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 space-y-4 overflow-y-auto p-5">
              {/* Barcode field + separated actions */}
              <div className="space-y-2.5">
                <label htmlFor="prod-barcode" className="block text-xs font-medium text-slate-700">
                  Barcode
                </label>
                <input
                  id="prod-barcode"
                  type="text"
                  required
                  value={barcode}
                  onChange={(e) => {
                    setBarcode(e.target.value);
                    if (!e.target.value.trim()) setEditingOriginalBarcode(null);
                  }}
                  placeholder="Ketik manual atau hasil scan kamera…"
                  className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />

                <div className={`grid gap-2 ${duplicateProduct ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'}`}>
                  <button
                    type="button"
                    onClick={onOpenScannerForForm}
                    className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Camera className="h-4 w-4 text-slate-700" />
                    <span>Scan Kamera</span>
                  </button>
                  {!duplicateProduct && (
                    <button
                      type="button"
                      onClick={handleGenerateCode}
                      className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
                    >
                      <Hash className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Generate Kode Internal (INT-...)</span>
                    </button>
                  )}
                </div>
                {!duplicateProduct && (
                  <p className="text-[11px] text-slate-500">
                    Scan Kamera hanya membaca barcode asli. Klik Generate hanya jika produk tidak memiliki barcode.
                  </p>
                )}
              </div>

              {/* Duplicate Barcode Protection Box */}
              {duplicateProduct && (
                <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                    <div className="text-xs leading-relaxed text-amber-900">
                      Produk <strong>{duplicateProduct.Nama_Produk}</strong> sudah ada dengan stok{' '}
                      <strong className="font-mono tabular-nums">{formatNumber(duplicateProduct.Stok)}</strong>.
                      Duplikat barcode dicegah — pilih tindakan di bawah:
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-amber-100/80 p-1">
                    <button
                      type="button"
                      onClick={() => setDuplicateAction('add_stock')}
                      className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        duplicateAction === 'add_stock'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-amber-900/80 hover:text-slate-900'
                      }`}
                    >
                      Tambah Stok (Delta)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDuplicateAction('update_price')}
                      className={`min-h-[40px] rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        duplicateAction === 'update_price'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-amber-900/80 hover:text-slate-900'
                      }`}
                    >
                      Edit Harga & Nama
                    </button>
                  </div>
                </div>
              )}

              {/* Mode: Add Stock Delta */}
              {duplicateProduct && duplicateAction === 'add_stock' ? (
                <div className="space-y-3">
                  <div>
                    <label htmlFor="prod-delta" className="block text-xs font-medium text-slate-700">
                      Perubahan Stok (stock_delta)
                    </label>
                    <input
                      id="prod-delta"
                      type="number"
                      required
                      value={stockDelta}
                      onChange={(e) => setStockDelta(e.target.value)}
                      className="mt-1.5 min-h-[48px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-lg font-semibold tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {[1, 5, 10, 24, 50, -1].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => setStockDelta(String(d))}
                          className="min-h-[34px] rounded-md border border-slate-300 bg-white px-3 font-mono text-xs font-medium tabular-nums text-slate-700 hover:bg-slate-50"
                        >
                          {d > 0 ? `+${d}` : d}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm tabular-nums">
                    <span className="text-slate-600">Stok setelah update</span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatNumber(duplicateProduct.Stok)} {parsedDelta >= 0 ? '+' : '−'}{' '}
                      {formatNumber(Math.abs(parsedDelta))} ={' '}
                      <span className="text-emerald-700">
                        {formatNumber(duplicateProduct.Stok + parsedDelta)}
                      </span>
                    </span>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700">
                      Nama Produk
                    </label>
                    <input
                      id="prod-name"
                      type="text"
                      required
                      value={namaProduk}
                      onChange={(e) => setNamaProduk(e.target.value)}
                      placeholder="Contoh: Kopi Arabika 250gr"
                      className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="prod-modal" className="block text-xs font-medium text-slate-700">
                        Harga Modal (HPP)
                      </label>
                      <input
                        id="prod-modal"
                        type="number"
                        min={0}
                        step={1}
                        required
                        value={hargaModal}
                        onChange={(e) => setHargaModal(e.target.value)}
                        placeholder="0"
                        className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="prod-plan-profit" className="block text-xs font-medium text-slate-700">
                        Plan Profit (Rp)
                      </label>
                      <input
                        id="prod-plan-profit"
                        type="number"
                        min={0}
                        step={1}
                        value={planProfit}
                        onChange={(e) => setPlanProfit(e.target.value)}
                        placeholder="0"
                        className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Plan Potongan Reseller */}
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="prod-reseller-discount" className="text-xs font-medium text-slate-700">
                        Plan Potongan Reseller
                      </label>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500">
                        Maks. 60%: {formatRupiah(maxAllowedDiscount)}
                      </span>
                    </div>

                    <div className="flex items-stretch gap-2">
                      <div className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-200/80 p-1">
                        <button
                          type="button"
                          onClick={() => handleDiscountModeChange('percent')}
                          className={`min-h-[36px] min-w-[44px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                            discountMode === 'percent'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          %
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDiscountModeChange('rupiah')}
                          className={`min-h-[36px] min-w-[44px] rounded-md px-2.5 text-xs font-semibold transition-colors ${
                            discountMode === 'rupiah'
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Rp
                        </button>
                      </div>

                      <input
                        id="prod-reseller-discount"
                        type="number"
                        min={0}
                        step={discountMode === 'percent' ? '0.5' : '1'}
                        value={resellerDiscountInput}
                        onChange={(e) => setResellerDiscountInput(e.target.value)}
                        placeholder={discountMode === 'percent' ? '0 (tanpa potongan)' : '0 (tanpa potongan)'}
                        className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>

                    {isDiscountClamped ? (
                      <p className="flex items-start gap-1.5 text-xs font-medium text-amber-700">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>
                          {parsedPlanProfit <= 0
                            ? 'Plan Profit Rp 0 — potongan otomatis Rp 0.'
                            : `Dibatasi maks. 60% dari Plan Profit (${formatRupiah(maxAllowedDiscount)}).`}
                        </span>
                      </p>
                    ) : (
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {finalDiscount > 0
                          ? `Potongan reseller diterapkan: ${formatRupiah(finalDiscount)} dari Plan Profit ${formatRupiah(parsedPlanProfit)}`
                          : 'Kosongkan atau isi 0 untuk tanpa potongan (Harga Reseller = Harga Umum).'}
                      </p>
                    )}
                  </div>

                  {/* Auto-calculated Final Prices */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                      <div className="text-xs font-medium text-slate-500">Harga Umum (otomatis)</div>
                      <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-900">
                        {formatRupiah(computedHargaUmum)}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-500">
                        Margin {formatRupiah(parsedPlanProfit)}
                      </div>
                    </div>

                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
                      <div className="text-xs font-medium text-emerald-800">Harga Reseller (otomatis)</div>
                      <div className="mt-1 font-mono text-lg font-bold tabular-nums text-emerald-800">
                        {formatRupiah(computedHargaReseller)}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-emerald-700">
                        Margin {formatRupiah(resellerMargin)}
                      </div>
                    </div>
                  </div>

                  {!duplicateProduct && (
                    <div>
                      <label htmlFor="prod-stok" className="block text-xs font-medium text-slate-700">
                        Stok Awal
                      </label>
                      <input
                        id="prod-stok"
                        type="number"
                        min={0}
                        required
                        value={stok}
                        onChange={(e) => setStok(e.target.value)}
                        placeholder="0"
                        className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                      />
                    </div>
                  )}
                </>
              )}

              <div className="flex gap-2 border-t border-slate-200 pt-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[46px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving || !barcode.trim() || Boolean(duplicateProduct && duplicateAction === 'add_stock' && parsedDelta === 0)}
                  className="flex min-h-[46px] flex-1 items-center justify-center rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {saving
                    ? 'Menyimpan…'
                    : duplicateProduct
                      ? duplicateAction === 'add_stock'
                        ? `Simpan Perubahan Stok (${parsedDelta >= 0 ? '+' : ''}${parsedDelta})`
                        : 'Simpan Perubahan Harga'
                      : 'Simpan Produk Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
