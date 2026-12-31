import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Package,
  RefreshCw,
  Settings,
  ShoppingBag,
  Store,
  Users,
  WifiOff,
} from 'lucide-react';
import {
  buildPeriodSummary,
  getCurrentPeriodJakarta,
  getPreviousPeriod,
} from './core/calculations';
import {
  activateStoreProfile,
  createStoreProfile,
  executeAtomicCheckout,
  findExistingStoreProfile,
  getAllPeriodSheets,
  getAllProducts,
  getAllResellers,
  getAllStoreProfiles,
  getAvailablePeriods,
  getCartDraft,
  getClosingLogForTargetPeriod,
  getExpenseForPeriod,
  getOrCreateConfig,
  getPendingSyncQueue,
  getStockMutationsByPeriod,
  getTransactionItemsByPeriod,
  getTransactionsByPeriod,
  performLocalPeriodRotation,
  queueAllLocalDataForCloudMigration,
  recordQuickRestockMutation,
  saveCartDraft,
  saveExpenseForPeriod,
  saveProductWithInitialStock,
  saveReseller,
  softDeleteProducts,
  softDeleteResellers,
  updateConfig,
  updateStoreProfileName,
} from './core/db';
import {
  clearAccessToken,
  consumeAuthRedirectResult,
  getAccessToken,
  googleSignIn,
  googleSignOut,
  initAuth,
} from './core/googleAuth';
import { syncWithGoogleSheets } from './core/syncEngine';
import {
  ActiveTab,
  AppConfig,
  CartDraft,
  ClosingLog,
  MonthlyExpense,
  PeriodSheetRecord,
  Product,
  Reseller,
  StockMutation,
  StoreProfile,
  ToastMessage,
  Transaction,
  TransactionItem,
} from './core/types';
import { OnboardingScreen } from './components/OnboardingScreen';
import { PWAInstallButton } from './components/PWAInstallButton';
import { StoreNameModal } from './components/StoreNameModal';
import { ToastStack } from './components/ToastStack';
import { KasirTab } from './components/tabs/KasirTab';
import { LaporanTab } from './components/tabs/LaporanTab';
import { PengaturanTab } from './components/tabs/PengaturanTab';
import { ProdukTab } from './components/tabs/ProdukTab';
import { ResellerTab } from './components/tabs/ResellerTab';
import { useOnlineStatus } from './hooks/usePWAInstall';

const NAV_ITEMS: Array<{ id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'kasir', label: 'Kasir', icon: ShoppingBag },
  { id: 'produk', label: 'Produk', icon: Package },
  { id: 'reseller', label: 'Reseller', icon: Users },
  { id: 'laporan', label: 'Laporan', icon: BarChart3 },
  { id: 'pengaturan', label: 'Atur', icon: Settings },
];

interface StoreModalState {
  open: boolean;
  mode: 'onboarding' | 'create';
  targetAppMode: 'offline' | 'google';
  ownerKey: string;
  accountHint?: string;
  allowCancel: boolean;
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [isLoading, setIsLoading] = useState(true);
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [storeProfiles, setStoreProfiles] = useState<StoreProfile[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>('kasir');
  const [reportPeriod, setReportPeriod] = useState<string>(getCurrentPeriodJakarta());
  const [availablePeriods, setAvailablePeriods] = useState<string[]>([getCurrentPeriodJakarta()]);

  const [products, setProducts] = useState<Product[]>([]);
  const [resellers, setResellers] = useState<Reseller[]>([]);
  const [allResellerIds, setAllResellerIds] = useState<string[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [txItems, setTxItems] = useState<TransactionItem[]>([]);
  const [mutations, setMutations] = useState<StockMutation[]>([]);
  const [expense, setExpense] = useState<MonthlyExpense>({
    period: getCurrentPeriodJakarta(),
    amount: 0,
    notes: '',
    updatedAt: '',
  });
  const [closingLog, setClosingLog] = useState<ClosingLog | null>(null);
  const [periodSheets, setPeriodSheets] = useState<PeriodSheetRecord[]>([]);
  const [pendingCount, setPendingCount] = useState(0);

  const [cart, setCart] = useState<CartDraft>({
    id: 'active',
    priceTier: 'UMUM',
    resellerId: '',
    paymentMethod: 'Tunai',
    cashPaidInput: '',
    items: [],
    updatedAt: '',
  });

  const [storeModal, setStoreModal] = useState<StoreModalState>({
    open: false,
    mode: 'onboarding',
    targetAppMode: 'offline',
    ownerKey: 'offline',
    allowCancel: false,
  });

  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, type, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshData = useCallback(async (targetReportPeriod?: string) => {
    const cfg = await getOrCreateConfig();
    const effectiveReportPeriod = targetReportPeriod ?? cfg.activePeriod;
    const [
      prods,
      rsls,
      rslsAll,
      txs,
      items,
      muts,
      exp,
      cls,
      sheets,
      queue,
      draft,
      periods,
      profiles,
    ] = await Promise.all([
      getAllProducts(false),
      getAllResellers(false),
      getAllResellers(true),
      getTransactionsByPeriod(effectiveReportPeriod),
      getTransactionItemsByPeriod(effectiveReportPeriod),
      getStockMutationsByPeriod(effectiveReportPeriod),
      getExpenseForPeriod(effectiveReportPeriod),
      getClosingLogForTargetPeriod(effectiveReportPeriod),
      getAllPeriodSheets(),
      getPendingSyncQueue(),
      getCartDraft(),
      getAvailablePeriods(),
      getAllStoreProfiles(),
    ]);

    setConfig(cfg);
    setStoreProfiles(profiles);
    setProducts(prods);
    setResellers(rsls);
    setAllResellerIds(rslsAll.map((r) => r.resellerId));
    setTransactions(txs);
    setTxItems(items);
    setMutations(muts);
    setExpense(exp);
    setClosingLog(cls);
    setPeriodSheets(sheets);
    setPendingCount(queue.length);
    setCart(draft);
    setAvailablePeriods(periods);
    setReportPeriod(effectiveReportPeriod);
  }, []);

  // Boot: load IndexedDB, check automatic Asia/Jakarta month rollover, attach Auth listener
  useEffect(() => {
    let mounted = true;
    const boot = async () => {
      try {
        const cfg = await getOrCreateConfig();
        const nowJakartaPeriod = getCurrentPeriodJakarta();

        if (cfg.activePeriod && cfg.activePeriod < nowJakartaPeriod) {
          const fromPeriod = getPreviousPeriod(nowJakartaPeriod);
          await performLocalPeriodRotation(fromPeriod, nowJakartaPeriod);
        }

        await refreshData();
      } finally {
        if (mounted) setIsLoading(false);
      }
    };
    boot();

    consumeAuthRedirectResult().then((res) => { if (res?.accessToken) { setAccessToken(res.accessToken); } }).catch((err) => { setAuthNotice(err instanceof Error ? err.message : 'Gagal memproses login Google.'); });
    const unsub = initAuth((user, token) => {
      setAccessToken(token);
      if (user?.email) {
        updateConfig({
          googleAccountEmail: user.email,
          googleAccountName: user.displayName ?? undefined,
        }).then((next) => setConfig(next));
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, [refreshData]);

  // Helper to resolve an existing store profile for an account or offline mode
  const resolveSavedProfileForMode = useCallback(
    async (mode: 'offline' | 'google', email?: string): Promise<StoreProfile | null> => {
      const normalizedEmail = email?.trim().toLowerCase();
      if (mode === 'google' && normalizedEmail) {
        const byEmail = await findExistingStoreProfile(normalizedEmail);
        if (byEmail) return byEmail;
        return null;
      }

      // Offline mode: reuse profile belonging to the same Google account if present,
      // otherwise reuse existing 'offline' profile without forcing re-entry.
      if (normalizedEmail) {
        const byEmail = await findExistingStoreProfile(normalizedEmail);
        if (byEmail) return byEmail;
      }
      const byOffline = await findExistingStoreProfile('offline');
      if (byOffline) return byOffline;

      return null;
    },
    []
  );

  // Reload report data whenever user picks a different period in Laporan
  const handleChangeReportPeriod = async (nextPeriod: string) => {
    setReportPeriod(nextPeriod);
    await refreshData(nextPeriod);
  };

  const handleChooseOffline = async () => {
    const cfg = await getOrCreateConfig();
    const existing = await resolveSavedProfileForMode('offline', cfg.googleAccountEmail);

    if (existing) {
      await updateConfig({
        appMode: 'offline',
        storeId: existing.storeId,
        storeName: existing.storeName,
        isDefaultStoreName: existing.isDefaultStoreName,
        hasCompletedStoreSetup: true,
        activeOwnerKey: existing.ownerKey,
      });
      await refreshData(cfg.activePeriod);
      pushToast('success', `Masuk Mode Offline · "${existing.storeName}".`);
      return;
    }

    const ownerKey = cfg.googleAccountEmail?.trim().toLowerCase() || 'offline';
    setStoreModal({
      open: true,
      mode: 'onboarding',
      targetAppMode: 'offline',
      ownerKey,
      accountHint: cfg.googleAccountEmail
        ? `Mode Offline (${cfg.googleAccountEmail})`
        : 'Mode Offline (Tanpa Akun Google)',
      allowCancel: true,
    });
  };

  const handleConnectGoogle = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await googleSignIn();
      return;
      const email = user.email?.trim().toLowerCase() || '';

      const existing = await resolveSavedProfileForMode('google', email);
      const cfg = await getOrCreateConfig();

      if (existing) {
        await updateConfig({
          appMode: 'google',
          googleAccountEmail: user.email ?? undefined,
          googleAccountName: user.displayName ?? undefined,
          storeId: existing.storeId,
          storeName: existing.storeName,
          isDefaultStoreName: existing.isDefaultStoreName,
          hasCompletedStoreSetup: true,
          activeOwnerKey: existing.ownerKey,
        });
        await refreshData(cfg.activePeriod);
        pushToast('success', `Terhubung (${user.email}) · "${existing.storeName}".`);
      } else {
        await updateConfig({
          googleAccountEmail: user.email ?? undefined,
          googleAccountName: user.displayName ?? undefined,
        });
        setStoreModal({
          open: true,
          mode: 'onboarding',
          targetAppMode: 'google',
          ownerKey: email || 'google',
          accountHint: user.email ? `Akun Google: ${user.email}` : 'Mode Cloud Sheets',
          allowCancel: false,
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? 'Login Google dibatalkan atau pop-up diblokir. Izinkan pop-up lalu coba lagi.'
          : 'Gagal terhubung ke akun Google.';
      setAuthNotice(msg);
      pushToast('error', msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleOpenCreateStoreFromOnboarding = () => {
    const ownerKey = config?.googleAccountEmail?.trim().toLowerCase() || 'offline';
    setStoreModal({
      open: true,
      mode: 'create',
      targetAppMode: config?.googleAccountEmail ? 'google' : 'offline',
      ownerKey,
      accountHint: config?.googleAccountEmail
        ? `Profil baru untuk ${config.googleAccountEmail}`
        : 'Profil toko offline baru',
      allowCancel: true,
    });
  };

  const handleOpenCreateStoreFromSettings = () => {
    if (!config) return;
    const ownerKey =
      config.appMode === 'google' && config.googleAccountEmail
        ? config.googleAccountEmail.trim().toLowerCase()
        : config.activeOwnerKey || 'offline';
    setStoreModal({
      open: true,
      mode: 'create',
      targetAppMode: config.appMode === 'google' ? 'google' : 'offline',
      ownerKey,
      accountHint:
        config.appMode === 'google' && config.googleAccountEmail
          ? `Akun Google: ${config.googleAccountEmail}`
          : 'Mode Offline (ID Toko Baru)',
      allowCancel: true,
    });
  };

  const handleSaveStoreModal = async (payload: {
    storeName: string;
    isDefaultStoreName: boolean;
  }) => {
    const cfg = await getOrCreateConfig();
    const enqueueSync = storeModal.targetAppMode === 'google';
    const { profile } = await createStoreProfile({
      storeName: payload.storeName,
      isDefaultStoreName: payload.isDefaultStoreName,
      ownerKey: storeModal.ownerKey,
      activePeriod: cfg.activePeriod,
      enqueueSync,
    });
    await updateConfig({
      appMode: storeModal.targetAppMode,
    });
    setStoreModal((prev) => ({ ...prev, open: false }));
    await refreshData(cfg.activePeriod);
    pushToast(
      'success',
      payload.isDefaultStoreName
        ? `Toko disimpan dengan nama default "${profile.storeName}".`
        : `Toko "${profile.storeName}" (${profile.storeId}) berhasil dibuat.`
    );
  };

  const handleUpdateStoreNameInSettings = async (payload: {
    storeName: string;
    isDefaultStoreName: boolean;
  }) => {
    if (!config) return;
    const enqueueSync = config.appMode === 'google';
    const { profile } = await updateStoreProfileName({
      storeId: config.storeId || undefined,
      storeName: payload.storeName,
      isDefaultStoreName: payload.isDefaultStoreName,
      ownerKey:
        config.appMode === 'google' && config.googleAccountEmail
          ? config.googleAccountEmail.trim().toLowerCase()
          : config.activeOwnerKey || 'offline',
      activePeriod: config.activePeriod,
      enqueueSync,
    });
    await refreshData(reportPeriod);
    pushToast(
      'success',
      enqueueSync
        ? `Nama warung diubah ke "${profile.storeName}" dan masuk antrean sync PENDING.`
        : `Nama warung berhasil diubah ke "${profile.storeName}".`
    );
  };

  const handleSwitchStoreProfile = async (storeId: string) => {
    const updated = await activateStoreProfile(storeId);
    if (updated) {
      await refreshData(reportPeriod);
      pushToast('info', `Berpindah ke profil "${updated.storeName}".`);
    }
  };

  const handleDisconnectGoogle = async () => {
    await googleSignOut();
    setAccessToken(null);
    const next = await updateConfig({ appMode: 'offline' });
    setConfig(next);
    pushToast('info', 'Beralih ke Mode Offline. Data lokal tetap utuh.');
  };

  const handleSyncNow = async () => {
    if (!config) return;
    const token = accessToken || getAccessToken();
    if (!token) {
      pushToast('warning', 'Sesi Google berakhir. Silakan masuk ulang akun Google.');
      return;
    }
    if (!navigator.onLine) {
      pushToast('warning', 'Sedang offline. Sinkronisasi akan dilakukan saat internet tersedia.');
      return;
    }
    setIsSyncing(true);
    try {
      const result = await syncWithGoogleSheets(config.activePeriod, token);
      await refreshData(config.activePeriod);
      pushToast(
        'success',
        `Sinkron selesai (${result.spreadsheetName}). Tarik: ${result.pulledTransactions} tx · Kirim: ${result.pushedCount} baris.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal sinkronisasi.';
      if (msg.includes('Sesi Google berakhir')) {
        clearAccessToken();
        setAccessToken(null);
      }
      pushToast('error', msg);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleMigrateLocalToCloud = async () => {
    if (!config) return;
    const count = await queueAllLocalDataForCloudMigration(config.activePeriod);
    pushToast('info', `${count} data lokal dimasukkan ke antrean upload...`);
    await handleSyncNow();
  };

  const handleSaveProduct = async (
    product: Product,
    isNew: boolean,
    stockDelta?: number
  ) => {
    if (!config) return;
    await saveProductWithInitialStock(
      product,
      config.deviceId,
      config.activePeriod,
      isNew,
      stockDelta
    );
    await refreshData(reportPeriod);
  };

  const handleDeleteProducts = async (productIds: string[]) => {
    if (!config) return;
    await softDeleteProducts(productIds, config.activePeriod);
    await refreshData(reportPeriod);
  };

  const handleQuickRestock = async (productId: string, qty: number, note: string) => {
    if (!config) return;
    await recordQuickRestockMutation({
      productId,
      qtyAdded: qty,
      note,
      deviceId: config.deviceId,
      activePeriod: config.activePeriod,
    });
    await refreshData(reportPeriod);
  };

  const handleSaveReseller = async (reseller: Reseller) => {
    if (!config) return;
    await saveReseller(reseller, config.activePeriod);
    await refreshData(reportPeriod);
  };

  const handleDeleteResellers = async (resellerIds: string[]) => {
    if (!config) return;
    await softDeleteResellers(resellerIds, config.activePeriod);
    await refreshData(reportPeriod);
  };

  const handleUpdateCart = useCallback(
    (next: Omit<CartDraft, 'id' | 'updatedAt'>) => {
      const full: CartDraft = {
        ...next,
        id: 'active',
        updatedAt: new Date().toISOString(),
      };
      setCart(full);
      saveCartDraft(next).catch(() => {});
    },
    []
  );

  const handleCheckout = async () => {
    const cashPaid = Number(cart.cashPaidInput.replace(/[^\d]/g, '')) || 0;
    const result = await executeAtomicCheckout({
      priceTier: cart.priceTier,
      resellerId: cart.resellerId,
      paymentMethod: cart.paymentMethod,
      cashPaid,
      items: cart.items,
    });
    await refreshData(reportPeriod);
    return { transaction: result.transaction, items: result.items };
  };

  const handleSaveConfig = async (patch: Partial<AppConfig>) => {
    const next = await updateConfig(patch);
    setConfig(next);
  };

  const handleSaveExpense = async (amount: number, notes: string) => {
    if (!config) return;
    await saveExpenseForPeriod(config.activePeriod, amount, notes);
    await refreshData(reportPeriod);
  };

  const handleManualClosePeriod = async (fromPeriod: string, toPeriod: string) => {
    const res = await performLocalPeriodRotation(fromPeriod, toPeriod);
    await refreshData(toPeriod);
    if (res.alreadyClosed) {
      pushToast('info', `Periode ${fromPeriod} -> ${toPeriod} sudah pernah ditutup sebelumnya.`);
    } else {
      pushToast(
        'success',
        `Tutup buku berhasil (${res.closingLog.closingKey}). Periode aktif kini ${toPeriod}.`
      );
    }
  };

  const activePeriodGrossProfit = useMemo(() => {
    if (!config) return 0;
    const s = buildPeriodSummary(
      config.activePeriod,
      transactions.filter((t) => t.period === config.activePeriod),
      expense.amount,
      closingLog?.snapshot ?? null
    );
    return s.labaKotor;
  }, [config, transactions, expense.amount, closingLog]);

  const activeSheet = useMemo(
    () => periodSheets.find((s) => s.period === config?.activePeriod),
    [periodSheets, config?.activePeriod]
  );

  const existingOnboardingProfile = useMemo(() => {
    const email = config?.googleAccountEmail?.trim().toLowerCase();
    if (email) {
      const byEmail = storeProfiles.find((p) => p.ownerKey === email);
      if (byEmail) return byEmail;
    }
    return storeProfiles.find((p) => p.ownerKey === 'offline') ?? null;
  }, [storeProfiles, config?.googleAccountEmail]);

  if (isLoading || !config) {
    return (
      <div className="min-h-screen bg-[#F6F7F8] flex flex-col items-center justify-center gap-3 text-[#52605B]">
        <RefreshCw className="h-6 w-6 animate-spin text-[#0F6B4D]" />
        <span className="text-sm font-medium">Menyiapkan database lokal WarungPOS...</span>
      </div>
    );
  }

  if (config.appMode === null) {
    return (
      <>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <OnboardingScreen
          isSigningIn={isSigningIn}
          notice={authNotice}
          hasExistingProfile={Boolean(existingOnboardingProfile)}
          existingStoreName={existingOnboardingProfile?.storeName}
          onChooseOffline={handleChooseOffline}
          onChooseGoogle={handleConnectGoogle}
          onCreateNewStore={handleOpenCreateStoreFromOnboarding}
        />
        <StoreNameModal
          open={storeModal.open}
          mode={storeModal.mode}
          accountHint={storeModal.accountHint}
          allowCancel={storeModal.allowCancel}
          onSave={handleSaveStoreModal}
          onCancel={() => setStoreModal((prev) => ({ ...prev, open: false }))}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F8] text-[#14201C] flex flex-col">
      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {/* Top App Bar (compact, clean 3-zone contract) */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#E2E7EB] bg-white/95 backdrop-blur-md px-4 lg:px-6 flex items-center justify-between gap-4 pt-safe">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0F6B4D] text-white">
            <Store className="h-4 w-4" />
          </div>
          <span className="font-display text-base font-bold tracking-tight truncate whitespace-nowrap">
            {config.storeName}
          </span>
        </div>

        {/* Desktop navigation */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Menu utama">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition ${
                  active
                    ? 'bg-[#E8F3EE] text-[#0F6B4D]'
                    : 'text-[#52605B] hover:bg-slate-100 hover:text-[#14201C]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label === 'Atur' ? 'Pengaturan' : item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {!isOnline && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 whitespace-nowrap">
              <WifiOff className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Offline</span>
            </span>
          )}
          <div className="hidden sm:block">
            <PWAInstallButton compact />
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('pengaturan')}
            className="text-xs font-mono font-semibold text-[#52605B] hover:text-[#0F6B4D] whitespace-nowrap"
            title="Periode aktif & perangkat"
          >
            {config.activePeriod} · {config.deviceId}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-5 lg:px-6 pt-4 pb-20 lg:pb-8">
        {activeTab === 'kasir' && (
          <KasirTab
            products={products}
            resellers={resellers}
            cart={cart}
            storeName={config.storeName}
            onUpdateCart={handleUpdateCart}
            onCheckout={handleCheckout}
            onToast={pushToast}
            onGoToProducts={() => setActiveTab('produk')}
          />
        )}

        {activeTab === 'produk' && (
          <ProdukTab
            products={products}
            deviceId={config.deviceId}
            activePeriod={config.activePeriod}
            defaultMinStock={config.defaultMinStock}
            onSaveProduct={handleSaveProduct}
            onDeleteProducts={handleDeleteProducts}
            onToast={pushToast}
          />
        )}

        {activeTab === 'reseller' && (
          <ResellerTab
            resellers={resellers}
            allResellerIds={allResellerIds}
            onSaveReseller={handleSaveReseller}
            onDeleteResellers={handleDeleteResellers}
            onToast={pushToast}
          />
        )}

        {activeTab === 'laporan' && (
          <LaporanTab
            period={reportPeriod}
            activePeriod={config.activePeriod}
            availablePeriods={availablePeriods}
            onChangePeriod={handleChangeReportPeriod}
            products={products}
            resellers={resellers}
            transactions={transactions}
            items={txItems}
            mutations={mutations}
            expense={expense}
            closingLog={closingLog}
            defaultMinStock={config.defaultMinStock}
            onQuickRestock={handleQuickRestock}
            onToast={pushToast}
          />
        )}

        {activeTab === 'pengaturan' && (
          <PengaturanTab
            config={config}
            storeProfiles={storeProfiles}
            expense={expense}
            grossProfitThisPeriod={activePeriodGrossProfit}
            pendingCount={pendingCount}
            isOnline={isOnline}
            hasAccessToken={Boolean(accessToken)}
            isSyncing={isSyncing}
            isSigningIn={isSigningIn}
            activeSheet={activeSheet}
            onSaveConfig={handleSaveConfig}
            onUpdateStoreName={handleUpdateStoreNameInSettings}
            onOpenCreateStoreModal={handleOpenCreateStoreFromSettings}
            onSwitchStoreProfile={handleSwitchStoreProfile}
            onSaveExpense={handleSaveExpense}
            onConnectGoogle={handleConnectGoogle}
            onDisconnectGoogle={handleDisconnectGoogle}
            onSyncNow={handleSyncNow}
            onMigrateLocalToCloud={handleMigrateLocalToCloud}
            onManualClosePeriod={handleManualClosePeriod}
            onToast={pushToast}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar (thumb-zone ergonomic, 5 tabs) */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-[#E2E7EB] bg-white/95 backdrop-blur-md pb-safe"
        aria-label="Navigasi bawah"
      >
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 min-h-[44px] transition ${
                  active ? 'text-[#0F6B4D]' : 'text-[#52605B]'
                }`}
              >
                <Icon className={`h-5 w-5 ${active ? 'stroke-[2.4]' : 'stroke-[1.9]'}`} />
                <span className={`text-[10px] tracking-tight ${active ? 'font-bold' : 'font-medium'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <StoreNameModal
        open={storeModal.open}
        mode={storeModal.mode}
        accountHint={storeModal.accountHint}
        allowCancel={storeModal.allowCancel}
        onSave={handleSaveStoreModal}
        onCancel={() => setStoreModal((prev) => ({ ...prev, open: false }))}
      />
    </div>
  );
}
