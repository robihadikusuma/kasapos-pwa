import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  MessageCircle,
  Plus,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { Reseller, Transaction } from '../types/pos';
import { formatNumber, formatRupiah, generateResellerId, normalizePhoneForWa } from '../utils/format';

interface ResellerViewProps {
  resellers: Reseller[];
  transactions: Transaction[];
  onUpsertReseller: (reseller: Reseller) => Promise<boolean>;
}

export const ResellerView: React.FC<ResellerViewProps> = ({
  resellers,
  transactions,
  onUpsertReseller,
}) => {
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [idReseller, setIdReseller] = useState('');
  const [namaReseller, setNamaReseller] = useState('');
  const [noHp, setNoHp] = useState('');

  const existingIds = useMemo(
    () => new Set(resellers.map((r) => r.ID_Reseller)),
    [resellers]
  );

  const duplicateReseller = useMemo(() => {
    const clean = idReseller.trim().toLowerCase();
    if (!clean) return null;
    return resellers.find((r) => r.ID_Reseller.toLowerCase() === clean) || null;
  }, [resellers, idReseller]);

  const statsByReseller = useMemo(() => {
    const map = new Map<string, { txCount: number; omzet: number }>();
    for (const tx of transactions) {
      if (tx.Tipe_Pembeli !== 'RESELLER' || !tx.ID_Reseller) continue;
      const cur = map.get(tx.ID_Reseller) || { txCount: 0, omzet: 0 };
      cur.txCount += 1;
      cur.omzet += tx.Omzet;
      map.set(tx.ID_Reseller, cur);
    }
    return map;
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return resellers;
    return resellers.filter(
      (r) =>
        r.Nama_Reseller.toLowerCase().includes(q) ||
        r.ID_Reseller.toLowerCase().includes(q) ||
        r.No_HP.toLowerCase().includes(q)
    );
  }, [resellers, search]);

  const openCreate = () => {
    setIdReseller(generateResellerId(existingIds));
    setNamaReseller('');
    setNoHp('');
    setFormOpen(true);
  };

  const openEdit = (r: Reseller) => {
    setIdReseller(r.ID_Reseller);
    setNamaReseller(r.Nama_Reseller);
    setNoHp(r.No_HP);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = idReseller.trim();
    const nama = namaReseller.trim();
    if (!id || !nama) return;
    setSaving(true);
    try {
      const ok = await onUpsertReseller({
        ID_Reseller: id,
        Nama_Reseller: nama,
        No_HP: noHp.trim(),
        updatedAt: new Date().toISOString(),
      });
      if (ok) {
        setFormOpen(false);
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
            placeholder="Cari ID, nama reseller, atau nomor HP…"
            className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white pr-3 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-between gap-3 sm:justify-end">
          <span className="text-xs text-slate-500 whitespace-nowrap">
            {formatNumber(resellers.length)} reseller terdaftar
          </span>
          <button
            type="button"
            onClick={openCreate}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 text-sm font-medium text-white transition-colors hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah Reseller</span>
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <Users className="mx-auto h-9 w-9 text-slate-300" />
            <p className="mt-3 text-sm text-slate-600">
              {resellers.length === 0
                ? 'Belum ada data reseller. Tambah reseller baru atau tekan Sync.'
                : 'Reseller tidak ditemukan.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                    <th className="px-4 py-3">ID Reseller</th>
                    <th className="px-4 py-3">Nama Reseller</th>
                    <th className="px-4 py-3">No. HP / WhatsApp</th>
                    <th className="px-4 py-3 text-right">Transaksi</th>
                    <th className="px-4 py-3 text-right">Total Belanja</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((r) => {
                    const st = statsByReseller.get(r.ID_Reseller) || { txCount: 0, omzet: 0 };
                    const waDigits = normalizePhoneForWa(r.No_HP);
                    return (
                      <tr key={r.ID_Reseller} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {r.ID_Reseller}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">{r.Nama_Reseller}</td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {r.No_HP || '-'}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          {formatNumber(st.txCount)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatRupiah(st.omzet)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {waDigits && (
                              <a
                                href={`https://wa.me/${waDigits}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                <span>WA</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(r)}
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

            <div className="divide-y divide-slate-100 md:hidden">
              {filtered.map((r) => {
                const st = statsByReseller.get(r.ID_Reseller) || { txCount: 0, omzet: 0 };
                const waDigits = normalizePhoneForWa(r.No_HP);
                return (
                  <div key={r.ID_Reseller} className="space-y-2.5 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-900">
                          {r.Nama_Reseller}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          <span className="font-mono">{r.ID_Reseller}</span>
                          {r.No_HP && (
                            <>
                              {' · '}
                              <span className="font-mono">{r.No_HP}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 whitespace-nowrap">
                        {formatRupiah(st.omzet)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      {waDigits && (
                        <a
                          href={`https://wa.me/${waDigits}`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-emerald-700 hover:bg-emerald-50"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          <span>Chat WhatsApp</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => openEdit(r)}
                        className="flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        <span>Edit Data</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {formOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Form Reseller"
        >
          <div className="flex w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {duplicateReseller ? 'Update Data Reseller' : 'Tambah Reseller Baru'}
                </h2>
                <p className="text-xs text-slate-500">Kirim otomatis via action=upsert_reseller</p>
              </div>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                aria-label="Tutup form reseller"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
              <div>
                <label htmlFor="res-id" className="block text-xs font-medium text-slate-700">
                  ID Reseller
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    id="res-id"
                    type="text"
                    required
                    value={idReseller}
                    onChange={(e) => setIdReseller(e.target.value)}
                    placeholder="Contoh: RSL-101"
                    className="min-h-[44px] flex-1 rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setIdReseller(generateResellerId(existingIds))}
                    className="flex min-h-[44px] items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Auto ID</span>
                  </button>
                </div>
              </div>

              {duplicateReseller && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    ID <strong>{duplicateReseller.ID_Reseller}</strong> sudah terdaftar ({duplicateReseller.Nama_Reseller}). Menyimpan akan memperbarui data yang ada.
                  </span>
                </div>
              )}

              <div>
                <label htmlFor="res-name" className="block text-xs font-medium text-slate-700">
                  Nama Reseller
                </label>
                <input
                  id="res-name"
                  type="text"
                  required
                  value={namaReseller}
                  onChange={(e) => setNamaReseller(e.target.value)}
                  placeholder="Contoh: Toko Berkah Jaya"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="res-phone" className="block text-xs font-medium text-slate-700">
                  No. HP / WhatsApp
                </label>
                <input
                  id="res-phone"
                  type="tel"
                  value={noHp}
                  onChange={(e) => setNoHp(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  className="mt-1.5 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
              </div>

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
                  disabled={saving || !idReseller.trim() || !namaReseller.trim()}
                  className="flex min-h-[46px] flex-1 items-center justify-center rounded-lg bg-emerald-600 px-5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {saving ? 'Menyimpan…' : duplicateReseller ? 'Update Reseller' : 'Simpan Reseller'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
