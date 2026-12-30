import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Copy,
  Minus,
  Plus,
  Scale,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {
  formatQtyWithUnit,
  formatRupiah,
  roundQty,
  roundRupiah,
} from '../../core/calculations';
import {
  CartDraft,
  PaymentMethod,
  PriceTier,
  Product,
  Reseller,
  Transaction,
  TransactionItem,
} from '../../core/types';
import { BarcodeScannerModal } from '../BarcodeScannerModal';

interface Props {
  products: Product[];
  resellers: Reseller[];
  cart: CartDraft;
  storeName: string;
  onUpdateCart: (next: Omit<CartDraft, 'id' | 'updatedAt'>) => void;
  onCheckout: () => Promise<{ transaction: Transaction; items: TransactionItem[] }>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
  onGoToProducts: () => void;
}

export const KasirTab: React.FC<Props> = ({
  products,
  resellers,
  cart,
  storeName,
  onUpdateCart,
  onCheckout,
  onToast,
  onGoToProducts,
}) => {
  const [search, setSearch] = useState('');
  const [showScanner, setShowScanner] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [weightProduct, setWeightProduct] = useState<Product | null>(null);
  const [weightInput, setWeightInput] = useState('1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitLockRef = useRef(false);
  const [receipt, setReceipt] = useState<{
    transaction: Transaction;
    items: TransactionItem[];
  } | null>(null);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.productId, p])),
    [products]
  );

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.productId.toLowerCase().includes(q)
    );
  }, [products, search]);

  const cartLines = useMemo(() => {
    return cart.items
      .map((ci) => {
        const product = productMap.get(ci.productId);
        if (!product) return null;
        const unitPrice =
          cart.priceTier === 'RESELLER' ? product.hargaReseller : product.hargaJualAkhir;
        const discountPerUnit =
          cart.priceTier === 'RESELLER' ? product.resellerDiscountNominal : 0;
        const subtotal = roundRupiah(unitPrice * ci.qty);
        return {
          ...ci,
          product,
          unitPrice,
          discountPerUnit,
          subtotal,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [cart.items, cart.priceTier, productMap]);

  const totals = useMemo(() => {
    let totalAmount = 0;
    let totalDiscount = 0;
    let totalItemsCount = 0;
    for (const line of cartLines) {
      totalAmount += line.subtotal;
      totalDiscount += roundRupiah(line.discountPerUnit * line.qty);
      totalItemsCount += 1;
    }
    const cashPaid = Number(cart.cashPaidInput.replace(/[^\d]/g, '')) || 0;
    const change =
      cart.paymentMethod === 'Tunai' ? Math.max(0, roundRupiah(cashPaid - totalAmount)) : 0;
    return {
      totalAmount: roundRupiah(totalAmount),
      totalDiscount: roundRupiah(totalDiscount),
      totalItemsCount,
      cashPaid,
      change,
    };
  }, [cartLines, cart.cashPaidInput, cart.paymentMethod]);

  const updateCartItems = (items: CartDraft['items']) => {
    onUpdateCart({
      priceTier: cart.priceTier,
      resellerId: cart.resellerId,
      paymentMethod: cart.paymentMethod,
      cashPaidInput: cart.cashPaidInput,
      items,
    });
  };

  const addProductToCart = (product: Product, qtyToAdd?: number) => {
    if (product.stokAkhir <= 0) {
      onToast('warning', `Stok "${product.name}" sedang habis.`);
      return;
    }

    if (product.unitType === 'WEIGHT' && qtyToAdd === undefined) {
      const existing = cart.items.find((i) => i.productId === product.productId);
      setWeightInput(existing ? String(existing.qty) : '0.5');
      setWeightProduct(product);
      return;
    }

    const delta = qtyToAdd ?? 1;
    const existing = cart.items.find((i) => i.productId === product.productId);
    const nextQty = roundQty((existing?.qty ?? 0) + delta);

    if (nextQty > product.stokAkhir + 1e-6) {
      onToast(
        'warning',
        `Stok "${product.name}" tersisa ${formatQtyWithUnit(product.stokAkhir, product.unitType)}.`
      );
      return;
    }

    if (existing) {
      updateCartItems(
        cart.items.map((i) =>
          i.productId === product.productId ? { ...i, qty: nextQty } : i
        )
      );
    } else {
      updateCartItems([...cart.items, { productId: product.productId, qty: nextQty }]);
    }
  };

  const setExactQty = (product: Product, nextQtyRaw: number) => {
    const nextQty =
      product.unitType === 'WEIGHT'
        ? roundQty(nextQtyRaw)
        : Math.round(nextQtyRaw);
    if (nextQty <= 0) {
      updateCartItems(cart.items.filter((i) => i.productId !== product.productId));
      return;
    }
    if (nextQty > product.stokAkhir + 1e-6) {
      onToast(
        'warning',
        `Maksimal stok "${product.name}": ${formatQtyWithUnit(product.stokAkhir, product.unitType)}.`
      );
      return;
    }
    const existing = cart.items.find((i) => i.productId === product.productId);
    if (existing) {
      updateCartItems(
        cart.items.map((i) =>
          i.productId === product.productId ? { ...i, qty: nextQty } : i
        )
      );
    } else {
      updateCartItems([...cart.items, { productId: product.productId, qty: nextQty }]);
    }
  };

  const handleBarcodeDetected = (code: string) => {
    setShowScanner(false);
    const found = products.find(
      (p) => p.barcode.toLowerCase() === code.trim().toLowerCase()
    );
    if (found) {
      addProductToCart(found);
      onToast('success', `"${found.name}" ditambahkan ke keranjang.`);
    } else {
      setSearch(code);
      onToast('warning', `Barcode "${code}" belum terdaftar di produk.`);
    }
  };

  const handlePriceTierChange = (tier: PriceTier) => {
    onUpdateCart({
      priceTier: tier,
      resellerId: tier === 'RESELLER' ? cart.resellerId : '',
      paymentMethod: cart.paymentMethod,
      cashPaidInput: cart.cashPaidInput,
      items: cart.items,
    });
    if (cart.items.length > 0) {
      onToast(
        'info',
        tier === 'RESELLER'
          ? 'Harga keranjang dihitung ulang ke Harga Reseller.'
          : 'Harga keranjang dihitung ulang ke Harga Umum.'
      );
    }
  };

  const handlePaymentMethodChange = (method: PaymentMethod) => {
    onUpdateCart({
      priceTier: cart.priceTier,
      resellerId: cart.resellerId,
      paymentMethod: method,
      cashPaidInput: method === 'Tunai' ? cart.cashPaidInput : '',
      items: cart.items,
    });
  };

  const handleConfirmWeight = (e: React.FormEvent) => {
    e.preventDefault();
    if (!weightProduct) return;
    const normalized = Number(weightInput.replace(',', '.'));
    if (!Number.isFinite(normalized) || normalized <= 0) {
      onToast('error', 'Masukkan berat desimal yang valid (lebih dari 0 kg).');
      return;
    }
    setExactQty(weightProduct, normalized);
    setWeightProduct(null);
  };

  const handleDoCheckout = async () => {
    if (submitLockRef.current || isSubmitting) return;
    if (cartLines.length === 0) {
      onToast('warning', 'Keranjang masih kosong.');
      return;
    }
    if (cart.priceTier === 'RESELLER' && resellers.length > 0 && !cart.resellerId) {
      onToast('warning', 'Pilih reseller terdaftar terlebih dahulu.');
      return;
    }
    if (cart.paymentMethod === 'Tunai' && totals.cashPaid < totals.totalAmount) {
      onToast('error', 'Nominal uang tunai kurang dari total belanja.');
      return;
    }

    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const result = await onCheckout();
      setMobileCartOpen(false);
      setReceipt(result);
      onToast('success', `Transaksi ${result.transaction.txId} berhasil disimpan.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Checkout gagal.');
    } finally {
      setIsSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const handleCopyReceipt = async () => {
    if (!receipt) return;
    const { transaction: tx, items } = receipt;
    const lines = [
      `*${storeName}*`,
      `No: ${tx.txId}`,
      `Tgl: ${tx.dateJakarta}`,
      `Tipe: ${tx.priceTier === 'RESELLER' ? `Reseller (${tx.resellerName})` : 'Umum'}`,
      `----------------`,
      ...items.map(
        (i) =>
          `${i.productNameSnapshot}\n  ${formatQtyWithUnit(i.qty, i.unitTypeSnapshot)} x ${formatRupiah(
            i.hargaDipakaiSnapshot
          )} = ${formatRupiah(i.subtotal)}`
      ),
      `----------------`,
      `Total: ${formatRupiah(tx.totalAmount)}`,
      `Bayar (${tx.paymentMethod}): ${formatRupiah(tx.cashPaid)}`,
      ...(tx.paymentMethod === 'Tunai' ? [`Kembali: ${formatRupiah(tx.changeAmount)}`] : []),
      `Terima kasih telah berbelanja.`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      onToast('success', 'Struk disalin. Siap ditempel ke WhatsApp.');
    } catch {
      onToast('warning', 'Tidak dapat menyalin struk otomatis.');
    }
  };

  const renderCartContent = () => (
    <div className="flex flex-col h-full">
      {/* Tier Toggle */}
      <div className="space-y-2.5 pb-3 border-b border-[#E2E7EB]">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-200/70">
          {(['UMUM', 'RESELLER'] as PriceTier[]).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => handlePriceTierChange(tier)}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition ${
                cart.priceTier === tier
                  ? 'bg-white text-[#0F6B4D] shadow-xs'
                  : 'text-[#52605B] hover:text-[#14201C]'
              }`}
            >
              {tier === 'UMUM' ? 'Harga Umum' : 'Harga Reseller'}
            </button>
          ))}
        </div>

        {cart.priceTier === 'RESELLER' && (
          <select
            value={cart.resellerId}
            onChange={(e) =>
              onUpdateCart({
                ...cart,
                resellerId: e.target.value,
              })
            }
            className="w-full min-h-[42px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
          >
            <option value="">
              {resellers.length === 0 ? 'Belum ada reseller terdaftar' : '-- Pilih Reseller --'}
            </option>
            {resellers.map((r) => (
              <option key={r.resellerId} value={r.resellerId}>
                {r.name} ({r.resellerId})
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Cart Items */}
      <div className="flex-1 overflow-y-auto py-3 space-y-2.5 min-h-[140px]">
        {cartLines.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#52605B]">
            <ShoppingCart className="h-8 w-8 mx-auto mb-2 text-slate-300" />
            Keranjang masih kosong.
          </div>
        ) : (
          cartLines.map((line) => (
            <div
              key={line.productId}
              className="rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] p-3 flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#14201C] truncate">
                    {line.product.name}
                  </div>
                  <div className="text-xs text-[#52605B] font-mono tabular-nums">
                    {formatRupiah(line.unitPrice)} /{' '}
                    {line.product.unitType === 'WEIGHT' ? 'kg' : 'pcs'}
                    {line.discountPerUnit > 0 && (
                      <span className="text-[#0F6B4D]">
                        {' '}
                        (hemat {formatRupiah(line.discountPerUnit)})
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateCartItems(cart.items.filter((i) => i.productId !== line.productId))
                  }
                  className="text-slate-400 hover:text-red-700 p-1"
                  aria-label={`Hapus ${line.product.name}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                {line.product.unitType === 'WEIGHT' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setWeightInput(String(line.qty));
                      setWeightProduct(line.product);
                    }}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E2E7EB] bg-white px-3 text-xs font-mono font-semibold text-[#14201C] hover:border-[#0F6B4D]"
                  >
                    <Scale className="h-3.5 w-3.5 text-[#0F6B4D]" />
                    <span>{formatQtyWithUnit(line.qty, 'WEIGHT')}</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setExactQty(line.product, line.qty - 1)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E7EB] bg-white text-[#14201C] hover:bg-slate-50"
                      aria-label="Kurangi"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm font-mono font-semibold tabular-nums">
                      {line.qty}
                    </span>
                    <button
                      type="button"
                      onClick={() => setExactQty(line.product, line.qty + 1)}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E7EB] bg-white text-[#14201C] hover:bg-slate-50"
                      aria-label="Tambah"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}

                <span className="text-sm font-mono font-bold text-[#14201C] tabular-nums">
                  {formatRupiah(line.subtotal)}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Payment & Total */}
      <div className="pt-3 border-t border-[#E2E7EB] space-y-3">
        <div className="grid grid-cols-3 gap-1.5">
          {(['Tunai', 'QRIS', 'Transfer'] as PaymentMethod[]).map((method) => (
            <button
              key={method}
              type="button"
              onClick={() => handlePaymentMethodChange(method)}
              className={`min-h-[40px] rounded-lg border text-xs font-semibold transition ${
                cart.paymentMethod === method
                  ? 'border-[#0F6B4D] bg-[#0F6B4D] text-white'
                  : 'border-[#E2E7EB] bg-white text-[#52605B] hover:bg-slate-50'
              }`}
            >
              {method}
            </button>
          ))}
        </div>

        {cart.paymentMethod === 'Tunai' && cartLines.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <input
                type="number"
                min="0"
                inputMode="numeric"
                value={cart.cashPaidInput}
                onChange={(e) =>
                  onUpdateCart({
                    priceTier: cart.priceTier,
                    resellerId: cart.resellerId,
                    paymentMethod: cart.paymentMethod,
                    cashPaidInput: e.target.value,
                    items: cart.items,
                  })
                }
                placeholder="Uang diterima (Rp)"
                className="flex-1 min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm font-mono tabular-nums text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() =>
                  onUpdateCart({
                    priceTier: cart.priceTier,
                    resellerId: cart.resellerId,
                    paymentMethod: cart.paymentMethod,
                    cashPaidInput: String(totals.totalAmount),
                    items: cart.items,
                  })
                }
                className="min-h-[44px] rounded-xl border border-[#E2E7EB] bg-white px-3 text-xs font-semibold text-[#0F6B4D] hover:bg-[#E8F3EE] whitespace-nowrap"
              >
                Uang Pas
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[20000, 50000, 100000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() =>
                    onUpdateCart({
                      priceTier: cart.priceTier,
                      resellerId: cart.resellerId,
                      paymentMethod: cart.paymentMethod,
                      cashPaidInput: String(preset),
                      items: cart.items,
                    })
                  }
                  className="rounded-lg border border-[#E2E7EB] bg-white px-2.5 py-1 text-[11px] font-mono text-[#52605B] hover:border-[#0F6B4D] hover:text-[#14201C]"
                >
                  {formatRupiah(preset)}
                </button>
              ))}
            </div>
            {totals.cashPaid > 0 && (
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-[#52605B]">Kembalian</span>
                <span
                  className={`font-mono font-bold text-sm ${
                    totals.cashPaid < totals.totalAmount ? 'text-red-700' : 'text-[#0F6B4D]'
                  }`}
                >
                  {totals.cashPaid < totals.totalAmount
                    ? `Kurang ${formatRupiah(totals.totalAmount - totals.cashPaid)}`
                    : formatRupiah(totals.change)}
                </span>
              </div>
            )}
          </div>
        )}

        <div className="space-y-1">
          {totals.totalDiscount > 0 && (
            <div className="flex items-center justify-between text-xs text-[#0F6B4D] tabular-nums">
              <span>Potongan Reseller</span>
              <span className="font-mono">-{formatRupiah(totals.totalDiscount)}</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-[#14201C]">Total Bayar</span>
            <span className="font-display text-xl font-bold font-mono text-[#14201C] tabular-nums">
              {formatRupiah(totals.totalAmount)}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={isSubmitting || cartLines.length === 0}
          onClick={handleDoCheckout}
          className="w-full min-h-[50px] rounded-xl bg-[#0F6B4D] px-5 text-sm font-bold text-white hover:bg-[#0B543C] active:scale-[0.985] transition disabled:opacity-50"
        >
          {isSubmitting ? 'Menyimpan Transaksi...' : `Bayar · ${formatRupiah(totals.totalAmount)}`}
        </button>
      </div>
    </div>
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start pb-20 lg:pb-6">
      {/* Left: Catalog */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52605B]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari produk atau scan barcode..."
              className="w-full min-h-[46px] rounded-xl border border-[#E2E7EB] bg-white pl-10 pr-4 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setShowScanner(true)}
            className="min-h-[46px] rounded-xl bg-[#0F6B4D] px-4 text-sm font-semibold text-white hover:bg-[#0B543C] inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <Camera className="h-4 w-4" />
            <span className="hidden sm:inline">Scan</span>
          </button>
        </div>

        {/* Active price tier hint on mobile */}
        <div className="flex items-center justify-between text-xs text-[#52605B] lg:hidden">
          <span>
            Mode harga:{' '}
            <strong className="text-[#0F6B4D]">
              {cart.priceTier === 'RESELLER' ? 'Reseller' : 'Umum'}
            </strong>
          </span>
          <button
            type="button"
            onClick={() =>
              handlePriceTierChange(cart.priceTier === 'UMUM' ? 'RESELLER' : 'UMUM')
            }
            className="font-semibold text-[#0F6B4D] underline"
          >
            Ganti ke {cart.priceTier === 'UMUM' ? 'Reseller' : 'Umum'}
          </button>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-[#E2E7EB] bg-white p-10 text-center">
            <p className="text-sm font-semibold text-[#14201C]">
              {products.length === 0
                ? 'Katalog produk masih kosong.'
                : 'Produk tidak ditemukan.'}
            </p>
            <p className="mt-1 text-xs text-[#52605B]">
              {products.length === 0
                ? 'Tambahkan produk terlebih dahulu di tab Produk.'
                : 'Periksa kata kunci atau barcode.'}
            </p>
            {products.length === 0 && (
              <button
                type="button"
                onClick={onGoToProducts}
                className="mt-4 min-h-[44px] rounded-xl bg-[#0F6B4D] px-5 text-sm font-semibold text-white hover:bg-[#0B543C]"
              >
                Buka Tab Produk
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {filteredProducts.map((p) => {
              const price =
                cart.priceTier === 'RESELLER' ? p.hargaReseller : p.hargaJualAkhir;
              const inCart = cart.items.find((i) => i.productId === p.productId);
              const outOfStock = p.stokAkhir <= 0;
              return (
                <button
                  key={p.productId}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => addProductToCart(p)}
                  className={`text-left rounded-2xl border p-3.5 transition flex flex-col justify-between min-h-[112px] active:scale-[0.98] disabled:opacity-50 ${
                    inCart
                      ? 'border-[#0F6B4D] bg-[#E8F3EE]/50'
                      : 'border-[#E2E7EB] bg-white hover:border-[#0F6B4D]/60'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-sm font-semibold text-[#14201C] line-clamp-2 leading-snug">
                        {p.name}
                      </span>
                      {inCart && (
                        <span className="shrink-0 text-xs font-mono font-bold text-[#0F6B4D]">
                          ×{inCart.qty}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 text-[11px] text-[#52605B] tabular-nums">
                      {outOfStock
                        ? 'Stok habis'
                        : `Stok ${formatQtyWithUnit(p.stokAkhir, p.unitType)}`}
                    </div>
                  </div>
                  <div className="mt-2.5 flex items-baseline justify-between gap-1 tabular-nums">
                    <span className="text-sm font-mono font-bold text-[#0F6B4D]">
                      {formatRupiah(price)}
                    </span>
                    <span className="text-[11px] text-[#52605B]">
                      /{p.unitType === 'WEIGHT' ? 'kg' : 'pcs'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Desktop Sticky Cart */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-4 flex-col rounded-2xl border border-[#E2E7EB] bg-white p-5 sticky top-20 max-h-[calc(100vh-6.5rem)]">
        <h2 className="font-display text-base font-bold text-[#14201C] mb-3 flex items-center justify-between">
          <span>Keranjang Belanja</span>
          <span className="text-xs font-normal text-[#52605B]">
            {totals.totalItemsCount} item
          </span>
        </h2>
        {renderCartContent()}
      </aside>

      {/* Mobile floating cart trigger (above bottom nav) */}
      {cartLines.length > 0 && (
        <div className="lg:hidden fixed bottom-[72px] left-3 right-3 z-30">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="w-full min-h-[52px] rounded-2xl bg-[#0F6B4D] px-4 text-white shadow-lg flex items-center justify-between active:scale-[0.985] transition"
          >
            <div className="flex items-center gap-2.5">
              <ShoppingCart className="h-5 w-5" />
              <span className="text-sm font-semibold">
                {totals.totalItemsCount} Item · Lihat Keranjang
              </span>
            </div>
            <span className="font-mono font-bold text-sm tabular-nums">
              {formatRupiah(totals.totalAmount)}
            </span>
          </button>
        </div>
      )}

      {/* Mobile Cart Bottom Sheet */}
      {mobileCartOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/50 backdrop-blur-[2px]">
          <div className="bg-white rounded-t-3xl p-5 max-h-[88vh] flex flex-col shadow-2xl pb-safe">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300" />
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-base font-bold text-[#14201C]">
                Keranjang Belanja ({totals.totalItemsCount})
              </h3>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-[#52605B] hover:bg-slate-100"
                aria-label="Tutup keranjang"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderCartContent()}
          </div>
        </div>
      )}

      {/* Weight Input Modal (Kg decimals) */}
      {weightProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <form
            onSubmit={handleConfirmWeight}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base font-bold text-[#14201C]">
                  Input Berat (Kg)
                </h3>
                <p className="text-xs text-[#52605B] mt-0.5">
                  {weightProduct.name} · Stok {formatQtyWithUnit(weightProduct.stokAkhir, 'WEIGHT')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWeightProduct(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#52605B] hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {['0.25', '0.5', '1', '1.5', '2'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setWeightInput(preset)}
                  className={`min-h-[38px] rounded-lg border px-3 text-xs font-mono font-semibold ${
                    weightInput === preset
                      ? 'border-[#0F6B4D] bg-[#E8F3EE] text-[#0F6B4D]'
                      : 'border-[#E2E7EB] bg-white text-[#52605B]'
                  }`}
                >
                  {preset} kg
                </button>
              ))}
            </div>

            <div className="relative">
              <input
                type="number"
                step="0.01"
                min="0.01"
                autoFocus
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                className="w-full min-h-[48px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-4 pr-12 text-base font-mono font-bold text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
              />
              <span className="absolute right-4 top-1/2 -translate-y-1/2 text-sm text-[#52605B]">
                kg
              </span>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setWeightProduct(null)}
                className="min-h-[44px] rounded-xl border border-[#E2E7EB] px-4 text-sm font-semibold text-[#14201C]"
              >
                Batal
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#0F6B4D] px-5 text-sm font-semibold text-white hover:bg-[#0B543C]"
              >
                Masukkan
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receipt Modal */}
      {receipt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="text-center">
              <CheckCircle2 className="h-10 w-10 text-[#0F6B4D] mx-auto" />
              <h3 className="mt-2 font-display text-lg font-bold text-[#14201C]">
                Transaksi Tersimpan
              </h3>
              <p className="text-xs font-mono text-[#52605B] mt-0.5">
                {receipt.transaction.txId}
              </p>
            </div>

            <div className="rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] p-3.5 text-xs space-y-1.5 tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#52605B]">Waktu</span>
                <span className="font-mono text-[#14201C]">
                  {receipt.transaction.dateJakarta.slice(0, 16)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#52605B]">Pembeli</span>
                <span className="font-semibold text-[#14201C]">
                  {receipt.transaction.priceTier === 'RESELLER'
                    ? `Reseller · ${receipt.transaction.resellerName}`
                    : 'Umum'}
                </span>
              </div>
              <div className="h-px bg-[#E2E7EB] my-1.5" />
              {receipt.items.map((item) => (
                <div key={item.itemId} className="flex justify-between gap-2">
                  <span className="truncate text-[#14201C]">
                    {item.productNameSnapshot} ({formatQtyWithUnit(item.qty, item.unitTypeSnapshot)})
                  </span>
                  <span className="font-mono shrink-0">{formatRupiah(item.subtotal)}</span>
                </div>
              ))}
              <div className="h-px bg-[#E2E7EB] my-1.5" />
              <div className="flex justify-between text-sm font-bold text-[#14201C]">
                <span>Total ({receipt.transaction.paymentMethod})</span>
                <span className="font-mono">{formatRupiah(receipt.transaction.totalAmount)}</span>
              </div>
              {receipt.transaction.paymentMethod === 'Tunai' && (
                <>
                  <div className="flex justify-between text-[#52605B]">
                    <span>Tunai Diterima</span>
                    <span className="font-mono">{formatRupiah(receipt.transaction.cashPaid)}</span>
                  </div>
                  <div className="flex justify-between font-semibold text-[#0F6B4D]">
                    <span>Kembalian</span>
                    <span className="font-mono">{formatRupiah(receipt.transaction.changeAmount)}</span>
                  </div>
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyReceipt}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2E7EB] bg-white px-3 text-xs font-semibold text-[#14201C] hover:bg-slate-50"
              >
                <Copy className="h-4 w-4 text-[#0F6B4D]" />
                <span>Salin Struk WA</span>
              </button>
              <button
                type="button"
                onClick={() => setReceipt(null)}
                className="min-h-[44px] rounded-xl bg-[#0F6B4D] px-4 text-xs font-semibold text-white hover:bg-[#0B543C]"
              >
                Transaksi Baru
              </button>
            </div>
          </div>
        </div>
      )}

      <BarcodeScannerModal
        open={showScanner}
        title="Scan Barcode ke Keranjang"
        onDetected={handleBarcodeDetected}
        onClose={() => setShowScanner(false)}
      />
    </div>
  );
};
