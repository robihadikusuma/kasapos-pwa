import React, { useMemo, useState } from 'react';
import {
  Camera,
  Edit3,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  Lock,
  Scale,
  Package,
} from 'lucide-react';
import {
  calculateProductPricing,
  formatQtyWithUnit,
  formatRupiah,
  generateInternalBarcode,
  generateProductId,
  getProductStatus,
  roundQty,
} from '../../core/calculations';
import {
  LastEditedField,
  PackLabel,
  Product,
  ResellerDiscountType,
  UnitType,
} from '../../core/types';
import { BarcodeScannerModal } from '../BarcodeScannerModal';
import { ConfirmModal } from '../ConfirmModal';

interface Props {
  products: Product[];
  deviceId: string;
  activePeriod: string;
  defaultMinStock: number;
  onSaveProduct: (product: Product, isNew: boolean, stockDelta?: number) => Promise<void>;
  onDeleteProducts: (productIds: string[]) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

type ProductSubView = 'list' | 'form' | 'delete';
type ProductFilter = 'ALL' | 'WEIGHT' | 'LOW';

interface FormState {
  productId: string | null;
  barcode: string;
  name: string;
  unitType: UnitType;
  packLabel: PackLabel;
  unitMultiplier: string;
  hppPack: string;
  planProfit: string;
  hargaJualAkhir: string;
  lastEditedField: LastEditedField;
  resellerDiscountType: ResellerDiscountType;
  resellerDiscountValue: string;
  stokInput: string;
  minStock: string;
  initialCurrentStock: number;
  createdAt: string;
}

const createEmptyForm = (defaultMinStock: number): FormState => ({
  productId: null,
  barcode: '',
  name: '',
  unitType: 'UNIT',
  packLabel: 'Satuan',
  unitMultiplier: '1',
  hppPack: '',
  planProfit: '',
  hargaJualAkhir: '',
  lastEditedField: 'profit',
  resellerDiscountType: 'PERCENT',
  resellerDiscountValue: '0',
  stokInput: '0',
  minStock: String(defaultMinStock),
  initialCurrentStock: 0,
  createdAt: new Date().toISOString(),
});

export const ProdukTab: React.FC<Props> = ({
  products,
  deviceId,
  activePeriod,
  defaultMinStock,
  onSaveProduct,
  onDeleteProducts,
  onToast,
}) => {
  const [subView, setSubView] = useState<ProductSubView>('list');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ProductFilter>('ALL');
  const [form, setForm] = useState<FormState>(() => createEmptyForm(defaultMinStock));
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showScanner, setShowScanner] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const pricing = useMemo(() => {
    return calculateProductPricing({
      unitType: form.unitType,
      packLabel: form.packLabel,
      unitMultiplier: Number(form.unitMultiplier) || 1,
      hppPack: Number(form.hppPack) || 0,
      planProfit: Number(form.planProfit) || 0,
      hargaJualAkhir: Number(form.hargaJualAkhir) || 0,
      lastEditedField: form.lastEditedField,
      resellerDiscountType: form.resellerDiscountType,
      resellerDiscountValue: Number(form.resellerDiscountValue) || 0,
    });
  }, [form]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filter === 'WEIGHT' && p.unitType !== 'WEIGHT') return false;
      if (filter === 'LOW' && getProductStatus(p, defaultMinStock) === 'Aman') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.productId.toLowerCase().includes(q)
      );
    });
  }, [products, search, filter, defaultMinStock]);

  const openAddForm = () => {
    setForm(createEmptyForm(defaultMinStock));
    setSubView('form');
  };

  const openEditForm = (p: Product) => {
    setForm({
      productId: p.productId,
      barcode: p.barcode,
      name: p.name,
      unitType: p.unitType,
      packLabel: p.packLabel,
      unitMultiplier: String(p.unitMultiplier),
      hppPack: String(p.hppPack),
      planProfit: String(p.planProfit),
      hargaJualAkhir: String(p.hargaJualAkhir),
      lastEditedField: p.lastEditedField,
      resellerDiscountType: p.resellerDiscountType,
      resellerDiscountValue: String(p.resellerDiscountValue),
      stokInput: String(p.stokAkhir),
      minStock: String(p.minStock || defaultMinStock),
      initialCurrentStock: p.stokAkhir,
      createdAt: p.createdAt,
    });
    setSubView('form');
  };

  const handlePackChange = (pack: PackLabel) => {
    const defaultMult = pack === 'Satuan' ? '1' : pack === '1 Renceng' ? '10' : '24';
    setForm((prev) => ({
      ...prev,
      packLabel: pack,
      unitMultiplier: prev.packLabel === pack ? prev.unitMultiplier : defaultMult,
    }));
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;

    const name = form.name.trim();
    if (!name) {
      onToast('error', 'Nama produk wajib diisi.');
      return;
    }

    const barcode = form.barcode.trim() || generateInternalBarcode();
    const isNew = !form.productId;
    const stockVal = Math.max(0, roundQty(Number(form.stokInput) || 0));
    const finalStockInput = form.unitType === 'WEIGHT' ? stockVal : Math.round(stockVal);

    if (pricing.hargaJualAkhir <= 0) {
      onToast('error', 'Harga jual akhir harus lebih dari Rp 0.');
      return;
    }

    const duplicate = products.find(
      (p) => p.barcode.toLowerCase() === barcode.toLowerCase() && p.productId !== form.productId
    );
    if (duplicate) {
      onToast('warning', `Barcode "${barcode}" sudah dipakai oleh produk "${duplicate.name}".`);
      return;
    }

    const product: Product = {
      productId: form.productId ?? generateProductId(deviceId),
      barcode,
      name,
      unitType: form.unitType,
      packLabel: form.unitType === 'WEIGHT' ? 'Satuan' : form.packLabel,
      unitMultiplier: pricing.unitMultiplier,
      hppPack: Math.round(Number(form.hppPack) || 0),
      hppPerUnit: pricing.hppPerUnit,
      planProfit: pricing.planProfit,
      hargaJualAkhir: pricing.hargaJualAkhir,
      lastEditedField: form.lastEditedField,
      resellerDiscountType: pricing.resellerDiscountType,
      resellerDiscountValue: pricing.resellerDiscountValue,
      resellerDiscountNominal: pricing.resellerDiscountNominal,
      hargaReseller: pricing.hargaReseller,
      stokAwalBulan: isNew ? finalStockInput : (products.find((x) => x.productId === form.productId)?.stokAwalBulan ?? finalStockInput),
      stokAkhir: finalStockInput,
      minStock: Math.max(0, Number(form.minStock) || defaultMinStock),
      isDeleted: false,
      createdAt: form.createdAt,
      updatedAt: new Date().toISOString(),
      period: activePeriod,
    };

    const stockDelta = isNew ? undefined : roundQty(finalStockInput - form.initialCurrentStock);

    try {
      setIsSaving(true);
      await onSaveProduct(product, isNew, stockDelta);
      onToast('success', isNew ? `Produk "${name}" ditambahkan.` : `Produk "${name}" diperbarui.`);
      setSubView('list');
      setForm(createEmptyForm(defaultMinStock));
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyimpan produk.');
    } finally {
      setIsSaving(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmDelete = async () => {
    const ids = Array.from(selectedIds);
    try {
      await onDeleteProducts(ids);
      setSelectedIds(new Set());
      setShowDeleteConfirm(false);
      setSubView('list');
      onToast('success', `${ids.length} produk diarsipkan. Riwayat transaksi lama tetap aman.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus produk.');
    }
  };

  const selectedNames = products
    .filter((p) => selectedIds.has(p.productId))
    .map((p) => `${p.name} (${p.barcode})`);

  return (
    <div className="space-y-4 pb-6">
      {/* Sub-action header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#14201C]">Kelola Produk</h2>
          <p className="text-xs text-[#52605B] mt-0.5">
            {products.length} produk aktif · Pembulatan Rupiah otomatis · Stok tersimpan pcs / kg
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setSelectedIds(new Set());
              setSubView('list');
            }}
            className={`px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap min-h-[38px] ${
              subView === 'list' ? 'bg-white text-[#14201C] shadow-xs' : 'text-[#52605B] hover:text-[#14201C]'
            }`}
          >
            Daftar
          </button>
          <button
            type="button"
            onClick={openAddForm}
            className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap min-h-[38px] ${
              subView === 'form' ? 'bg-white text-[#0F6B4D] shadow-xs' : 'text-[#52605B] hover:text-[#14201C]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Produk</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedIds(new Set());
              setSubView('delete');
            }}
            className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap min-h-[38px] ${
              subView === 'delete' ? 'bg-white text-red-700 shadow-xs' : 'text-[#52605B] hover:text-[#14201C]'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Hapus Produk</span>
          </button>
        </div>
      </div>

      {/* Add / Edit Form */}
      {subView === 'form' ? (
        <form
          onSubmit={handleSubmitForm}
          className="rounded-2xl bg-white border border-[#E2E7EB] p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E2E7EB]">
            <h3 className="font-display text-base font-bold text-[#14201C]">
              {form.productId ? 'Edit Data Produk' : 'Tambah Produk Baru'}
            </h3>
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#52605B] hover:bg-slate-100"
              aria-label="Kembali ke daftar"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Barcode & Nama */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
                Barcode / Kode Internal
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={form.barcode}
                  onChange={(e) => setForm((p) => ({ ...p, barcode: e.target.value }))}
                  placeholder="Scan atau ketik kode"
                  className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3 text-sm font-mono text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowScanner(true)}
                  className="min-h-[44px] px-3 rounded-xl border border-[#E2E7EB] bg-white text-[#14201C] hover:bg-slate-50 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap"
                  title="Scan kamera"
                >
                  <Camera className="h-4 w-4 text-[#0F6B4D]" />
                  <span className="hidden sm:inline">Scan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, barcode: generateInternalBarcode() }))}
                  className="min-h-[44px] px-3 rounded-xl border border-[#E2E7EB] bg-white text-[#14201C] hover:bg-slate-50 flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap"
                  title="Buat kode internal INT-xxxx"
                >
                  <Sparkles className="h-4 w-4 text-[#0F6B4D]" />
                  <span className="hidden sm:inline">Kode</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
                Nama Produk *
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Contoh: Kopi Kapal Api Mix / Beras Premium"
                className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {/* Jenis Satuan & Kemasan */}
          <div className="space-y-3">
            <label className="block text-xs font-semibold text-[#14201C]">Jenis Satuan</label>
            <div className="grid grid-cols-2 gap-2.5 max-w-md">
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, unitType: 'UNIT' }))}
                className={`min-h-[46px] flex items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition ${
                  form.unitType === 'UNIT'
                    ? 'border-[#0F6B4D] bg-[#E8F3EE] text-[#0F6B4D]'
                    : 'border-[#E2E7EB] bg-white text-[#52605B] hover:bg-slate-50'
                }`}
              >
                <Package className="h-4 w-4" />
                <span>Unit / Kemasan</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  setForm((p) => ({
                    ...p,
                    unitType: 'WEIGHT',
                    packLabel: 'Satuan',
                    unitMultiplier: '1',
                  }))
                }
                className={`min-h-[46px] flex items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition ${
                  form.unitType === 'WEIGHT'
                    ? 'border-[#0F6B4D] bg-[#E8F3EE] text-[#0F6B4D]'
                    : 'border-[#E2E7EB] bg-white text-[#52605B] hover:bg-slate-50'
                }`}
              >
                <Scale className="h-4 w-4" />
                <span>Timbangan (Kg)</span>
              </button>
            </div>

            {form.unitType === 'UNIT' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div>
                  <label className="block text-xs font-medium text-[#52605B] mb-1.5">
                    Kemasan Pembelian (HPP)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(['Satuan', '1 Renceng', '1 Karton'] as PackLabel[]).map((pack) => (
                      <button
                        key={pack}
                        type="button"
                        onClick={() => handlePackChange(pack)}
                        className={`min-h-[40px] rounded-lg border text-xs font-semibold transition ${
                          form.packLabel === pack
                            ? 'border-[#0F6B4D] bg-[#0F6B4D] text-white'
                            : 'border-[#E2E7EB] bg-white text-[#52605B] hover:bg-slate-50'
                        }`}
                      >
                        {pack}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#52605B] mb-1.5">
                    Isi per Kemasan (pcs)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    disabled={form.packLabel === 'Satuan'}
                    value={form.packLabel === 'Satuan' ? '1' : form.unitMultiplier}
                    onChange={(e) => setForm((p) => ({ ...p, unitMultiplier: e.target.value }))}
                    className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm font-mono tabular-nums text-[#14201C] disabled:opacity-60 focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            )}
          </div>

          {/* HPP & 2-Way Profit <-> Harga Jual */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#E2E7EB]">
            <div>
              <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
                {form.unitType === 'WEIGHT'
                  ? 'Harga Modal / HPP (per kg)'
                  : `Harga Modal / HPP (${form.packLabel})`}
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={form.hppPack}
                onChange={(e) => setForm((p) => ({ ...p, hppPack: e.target.value }))}
                placeholder="Rp"
                className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm font-mono tabular-nums text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
              />
              <p className="mt-1 text-xs text-[#52605B] tabular-nums">
                HPP per {form.unitType === 'WEIGHT' ? 'kg' : 'pcs'}:{' '}
                <strong className="text-[#14201C]">{formatRupiah(pricing.hppPerUnit)}</strong>
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
                Plan Profit (per {form.unitType === 'WEIGHT' ? 'kg' : 'pcs'})
              </label>
              <input
                type="number"
                step="any"
                value={form.lastEditedField === 'profit' ? form.planProfit : String(pricing.planProfit)}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    planProfit: e.target.value,
                    lastEditedField: 'profit',
                  }))
                }
                placeholder="Rp"
                className={`w-full min-h-[44px] rounded-xl border px-3.5 text-sm font-mono tabular-nums text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none ${
                  form.lastEditedField === 'profit'
                    ? 'border-[#0F6B4D]/60 bg-white'
                    : 'border-[#E2E7EB] bg-[#F6F7F8]'
                }`}
              />
              <p className="mt-1 text-xs text-[#52605B]">
                Ubah profit atau harga jual — hitung otomatis dua arah.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
                Harga Jual Akhir (Umum) *
              </label>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={
                  form.lastEditedField === 'hargaJual'
                    ? form.hargaJualAkhir
                    : String(pricing.hargaJualAkhir)
                }
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    hargaJualAkhir: e.target.value,
                    lastEditedField: 'hargaJual',
                  }))
                }
                placeholder="Rp"
                className={`w-full min-h-[44px] rounded-xl border px-3.5 text-sm font-mono tabular-nums text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none ${
                  form.lastEditedField === 'hargaJual'
                    ? 'border-[#0F6B4D]/60 bg-white'
                    : 'border-[#E2E7EB] bg-[#F6F7F8]'
                }`}
              />
              <p className="mt-1 text-xs font-semibold text-[#0F6B4D] tabular-nums">
                Tersimpan: {formatRupiah(pricing.hargaJualAkhir)} /{' '}
                {form.unitType === 'WEIGHT' ? 'kg' : 'pcs'}
              </p>
            </div>
          </div>

          {/* Plan Potongan Reseller */}
          <div className="rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-[#14201C] flex items-center gap-1.5">
                  {pricing.isResellerDiscountLocked && <Lock className="h-3.5 w-3.5 text-amber-700" />}
                  <span>Plan Potongan Reseller (Opsional)</span>
                </h4>
                <p className="text-xs text-[#52605B] mt-0.5 tabular-nums">
                  {pricing.isResellerDiscountLocked
                    ? 'Profit <= Rp 0 — diskon reseller dikunci (Rp 0).'
                    : `Maksimal 50% dari profit (${formatRupiah(pricing.maxResellerDiscountNominal)} / ${
                        form.unitType === 'WEIGHT' ? 'kg' : 'pcs'
                      }).`}
                </p>
              </div>

              <div className="text-xs font-semibold text-[#14201C] tabular-nums">
                Harga Reseller:{' '}
                <span className="text-[#0F6B4D] text-sm font-mono">
                  {formatRupiah(pricing.hargaReseller)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="flex gap-1 p-1 rounded-lg bg-slate-200/70">
                <button
                  type="button"
                  disabled={pricing.isResellerDiscountLocked}
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      resellerDiscountType: 'PERCENT',
                      resellerDiscountValue: '0',
                    }))
                  }
                  className={`flex-1 min-h-[36px] text-xs font-semibold rounded-md transition disabled:opacity-50 ${
                    form.resellerDiscountType === 'PERCENT'
                      ? 'bg-white text-[#14201C] shadow-xs'
                      : 'text-[#52605B]'
                  }`}
                >
                  Persentase (%)
                </button>
                <button
                  type="button"
                  disabled={pricing.isResellerDiscountLocked}
                  onClick={() =>
                    setForm((p) => ({
                      ...p,
                      resellerDiscountType: 'NOMINAL',
                      resellerDiscountValue: '0',
                    }))
                  }
                  className={`flex-1 min-h-[36px] text-xs font-semibold rounded-md transition disabled:opacity-50 ${
                    form.resellerDiscountType === 'NOMINAL'
                      ? 'bg-white text-[#14201C] shadow-xs'
                      : 'text-[#52605B]'
                  }`}
                >
                  Nominal (Rp)
                </button>
              </div>

              <div>
                <input
                  type="number"
                  min="0"
                  step={form.resellerDiscountType === 'PERCENT' ? '1' : '50'}
                  disabled={pricing.isResellerDiscountLocked}
                  value={pricing.isResellerDiscountLocked ? '0' : form.resellerDiscountValue}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, resellerDiscountValue: e.target.value }))
                  }
                  placeholder={form.resellerDiscountType === 'PERCENT' ? 'Maks 50%' : 'Maks 50% profit'}
                  className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-white px-3.5 text-sm font-mono tabular-nums text-[#14201C] disabled:bg-slate-100 disabled:text-slate-400 focus:border-[#0F6B4D] focus:outline-none"
                />
              </div>

              <div className="flex flex-col justify-center text-xs text-[#52605B] tabular-nums">
                <span>Potongan efektif:</span>
                <strong className="text-[#14201C] font-mono">
                  -{formatRupiah(pricing.resellerDiscountNominal)} /{' '}
                  {form.unitType === 'WEIGHT' ? 'kg' : 'pcs'}
                </strong>
                {pricing.wasDiscountClamped && (
                  <span className="text-amber-700 font-medium">
                    Dibatasi otomatis ke maks 50% profit
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Stok */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
                {form.productId
                  ? `Stok Saat Ini (${form.unitType === 'WEIGHT' ? 'kg' : 'pcs'})`
                  : `Stok Awal (${form.unitType === 'WEIGHT' ? 'kg' : 'pcs'})`}
              </label>
              <input
                type="number"
                min="0"
                step={form.unitType === 'WEIGHT' ? '0.01' : '1'}
                value={form.stokInput}
                onChange={(e) => setForm((p) => ({ ...p, stokInput: e.target.value }))}
                className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm font-mono tabular-nums text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
              />
              {form.productId && (
                <p className="mt-1 text-xs text-[#52605B]">
                  Perubahan stok otomatis dicatat sebagai baris Mutasi_Stok.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
                Batas Peringatan Stok Menipis ({form.unitType === 'WEIGHT' ? 'kg' : 'pcs'})
              </label>
              <input
                type="number"
                min="0"
                step={form.unitType === 'WEIGHT' ? '0.1' : '1'}
                value={form.minStock}
                onChange={(e) => setForm((p) => ({ ...p, minStock: e.target.value }))}
                className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm font-mono tabular-nums text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E2E7EB]">
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="min-h-[46px] rounded-xl border border-[#E2E7EB] bg-white px-5 text-sm font-semibold text-[#14201C] hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[46px] rounded-xl bg-[#0F6B4D] px-6 text-sm font-semibold text-white hover:bg-[#0B543C] disabled:opacity-60"
            >
              {isSaving ? 'Menyimpan...' : form.productId ? 'Simpan Perubahan' : 'Simpan Produk'}
            </button>
          </div>
        </form>
      ) : (
        /* List & Delete View */
        <div className="space-y-3">
          {/* Search + Filter bar */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52605B]" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari Produk (nama, barcode, kode internal)..."
                className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-white pl-10 pr-4 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 self-start sm:self-auto">
              {(
                [
                  { id: 'ALL', label: 'Semua' },
                  { id: 'WEIGHT', label: 'Timbangan Kg' },
                  { id: 'LOW', label: 'Stok Menipis' },
                ] as Array<{ id: ProductFilter; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setFilter(item.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition whitespace-nowrap min-h-[36px] ${
                    filter === item.id
                      ? 'bg-white text-[#14201C] shadow-xs'
                      : 'text-[#52605B] hover:text-[#14201C]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {subView === 'delete' && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
              <p className="text-sm text-red-900">
                Pilih produk yang ingin dihapus/diarsipkan. Riwayat transaksi lama tetap aman.
              </p>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => setShowDeleteConfirm(true)}
                className="min-h-[42px] rounded-xl bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-40 whitespace-nowrap"
              >
                Hapus Terpilih ({selectedIds.size})
              </button>
            </div>
          )}

          {filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E7EB] bg-white p-10 text-center">
              <p className="text-sm font-semibold text-[#14201C]">
                {products.length === 0
                  ? 'Belum ada produk tersimpan.'
                  : 'Tidak ada produk yang cocok dengan pencarian.'}
              </p>
              <p className="mt-1 text-xs text-[#52605B]">
                {products.length === 0
                  ? 'Mulai dengan menambahkan barang dagangan pertama Anda.'
                  : 'Coba ubah kata kunci atau filter.'}
              </p>
              {products.length === 0 && (
                <button
                  type="button"
                  onClick={openAddForm}
                  className="mt-4 inline-flex items-center gap-1.5 min-h-[44px] rounded-xl bg-[#0F6B4D] px-5 text-sm font-semibold text-white hover:bg-[#0B543C]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Produk Pertama</span>
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E2E7EB] bg-white divide-y divide-[#E2E7EB] overflow-hidden">
              {filteredProducts.map((p) => {
                const status = getProductStatus(p, defaultMinStock);
                const checked = selectedIds.has(p.productId);
                return (
                  <div
                    key={p.productId}
                    className={`flex items-center gap-3 p-3.5 sm:px-4 transition ${
                      subView === 'delete' ? 'cursor-pointer hover:bg-red-50/40' : 'hover:bg-slate-50/70'
                    }`}
                    onClick={() => {
                      if (subView === 'delete') toggleSelect(p.productId);
                    }}
                  >
                    {subView === 'delete' && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(p.productId)}
                        onClick={(e) => e.stopPropagation()}
                        className="h-5 w-5 accent-red-700 rounded cursor-pointer shrink-0"
                        aria-label={`Pilih ${p.name}`}
                      />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-sm font-semibold text-[#14201C] truncate">
                          {p.name}
                        </span>
                        <span className="text-[11px] font-mono text-[#52605B]">{p.barcode}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#52605B] tabular-nums">
                        <span>{p.unitType === 'WEIGHT' ? 'Timbangan (kg)' : `${p.packLabel} (${p.unitMultiplier} pcs)`}</span>
                        <span aria-hidden="true">·</span>
                        <span>HPP {formatRupiah(p.hppPerUnit)}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            status === 'Habis'
                              ? 'font-semibold text-red-700'
                              : status === 'Menipis'
                              ? 'font-semibold text-amber-700'
                              : 'text-[#52605B]'
                          }
                        >
                          Stok {formatQtyWithUnit(p.stokAkhir, p.unitType)} ({status})
                        </span>
                      </div>
                    </div>

                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-sm font-bold font-mono text-[#14201C]">
                        {formatRupiah(p.hargaJualAkhir)}
                      </div>
                      {p.resellerDiscountNominal > 0 && (
                        <div className="text-[11px] font-mono text-[#0F6B4D]">
                          RSL {formatRupiah(p.hargaReseller)}
                        </div>
                      )}
                    </div>

                    {subView === 'list' && (
                      <button
                        type="button"
                        onClick={() => openEditForm(p)}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#E2E7EB] bg-white text-[#52605B] hover:text-[#0F6B4D] hover:border-[#0F6B4D]"
                        aria-label={`Edit ${p.name}`}
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <BarcodeScannerModal
        open={showScanner}
        onDetected={(code) => {
          setForm((p) => ({ ...p, barcode: code }));
          setShowScanner(false);
          onToast('info', `Barcode terdeteksi: ${code}`);
        }}
        onClose={() => setShowScanner(false)}
      />

      <ConfirmModal
        open={showDeleteConfirm}
        title={`Hapus ${selectedIds.size} Produk?`}
        description="Produk terpilih akan diarsipkan dari katalog aktif. Snapshot nama dan HPP pada transaksi lama tetap tersimpan aman."
        items={selectedNames}
        confirmLabel="Ya, Hapus Produk"
        destructive
        onConfirm={handleConfirmDelete}
        onCancel={() => setShowDeleteConfirm(false)}
      />
    </div>
  );
};
