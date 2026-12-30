import React, { useMemo, useState } from 'react';
import { Edit3, ExternalLink, Plus, Search, Trash2, X } from 'lucide-react';
import { generateResellerId, normalizeWhatsApp } from '../../core/calculations';
import { Reseller } from '../../core/types';
import { ConfirmModal } from '../ConfirmModal';

interface Props {
  resellers: Reseller[];
  allResellerIds: string[];
  onSaveReseller: (reseller: Reseller) => Promise<void>;
  onDeleteResellers: (resellerIds: string[]) => Promise<void>;
  onToast: (type: 'success' | 'error' | 'warning' | 'info', text: string) => void;
}

type ResellerSubView = 'list' | 'form' | 'delete';

export const ResellerTab: React.FC<Props> = ({
  resellers,
  allResellerIds,
  onSaveReseller,
  onDeleteResellers,
  onToast,
}) => {
  const [subView, setSubView] = useState<ResellerSubView>('list');
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showConfirmDelete, setShowConfirmDelete] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [createdAt, setCreatedAt] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return resellers;
    return resellers.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.resellerId.toLowerCase().includes(q) ||
        r.whatsapp.includes(q) ||
        r.address.toLowerCase().includes(q)
    );
  }, [resellers, search]);

  const openAdd = () => {
    setEditingId(null);
    setName('');
    setAddress('');
    setWhatsapp('');
    setCreatedAt(new Date().toISOString());
    setSubView('form');
  };

  const openEdit = (r: Reseller) => {
    setEditingId(r.resellerId);
    setName(r.name);
    setAddress(r.address);
    setWhatsapp(r.whatsapp);
    setCreatedAt(r.createdAt);
    setSubView('form');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    if (!name.trim()) {
      onToast('error', 'Nama reseller wajib diisi.');
      return;
    }

    const normalizedWa = normalizeWhatsApp(whatsapp);
    const resellerId = editingId ?? generateResellerId(allResellerIds);
    const record: Reseller = {
      resellerId,
      name: name.trim(),
      address: address.trim(),
      whatsapp: normalizedWa,
      isDeleted: false,
      createdAt: createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    try {
      setIsSaving(true);
      await onSaveReseller(record);
      onToast(
        'success',
        editingId
          ? `Detail reseller "${record.name}" diperbarui.`
          : `Reseller "${record.name}" (${resellerId}) ditambahkan.`
      );
      setSubView('list');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menyimpan reseller.');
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

  const handleDeleteConfirm = async () => {
    const ids = Array.from(selectedIds);
    try {
      await onDeleteResellers(ids);
      setSelectedIds(new Set());
      setShowConfirmDelete(false);
      setSubView('list');
      onToast('success', `${ids.length} reseller berhasil dihapus.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Gagal menghapus reseller.');
    }
  };

  const selectedNames = resellers
    .filter((r) => selectedIds.has(r.resellerId))
    .map((r) => `${r.name} (${r.resellerId})`);

  return (
    <div className="space-y-4 pb-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#14201C]">Data Reseller</h2>
          <p className="text-xs text-[#52605B] mt-0.5">
            {resellers.length} reseller aktif · Nomor WhatsApp otomatis dinormalisasi ke format 62...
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
            onClick={openAdd}
            className={`inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg transition whitespace-nowrap min-h-[38px] ${
              subView === 'form' ? 'bg-white text-[#0F6B4D] shadow-xs' : 'text-[#52605B] hover:text-[#14201C]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tambah Reseller</span>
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
            <span>Hapus Reseller</span>
          </button>
        </div>
      </div>

      {subView === 'form' ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl bg-white border border-[#E2E7EB] p-5 sm:p-6 space-y-4 max-w-xl"
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#E2E7EB]">
            <h3 className="font-display text-base font-bold text-[#14201C]">
              {editingId ? `Edit Reseller (${editingId})` : 'Tambah Reseller Baru'}
            </h3>
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#52605B] hover:bg-slate-100"
              aria-label="Kembali"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
              Nama Reseller *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Bu Siti / Toko Berkah"
              className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#14201C] mb-1.5">
              Nomor WhatsApp
            </label>
            <input
              type="tel"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="Contoh: 081234567890"
              className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 text-sm font-mono text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
            />
            {whatsapp.trim() && (
              <p className="mt-1 text-xs text-[#52605B] font-mono">
                Tersimpan sebagai: {normalizeWhatsApp(whatsapp) || '-'}
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#14201C] mb-1.5">Alamat</label>
            <textarea
              rows={2}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Alamat warung atau pengiriman reseller"
              className="w-full rounded-xl border border-[#E2E7EB] bg-[#F6F7F8] px-3.5 py-2.5 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setSubView('list')}
              className="min-h-[44px] rounded-xl border border-[#E2E7EB] bg-white px-4 text-sm font-semibold text-[#14201C] hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="min-h-[44px] rounded-xl bg-[#0F6B4D] px-5 text-sm font-semibold text-white hover:bg-[#0B543C] disabled:opacity-60"
            >
              {isSaving ? 'Menyimpan...' : 'Simpan Reseller'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#52605B]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari Reseller (nama, kode RSL, no. WA, alamat)..."
              className="w-full min-h-[44px] rounded-xl border border-[#E2E7EB] bg-white pl-10 pr-4 text-sm text-[#14201C] focus:border-[#0F6B4D] focus:outline-none"
            />
          </div>

          {subView === 'delete' && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
              <p className="text-sm text-red-900">
                Centang reseller yang akan dihapus secara massal.
              </p>
              <button
                type="button"
                disabled={selectedIds.size === 0}
                onClick={() => setShowConfirmDelete(true)}
                className="min-h-[42px] rounded-xl bg-red-700 px-4 text-xs font-semibold text-white hover:bg-red-800 disabled:opacity-40 whitespace-nowrap"
              >
                Hapus Terpilih ({selectedIds.size})
              </button>
            </div>
          )}

          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E7EB] bg-white p-10 text-center">
              <p className="text-sm font-semibold text-[#14201C]">
                {resellers.length === 0
                  ? 'Belum ada data reseller.'
                  : 'Reseller tidak ditemukan.'}
              </p>
              {resellers.length === 0 && (
                <button
                  type="button"
                  onClick={openAdd}
                  className="mt-4 inline-flex items-center gap-1.5 min-h-[44px] rounded-xl bg-[#0F6B4D] px-5 text-sm font-semibold text-white hover:bg-[#0B543C]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Tambah Reseller</span>
                </button>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-[#E2E7EB] bg-white divide-y divide-[#E2E7EB] overflow-hidden">
              {filtered.map((r) => {
                const checked = selectedIds.has(r.resellerId);
                return (
                  <div
                    key={r.resellerId}
                    className={`flex items-center gap-3 p-3.5 sm:px-4 transition ${
                      subView === 'delete' ? 'cursor-pointer hover:bg-red-50/40' : 'hover:bg-slate-50/70'
                    }`}
                    onClick={() => {
                      if (subView === 'delete') toggleSelect(r.resellerId);
                    }}
                  >
                    {subView === 'delete' && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(r.resellerId)}
                        onClick={(e) => e.stopPropagation()}
                        className="h-5 w-5 accent-red-700 rounded cursor-pointer shrink-0"
                        aria-label={`Pilih ${r.name}`}
                      />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-sm font-semibold text-[#14201C]">{r.name}</span>
                        <span className="text-[11px] font-mono text-[#0F6B4D]">{r.resellerId}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#52605B]">
                        {r.whatsapp && <span className="font-mono">{r.whatsapp}</span>}
                        {r.whatsapp && r.address && <span aria-hidden="true">·</span>}
                        {r.address && <span className="truncate">{r.address}</span>}
                        {!r.whatsapp && !r.address && <span>Belum ada kontak/alamat</span>}
                      </div>
                    </div>

                    {subView === 'list' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        {r.whatsapp && (
                          <a
                            href={`https://wa.me/${r.whatsapp}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E7EB] bg-white text-[#0F6B4D] hover:bg-[#E8F3EE]"
                            aria-label={`Chat WhatsApp ${r.name}`}
                            title="Chat WhatsApp"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E2E7EB] bg-white px-3 text-xs font-semibold text-[#14201C] hover:border-[#0F6B4D] hover:text-[#0F6B4D]"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Edit Detail</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={showConfirmDelete}
        title={`Hapus ${selectedIds.size} Reseller?`}
        description="Reseller terpilih akan diarsipkan. Riwayat transaksi lama yang memakai nama reseller tetap aman."
        items={selectedNames}
        confirmLabel="Ya, Hapus Reseller"
        destructive
        onConfirm={handleDeleteConfirm}
        onCancel={() => setShowConfirmDelete(false)}
      />
    </div>
  );
};
