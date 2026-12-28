import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Package,
  RefreshCw,
  Settings,
  ShoppingCart,
  Users,
} from 'lucide-react';
import { BarcodeScannerModal } from './components/BarcodeScannerModal';
import { ReceiptModal } from './components/ReceiptModal';
import { ToastStack } from './components/ToastStack';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import {
  buildCheckoutRequest,
  buildUpsertProductRequest,
  buildUpsertResellerRequest,
  fetchAllFromGas,
  pingGas,
  postToGas,
} from './services/gasApi';
import {
  CartItem,
  ConnectionTestResult,
  CustomerType,
  OutboxEntry,
  PaymentMethod,
  PosSettings,
  Product,
  Reseller,
  SyncResult,
  TabId,
  ToastMessage,
  Transaction,
  TransactionItem,
  UpsertProductPayload,
} from './types/pos';
import { generateTxId, playScanBeep } from './utils/format';
import {
  loadLastSyncedAt,
  loadOutbox,
  loadProducts,
  loadResellers,
  loadSettings,
  loadTransactions,
  saveLastSyncedAt,
  saveOutbox,
  saveProducts,
  saveResellers,
  saveSettings,
  saveTransactions,
} from './utils/storage';
import { KasirView } from './views/KasirView';
import { LaporanView } from './views/LaporanView';
import { PengaturanView } from './views/PengaturanView';
import { ProdukView } from './views/ProdukView';
import { ResellerView } from './views/ResellerView';

const NAV_ITEMS: Array<{ id: TabId; label: string; shortLabel: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'kasir', label: 'Kasir', shortLabel: 'Kasir', icon: ShoppingCart },
  { id: 'produk', label: 'Produk', shortLabel: 'Produk', icon: Package },
  { id: 'reseller', label: 'Reseller', shortLabel: 'Reseller', icon: Users },
  { id: 'laporan', label: 'Laporan', shortLabel: 'Laporan', icon: BarChart3 },
  { id: 'pengaturan', label: 'Pengaturan', shortLabel: 'Atur', icon: Settings },
];

export default function App() {
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<TabId>('kasir');
  const [settings, setSettings] = useState<PosSettings>(() => loadSettings());
  const [products, setProducts] = useState<Product[]>(() => loadProducts());
  const [resellers, setResellers] = useState<Reseller[]>(() => loadResellers());
  const [transactions, setTransactions] = useState<Transaction[]>(() => loadTransactions());
  const [outbox, setOutbox] = useState<OutboxEntry[]>(() => loadOutbox());
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => loadLastSyncedAt());
  const [cart, setCart] = useState<CartItem[]>([]);

  const [isSyncing, setIsSyncing] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSubmittingTx, setIsSubmittingTx] = useState(false);
  const [lastTestResult, setLastTestResult] = useState<ConnectionTestResult | null>(null);
  const [lastSyncResult, setLastSyncResult] = useState<SyncResult | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Modals
  const [scannerMode, setScannerMode] = useState<'closed' | 'kasir' | 'produk'>('closed');
  const [receiptTx, setReceiptTx] = useState<Transaction | null>(null);

  // Cross-view intents
  const [produkIntent, setProdukIntent] = useState<{ open: boolean; barcode?: string }>({ open: false });
  const [scannedBarcodeForForm, setScannedBarcodeForForm] = useState<string | null>(null);

  const syncingRef = useRef(false);
  const hasAutoPulledRef = useRef(false);

  const pushToast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Persist to localStorage whenever state updates
  useEffect(() => saveSettings(settings), [settings]);
  useEffect(() => saveProducts(products), [products]);
  useEffect(() => saveResellers(resellers), [resellers]);
  useEffect(() => saveTransactions(transactions), [transactions]);
  useEffect(() => saveOutbox(outbox), [outbox]);

  const handleSaveSettings = (next: PosSettings) => {
    setSettings(next);
    pushToast('success', `Pengaturan disimpan (Device: ${next.deviceId})`);
  };

  const handleTestConnection = async (urlOverride?: string) => {
    const targetUrl = (urlOverride || settings.gasUrl).trim();
    setIsTesting(true);
    try {
      const res = await pingGas(targetUrl);
      setLastTestResult(res);
      pushToast(res.ok ? 'success' : 'error', res.ok ? `Koneksi OK (${res.latencyMs} ms)` : res.message);
    } finally {
      setIsTesting(false);
    }
  };

  const runFullSync = useCallback(
    async (silent = false) => {
      if (syncingRef.current) return;
      if (!navigator.onLine) {
        if (!silent) {
          pushToast('warning', 'Sedang offline. Transaksi tetap tersimpan di antrean lokal.');
        }
        return;
      }

      syncingRef.current = true;
      setIsSyncing(true);

      let sentCount = 0;
      let failedCount = 0;
      const syncedTxIds = new Set<string>();
      const remainingOutbox: OutboxEntry[] = [];

      // 1. Flush PENDING outbox entries sequentially
      const queueSnapshot = [...outbox];
      for (const entry of queueSnapshot) {
        try {
          await postToGas(settings.gasUrl, entry.payload);
          sentCount += 1;
          if (entry.txId) syncedTxIds.add(entry.txId);
        } catch (err) {
          failedCount += 1;
          remainingOutbox.push({
            ...entry,
            status: 'FAILED',
            attempts: entry.attempts + 1,
            lastError: err instanceof Error ? err.message : 'Gagal mengirim ke server.',
          });
        }
      }

      setOutbox(remainingOutbox);

      if (syncedTxIds.size > 0) {
        setTransactions((prev) =>
          prev.map((tx) => (syncedTxIds.has(tx.Tx_ID) ? { ...tx, syncStatus: 'SYNCED' } : tx))
        );
      }

      // 2. Pull latest snapshot from Google Apps Script
      let pulledProducts = 0;
      let pulledResellers = 0;
      let pulledTransactions = 0;
      let pullError: string | null = null;

      try {
        const pulled = await fetchAllFromGas(settings.gasUrl);

        if (pulled.hasProductsKey) {
          // Re-apply stock deduction for any checkout transactions still pending in outbox
          const pendingCheckouts = remainingOutbox.filter((e) => e.action === 'checkout');
          const pendingDeductions = new Map<string, number>();
          for (const entry of pendingCheckouts) {
            const items = Array.isArray(entry.payload.Items) ? entry.payload.Items : [];
            for (const raw of items) {
              if (raw && typeof raw === 'object') {
                const it = raw as { Barcode?: string; qty?: number };
                if (it.Barcode && Number.isFinite(Number(it.qty))) {
                  pendingDeductions.set(
                    it.Barcode,
                    (pendingDeductions.get(it.Barcode) || 0) + Number(it.qty)
                  );
                }
              }
            }
          }

          const mergedProducts = pulled.products.map((p) => {
            const deduct = pendingDeductions.get(p.Barcode) || 0;
            return deduct > 0 ? { ...p, Stok: p.Stok - deduct } : p;
          });
          setProducts(mergedProducts);
          pulledProducts = mergedProducts.length;
        }

        if (pulled.hasResellersKey) {
          setResellers(pulled.resellers);
          pulledResellers = pulled.resellers.length;
        }

        if (pulled.hasTransactionsKey) {
          const remoteById = new Map<string, Transaction>();
          for (const tx of pulled.transactions) remoteById.set(tx.Tx_ID, tx);

          setTransactions((prev) => {
            const pendingLocal = prev.filter(
              (tx) => tx.syncStatus !== 'SYNCED' && !syncedTxIds.has(tx.Tx_ID) && !remoteById.has(tx.Tx_ID)
            );
            const combined = [...pendingLocal, ...pulled.transactions];
            combined.sort((a, b) => new Date(b.Timestamp).getTime() - new Date(a.Timestamp).getTime());
            return combined;
          });
          pulledTransactions = pulled.transactions.length;
        }
      } catch (err) {
        pullError = err instanceof Error ? err.message : 'Gagal menarik data terbaru.';
      }

      const nowIso = new Date().toISOString();
      if (!pullError) {
        setLastSyncedAt(nowIso);
        saveLastSyncedAt(nowIso);
      }

      const parts: string[] = [];
      if (sentCount > 0) parts.push(`${sentCount} antrean terkirim`);
      if (failedCount > 0) parts.push(`${failedCount} gagal kirim`);
      if (!pullError) {
        parts.push(`ditarik ${pulledProducts} produk, ${pulledResellers} reseller, ${pulledTransactions} transaksi`);
      } else {
        parts.push(`gagal tarik data: ${pullError}`);
      }

      const ok = failedCount === 0 && !pullError;
      const message = parts.join(' · ') || 'Sinkronisasi selesai.';
      setLastSyncResult({
        ok,
        sentCount,
        failedCount,
        pulledProducts,
        pulledResellers,
        pulledTransactions,
        message,
        syncedAt: nowIso,
      });

      if (!silent || sentCount > 0 || failedCount > 0) {
        pushToast(ok ? 'success' : 'warning', message);
      }

      syncingRef.current = false;
      setIsSyncing(false);
    },
    [outbox, settings.gasUrl, pushToast]
  );

  // Silent initial pull when online and cache is empty
  useEffect(() => {
    if (hasAutoPulledRef.current) return;
    hasAutoPulledRef.current = true;
    if (isOnline && products.length === 0 && resellers.length === 0 && transactions.length === 0) {
      void runFullSync(true);
    }
  }, [isOnline, products.length, resellers.length, transactions.length, runFullSync]);

  // Auto-sync when connectivity returns
  useEffect(() => {
    if (isOnline && settings.autoSyncOnOnline && outbox.length > 0) {
      void runFullSync(true);
    }
  }, [isOnline, settings.autoSyncOnOnline, outbox.length, runFullSync]);

  const handleRetryOutboxItem = async (id: string) => {
    const entry = outbox.find((e) => e.id === id);
    if (!entry) return;
    if (!navigator.onLine) {
      pushToast('warning', 'Perangkat masih offline.');
      return;
    }
    setIsSyncing(true);
    try {
      await postToGas(settings.gasUrl, entry.payload);
      setOutbox((prev) => prev.filter((e) => e.id !== id));
      if (entry.txId) {
        setTransactions((prev) =>
          prev.map((tx) => (tx.Tx_ID === entry.txId ? { ...tx, syncStatus: 'SYNCED' } : tx))
        );
      }
      pushToast('success', `Berhasil kirim: ${entry.label}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengirim.';
      setOutbox((prev) =>
        prev.map((e) =>
          e.id === id ? { ...e, status: 'FAILED', attempts: e.attempts + 1, lastError: msg } : e
        )
      );
      pushToast('error', `Gagal kirim ulang: ${msg}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleRemoveOutboxItem = (id: string) => {
    setOutbox((prev) => prev.filter((e) => e.id !== id));
    pushToast('info', 'Item dihapus dari antrean lokal.');
  };

  const handleClearCache = () => {
    setProducts([]);
    setResellers([]);
    setTransactions((prev) => prev.filter((tx) => tx.syncStatus !== 'SYNCED'));
    setLastSyncedAt(null);
    pushToast('info', 'Cache lokal dibersihkan. Tekan Sync untuk menarik ulang.');
  };

  // Upsert product (optimistic local + GAS POST or offline outbox)
  const handleUpsertProduct = async (payload: UpsertProductPayload): Promise<boolean> => {
    const reqPayload = buildUpsertProductRequest(payload);

    // Optimistic local state update
    setProducts((prev) => {
      const idx = prev.findIndex((p) => p.Barcode.toLowerCase() === payload.Barcode.toLowerCase());
      if (idx >= 0) {
        const existing = prev[idx];
        const nextStock =
          payload.mode === 'add_stock'
            ? existing.Stok + (payload.stock_delta || 0)
            : typeof payload.Stok === 'number'
              ? payload.Stok
              : existing.Stok;
        const updated = [...prev];
        updated[idx] = {
          ...existing,
          Nama_Produk: payload.Nama_Produk || existing.Nama_Produk,
          Harga_Modal: payload.Harga_Modal,
          Harga_Umum: payload.Harga_Umum,
          Harga_Reseller: payload.Harga_Reseller,
          Stok: nextStock,
          updatedAt: new Date().toISOString(),
        };
        return updated;
      }
      return [
        {
          Barcode: payload.Barcode,
          Nama_Produk: payload.Nama_Produk,
          Harga_Modal: payload.Harga_Modal,
          Harga_Umum: payload.Harga_Umum,
          Harga_Reseller: payload.Harga_Reseller,
          Stok: typeof payload.Stok === 'number' ? payload.Stok : payload.stock_delta || 0,
          updatedAt: new Date().toISOString(),
        },
        ...prev,
      ];
    });

    if (!navigator.onLine) {
      setOutbox((prev) => [
        ...prev,
        {
          id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          action: 'upsert_product',
          createdAt: new Date().toISOString(),
          attempts: 0,
          status: 'PENDING',
          label:
            payload.mode === 'add_stock'
              ? `Stok ${payload.Nama_Produk} (${(payload.stock_delta || 0) >= 0 ? '+' : ''}${payload.stock_delta})`
              : `Produk ${payload.Nama_Produk}`,
          payload: reqPayload,
        },
      ]);
      pushToast('warning', `Tersimpan lokal (antrean PENDING): ${payload.Nama_Produk}`);
      return true;
    }

    try {
      await postToGas(settings.gasUrl, reqPayload);
      pushToast('success', `Produk tersimpan di Google Sheets: ${payload.Nama_Produk}`);
      return true;
    } catch {
      setOutbox((prev) => [
        ...prev,
        {
          id: `prod-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          action: 'upsert_product',
          createdAt: new Date().toISOString(),
          attempts: 1,
          status: 'PENDING',
          label:
            payload.mode === 'add_stock'
              ? `Stok ${payload.Nama_Produk} (${(payload.stock_delta || 0) >= 0 ? '+' : ''}${payload.stock_delta})`
              : `Produk ${payload.Nama_Produk}`,
          payload: reqPayload,
        },
      ]);
      pushToast('warning', `Gagal kirim ke server. Masuk antrean PENDING: ${payload.Nama_Produk}`);
      return true;
    }
  };

  // Upsert reseller (optimistic local + GAS POST or offline outbox)
  const handleUpsertReseller = async (reseller: Reseller): Promise<boolean> => {
    const reqPayload = buildUpsertResellerRequest(reseller, settings.deviceId);

    setResellers((prev) => {
      const idx = prev.findIndex((r) => r.ID_Reseller.toLowerCase() === reseller.ID_Reseller.toLowerCase());
      if (idx >= 0) {
        const updated = [...prev];
        updated[idx] = reseller;
        return updated;
      }
      return [reseller, ...prev];
    });

    if (!navigator.onLine) {
      setOutbox((prev) => [
        ...prev,
        {
          id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          action: 'upsert_reseller',
          createdAt: new Date().toISOString(),
          attempts: 0,
          status: 'PENDING',
          label: `Reseller ${reseller.Nama_Reseller} (${reseller.ID_Reseller})`,
          payload: reqPayload,
        },
      ]);
      pushToast('warning', `Reseller disimpan lokal (antrean PENDING): ${reseller.Nama_Reseller}`);
      return true;
    }

    try {
      await postToGas(settings.gasUrl, reqPayload);
      pushToast('success', `Reseller tersimpan di Google Sheets: ${reseller.Nama_Reseller}`);
      return true;
    } catch {
      setOutbox((prev) => [
        ...prev,
        {
          id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          action: 'upsert_reseller',
          createdAt: new Date().toISOString(),
          attempts: 1,
          status: 'PENDING',
          label: `Reseller ${reseller.Nama_Reseller} (${reseller.ID_Reseller})`,
          payload: reqPayload,
        },
      ]);
      pushToast('warning', `Gagal kirim ke server. Reseller masuk antrean PENDING.`);
      return true;
    }
  };

  // Checkout transaction (offline-first with local stock decrement)
  const handleCheckout = async (input: {
    cart: CartItem[];
    customerType: CustomerType;
    reseller: Reseller | null;
    paymentMethod: PaymentMethod;
    paidAmount: number;
    note: string;
  }): Promise<boolean> => {
    setIsSubmittingTx(true);
    try {
      const now = new Date();
      const txId = generateTxId(settings.deviceId, now);

      const items: TransactionItem[] = input.cart.map((c) => {
        const hargaSatuan =
          input.customerType === 'RESELLER'
            ? c.Harga_Reseller > 0
              ? c.Harga_Reseller
              : c.Harga_Umum
            : c.Harga_Umum;
        return {
          Barcode: c.Barcode,
          Nama_Produk: c.Nama_Produk,
          qty: c.qty,
          harga_satuan: hargaSatuan,
          harga_modal: c.Harga_Modal,
          subtotal: hargaSatuan * c.qty,
          hpp_subtotal: c.Harga_Modal * c.qty,
        };
      });

      const totalQty = items.reduce((s, it) => s + it.qty, 0);
      const omzet = items.reduce((s, it) => s + it.subtotal, 0);
      const modal = items.reduce((s, it) => s + it.hpp_subtotal, 0);
      const laba = omzet - modal;
      const bayar = input.paymentMethod === 'Tunai' ? Math.max(omzet, input.paidAmount) : omzet;
      const kembalian = Math.max(0, bayar - omzet);

      const newTx: Transaction = {
        Tx_ID: txId,
        Timestamp: now.toISOString(),
        Device_ID: settings.deviceId,
        Tipe_Pembeli: input.customerType,
        ID_Reseller: input.reseller?.ID_Reseller || '',
        Nama_Reseller: input.reseller?.Nama_Reseller || '',
        Metode_Bayar: input.paymentMethod,
        Total_Qty: totalQty,
        Omzet: omzet,
        Modal_HPP: modal,
        Laba_Kotor: laba,
        Bayar: bayar,
        Kembalian: kembalian,
        Catatan: input.note || undefined,
        Items: items,
        syncStatus: 'PENDING',
      };

      // Cut local stock immediately
      const qtyByBarcode = new Map<string, number>();
      for (const it of items) {
        qtyByBarcode.set(it.Barcode, (qtyByBarcode.get(it.Barcode) || 0) + it.qty);
      }
      setProducts((prev) =>
        prev.map((p) => {
          const d = qtyByBarcode.get(p.Barcode);
          return d ? { ...p, Stok: p.Stok - d } : p;
        })
      );

      setCart([]);

      const reqPayload = buildCheckoutRequest(newTx);

      if (!navigator.onLine) {
        setTransactions((prev) => [newTx, ...prev]);
        setOutbox((prev) => [
          ...prev,
          {
            id: `tx-${txId}`,
            action: 'checkout',
            createdAt: now.toISOString(),
            attempts: 0,
            status: 'PENDING',
            label: `Transaksi ${txId} (${totalQty} item)`,
            txId,
            payload: reqPayload,
          },
        ]);
        setReceiptTx(newTx);
        pushToast('warning', `Transaksi offline masuk antrean PENDING: ${txId}`);
        return true;
      }

      try {
        await postToGas(settings.gasUrl, reqPayload);
        const syncedTx: Transaction = { ...newTx, syncStatus: 'SYNCED' };
        setTransactions((prev) => [syncedTx, ...prev]);
        setReceiptTx(syncedTx);
        pushToast('success', `Transaksi terkirim: ${txId}`);
        return true;
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : 'Gagal kirim ke server.';
        setTransactions((prev) => [newTx, ...prev]);
        setOutbox((prev) => [
          ...prev,
          {
            id: `tx-${txId}`,
            action: 'checkout',
            createdAt: now.toISOString(),
            attempts: 1,
            status: 'PENDING',
            lastError: errMsg,
            label: `Transaksi ${txId} (${totalQty} item)`,
            txId,
            payload: reqPayload,
          },
        ]);
        setReceiptTx(newTx);
        pushToast('warning', `Gagal kirim. Tersimpan di antrean PENDING: ${txId}`);
        return true;
      }
    } finally {
      setIsSubmittingTx(false);
    }
  };

  // Barcode scan handler
  const handleBarcodeDetected = (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) return;

    if (scannerMode === 'produk') {
      setScannedBarcodeForForm(code);
      return;
    }

    // Kasir mode: find product & add to cart
    const match = products.find((p) => p.Barcode.toLowerCase() === code.toLowerCase());
    if (match) {
      setCart((prev) => {
        const idx = prev.findIndex((c) => c.Barcode === match.Barcode);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = { ...updated[idx], qty: updated[idx].qty + 1, stokTersedia: match.Stok };
          return updated;
        }
        return [
          ...prev,
          {
            Barcode: match.Barcode,
            Nama_Produk: match.Nama_Produk,
            Harga_Modal: match.Harga_Modal,
            Harga_Umum: match.Harga_Umum,
            Harga_Reseller: match.Harga_Reseller,
            qty: 1,
            stokTersedia: match.Stok,
          },
        ];
      });
      pushToast('success', `Scan berhasil: ${match.Nama_Produk}`);
    } else {
      playScanBeep(false);
      pushToast('warning', `Barcode ${code} belum terdaftar. Membuka form produk.`);
      setProdukIntent({ open: true, barcode: code });
      setActiveTab('produk');
    }
  };

  const pendingCount = outbox.length;

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F5F7] text-[#0F172A]">
      {/* Top Bar Contract: [Brand wordmark] — [5 single-line nav links] — [1 primary action] */}
      <header className="sticky top-0 z-30 h-[56px] border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:gap-8">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('kasir')}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            {settings.storeName || 'KasoPOS'}
          </button>

          {/* Zone 2: Desktop single-line nav links */}
          <nav className="hidden items-center gap-6 lg:flex" aria-label="Menu utama">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative flex h-[56px] items-center text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active ? 'text-slate-900' : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  <span>{item.label}</span>
                  {item.id === 'pengaturan' && pendingCount > 0 && (
                    <span className="ml-1 font-mono text-xs text-amber-700 tabular-nums">
                      ({pendingCount})
                    </span>
                  )}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-[2px] bg-emerald-600" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={isSyncing}
              onClick={() => void runFullSync(false)}
              className={`flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 ${
                pendingCount > 0
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
              title={isOnline ? 'Sinkronkan antrean & tarik data terbaru' : 'Sedang offline'}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>
                {isSyncing
                  ? 'Sync…'
                  : pendingCount > 0
                    ? `Sync (${pendingCount})`
                    : isOnline
                      ? 'Sync'
                      : 'Offline'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-4 pb-24 sm:px-6 sm:pt-5 lg:pb-10">
        {!isOnline && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
            <span>
              <strong>Mode Offline</strong> — Transaksi tetap disimpan ke antrean PENDING & stok lokal dipotong sementara.
            </span>
            {pendingCount > 0 && (
              <span className="font-mono font-semibold tabular-nums whitespace-nowrap shrink-0">
                {pendingCount} PENDING
              </span>
            )}
          </div>
        )}

        {activeTab === 'kasir' && (
          <KasirView
            products={products}
            resellers={resellers}
            deviceId={settings.deviceId}
            isOnline={isOnline}
            isSubmitting={isSubmittingTx}
            cart={cart}
            setCart={setCart}
            onOpenScanner={() => setScannerMode('kasir')}
            onQuickAddProduct={(code) => {
              setProdukIntent({ open: true, barcode: code });
              setActiveTab('produk');
            }}
            onGoToResellers={() => setActiveTab('reseller')}
            onCheckout={handleCheckout}
            onNotify={pushToast}
          />
        )}

        {activeTab === 'produk' && (
          <ProdukView
            products={products}
            deviceId={settings.deviceId}
            initialBarcode={produkIntent.barcode}
            initialOpenForm={produkIntent.open}
            onClearInitialIntent={() => setProdukIntent({ open: false })}
            onOpenScannerForForm={() => setScannerMode('produk')}
            scannedBarcodeForForm={scannedBarcodeForForm}
            onClearScannedBarcode={() => setScannedBarcodeForForm(null)}
            onUpsertProduct={handleUpsertProduct}
          />
        )}

        {activeTab === 'reseller' && (
          <ResellerView
            resellers={resellers}
            transactions={transactions}
            onUpsertReseller={handleUpsertReseller}
          />
        )}

        {activeTab === 'laporan' && (
          <LaporanView
            transactions={transactions}
            onOpenReceipt={(tx) => setReceiptTx(tx)}
          />
        )}

        {activeTab === 'pengaturan' && (
          <PengaturanView
            settings={settings}
            onSaveSettings={handleSaveSettings}
            isOnline={isOnline}
            isSyncing={isSyncing}
            isTesting={isTesting}
            lastSyncedAt={lastSyncedAt}
            lastTestResult={lastTestResult}
            lastSyncResult={lastSyncResult}
            outbox={outbox}
            cachedCounts={{
              products: products.length,
              resellers: resellers.length,
              transactions: transactions.length,
            }}
            onTestConnection={handleTestConnection}
            onManualSync={() => runFullSync(false)}
            onRetryOutboxItem={handleRetryOutboxItem}
            onRemoveOutboxItem={handleRemoveOutboxItem}
            onClearCache={handleClearCache}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Navigation (h=60px, total sticky mobile = 56+60 = 116px < 15% of 844px) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-sm pb-safe lg:hidden"
        aria-label="Navigasi bawah"
      >
        <div className="grid h-[60px] grid-cols-5 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`relative flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-emerald-700' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <Icon className="h-5 w-5" />
                <span className="text-[11px] font-medium leading-none">
                  {item.shortLabel}
                </span>
                {item.id === 'pengaturan' && pendingCount > 0 && (
                  <span className="absolute top-1.5 right-3 font-mono text-[10px] font-bold text-amber-700 tabular-nums">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Barcode Scanner Modal */}
      <BarcodeScannerModal
        open={scannerMode !== 'closed'}
        title={scannerMode === 'produk' ? 'Scan Kamera Barcode Produk' : 'Scan Kamera Barcode Kasir'}
        subtitle={
          scannerMode === 'produk'
            ? 'Hasil scan langsung masuk ke field Barcode'
            : 'Produk yang terbaca langsung masuk keranjang'
        }
        onClose={() => setScannerMode('closed')}
        onDetected={handleBarcodeDetected}
      />

      {/* Receipt Modal */}
      <ReceiptModal
        transaction={receiptTx}
        storeName={settings.storeName || 'KasoPOS'}
        onClose={() => setReceiptTx(null)}
      />

      {/* Toast Notifications */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
