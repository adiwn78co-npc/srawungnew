import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AuditLog,
  CashReconciliationLedgerEntry,
  FinanceReconciliationSettings,
  User,
} from '../../types/index.js';
import { api } from '../../lib/api.js';
import { formatRupiah } from '../../lib/terbilang.js';
import { DEFAULT_MINIMUM_RECONCILIATION_AMOUNT } from '../../lib/cashAdvanceReconciliation.js';

interface FinanceReconciliationSettingsViewProps {
  currentUser: User | null;
  onRefreshParent?: () => void;
}

function formatDateTime(iso?: string): string {
  if (!iso) return '-';
  try {
    return new Date(iso).toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const FinanceReconciliationSettingsView: React.FC<
  FinanceReconciliationSettingsViewProps
> = ({ currentUser, onRefreshParent }) => {
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<FinanceReconciliationSettings | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<CashReconciliationLedgerEntry[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Finance proposal form state
  const [proposedAmountInput, setProposedAmountInput] = useState('');
  const [proposalReason, setProposalReason] = useState('');
  const [submittingProposal, setSubmittingProposal] = useState(false);

  // Director approval decision state
  const [decisionNotes, setDecisionNotes] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const isFinance =
    currentUser?.role === 'finance' ||
    currentUser?.role === 'system_admin' ||
    (currentUser?.roleTitle || '').toLowerCase().includes('finance');
  const isDirector = currentUser?.role === 'director' || currentUser?.role === 'system_admin';

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getFinanceImplementationSummary();
      setSettings(res.settings);
      setLedgerEntries(res.ledgerEntries || []);
      setAuditLogs(res.auditLogs || []);
      if (res.settings && !proposedAmountInput) {
        setProposedAmountInput(String(res.settings.minimumReconciliationAmount));
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal memuat Pengaturan Finance dari MySQL.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeMinAmount =
    settings?.minimumReconciliationAmount ?? DEFAULT_MINIMUM_RECONCILIATION_AMOUNT;
  const pendingProposal = settings?.pendingProposal || null;

  const handleProposeChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericVal = Number(proposedAmountInput.replace(/[^0-9.-]/g, ''));
    if (!Number.isFinite(numericVal) || numericVal < 0) {
      setFeedback({
        type: 'error',
        text: 'Nominal Minimum Reconciliation Amount harus berupa angka >= Rp 0.',
      });
      return;
    }
    if (proposalReason.trim().length < 5) {
      setFeedback({
        type: 'error',
        text: 'Alasan perubahan nominal wajib diisi minimal 5 karakter.',
      });
      return;
    }

    setSubmittingProposal(true);
    setFeedback(null);
    try {
      const res = await api.proposeMinimumReconciliationAmount({
        proposedAmount: Math.round(numericVal),
        reason: proposalReason.trim(),
      });
      setSettings(res.settings);
      setProposalReason('');
      setFeedback({ type: 'success', text: res.message });
      await loadData();
      onRefreshParent?.();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal mengajukan perubahan Minimum Reconciliation Amount.',
      });
    } finally {
      setSubmittingProposal(false);
    }
  };

  const handleDirectorDecision = async (decision: 'approve' | 'reject') => {
    setSubmittingDecision(true);
    setFeedback(null);
    try {
      const res = await api.decideMinimumReconciliationAmount({
        decision,
        notes: decisionNotes.trim(),
      });
      setSettings(res.settings);
      setDecisionNotes('');
      setFeedback({ type: 'success', text: res.message });
      await loadData();
      onRefreshParent?.();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal memproses keputusan Direktur.',
      });
    } finally {
      setSubmittingDecision(false);
    }
  };

  // Rekap 4 pos pembukuan akuntansi terpisah
  const accountingBuckets = useMemo(() => {
    let kasProgramRequired = 0;
    let kasProgramCompleted = 0;
    let kasUmumAllocated = 0;
    let kasRekonsiliasiAllocated = 0;
    let pembayaranPemohonRequired = 0;
    let pembayaranPemohonCompleted = 0;

    for (const entry of ledgerEntries) {
      kasProgramRequired += Number(entry.returnRequiredAmount) || 0;
      kasProgramCompleted += Number(entry.returnCompletedAmount) || 0;
      kasUmumAllocated += Number(entry.generalCashAllocatedAmount) || 0;
      kasRekonsiliasiAllocated += Number(entry.reconciliationCashAllocatedAmount) || 0;
      pembayaranPemohonRequired += Number(entry.paymentRequiredAmount) || 0;
      pembayaranPemohonCompleted += Number(entry.paymentCompletedAmount) || 0;
    }

    return {
      kasProgramRequired,
      kasProgramCompleted,
      kasProgramOutstanding: Math.max(0, kasProgramRequired - kasProgramCompleted),
      kasUmumAllocated,
      kasRekonsiliasiAllocated,
      pembayaranPemohonRequired,
      pembayaranPemohonCompleted,
      pembayaranPemohonOutstanding: Math.max(
        0,
        pembayaranPemohonRequired - pembayaranPemohonCompleted
      ),
    };
  }, [ledgerEntries]);

  const activeLedgerWithAllocation = useMemo(
    () =>
      ledgerEntries
        .filter((e) => e.totalRealized > 0 || e.isSettled || e.paymentStatus !== 'MENUNGGU_REALISASI')
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
    [ledgerEntries]
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-[#E5E5E3] rounded-md p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm text-[11px] font-bold uppercase tracking-wider bg-[#252525] text-white">
              <Sliders className="w-3 h-3 text-sky-400" />
              PENGATURAN FINANCE
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
              <ShieldCheck className="w-3 h-3" />
              Persetujuan Berjenjang: Finance → Direktur
            </span>
          </div>
          <h3 className="text-base font-bold text-[#252525] mt-1">
            Minimum Reconciliation Amount &amp; Pembukuan Alokasi Kas Otomatis
          </h3>
          <p className="text-xs text-[#787774] mt-0.5">
            Atur batas minimum rekonsiliasi Cash Advance secara dinamis dengan persetujuan Direktur, serta pantau pembukuan Kas Program, Kas Umum WIJNA, dan Kas Rekonsiliasi.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-medium bg-white hover:bg-[#F7F7F5] text-[#252525] border border-[#D4D4D0] shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Data</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-md border text-xs font-medium flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Grid: Active Setting + Finance Proposal / Director Approval */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Active Standard & Pending Approval */}
        <div className="lg:col-span-5 bg-white border border-[#E5E5E3] rounded-md p-4 space-y-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#EAEAEA]">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-[#787774]">
                Standar Aktif Berlaku
              </div>
              <div className="text-2xl font-bold font-mono text-[#1D4ED8] mt-1">
                {formatRupiah(activeMinAmount)}
              </div>
              <div className="text-[11px] text-[#787774] mt-1">
                Berlaku otomatis untuk seluruh transaksi Cash Advance WIJNA.
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3 h-3" />
              Aktif
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs bg-[#F7F7F5] p-3 rounded-md border border-[#E5E5E3]">
            <div>
              <span className="text-[11px] text-[#787774] block">Terakhir Diusulkan Oleh</span>
              <strong className="text-[#252525]">
                {settings?.updatedByName || 'Sistem WIJNA (Default)'}
              </strong>
            </div>
            <div>
              <span className="text-[11px] text-[#787774] block">Disetujui Oleh</span>
              <strong className="text-[#252525]">
                {settings?.approvedByName || 'Standar Awal WIJNA'}
              </strong>
            </div>
            <div className="col-span-2">
              <span className="text-[11px] text-[#787774] block">Tanggal Berlaku</span>
              <strong className="font-mono text-[#252525]">
                {formatDateTime(settings?.updatedAt)}
              </strong>
            </div>
          </div>

          {/* Pending Proposal Panel */}
          {pendingProposal && (
            <div className="p-3.5 rounded-md border border-amber-300 bg-amber-50/70 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <Clock className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Usulan Perubahan Menunggu Persetujuan Direktur</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs bg-white p-2.5 rounded border border-amber-200">
                <div>
                  <span className="text-[11px] text-[#787774] block">Nominal Saat Ini</span>
                  <strong className="font-mono text-[#252525]">
                    {formatRupiah(pendingProposal.currentAmount)}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-[#787774] block">Usulan Nominal Baru</span>
                  <strong className="font-mono text-[#1D4ED8]">
                    {formatRupiah(pendingProposal.proposedAmount)}
                  </strong>
                </div>
                <div className="col-span-2 pt-1 border-t border-[#EFEFED]">
                  <span className="text-[11px] text-[#787774] block">Pengusul &amp; Waktu</span>
                  <span className="text-[#252525] font-medium">
                    {pendingProposal.proposedByName} ({formatDateTime(pendingProposal.proposedAt)})
                  </span>
                </div>
                <div className="col-span-2">
                  <span className="text-[11px] text-[#787774] block">Alasan Usulan</span>
                  <span className="text-[#252525]">{pendingProposal.reason}</span>
                </div>
              </div>

              {isDirector ? (
                <div className="space-y-2.5">
                  <textarea
                    rows={2}
                    value={decisionNotes}
                    onChange={(e) => setDecisionNotes(e.target.value)}
                    placeholder="Catatan keputusan Direktur (opsional)..."
                    className="w-full px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={submittingDecision}
                      onClick={() => handleDirectorDecision('approve')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Setujui Standar Baru</span>
                    </button>
                    <button
                      type="button"
                      disabled={submittingDecision}
                      onClick={() => handleDirectorDecision('reject')}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-semibold bg-rose-700 hover:bg-rose-800 text-white disabled:opacity-50 cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Tolak Usulan</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-amber-900 italic">
                  Hanya Direktur yang dapat menyetujui atau menolak usulan perubahan ini.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Finance Proposal Form + Active Automation Rules */}
        <div className="lg:col-span-7 bg-white border border-[#E5E5E3] rounded-md p-4 space-y-4">
          <div className="pb-3 border-b border-[#EAEAEA]">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#252525]">
              Usulkan Perubahan Minimum Reconciliation Amount
            </h4>
            <p className="text-xs text-[#787774] mt-0.5">
              Finance dapat mengusulkan perubahan nominal batas minimum. Nominal baru baru berlaku setelah mendapat persetujuan resmi dari Direktur.
            </p>
          </div>

          {isFinance ? (
            <form onSubmit={handleProposeChange} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#252525] mb-1">
                    Usulan Nominal Baru (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={proposedAmountInput}
                    onChange={(e) => setProposedAmountInput(e.target.value)}
                    required
                    placeholder="Contoh: 12500"
                    className="w-full px-2.5 py-1.5 font-mono border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#252525] mb-1">
                    Nominal Berlaku Saat Ini
                  </label>
                  <div className="px-2.5 py-1.5 font-mono bg-[#F7F7F5] border border-[#E5E5E3] rounded-sm text-[#5F5E5B]">
                    {formatRupiah(activeMinAmount)}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#252525] mb-1">
                  Alasan / Dasar Kebijakan Perubahan (Wajib)
                </label>
                <textarea
                  rows={2}
                  value={proposalReason}
                  onChange={(e) => setProposalReason(e.target.value)}
                  required
                  minLength={5}
                  placeholder="Jelaskan alasan penyesuaian batas minimum rekonsiliasi (mis. efisiensi biaya transfer bank atau kebijakan internal WIJNA)..."
                  className="w-full px-2.5 py-1.5 border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#787774]">
                  {pendingProposal
                    ? 'Mengajukan ulang akan menggantikan usulan yang masih menunggu persetujuan.'
                    : 'Notifikasi persetujuan akan dikirim otomatis kepada Direktur.'}
                </span>
                <button
                  type="submit"
                  disabled={submittingProposal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-sm text-xs font-semibold bg-[#1D4ED8] hover:bg-[#1E40AF] text-white disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingProposal ? 'Mengirim...' : 'Ajukan ke Direktur'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="p-3 rounded-md bg-[#F7F7F5] border border-[#E5E5E3] text-xs text-[#5F5E5B] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Hanya pengguna dengan peran <strong>Finance</strong> yang berwenang mengajukan perubahan Minimum Reconciliation Amount.
              </span>
            </div>
          )}

          {/* Tabel Logika Otomatisasi Rekonsiliasi */}
          <div className="pt-2 border-t border-[#EAEAEA]">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#252525] mb-2">
              Tabel Logika Otomatisasi Rekonsiliasi Aktif (Batas: {formatRupiah(activeMinAmount)})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[11.5px] border border-[#E5E5E3]">
                <thead>
                  <tr className="bg-[#F7F7F5] text-[#5F5E5B] font-semibold">
                    <th className="py-1.5 px-2.5 border border-[#E5E5E3]">Kondisi Net Balance</th>
                    <th className="py-1.5 px-2.5 border border-[#E5E5E3]">Kategori</th>
                    <th className="py-1.5 px-2.5 border border-[#E5E5E3]">Tujuan Alokasi Otomatis</th>
                    <th className="py-1.5 px-2.5 border border-[#E5E5E3]">Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-mono">
                      &gt; Rp 0 dan &lt; {formatRupiah(activeMinAmount)}
                    </td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">Sisa Uang Muka</td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-semibold text-sky-800">
                      Kas Umum WIJNA
                    </td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">
                      Dialokasikan ke Kas Umum
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-mono">
                      ≥ {formatRupiah(activeMinAmount)}
                    </td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">Sisa Uang Muka</td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-semibold text-emerald-800">
                      Kas Program Asal
                    </td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">
                      Wajib Dikembalikan ke Kas Program
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-mono">
                      &lt; Rp 0 dan |Selisih| &lt; {formatRupiah(activeMinAmount)}
                    </td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">Kekurangan</td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-semibold text-indigo-800">
                      Dana WIJNA – Kas Rekonsiliasi
                    </td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">
                      Dialokasikan ke Kas Rekonsiliasi
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-mono">
                      &lt; Rp 0 dan |Selisih| ≥ {formatRupiah(activeMinAmount)}
                    </td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">Kekurangan</td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-semibold text-rose-800">
                      Pembayaran kepada Pemohon
                    </td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">
                      Wajib Dibayarkan kepada Pemohon
                    </td>
                  </tr>
                  <tr>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-mono">= Rp 0</td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">Seimbang</td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3]">
                      Tidak Ada Alokasi Tambahan
                    </td>
                    <td className="py-1.5 px-2.5 border border-[#E5E5E3] font-semibold text-emerald-700">
                      Selesai (Seimbang)
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      {/* Riwayat Perubahan Minimum Reconciliation Amount */}
      <div className="bg-white border border-[#E5E5E3] rounded-md overflow-hidden">
        <div className="px-4 py-3 border-b border-[#EAEAEA] flex items-center gap-2">
          <History className="w-3.5 h-3.5 text-[#787774]" />
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#252525]">
            Riwayat Perubahan Minimum Reconciliation Amount ({(settings?.history || []).length})
          </h4>
        </div>
        {(settings?.history || []).length === 0 ? (
          <div className="p-5 text-center text-xs text-[#787774]">
            Belum ada riwayat perubahan Minimum Reconciliation Amount. Standar awal Rp 12.500 sedang berlaku.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F7F5] border-b border-[#E5E5E3] text-[11px] font-semibold text-[#5F5E5B]">
                  <th className="py-2 px-3">Tanggal Persetujuan</th>
                  <th className="py-2 px-3 text-right">Nominal Lama</th>
                  <th className="py-2 px-3 text-right">Nominal Baru</th>
                  <th className="py-2 px-3">Pengusul (Finance)</th>
                  <th className="py-2 px-3">Pemberi Persetujuan</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3">Alasan &amp; Catatan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFED]">
                {(settings?.history || []).map((h) => (
                  <tr key={h.id} className="hover:bg-[#FAFAF9]">
                    <td className="py-2 px-3 font-mono text-[11px] text-[#5F5E5B]">
                      {formatDateTime(h.approvedAt)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-[#5F5E5B]">
                      {formatRupiah(h.previousAmount)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-bold text-[#252525]">
                      {formatRupiah(h.newAmount)}
                    </td>
                    <td className="py-2 px-3 text-[#252525]">{h.proposedByName}</td>
                    <td className="py-2 px-3 font-medium text-[#252525]">{h.approvedByName}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-sm text-[11px] font-semibold border ${
                          h.status === 'Disetujui'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {h.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-[11px] text-[#5F5E5B] max-w-[280px]">
                      <div>{h.reason}</div>
                      {h.approvalNotes && (
                        <div className="text-[#787774] italic mt-0.5">
                          Catatan Direktur: {h.approvalNotes}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Integrasi Pencatatan Keuangan (4 Pos Kas Terpisah — Anti Pencatatan Ganda) */}
      <div className="bg-white border border-[#E5E5E3] rounded-md p-4 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EAEAEA]">
          <div className="flex items-center gap-2">
            <Wallet className="w-4 h-4 text-[#1D4ED8]" />
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#252525]">
                Pembukuan Alokasi Kas Rekonsiliasi Terintegrasi
              </h4>
              <p className="text-[11px] text-[#787774]">
                Membedakan secara tegas antara Kas Program asal, Kas Umum WIJNA, Dana WIJNA – Kas Rekonsiliasi, dan Kewajiban Pembayaran kepada Pemohon (1 entri per Nomor CA).
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="p-3 rounded-md border border-emerald-200 bg-emerald-50/40">
            <div className="text-[11px] font-semibold text-emerald-900">
              1. Pengembalian ke Kas Program
            </div>
            <div className="text-sm font-bold font-mono text-emerald-900 mt-1">
              {formatRupiah(accountingBuckets.kasProgramRequired)}
            </div>
            <div className="text-[11px] text-emerald-800 mt-0.5">
              Sudah kembali: {formatRupiah(accountingBuckets.kasProgramCompleted)} · Sisa:{' '}
              {formatRupiah(accountingBuckets.kasProgramOutstanding)}
            </div>
          </div>

          <div className="p-3 rounded-md border border-sky-200 bg-sky-50/40">
            <div className="text-[11px] font-semibold text-sky-900">2. Kas Umum WIJNA</div>
            <div className="text-sm font-bold font-mono text-sky-900 mt-1">
              {formatRupiah(accountingBuckets.kasUmumAllocated)}
            </div>
            <div className="text-[11px] text-sky-800 mt-0.5">
              Alokasi otomatis sisa uang muka &lt; {formatRupiah(activeMinAmount)}
            </div>
          </div>

          <div className="p-3 rounded-md border border-indigo-200 bg-indigo-50/40">
            <div className="text-[11px] font-semibold text-indigo-900">
              3. Dana WIJNA – Kas Rekonsiliasi
            </div>
            <div className="text-sm font-bold font-mono text-indigo-900 mt-1">
              {formatRupiah(accountingBuckets.kasRekonsiliasiAllocated)}
            </div>
            <div className="text-[11px] text-indigo-800 mt-0.5">
              Alokasi otomatis kekurangan &lt; {formatRupiah(activeMinAmount)}
            </div>
          </div>

          <div className="p-3 rounded-md border border-rose-200 bg-rose-50/40">
            <div className="text-[11px] font-semibold text-rose-900">
              4. Kewajiban Pembayaran Pemohon
            </div>
            <div className="text-sm font-bold font-mono text-rose-900 mt-1">
              {formatRupiah(accountingBuckets.pembayaranPemohonRequired)}
            </div>
            <div className="text-[11px] text-rose-800 mt-0.5">
              Sudah dibayar: {formatRupiah(accountingBuckets.pembayaranPemohonCompleted)} · Sisa:{' '}
              {formatRupiah(accountingBuckets.pembayaranPemohonOutstanding)}
            </div>
          </div>
        </div>

        {/* Buku Besar Rekonsiliasi per Cash Advance */}
        {activeLedgerWithAllocation.length > 0 && (
          <div className="overflow-x-auto border border-[#E5E5E3] rounded-sm">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F7F7F5] border-b border-[#E5E5E3] text-[11px] font-semibold text-[#5F5E5B]">
                  <th className="py-2 px-3">Ref. Nomor CA</th>
                  <th className="py-2 px-3">Kas Program Asal</th>
                  <th className="py-2 px-3 text-right">Net Balance</th>
                  <th className="py-2 px-3">Akun Tujuan Alokasi</th>
                  <th className="py-2 px-3">Status Pembukuan</th>
                  <th className="py-2 px-3">Jejak Koreksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFEFED]">
                {activeLedgerWithAllocation.slice(0, 25).map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#FAFAF9]">
                    <td className="py-2 px-3 font-mono font-semibold text-[#1D4ED8]">
                      {entry.advanceNumber}
                    </td>
                    <td className="py-2 px-3 text-[#252525]">{entry.sourceCashName}</td>
                    <td
                      className={`py-2 px-3 text-right font-mono font-bold ${
                        entry.netBalance > 0
                          ? 'text-emerald-700'
                          : entry.netBalance < 0
                            ? 'text-rose-700'
                            : 'text-[#252525]'
                      }`}
                    >
                      {entry.netBalance < 0
                        ? `-${formatRupiah(Math.abs(entry.netBalance))}`
                        : entry.netBalance > 0
                          ? `+${formatRupiah(entry.netBalance)}`
                          : 'Rp 0'}
                    </td>
                    <td className="py-2 px-3 font-medium text-[#252525]">
                      {entry.allocationTargetLabel}
                    </td>
                    <td className="py-2 px-3 text-[11px]">
                      <span className="font-semibold text-[#252525]">{entry.reconciliationStatus}</span>
                      {entry.settlementReference && (
                        <span className="block font-mono text-emerald-700">
                          Ref: {entry.settlementReference}
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-[11px] text-[#787774]">
                      {(entry.correctionHistory || []).length > 0
                        ? `${entry.correctionHistory!.length}x koreksi audit`
                        : 'Normal'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Recent Finance Reconciliation Audit Trail */}
        {auditLogs.length > 0 && (
          <div className="pt-2 border-t border-[#EAEAEA] space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#5F5E5B]">
              Jejak Audit Rekonsiliasi &amp; Pengaturan Finance Terbaru
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {auditLogs.slice(0, 12).map((log) => (
                <div
                  key={log.id}
                  className="p-2 rounded bg-[#FAFAF9] border border-[#EFEFED] text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1"
                >
                  <div>
                    <span className="font-semibold text-[#252525]">{log.action}</span>{' '}
                    <span className="text-[#787774]">oleh {log.actorName}</span>
                    <div className="text-[#5F5E5B] mt-0.5">{log.details}</div>
                  </div>
                  <span className="font-mono text-[10.5px] text-[#787774] shrink-0">
                    {formatDateTime(log.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
