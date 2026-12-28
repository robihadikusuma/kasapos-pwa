import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  CartItem,
  CustomerType,
  PaymentMethod,
  Product,
  Reseller,
} from '../types/pos';
import { formatNumber, formatRupiah, playScanBeep } from '../utils/format';

interface KasirViewProps {
  products: Product[];
  resellers: Reseller[];
  deviceId: string;
  isOnline: boolean;
  isSubmitting: boolean;
  onOpenScanner: () => void;
  onQuickAddProduct: (barcode?: string) => void;
  onGoToResellers: () => void;
  onCheckout: (payload: {
    cart: CartItem[];
    customerType: CustomerType;
    reseller: Reseller | null;
    paymentMethod: PaymentMethod;
    paidAmount: number;
    note: string;
  }) => Promise<boolean>;
  cart: CartItem[];
  setCart: React.Dispatch<React.SetStateAction<CartItem[]>>;
  onNotify: (type: 'success' | 'error' | 'info' | 'warning', message: string) => void;
}

const QUICK_AMOUNTS = [10000, 20000, 50000, 100000];

export const KasirView: React.FC<KasirViewProps> = ({
  products,
  resellers,
  deviceId,
  isOnline,
  isSubmitting,
  onOpenScanner,
  onQuickAddProduct,
  onGoToResellers,
  onCheckout,
  cart,
  setCart,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [customerType, setCustomerType] = useState<CustomerType>('UMUM');
  const [selectedResellerId, setSelectedResellerId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Tunai');
  const [paidInput, setPaidInput] = useState('');
  const [note, setNote] = useState('');
  const [mobilePane, setMobilePane] = useState<'katalog' | 'keranjang'>('katalog');
  const searchInputRef = useRef<HTMLInputElement>(null);

  const selectedReseller = useMemo(
    () => resellers.find((r) => r.ID_Reseller === selectedResellerId) || null,
    [resellers, selectedResellerId]
  );

  const getActivePrice = (item: { Harga_Umum: number; Harga_Reseller: number }) => {
    if (customerType === 'RESELLER') {
      return item.Harga_Reseller > 0 ? item.Harga_Reseller : item.Harga_Umum;
    }
    return item.Harga_Umum;
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.Nama_Produk.toLowerCase().includes(q) ||
        p.Barcode.toLowerCase().includes(q)
    );
  }, [products, search]);

  const cartQtyMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const item of cart) m.set(item.Barcode, item.qty);
    return m;
  }, [cart]);

  const totals = useMemo(() => {
    let totalQty = 0;
    let omzet = 0;
    let modal = 0;
    for (const item of cart) {
      const price = getActivePrice(item);
      totalQty += item.qty;
      omzet += price * item.qty;
      modal += item.Harga_Modal * item.qty;
    }
    return {
      totalQty,
      omzet,
      modal,
      laba: omzet - modal,
    };
  }, [cart, customerType]);

  const paidAmount = useMemo(() => {
    if (paymentMethod !== 'Tunai') return totals.omzet;
    if (!paidInput.trim()) return totals.omzet;
    const n = Number(paidInput.replace(/[^0-9]/g, ''));
    return Number.isFinite(n) ? n : 0;
  }, [paymentMethod, paidInput, totals.omzet]);

  const kembalian = Math.max(0, paidAmount - totals.omzet);
  const kurangBayar = paymentMethod === 'Tunai' && paidInput.trim() !== '' && paidAmount < totals.omzet;

  const addProductToCart = (product: Product) => {
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.Barcode === product.Barcode);
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = {
          ...updated[idx],
          Nama_Produk: product.Nama_Produk,
          Harga_Modal: product.Harga_Modal,
          Harga_Umum: product.Harga_Umum,
          Harga_Reseller: product.Harga_Reseller,
          stokTersedia: product.Stok,
          qty: updated[idx].qty + 1,
        };
        return updated;
      }
      return [
        ...prev,
        {
          Barcode: product.Barcode,
          Nama_Produk: product.Nama_Produk,
          Harga_Modal: product.Harga_Modal,
          Harga_Umum: product.Harga_Umum,
          Harga_Reseller: product.Harga_Reseller,
          qty: 1,
          stokTersedia: product.Stok,
        },
      ];
    });
  };

  const updateCartQty = (barcode: string, nextQty: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.Barcode !== barcode));
      return;
    }
    setCart((prev) =>
      prev.map((c) => (c.Barcode === barcode ? { ...c, qty: nextQty } : c))
    );
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = search.trim();
    if (!q) return;
    const exact = products.find((p) => p.Barcode.toLowerCase() === q.toLowerCase());
    if (exact) {
      addProductToCart(exact);
      playScanBeep(true);
      onNotify('success', `Ditambahkan: ${exact.Nama_Produk}`);
      setSearch('');
      return;
    }
    if (filteredProducts.length === 1) {
      addProductToCart(filteredProducts[0]);
      playScanBeep(true);
      onNotify('success', `Ditambahkan: ${filteredProducts[0].Nama_Produk}`);
      setSearch('');
      return;
    }
    if (filteredProducts.length === 0) {
      playScanBeep(false);
      onNotify('warning', `Barcode "${q}" belum terdaftar.`);
    }
  };

  const handleSubmitCheckout = async () => {
    if (cart.length === 0) {
      onNotify('warning', 'Keranjang masih kosong.');
      return;
    }
    if (customerType === 'RESELLER' && !selectedReseller) {
      onNotify('warning', 'Pilih reseller terdaftar terlebih dahulu.');
      return;
    }
    if (kurangBayar) {
      onNotify('warning', 'Nominal uang diterima kurang dari total belanja.');
      return;
    }
    const ok = await onCheckout({
      cart,
      customerType,
      reseller: customerType === 'RESELLER' ? selectedReseller : null,
      paymentMethod,
      paidAmount,
      note: note.trim(),
    });
    if (ok) {
      setPaidInput('');
      setNote('');
      setMobilePane('katalog');
    }
  };

  return (
    <div className="space-y-4">
      {/* Mobile Pane Toggle */}
      <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('katalog')}
          className={`flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
            mobilePane === 'katalog'
              ? 'bg-slate-900 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <Package className="h-4 w-4" />
          <span>Katalog ({products.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('keranjang')}
          className={`flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
            mobilePane === 'keranjang'
              ? 'bg-emerald-600 text-white'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <ShoppingCart className="h-4 w-4" />
          <span className="tabular-nums">
            Keranjang ({totals.totalQty})
          </span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left: Search, Scan & Catalog */}
        <section
          className={`space-y-4 lg:col-span-7 xl:col-span-8 ${
            mobilePane === 'keranjang' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <form onSubmit={handleSearchSubmit} className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama produk atau ketik barcode + Enter…"
                  className="min-h-[46px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
              </div>
              <button
                type="button"
                onClick={onOpenScanner}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Camera className="h-4 w-4" />
                <span>Scan Barcode</span>
              </button>
            </form>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>
                Mode harga aktif:{' '}
                <strong className={customerType === 'RESELLER' ? 'text-emerald-700' : 'text-slate-800'}>
                  {customerType === 'RESELLER' ? 'Reseller' : 'Umum'}
                </strong>
                {' · '}
                {filteredProducts.length} produk tampil
              </span>
              {search.trim() && filteredProducts.length === 0 && (
                <button
                  type="button"
                  onClick={() => onQuickAddProduct(search.trim())}
                  className="font-medium text-emerald-700 underline-offset-2 hover:underline"
                >
                  + Tambah produk &ldquo;{search.trim()}&rdquo;
                </button>
              )}
            </div>
          </div>

          {products.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <Package className="mx-auto h-9 w-9 text-slate-400" />
              <h3 className="mt-3 text-base font-semibold text-slate-900">Belum ada produk tersimpan</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">
                Tekan tombol <strong>Sync</strong> di kanan atas untuk menarik data dari Google Sheets, atau tambah produk baru sekarang.
              </p>
              <button
                type="button"
                onClick={() => onQuickAddProduct()}
                className="mt-5 inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Produk Pertama</span>
              </button>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center">
              <p className="text-sm text-slate-600">
                Produk dengan kata kunci <strong>&ldquo;{search}&rdquo;</strong> tidak ditemukan.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Reset Pencarian
                </button>
                <button
                  type="button"
                  onClick={() => onQuickAddProduct(search.trim())}
                  className="min-h-[40px] rounded-lg bg-emerald-600 px-4 text-sm font-medium text-white hover:bg-emerald-700"
                >
                  Tambah Produk Baru
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredProducts.map((product) => {
                const inCartQty = cartQtyMap.get(product.Barcode) || 0;
                const price = getActivePrice(product);
                const stockOut = product.Stok <= 0;
                const stockLow = product.Stok > 0 && product.Stok <= 5;

                return (
                  <button
                    key={product.Barcode}
                    type="button"
                    onClick={() => addProductToCart(product)}
                    className={`group flex min-h-[112px] flex-col justify-between rounded-xl border bg-white p-4 text-left transition-colors active:scale-[0.99] ${
                      inCartQty > 0
                        ? 'border-emerald-600 ring-1 ring-emerald-600/20'
                        : 'border-slate-200 hover:border-slate-400'
                    }`}
                  >
                    <div className="w-full">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-slate-900">
                          {product.Nama_Produk}
                        </h3>
                        {inCartQty > 0 && (
                          <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700 shrink-0">
                            ×{inCartQty}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                        <span className="truncate font-mono">{product.Barcode}</span>
                      </div>
                    </div>

                    <div className="mt-4 flex w-full items-end justify-between gap-2 border-t border-slate-100 pt-2.5">
                      <div className="font-mono text-base font-semibold tabular-nums text-slate-900">
                        {formatRupiah(price)}
                      </div>
                      <span
                        className={`text-xs font-medium tabular-nums whitespace-nowrap ${
                          stockOut
                            ? 'text-red-600'
                            : stockLow
                              ? 'text-amber-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {stockOut ? 'Stok habis' : `Stok ${formatNumber(product.Stok)}`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Mobile mini floating bar when cart has items */}
          {cart.length > 0 && mobilePane === 'katalog' && (
            <div className="sticky bottom-18 z-20 lg:hidden">
              <button
                type="button"
                onClick={() => setMobilePane('keranjang')}
                className="flex min-h-[52px] w-full items-center justify-between rounded-xl bg-emerald-600 px-4 text-white shadow-lg transition-colors hover:bg-emerald-700"
              >
                <span className="text-sm font-semibold tabular-nums">
                  {totals.totalQty} item di keranjang
                </span>
                <span className="font-mono text-sm font-bold tabular-nums">
                  {formatRupiah(totals.omzet)} →
                </span>
              </button>
            </div>
          )}
        </section>

        {/* Right: Cart & Checkout Panel */}
        <aside
          className={`lg:sticky lg:top-20 lg:col-span-5 xl:col-span-4 ${
            mobilePane === 'katalog' ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {/* Customer Type Switch */}
            <div className="border-b border-slate-200 p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-slate-900">Keranjang</h2>
                <span className="text-xs text-slate-500">
                  {deviceId} · {totals.totalQty} qty
                </span>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setCustomerType('UMUM')}
                  className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                    customerType === 'UMUM'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Users className="h-4 w-4" />
                  <span>Umum</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCustomerType('RESELLER')}
                  className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                    customerType === 'RESELLER'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <UserCheck className="h-4 w-4" />
                  <span>Reseller</span>
                </button>
              </div>

              {customerType === 'RESELLER' && (
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <label htmlFor="select-reseller" className="text-xs font-medium text-slate-700">
                      Pilih Reseller Terdaftar
                    </label>
                    <button
                      type="button"
                      onClick={onGoToResellers}
                      className="text-xs font-medium text-emerald-700 hover:underline"
                    >
                      Kelola
                    </button>
                  </div>
                  <select
                    id="select-reseller"
                    value={selectedResellerId}
                    onChange={(e) => setSelectedResellerId(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    <option value="">-- Pilih reseller --</option>
                    {resellers.map((r) => (
                      <option key={r.ID_Reseller} value={r.ID_Reseller}>
                        {r.Nama_Reseller} ({r.ID_Reseller})
                      </option>
                    ))}
                  </select>
                  {resellers.length === 0 && (
                    <p className="text-xs text-amber-700">
                      Belum ada reseller terdaftar. Tambahkan di menu Reseller terlebih dahulu.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Cart Items */}
            <div className="max-h-[340px] divide-y divide-slate-100 overflow-y-auto px-4 lg:max-h-[300px]">
              {cart.length === 0 ? (
                <div className="py-10 text-center">
                  <ShoppingCart className="mx-auto h-7 w-7 text-slate-300" />
                  <p className="mt-2 text-sm text-slate-500">Pilih produk atau scan barcode</p>
                </div>
              ) : (
                cart.map((item) => {
                  const unitPrice = getActivePrice(item);
                  const subtotal = unitPrice * item.qty;
                  const exceedsStock = item.qty > item.stokTersedia;

                  return (
                    <div key={item.Barcode} className="py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium text-slate-900">
                            {item.Nama_Produk}
                          </div>
                          <div className="mt-0.5 font-mono text-xs tabular-nums text-slate-500">
                            {formatRupiah(unitPrice)} / pcs
                            {exceedsStock && (
                              <span className="ml-1.5 font-sans text-amber-700">
                                · melebihi stok ({item.stokTersedia})
                              </span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.Barcode, 0)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600"
                          aria-label={`Hapus ${item.Nama_Produk}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.Barcode, item.qty - 1)}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            aria-label="Kurangi jumlah"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <input
                            type="number"
                            min={1}
                            value={item.qty}
                            onChange={(e) => {
                              const n = parseInt(e.target.value, 10);
                              if (Number.isFinite(n) && n >= 1) updateCartQty(item.Barcode, n);
                            }}
                            className="h-9 w-14 rounded-lg border border-slate-300 bg-white text-center font-mono text-sm font-medium tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                            aria-label={`Jumlah ${item.Nama_Produk}`}
                          />
                          <button
                            type="button"
                            onClick={() => updateCartQty(item.Barcode, item.qty + 1)}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                            aria-label="Tambah jumlah"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="font-mono text-sm font-semibold tabular-nums text-slate-900">
                          {formatRupiah(subtotal)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Totals & Payment */}
            <div className="space-y-4 border-t border-slate-200 bg-slate-50/70 p-4">
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Modal (HPP)</span>
                  <span className="font-mono tabular-nums">{formatRupiah(totals.modal)}</span>
                </div>
                <div className="flex justify-between text-xs text-slate-500">
                  <span>Estimasi Laba</span>
                  <span className="font-mono tabular-nums text-emerald-700">
                    {formatRupiah(totals.laba)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between border-t border-slate-200 pt-2">
                  <span className="text-sm font-semibold text-slate-900">Total Bayar</span>
                  <span className="font-mono text-2xl font-bold tabular-nums text-slate-900">
                    {formatRupiah(totals.omzet)}
                  </span>
                </div>
              </div>

              <div>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 p-1">
                  {(['Tunai', 'QRIS', 'Transfer'] as PaymentMethod[]).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setPaymentMethod(method)}
                      className={`min-h-[38px] rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                        paymentMethod === method
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>

                {paymentMethod === 'Tunai' && totals.omzet > 0 && (
                  <div className="mt-3 space-y-2">
                    <label htmlFor="paid-input" className="block text-xs font-medium text-slate-600">
                      Uang Diterima (kosongkan jika uang pas)
                    </label>
                    <input
                      id="paid-input"
                      type="text"
                      inputMode="numeric"
                      value={paidInput}
                      onChange={(e) => setPaidInput(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder={String(totals.omzet)}
                      className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm tabular-nums text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                    <div className="grid grid-cols-5 gap-1">
                      <button
                        type="button"
                        onClick={() => setPaidInput('')}
                        className="min-h-[34px] rounded-md border border-slate-300 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Pas
                      </button>
                      {QUICK_AMOUNTS.map((amt) => (
                        <button
                          key={amt}
                          type="button"
                          onClick={() => setPaidInput(String(amt))}
                          className="min-h-[34px] rounded-md border border-slate-300 bg-white font-mono text-[11px] font-medium tabular-nums text-slate-700 hover:bg-slate-50"
                        >
                          {amt / 1000}rb
                        </button>
                      ))}
                    </div>
                    <div className="flex justify-between text-xs pt-0.5">
                      <span className={kurangBayar ? 'font-medium text-red-600' : 'text-slate-600'}>
                        {kurangBayar ? 'Kurang Bayar' : 'Kembalian'}
                      </span>
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          kurangBayar ? 'text-red-600' : 'text-slate-900'
                        }`}
                      >
                        {kurangBayar
                          ? formatRupiah(totals.omzet - paidAmount)
                          : formatRupiah(kembalian)}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Catatan transaksi (opsional)"
                className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
              />

              <div className="flex gap-2">
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setCart([])}
                    className="min-h-[48px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                  >
                    Batal
                  </button>
                )}
                <button
                  type="button"
                  disabled={cart.length === 0 || isSubmitting || kurangBayar}
                  onClick={() => void handleSubmitCheckout()}
                  className="flex min-h-[48px] flex-1 items-center justify-center rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
                >
                  {isSubmitting
                    ? 'Menyimpan…'
                    : isOnline
                      ? 'Simpan Transaksi'
                      : 'Simpan ke Antrean Offline'}
                </button>
              </div>
              {!isOnline && (
                <p className="text-center text-xs text-amber-700">
                  Mode offline aktif · stok lokal dipotong sementara & masuk antrean PENDING.
                </p>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
