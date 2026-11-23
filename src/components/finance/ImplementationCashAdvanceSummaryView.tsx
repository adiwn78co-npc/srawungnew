import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Layers,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  CashAdvanceRecord,
  CashReconciliationLedgerEntry,
  FinanceReconciliationSettings,
  Program,
  Tor,
  User,
} from '../../types/index.js';
import { api } from '../../lib/api.js';
import { formatRupiah } from '../../lib/terbilang.js';
import {
  buildImplementationCashAdvanceSummary,
  DEFAULT_MINIMUM_RECONCILIATION_AMOUNT,
  type ImplementationCashAdvanceItemView,
  type ImplementationSummaryRow,
} from '../../lib/cashAdvanceReconciliation.js';

interface ImplementationCashAdvanceSummaryViewProps {
  currentUser: User | null;
  onInspectCashAdvance?: (ca: CashAdvanceRecord) => void;
  onOpenFinanceSettings?: () => void;
  onRefreshParent?: () => void;
}

function formatSignedRupiah(val: number): string {
  if (!val || val === 0) return 'Rp 0';
  return val < 0 ? `-${formatRupiah(Math.abs(val))}` : `+${formatRupiah(val)}`;
}

function formatShortDate(dateStr?: string): string {
  if (!dateStr) return '-';
  return String(dateStr).slice(0, 10);
}

export const ImplementationCashAdvanceSummaryView: React.FC<
  ImplementationCashAdvanceSummaryViewProps
> = ({ currentUser, onInspectCashAdvance, onOpenFinanceSettings, onRefreshParent }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const [settings, setSettings] = useState<FinanceReconciliationSettings | null>(null);
  const [ledgerEntries, setLedgerEntries] = useState<CashReconciliationLedgerEntry[]>([]);
  const [cashAdvances, setCashAdvances] = useState<CashAdvanceRecord[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [tors, setTors] = useState<Tor[]>([]);
  const [cashAdvanceSummaries, setCashAdvanceSummaries] = useState<Record<string, any>>({});

  // Filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [filterProgramKey, setFilterProgramKey] = useState('all');
  const [filterRequester, setFilterRequester] = useState('all');
  const [filterCaStatus, setFilterCaStatus] = useState('all');
  const [filterReconStatus, setFilterReconStatus] = useState('all');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState('all');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');

  // Selected implementation for drill-down view
  const [selectedImplementationKey, setSelectedImplementationKey] = useState<string | null>(null);

  // Settle Modal state
  const [settlingItem, setSettlingItem] = useState<ImplementationCashAdvanceItemView | null>(null);
  const [settlementReference, setSettlementReference] = useState('');
  const [settlementNotes, setSettlementNotes] = useState('');
  const [settledDate, setSettledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [submittingSettle, setSubmittingSettle] = useState(false);

  // Correction Modal state
  const [correctingItem, setCorrectingItem] = useState<ImplementationCashAdvanceItemView | null>(
    null
  );
  const [correctionRealizedInput, setCorrectionRealizedInput] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const [correctionResetSettlement, setCorrectionResetSettlement] = useState(false);
  const [submittingCorrection, setSubmittingCorrection] = useState(false);

  const canManageSettlement =
    currentUser?.role === 'finance' ||
    currentUser?.role === 'director' ||
    currentUser?.role === 'system_admin' ||
    (currentUser?.roleTitle || '').toLowerCase().includes('finance');

  const fetchSummaryData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getFinanceImplementationSummary();
      setSettings(res.settings);
      setLedgerEntries(res.ledgerEntries || []);
      setCashAdvances(res.cashAdvances || []);
      setPrograms(res.programs || []);
      setTors(res.tors || []);
      setCashAdvanceSummaries(res.cashAdvanceSummaries || {});
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat data ringkasan Cash Advance per implementasi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSummaryData();
  }, [fetchSummaryData]);

  const minimumReconciliationAmount =
    settings?.minimumReconciliationAmount ?? DEFAULT_MINIMUM_RECONCILIATION_AMOUNT;

  // Build full unfiltered dataset first to populate dropdown filter options accurately
  const unfilteredDataset = useMemo(
    () =>
      buildImplementationCashAdvanceSummary({
        cashAdvances,
        programs,
        tors,
        cashAdvanceSummaries,
        ledgerEntries,
        minimumReconciliationAmount,
      }),
    [cashAdvances, programs, tors, cashAdvanceSummaries, ledgerEntries, minimumReconciliationAmount]
  );

  const programOptions = useMemo(
    () =>
      unfilteredDataset.implementations.map((impl) => ({
        key: impl.implementationKey,
        name: impl.implementationName,
      })),
    [unfilteredDataset.implementations]
  );

  const requesterOptions = useMemo(() => {
    const names = new Set<string>();
    for (const item of unfilteredDataset.allItems) {
      if (item.cashAdvance.requesterName) {
        names.add(item.cashAdvance.requesterName.trim());
      }
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [unfilteredDataset.allItems]);

  // Apply filters cleanly at the Cash Advance item level, then re-group so totals & exports always match active filters
  const filteredCashAdvances = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matchedIds = new Set<string>();

    for (const item of unfilteredDataset.allItems) {
      const ca = item.cashAdvance;
      if (filterProgramKey !== 'all' && item.implementationKey !== filterProgramKey) continue;
      if (filterRequester !== 'all' && ca.requesterName.trim() !== filterRequester) continue;
      if (filterCaStatus !== 'all' && ca.status !== filterCaStatus) continue;
      if (filterReconStatus !== 'all' && item.reconciliation.reconciliationStatus !== filterReconStatus)
        continue;
      if (filterPaymentStatus !== 'all' && item.reconciliation.paymentStatus !== filterPaymentStatus)
        continue;

      const txDate = formatShortDate(ca.requestDate || ca.createdAt);
      if (filterDateFrom && txDate !== '-' && txDate < filterDateFrom) continue;
      if (filterDateTo && txDate !== '-' && txDate > filterDateTo) continue;

      if (q) {
        const hay = `${item.implementationName} ${item.implementationCode} ${ca.advanceNumber} ${ca.torNumber} ${ca.requesterName} ${ca.activityTitle} ${item.reconciliation.allocationTargetLabel}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      matchedIds.add(ca.id);
    }

    return cashAdvances.filter((ca) => matchedIds.has(ca.id));
  }, [
    unfilteredDataset.allItems,
    cashAdvances,
    searchQuery,
    filterProgramKey,
    filterRequester,
    filterCaStatus,
    filterReconStatus,
    filterPaymentStatus,
    filterDateFrom,
    filterDateTo,
  ]);

  const filteredDataset = useMemo(
    () =>
      buildImplementationCashAdvanceSummary({
        cashAdvances: filteredCashAdvances,
        programs,
        tors,
        cashAdvanceSummaries,
        ledgerEntries,
        minimumReconciliationAmount,
      }),
    [
      filteredCashAdvances,
      programs,
      tors,
      cashAdvanceSummaries,
      ledgerEntries,
      minimumReconciliationAmount,
    ]
  );

  const selectedImplementation: ImplementationSummaryRow | null = useMemo(() => {
    if (!selectedImplementationKey) return null;
    return (
      filteredDataset.implementations.find(
        (impl) => impl.implementationKey === selectedImplementationKey
      ) ||
      unfilteredDataset.implementations.find(
        (impl) => impl.implementationKey === selectedImplementationKey
      ) ||
      null
    );
  }, [selectedImplementationKey, filteredDataset.implementations, unfilteredDataset.implementations]);

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
      filterProgramKey !== 'all' ||
      filterRequester !== 'all' ||
      filterCaStatus !== 'all' ||
      filterReconStatus !== 'all' ||
      filterPaymentStatus !== 'all' ||
      filterDateFrom ||
      filterDateTo
  );

  const resetAllFilters = () => {
    setSearchQuery('');
    setFilterProgramKey('all');
    setFilterRequester('all');
    setFilterCaStatus('all');
    setFilterReconStatus('all');
    setFilterPaymentStatus('all');
    setFilterDateFrom('');
    setFilterDateTo('');
  };

  // =========================================================================
  // EXPORT EXCEL (.xlsx) & PDF (Overall or Single Implementation)
  // =========================================================================

  const handleExportExcel = (targetImpl?: ImplementationSummaryRow) => {
    const implList = targetImpl ? [targetImpl] : filteredDataset.implementations;
    const caItems = targetImpl ? targetImpl.items : filteredDataset.allItems;

    const wb = XLSX.utils.book_new();

    const summarySheetRows = implList.map((impl, idx) => ({
      No: idx + 1,
      'Kode Program': impl.implementationCode || '-',
      'Nama Implementasi / Program': impl.implementationName,
      'Periode Implementasi': impl.periodLabel,
      'Jumlah CA': impl.totalCashAdvanceCount,
      'Total Cash Advance (Rp)': impl.totalCashAdvanceAmount,
      'Total Realisasi Belanja (Rp)': impl.totalRealizedAmount,
      'Net Balance (Rp)': impl.totalNetBalance,
      'Wajib Dikembalikan ke Kas Program (Rp)': impl.totalReturnRequired,
      'Sudah Dikembalikan (Rp)': impl.totalReturnCompleted,
      'Masih Harus Dikembalikan (Rp)': impl.totalReturnOutstanding,
      'Kekurangan Wajib Dibayarkan WIJNA (Rp)': impl.totalPaymentRequired,
      'Sudah Dibayarkan ke Pemohon (Rp)': impl.totalPaymentCompleted,
      'Masih Harus Dibayarkan (Rp)': impl.totalPaymentOutstanding,
      'Alokasi Reconciliation (Rp)': impl.totalGeneralCashAllocated,
      'Alokasi Kas Rekonsiliasi WIJNA (Rp)': impl.totalReconciliationCashAllocated,
      'Progres Penyelesaian (%)': impl.completionPercent,
      'Status Implementasi': impl.status,
    }));

    const detailSheetRows = caItems.map((item, idx) => ({
      No: idx + 1,
      'Implementasi / Program': item.implementationName,
      'No. Cash Advance': item.cashAdvance.advanceNumber,
      'No. ToR': item.cashAdvance.torNumber || '-',
      Pemohon: item.cashAdvance.requesterName,
      'Tanggal Pengajuan': formatShortDate(item.cashAdvance.requestDate),
      'Tanggal Pencairan': formatShortDate(item.disbursedDate),
      'Status CA': item.cashAdvance.status,
      'Total Uang Muka (Rp)': item.reconciliation.totalAdvance,
      'Realisasi Belanja (Rp)': item.reconciliation.totalRealized,
      'Net Balance (Rp)': item.reconciliation.netBalance,
      'Minimum Reconciliation Berlaku (Rp)': item.reconciliation.minimumReconciliationAmount,
      'Jenis Penyelesaian': item.reconciliation.settlementTypeLabel,
      Penyelesaian: item.reconciliation.allocationTargetLabel,
      'Nominal Kewajiban (Rp)': item.reconciliation.obligationAmount,
      'Status Pengembalian / Pembayaran': item.reconciliation.paymentStatusLabel,
      'Status Rekonsiliasi': item.reconciliation.reconciliationStatus,
      'Referensi Penyelesaian': item.ledgerEntry?.settlementReference || '-',
    }));

    const wsSummary = XLSX.utils.json_to_sheet(summarySheetRows);
    const wsDetail = XLSX.utils.json_to_sheet(detailSheetRows);
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Implementasi');
    XLSX.utils.book_append_sheet(wb, wsDetail, 'Detail Cash Advance');

    const dateTag = new Date().toISOString().slice(0, 10);
    const safeName = targetImpl
      ? `Ringkasan_CA_${targetImpl.implementationName.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 32)}_${dateTag}.xlsx`
      : `Ringkasan_CA_Semua_Implementasi_${dateTag}.xlsx`;
    XLSX.writeFile(wb, safeName);
  };

  const handleExportPdf = (targetImpl?: ImplementationSummaryRow) => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const margin = 12;
    let y = 14;

    const addHeader = () => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.text(
        targetImpl
          ? `RINGKASAN CASH ADVANCE & REALISASI BELANJA — ${targetImpl.implementationName}`
          : 'RINGKASAN CASH ADVANCE & REALISASI BELANJA PER IMPLEMENTASI (WIJNA)',
        margin,
        y
      );
      y += 5.5;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      const periodText =
        filterDateFrom || filterDateTo
          ? `Periode Filter: ${filterDateFrom || 'Awal'} s.d. ${filterDateTo || 'Sekarang'}`
          : 'Periode Filter: Semua Periode';
      doc.text(
        `Dicetak: ${new Date().toLocaleString('id-ID')}  |  Standar Minimum Reconciliation Amount: ${formatRupiah(minimumReconciliationAmount)}  |  ${periodText}`,
        margin,
        y
      );
      y += 4;
      doc.setDrawColor(180, 180, 180);
      doc.line(margin, y, pageWidth - margin, y);
      y += 5;
    };

    const ensureSpace = (neededMm: number) => {
      if (y + neededMm > pageHeight - 12) {
        doc.addPage();
        y = 14;
        addHeader();
      }
    };

    addHeader();

    const summaryTotals = targetImpl
      ? {
          totalCa: targetImpl.totalCashAdvanceAmount,
          totalRealized: targetImpl.totalRealizedAmount,
          netBalance: targetImpl.totalNetBalance,
          returnCompleted: targetImpl.totalReturnCompleted,
          returnOutstanding: targetImpl.totalReturnOutstanding,
          paymentOutstanding: targetImpl.totalPaymentOutstanding,
          generalCash: targetImpl.totalGeneralCashAllocated,
          reconCash: targetImpl.totalReconciliationCashAllocated,
          unfinished: targetImpl.unfinishedCashAdvanceCount,
        }
      : {
          totalCa: filteredDataset.totals.totalCashAdvanceAmount,
          totalRealized: filteredDataset.totals.totalRealizedAmount,
          netBalance: filteredDataset.totals.totalNetBalance,
          returnCompleted: filteredDataset.totals.totalReturnCompleted,
          returnOutstanding: filteredDataset.totals.totalReturnOutstanding,
          paymentOutstanding: filteredDataset.totals.totalPaymentOutstanding,
          generalCash: filteredDataset.totals.totalGeneralCashAllocated,
          reconCash: filteredDataset.totals.totalReconciliationCashAllocated,
          unfinished: filteredDataset.totals.unfinishedTransactionsCount,
        };

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.text('Ringkasan Keuangan Utama:', margin, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.text(
      `Total CA: ${formatRupiah(summaryTotals.totalCa)}   |   Realisasi: ${formatRupiah(summaryTotals.totalRealized)}   |   Net Balance: ${formatSignedRupiah(summaryTotals.netBalance)}   |   Reconciliation: ${formatRupiah(summaryTotals.generalCash)}   |   Kas Rekonsiliasi: ${formatRupiah(summaryTotals.reconCash)}`,
      margin,
      y
    );
    y += 4.5;
    doc.text(
      `Sudah Dikembalikan: ${formatRupiah(summaryTotals.returnCompleted)}   |   Masih Harus Dikembalikan: ${formatRupiah(summaryTotals.returnOutstanding)}   |   Kekurangan Harus Dibayarkan: ${formatRupiah(summaryTotals.paymentOutstanding)}   |   Transaksi Belum Selesai: ${summaryTotals.unfinished}`,
      margin,
      y
    );
    y += 7;

    if (!targetImpl) {
      // Overall Implementation Summary Table
      const cols = [
        { label: 'Implementasi / Program', x: margin, w: 68 },
        { label: 'CA', x: margin + 68, w: 12 },
        { label: 'Total CA', x: margin + 80, w: 32 },
        { label: 'Realisasi', x: margin + 112, w: 32 },
        { label: 'Net Balance', x: margin + 144, w: 32 },
        { label: 'Wajib Kembali', x: margin + 176, w: 32 },
        { label: 'Wajib Bayar', x: margin + 208, w: 30 },
        { label: 'Status', x: margin + 238, w: 35 },
      ];

      doc.setFillColor(235, 238, 244);
      doc.rect(margin, y - 3.5, pageWidth - margin * 2, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      for (const c of cols) doc.text(c.label, c.x + 1, y);
      y += 5;

      doc.setFont('helvetica', 'normal');
      for (const impl of filteredDataset.implementations) {
        ensureSpace(7);
        doc.text(impl.implementationName.slice(0, 38), cols[0].x + 1, y);
        doc.text(String(impl.totalCashAdvanceCount), cols[1].x + 1, y);
        doc.text(formatRupiah(impl.totalCashAdvanceAmount), cols[2].x + 1, y);
        doc.text(formatRupiah(impl.totalRealizedAmount), cols[3].x + 1, y);
        doc.text(formatSignedRupiah(impl.totalNetBalance), cols[4].x + 1, y);
        doc.text(formatRupiah(impl.totalReturnOutstanding), cols[5].x + 1, y);
        doc.text(formatRupiah(impl.totalPaymentOutstanding), cols[6].x + 1, y);
        doc.text(impl.status, cols[7].x + 1, y);
        y += 5.5;
      }
    } else {
      // Single Implementation Detailed Cash Advances Table
      const cols = [
        { label: 'No. CA', x: margin, w: 36 },
        { label: 'Pemohon', x: margin + 36, w: 34 },
        { label: 'Tgl Cair', x: margin + 70, w: 22 },
        { label: 'Uang Muka', x: margin + 92, w: 30 },
        { label: 'Realisasi', x: margin + 122, w: 30 },
        { label: 'Net Balance', x: margin + 152, w: 30 },
        { label: 'Penyelesaian', x: margin + 182, w: 48 },
        { label: 'Status', x: margin + 230, w: 43 },
      ];

      doc.setFillColor(235, 238, 244);
      doc.rect(margin, y - 3.5, pageWidth - margin * 2, 6, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      for (const c of cols) doc.text(c.label, c.x + 1, y);
      y += 5;

      doc.setFont('helvetica', 'normal');
      for (const item of targetImpl.items) {
        ensureSpace(7);
        doc.text((item.cashAdvance.advanceNumber || '-').slice(0, 20), cols[0].x + 1, y);
        doc.text((item.cashAdvance.requesterName || '-').slice(0, 18), cols[1].x + 1, y);
        doc.text(formatShortDate(item.disbursedDate), cols[2].x + 1, y);
        doc.text(formatRupiah(item.reconciliation.totalAdvance), cols[3].x + 1, y);
        doc.text(formatRupiah(item.reconciliation.totalRealized), cols[4].x + 1, y);
        doc.text(formatSignedRupiah(item.reconciliation.netBalance), cols[5].x + 1, y);
        doc.text(item.reconciliation.allocationTargetLabel.slice(0, 28), cols[6].x + 1, y);
        doc.text(item.reconciliation.paymentStatusLabel.slice(0, 25), cols[7].x + 1, y);
        y += 5.5;
      }
    }

    const dateTag = new Date().toISOString().slice(0, 10);
    const filename = targetImpl
      ? `Ringkasan_CA_${targetImpl.implementationName.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 30)}_${dateTag}.pdf`
      : `Ringkasan_CA_Per_Implementasi_${dateTag}.pdf`;
    doc.save(filename);
  };

  // =========================================================================
  // SETTLEMENT CONFIRMATION & FORMAL CORRECTION HANDLERS
  // =========================================================================

  const handleOpenSettleModal = (item: ImplementationCashAdvanceItemView) => {
    setSettlingItem(item);
    setSettlementReference(item.ledgerEntry?.settlementReference || '');
    setSettlementNotes(item.ledgerEntry?.settlementNotes || '');
    setSettledDate(new Date().toISOString().slice(0, 10));
  };

  const handleConfirmSettle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settlingItem) return;
    setSubmittingSettle(true);
    setFeedback(null);
    try {
      const res = await api.settleCashReconciliation(settlingItem.cashAdvance.id, {
        settlementReference: settlementReference.trim(),
        settlementNotes: settlementNotes.trim(),
        settledDate,
      });
      setFeedback({ type: 'success', text: res.message });
      setSettlingItem(null);
      await fetchSummaryData();
      onRefreshParent?.();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal mengonfirmasi penyelesaian transaksi.',
      });
    } finally {
      setSubmittingSettle(false);
    }
  };

  const handleOpenCorrectionModal = (item: ImplementationCashAdvanceItemView) => {
    setCorrectingItem(item);
    setCorrectionRealizedInput(String(item.reconciliation.totalRealized));
    setCorrectionReason('');
    setCorrectionResetSettlement(false);
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingItem) return;
    const numericVal = Number(correctionRealizedInput.replace(/[^0-9.-]/g, ''));
    if (!Number.isFinite(numericVal) || numericVal < 0) {
      setFeedback({ type: 'error', text: 'Nominal realisasi hasil koreksi harus valid (>= Rp 0).' });
      return;
    }
    if (correctionReason.trim().length < 5) {
      setFeedback({
        type: 'error',
        text: 'Alasan koreksi wajib diisi minimal 5 karakter untuk jejak audit.',
      });
      return;
    }
    setSubmittingCorrection(true);
    setFeedback(null);
    try {
      const res = await api.correctCashReconciliation(correctingItem.cashAdvance.id, {
        newRealizedAmount: Math.round(numericVal),
        reason: correctionReason.trim(),
        resetSettlementStatus: correctionResetSettlement,
      });
      setFeedback({ type: 'success', text: res.message });
      setCorrectingItem(null);
      await fetchSummaryData();
      onRefreshParent?.();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Gagal mencatat koreksi rekonsiliasi.',
      });
    } finally {
      setSubmittingCorrection(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    if (status === 'Selesai') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="w-3 h-3" />
          Selesai
        </span>
      );
    }
    if (status === 'Menunggu Rekonsiliasi') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <Clock className="w-3 h-3" />
          Menunggu Rekonsiliasi
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
        Belum Selesai
      </span>
    );
  };

  const renderPaymentBadge = (item: ImplementationCashAdvanceItemView) => {
    const st = item.reconciliation.paymentStatus;
    if (st === 'SUDAH_DIKEMBALIKAN' || st === 'SUDAH_DIBAYARKAN' || st === 'SEIMBANG') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded-sm text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          {item.reconciliation.paymentStatusLabel}
        </span>
      );
    }
    if (st === 'SELESAI_OTOMATIS') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded-sm text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
          {item.reconciliation.paymentStatusLabel}
        </span>
      );
    }
    if (st === 'MENUNGGU_PENGEMBALIAN') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded-sm text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-300">
          Wajib Dikembalikan
        </span>
      );
    }
    if (st === 'MENUNGGU_PEMBAYARAN') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded-sm text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
          Wajib Dibayarkan
        </span>
      );
    }
    return (
      <span className="inline-flex px-2 py-0.5 rounded-sm text-[11px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
        Menunggu Realisasi
      </span>
    );
  };

  const { totals } = filteredDataset;

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="bg-white border border-[#E5E5E3] rounded-md p-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm text-[11px] font-bold uppercase tracking-wider bg-[#EEF3FF] text-[#1D4ED8] border border-[#C7D7FE]">
                <Layers className="w-3 h-3" />
                RINGKASAN IMPLEMENTASI &amp; REKONSILIASI CA
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-medium bg-[#F7F7F5] text-[#252525] border border-[#E5E5E3]">
                Minimum Reconciliation Amount:{' '}
                <strong className="font-mono">{formatRupiah(minimumReconciliationAmount)}</strong>
              </span>
              {onOpenFinanceSettings && (
                <button
                  type="button"
                  onClick={onOpenFinanceSettings}
                  className="text-[11px] font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Atur Batas Minimum →
                </button>
              )}
            </div>
            <h3 className="text-base font-bold text-[#252525] mt-1">
              Ringkasan Cash Advance &amp; Realisasi Belanja per Implementasi
            </h3>
            <p className="text-xs text-[#787774] mt-0.5">
              Seluruh angka dihitung otomatis dari transaksi Cash Advance &amp; Realisasi Belanja pada database MySQL (tanpa input manual &amp; tanpa pencatatan ganda).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExportExcel(selectedImplementation || undefined)}
              disabled={filteredDataset.allItems.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportPdf(selectedImplementation || undefined)}
              disabled={filteredDataset.allItems.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-semibold bg-[#252525] hover:bg-[#37352F] text-white disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export PDF</span>
            </button>
            <button
              type="button"
              onClick={fetchSummaryData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-xs font-medium bg-white hover:bg-[#F7F7F5] text-[#252525] border border-[#D4D4D0] cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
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
            className="text-current opacity-70 hover:opacity-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 rounded-md border border-rose-200 bg-rose-50 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* ===================================================================== */}
      {/* DRILL-DOWN VIEW: DETAIL PER IMPLEMENTASI                              */}
      {/* ===================================================================== */}
      {selectedImplementation ? (
        <div className="space-y-4">
          <div className="bg-white border border-[#E5E5E3] rounded-md p-4 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#EAEAEA]">
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setSelectedImplementationKey(null)}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Ringkasan Semua Implementasi</span>
                </button>
                <div className="flex items-center gap-2 flex-wrap">
                  <h4 className="text-base font-bold text-[#252525]">
                    {selectedImplementation.implementationName}
                  </h4>
                  {selectedImplementation.implementationCode && (
                    <span className="px-2 py-0.5 rounded-sm bg-[#F7F7F5] border border-[#E5E5E3] font-mono text-[11px] text-[#5F5E5B]">
                      {selectedImplementation.implementationCode}
                    </span>
                  )}
                  {renderStatusBadge(selectedImplementation.status)}
                </div>
                <p className="text-xs text-[#787774]">
                  Periode: <strong>{selectedImplementation.periodLabel}</strong> · Donor:{' '}
                  <strong>{selectedImplementation.donorName}</strong> · Jumlah Cash Advance:{' '}
                  <strong>{selectedImplementation.totalCashAdvanceCount} transaksi</strong> (
                  {selectedImplementation.completedCashAdvanceCount} selesai,{' '}
                  {selectedImplementation.unfinishedCashAdvanceCount} belum selesai)
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleExportExcel(selectedImplementation)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel Implementasi</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportPdf(selectedImplementation)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-sm text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-200 hover:bg-slate-200 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>PDF Implementasi</span>
                </button>
              </div>
            </div>

            {/* Complete 12-Metric Implementation Financial Breakdown (2 balanced rows of 4 cards) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-3 rounded-md border border-[#E5E5E3] bg-[#FAFAF9]">
                <div className="text-[11px] font-medium text-[#787774]">
                  Total Cash Advance Diberikan
                </div>
                <div className="text-sm font-bold font-mono text-[#252525] mt-1">
                  {formatRupiah(selectedImplementation.totalCashAdvanceAmount)}
                </div>
                <div className="text-[11px] text-[#787774] mt-0.5">
                  {selectedImplementation.totalCashAdvanceCount} transaksi aktif
                </div>
              </div>

              <div className="p-3 rounded-md border border-[#E5E5E3] bg-[#FAFAF9]">
                <div className="text-[11px] font-medium text-[#787774]">
                  Total Realisasi Belanja
                </div>
                <div className="text-sm font-bold font-mono text-[#1D4ED8] mt-1">
                  {formatRupiah(selectedImplementation.totalRealizedAmount)}
                </div>
                <div className="text-[11px] text-[#787774] mt-0.5">
                  Serapan {selectedImplementation.realizationPercent}% dari uang muka
                </div>
              </div>

              <div className="p-3 rounded-md border border-[#E5E5E3] bg-[#FAFAF9]">
                <div className="text-[11px] font-medium text-[#787774]">Total Net Balance</div>
                <div
                  className={`text-sm font-bold font-mono mt-1 ${
                    selectedImplementation.totalNetBalance > 0
                      ? 'text-emerald-700'
                      : selectedImplementation.totalNetBalance < 0
                        ? 'text-rose-700'
                        : 'text-[#252525]'
                  }`}
                >
                  {formatSignedRupiah(selectedImplementation.totalNetBalance)}
                </div>
                <div className="text-[11px] text-[#787774] mt-0.5">
                  Akumulasi Sisa − Kekurangan
                </div>
              </div>

              <div className="p-3 rounded-md border border-[#E5E5E3] bg-[#FAFAF9]">
                <div className="text-[11px] font-medium text-[#787774]">
                  Alokasi Otomatis WIJNA (&lt; Batas Min.)
                </div>
                <div className="text-xs font-mono text-[#252525] mt-1 space-y-0.5">
                  <div>
                    Reconciliation:{' '}
                    <strong className="text-sky-700">
                      {formatRupiah(selectedImplementation.totalGeneralCashAllocated)}
                    </strong>
                  </div>
                  <div>
                    Kas Rekonsiliasi:{' '}
                    <strong className="text-indigo-700">
                      {formatRupiah(selectedImplementation.totalReconciliationCashAllocated)}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-md border border-emerald-200 bg-emerald-50/40">
                <div className="text-[11px] font-medium text-emerald-800">
                  Wajib Dikembalikan ke Kas Program
                </div>
                <div className="text-sm font-bold font-mono text-emerald-900 mt-1">
                  {formatRupiah(selectedImplementation.totalReturnRequired)}
                </div>
                <div className="text-[11px] text-emerald-700 mt-0.5">
                  Kas asal: {selectedImplementation.implementationName}
                </div>
              </div>

              <div className="p-3 rounded-md border border-[#E5E5E3] bg-white">
                <div className="text-[11px] font-medium text-[#787774]">
                  Status Pengembalian Dana
                </div>
                <div className="text-xs font-mono mt-1 space-y-0.5">
                  <div className="text-emerald-700">
                    Sudah Kembali: <strong>{formatRupiah(selectedImplementation.totalReturnCompleted)}</strong>
                  </div>
                  <div className="text-amber-700">
                    Masih Harus Kembali:{' '}
                    <strong>{formatRupiah(selectedImplementation.totalReturnOutstanding)}</strong>
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-md border border-rose-200 bg-rose-50/40">
                <div className="text-[11px] font-medium text-rose-800">
                  Kekurangan Wajib Dibayarkan WIJNA
                </div>
                <div className="text-sm font-bold font-mono text-rose-900 mt-1">
                  {formatRupiah(selectedImplementation.totalPaymentRequired)}
                </div>
                <div className="text-[11px] text-rose-700 mt-0.5">
                  Sudah dibayar: {formatRupiah(selectedImplementation.totalPaymentCompleted)} · Sisa:{' '}
                  {formatRupiah(selectedImplementation.totalPaymentOutstanding)}
                </div>
              </div>

              <div className="p-3 rounded-md border border-[#E5E5E3] bg-white">
                <div className="text-[11px] font-medium text-[#787774]">Progres Penyelesaian</div>
                <div className="flex items-baseline justify-between mt-1">
                  <span className="text-sm font-bold font-mono text-[#252525]">
                    {selectedImplementation.completionPercent}%
                  </span>
                  <span className="text-[11px] text-[#787774]">
                    {selectedImplementation.completedCashAdvanceCount}/
                    {selectedImplementation.totalCashAdvanceCount} CA
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#EAEAEA] rounded-full overflow-hidden mt-1.5">
                  <div
                    className="h-full bg-emerald-600 rounded-full transition-all"
                    style={{ width: `${selectedImplementation.completionPercent}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Detail Table: Daftar Cash Advance Terkait Implementasi */}
          <div className="bg-white border border-[#E5E5E3] rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#EAEAEA] flex items-center justify-between">
              <h5 className="text-xs font-bold uppercase tracking-wider text-[#252525]">
                Daftar Cash Advance Terkait ({selectedImplementation.items.length})
              </h5>
              <span className="text-[11px] text-[#787774]">
                Klik Detail untuk membuka dokumen lengkap CA; Finance/Direktur dapat mengonfirmasi penyelesaian atau mencatat koreksi resmi.
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#F7F7F5] border-b border-[#E5E5E3] text-[11px] font-semibold text-[#5F5E5B]">
                    <th className="py-2.5 px-3">No. Cash Advance</th>
                    <th className="py-2.5 px-3">Pemohon</th>
                    <th className="py-2.5 px-3">Tgl Pengajuan / Cair</th>
                    <th className="py-2.5 px-3 text-right">Uang Muka</th>
                    <th className="py-2.5 px-3 text-right">Realisasi</th>
                    <th className="py-2.5 px-3 text-right">Net Balance</th>
                    <th className="py-2.5 px-3">Penyelesaian</th>
                    <th className="py-2.5 px-3">Status Pengembalian / Bayar</th>
                    <th className="py-2.5 px-3">Rekonsiliasi</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFEFED]">
                  {selectedImplementation.items.map((item) => {
                    const needsSettle =
                      item.reconciliation.requiresManualSettlement &&
                      !item.reconciliation.isSettled &&
                      item.reconciliation.paymentStatus !== 'MENUNGGU_REALISASI';
                    return (
                      <tr key={item.cashAdvance.id} className="hover:bg-[#FAFAF9]">
                        <td className="py-2.5 px-3">
                          <div className="font-mono font-semibold text-[#1D4ED8]">
                            {item.cashAdvance.advanceNumber}
                          </div>
                          <div className="text-[11px] text-[#787774] truncate max-w-[180px]">
                            {item.cashAdvance.activityTitle || item.cashAdvance.torNumber}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-medium text-[#252525]">
                          {item.cashAdvance.requesterName}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] text-[#5F5E5B]">
                          <div>Ajuan: {formatShortDate(item.cashAdvance.requestDate)}</div>
                          <div>Cair: {formatShortDate(item.disbursedDate)}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[#252525]">
                          {formatRupiah(item.reconciliation.totalAdvance)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-medium text-[#252525]">
                          {formatRupiah(item.reconciliation.totalRealized)}
                        </td>
                        <td
                          className={`py-2.5 px-3 text-right font-mono font-bold ${
                            item.reconciliation.netBalance > 0
                              ? 'text-emerald-700'
                              : item.reconciliation.netBalance < 0
                                ? 'text-rose-700'
                                : 'text-slate-700'
                          }`}
                        >
                          {formatSignedRupiah(item.reconciliation.netBalance)}
                        </td>
                        <td className="py-2.5 px-3 text-[#252525] max-w-[200px]">
                          <div className="font-medium leading-snug">
                            {item.reconciliation.allocationTargetLabel}
                          </div>
                          {item.ledgerEntry?.settlementReference && (
                            <div className="text-[10.5px] text-emerald-700 font-mono">
                              Ref: {item.ledgerEntry.settlementReference}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">{renderPaymentBadge(item)}</td>
                        <td className="py-2.5 px-3">
                          {renderStatusBadge(item.reconciliation.reconciliationStatus)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {onInspectCashAdvance && (
                              <button
                                type="button"
                                onClick={() => onInspectCashAdvance(item.cashAdvance)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-[11px] font-medium bg-white hover:bg-[#F7F7F5] text-[#252525] border border-[#D4D4D0] cursor-pointer"
                                title="Buka Detail Cash Advance"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Detail</span>
                              </button>
                            )}
                            {canManageSettlement && needsSettle && (
                              <button
                                type="button"
                                onClick={() => handleOpenSettleModal(item)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-[11px] font-semibold bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                                title="Konfirmasi Pengembalian / Pembayaran Selesai"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Konfirmasi</span>
                              </button>
                            )}
                            {canManageSettlement && (
                              <button
                                type="button"
                                onClick={() => handleOpenCorrectionModal(item)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-sm text-[11px] font-medium bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 cursor-pointer"
                                title="Koreksi Resmi dengan Jejak Audit"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Koreksi</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* ===================================================================== */
        /* MAIN DASHBOARD VIEW: 7 SUMMARY CARDS + FILTERS + IMPLEMENTATION TABLE */
        /* ===================================================================== */
        <>
          {/* 7 Concise Proportional Summary Cards (Row 1: 4 cards, Row 2: 3 cards) */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-[#E5E5E3] rounded-md p-3.5">
                <div className="text-[11px] font-medium text-[#787774]">Total Cash Advance</div>
                <div className="text-base font-bold font-mono text-[#252525] mt-1">
                  {formatRupiah(totals.totalCashAdvanceAmount)}
                </div>
                <div className="text-[11px] text-[#787774] mt-0.5">
                  {totals.totalCashAdvanceCount} transaksi · {totals.totalImplementations} implementasi
                </div>
              </div>

              <div className="bg-white border border-[#E5E5E3] rounded-md p-3.5">
                <div className="text-[11px] font-medium text-[#787774]">
                  Total Realisasi Belanja
                </div>
                <div className="text-base font-bold font-mono text-[#1D4ED8] mt-1">
                  {formatRupiah(totals.totalRealizedAmount)}
                </div>
                <div className="text-[11px] text-[#787774] mt-0.5">
                  {totals.totalCashAdvanceAmount > 0
                    ? `${Math.round((totals.totalRealizedAmount / totals.totalCashAdvanceAmount) * 1000) / 10}% dari total uang muka`
                    : '0% dari total uang muka'}
                </div>
              </div>

              <div className="bg-white border border-[#E5E5E3] rounded-md p-3.5">
                <div className="text-[11px] font-medium text-[#787774]">Total Net Balance</div>
                <div
                  className={`text-base font-bold font-mono mt-1 ${
                    totals.totalNetBalance > 0
                      ? 'text-emerald-700'
                      : totals.totalNetBalance < 0
                        ? 'text-rose-700'
                        : 'text-[#252525]'
                  }`}
                >
                  {formatSignedRupiah(totals.totalNetBalance)}
                </div>
                <div className="text-[11px] text-[#787774] mt-0.5">
                  Reconciliation: {formatRupiah(totals.totalGeneralCashAllocated)} · Kas Rekonsiliasi:{' '}
                  {formatRupiah(totals.totalReconciliationCashAllocated)}
                </div>
              </div>

              <div className="bg-white border border-emerald-200 rounded-md p-3.5 bg-emerald-50/30">
                <div className="text-[11px] font-medium text-emerald-800">
                  Total Dana Sudah Dikembalikan
                </div>
                <div className="text-base font-bold font-mono text-emerald-900 mt-1">
                  {formatRupiah(totals.totalReturnCompleted)}
                </div>
                <div className="text-[11px] text-emerald-700 mt-0.5">
                  Dari total wajib kembali {formatRupiah(totals.totalReturnRequired)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white border border-amber-200 rounded-md p-3.5 bg-amber-50/30">
                <div className="text-[11px] font-medium text-amber-900">
                  Total Dana Masih Harus Dikembalikan
                </div>
                <div className="text-base font-bold font-mono text-amber-900 mt-1">
                  {formatRupiah(totals.totalReturnOutstanding)}
                </div>
                <div className="text-[11px] text-amber-800 mt-0.5">
                  Wajib kembali ke Kas Program asal (≥ {formatRupiah(minimumReconciliationAmount)})
                </div>
              </div>

              <div className="bg-white border border-rose-200 rounded-md p-3.5 bg-rose-50/30">
                <div className="text-[11px] font-medium text-rose-800">
                  Total Kekurangan Harus Dibayarkan
                </div>
                <div className="text-base font-bold font-mono text-rose-900 mt-1">
                  {formatRupiah(totals.totalPaymentOutstanding)}
                </div>
                <div className="text-[11px] text-rose-700 mt-0.5">
                  Kewajiban WIJNA kepada pemohon (sudah dibayar:{' '}
                  {formatRupiah(totals.totalPaymentCompleted)})
                </div>
              </div>

              <div className="bg-white border border-[#E5E5E3] rounded-md p-3.5">
                <div className="text-[11px] font-medium text-[#787774]">
                  Jumlah Transaksi Belum Selesai
                </div>
                <div className="text-base font-bold font-mono text-[#252525] mt-1">
                  {totals.unfinishedTransactionsCount} Transaksi
                </div>
                <div className="text-[11px] text-[#787774] mt-0.5">
                  Menunggu realisasi, pengembalian, atau pembayaran
                </div>
              </div>
            </div>
          </div>

          {/* Filter & Search Bar */}
          <div className="bg-white border border-[#E5E5E3] rounded-md p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#252525]">
                <Filter className="w-3.5 h-3.5 text-[#787774]" />
                <span>Filter &amp; Pencarian Ringkasan Implementasi</span>
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-[11px] font-semibold text-rose-700 hover:underline cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#9B9A97] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama implementasi / nomor CA..."
                  className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <select
                value={filterProgramKey}
                onChange={(e) => setFilterProgramKey(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
              >
                <option value="all">Semua Implementasi / Program</option>
                {programOptions.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.name}
                  </option>
                ))}
              </select>

              <select
                value={filterRequester}
                onChange={(e) => setFilterRequester(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
              >
                <option value="all">Semua Pemohon</option>
                {requesterOptions.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>

              <select
                value={filterCaStatus}
                onChange={(e) => setFilterCaStatus(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
              >
                <option value="all">Semua Status Cash Advance</option>
                <option value="Draft">Draft</option>
                <option value="Diajukan">Diajukan</option>
                <option value="Diverifikasi Finance">Diverifikasi Finance</option>
                <option value="Disetujui">Disetujui</option>
                <option value="Dicairkan">Dicairkan</option>
                <option value="Perlu Perbaikan">Perlu Perbaikan</option>
                <option value="Ditolak">Ditolak</option>
              </select>

              <select
                value={filterReconStatus}
                onChange={(e) => setFilterReconStatus(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
              >
                <option value="all">Semua Status Rekonsiliasi</option>
                <option value="Selesai">Selesai</option>
                <option value="Menunggu Rekonsiliasi">Menunggu Rekonsiliasi</option>
                <option value="Belum Selesai">Belum Selesai</option>
              </select>

              <select
                value={filterPaymentStatus}
                onChange={(e) => setFilterPaymentStatus(e.target.value)}
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
              >
                <option value="all">Semua Status Pengembalian / Pembayaran</option>
                <option value="MENUNGGU_PENGEMBALIAN">Wajib Dikembalikan ke Kas Program</option>
                <option value="SUDAH_DIKEMBALIKAN">Sudah Dikembalikan ke Kas Program</option>
                <option value="MENUNGGU_PEMBAYARAN">Wajib Dibayarkan kepada Pemohon</option>
                <option value="SUDAH_DIBAYARKAN">Sudah Dibayarkan kepada Pemohon</option>
                <option value="SELESAI_OTOMATIS">Dialokasikan Otomatis (Reconciliation / Kas Rekonsiliasi)</option>
                <option value="SEIMBANG">Seimbang (Rp 0)</option>
                <option value="MENUNGGU_REALISASI">Menunggu Realisasi Belanja</option>
              </select>

              <input
                type="date"
                value={filterDateFrom}
                onChange={(e) => setFilterDateFrom(e.target.value)}
                title="Periode Mulai"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
              />

              <input
                type="date"
                value={filterDateTo}
                onChange={(e) => setFilterDateTo(e.target.value)}
                title="Periode Selesai"
                className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          {/* Tabel Ringkasan per Implementasi */}
          <div className="bg-white border border-[#E5E5E3] rounded-md overflow-hidden">
            <div className="px-4 py-3 border-b border-[#EAEAEA] flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[#252525]">
                Tabel Ringkasan Cash Advance &amp; Realisasi Belanja per Implementasi (
                {filteredDataset.implementations.length})
              </h4>
              <span className="text-[11px] text-[#787774]">
                Klik baris atau tombol Detail untuk meninjau daftar transaksi Cash Advance per implementasi.
              </span>
            </div>

            {loading ? (
              <div className="p-8 text-center text-xs text-[#787774]">
                Memuat data ringkasan implementasi dari MySQL...
              </div>
            ) : filteredDataset.implementations.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#787774]">
                Belum ada transaksi Cash Advance yang sesuai dengan filter saat ini.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F7F7F5] border-b border-[#E5E5E3] text-[11px] font-semibold text-[#5F5E5B]">
                      <th className="py-2.5 px-3">Implementasi / Program</th>
                      <th className="py-2.5 px-3 text-right">Total CA</th>
                      <th className="py-2.5 px-3 text-right">Realisasi Belanja</th>
                      <th className="py-2.5 px-3 text-right">Net Balance</th>
                      <th className="py-2.5 px-3">Kewajiban &amp; Alokasi Kas</th>
                      <th className="py-2.5 px-3">Progres</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EFEFED]">
                    {filteredDataset.implementations.map((impl) => (
                      <tr
                        key={impl.implementationKey}
                        onClick={() => setSelectedImplementationKey(impl.implementationKey)}
                        className="hover:bg-[#FAFAF9] cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-3 max-w-[260px]">
                          <div className="font-semibold text-[#252525] leading-snug">
                            {impl.implementationName}
                          </div>
                          <div className="text-[11px] text-[#787774] mt-0.5">
                            {impl.totalCashAdvanceCount} CA · Periode: {impl.periodLabel}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-medium text-[#252525]">
                          {formatRupiah(impl.totalCashAdvanceAmount)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono">
                          <div className="font-semibold text-[#1D4ED8]">
                            {formatRupiah(impl.totalRealizedAmount)}
                          </div>
                          <div className="text-[10.5px] text-[#787774]">
                            {impl.realizationPercent}%
                          </div>
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono font-bold ${
                            impl.totalNetBalance > 0
                              ? 'text-emerald-700'
                              : impl.totalNetBalance < 0
                                ? 'text-rose-700'
                                : 'text-[#252525]'
                          }`}
                        >
                          {formatSignedRupiah(impl.totalNetBalance)}
                        </td>
                        <td className="py-3 px-3 text-[11px] space-y-0.5">
                          {impl.totalReturnOutstanding > 0 && (
                            <div className="text-amber-800 font-medium">
                              Kembali ke Kas Program:{' '}
                              <span className="font-mono font-bold">
                                {formatRupiah(impl.totalReturnOutstanding)}
                              </span>
                            </div>
                          )}
                          {impl.totalPaymentOutstanding > 0 && (
                            <div className="text-rose-700 font-medium">
                              Bayar ke Pemohon:{' '}
                              <span className="font-mono font-bold">
                                {formatRupiah(impl.totalPaymentOutstanding)}
                              </span>
                            </div>
                          )}
                          {impl.totalGeneralCashAllocated > 0 && (
                            <div className="text-sky-700">
                              Reconciliation:{' '}
                              <span className="font-mono">
                                {formatRupiah(impl.totalGeneralCashAllocated)}
                              </span>
                            </div>
                          )}
                          {impl.totalReconciliationCashAllocated > 0 && (
                            <div className="text-indigo-700">
                              Kas Rekonsiliasi:{' '}
                              <span className="font-mono">
                                {formatRupiah(impl.totalReconciliationCashAllocated)}
                              </span>
                            </div>
                          )}
                          {impl.totalReturnOutstanding === 0 &&
                            impl.totalPaymentOutstanding === 0 &&
                            impl.totalGeneralCashAllocated === 0 &&
                            impl.totalReconciliationCashAllocated === 0 && (
                              <span className="text-[#787774]">Tidak ada kewajiban terbuka</span>
                            )}
                        </td>
                        <td className="py-3 px-3 min-w-[115px]">
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#5F5E5B]">
                            <span>{impl.completionPercent}%</span>
                            <span>
                              {impl.completedCashAdvanceCount}/{impl.totalCashAdvanceCount}
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-[#EAEAEA] rounded-full overflow-hidden mt-1">
                            <div
                              className="h-full bg-emerald-600 rounded-full"
                              style={{ width: `${impl.completionPercent}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-3">{renderStatusBadge(impl.status)}</td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedImplementationKey(impl.implementationKey);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] font-semibold bg-[#F7F7F5] hover:bg-[#EAEAE7] text-[#252525] border border-[#D4D4D0] cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Detail</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ===================================================================== */}
      {/* MODAL: KONFIRMASI PENGEMBALIAN KE KAS PROGRAM / PEMBAYARAN PEMOHON    */}
      {/* ===================================================================== */}
      {settlingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-2xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmSettle}
            className="bg-white rounded-md border border-[#E5E5E3] shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#EAEAEA]">
              <div>
                <h4 className="text-sm font-bold text-[#252525]">
                  {settlingItem.reconciliation.settlementType === 'RETURN_TO_PROGRAM_CASH'
                    ? 'Konfirmasi Pengembalian ke Kas Program'
                    : 'Konfirmasi Pembayaran kepada Pemohon'}
                </h4>
                <p className="text-xs text-[#787774] mt-0.5">
                  {settlingItem.cashAdvance.advanceNumber} · {settlingItem.implementationName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSettlingItem(null)}
                className="text-[#787774] hover:text-[#252525] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-md bg-[#F7F7F5] border border-[#E5E5E3] text-xs space-y-1">
              <div className="flex justify-between">
                <span className="text-[#787774]">Penyelesaian:</span>
                <strong className="text-[#252525]">
                  {settlingItem.reconciliation.allocationTargetLabel}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-[#787774]">Nominal Kewajiban:</span>
                <strong className="font-mono text-[#1D4ED8]">
                  {formatRupiah(settlingItem.reconciliation.obligationAmount)}
                </strong>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#252525] mb-1">
                  Tanggal Penyelesaian
                </label>
                <input
                  type="date"
                  value={settledDate}
                  onChange={(e) => setSettledDate(e.target.value)}
                  required
                  className="w-full px-2.5 py-1.5 border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#252525] mb-1">
                  Nomor Bukti Transfer / Kas (Opsional)
                </label>
                <input
                  type="text"
                  value={settlementReference}
                  onChange={(e) => setSettlementReference(e.target.value)}
                  placeholder="Contoh: TRF-2026-0042 / BKM-019"
                  className="w-full px-2.5 py-1.5 border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#252525] mb-1">
                  Catatan Pembukuan
                </label>
                <textarea
                  rows={2}
                  value={settlementNotes}
                  onChange={(e) => setSettlementNotes(e.target.value)}
                  placeholder="Catatan verifikasi pengembalian / pembayaran..."
                  className="w-full px-2.5 py-1.5 border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA]">
              <button
                type="button"
                onClick={() => setSettlingItem(null)}
                className="px-3 py-1.5 rounded-sm text-xs font-medium bg-white border border-[#D4D4D0] text-[#252525] hover:bg-[#F7F7F5] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submittingSettle}
                className="px-3.5 py-1.5 rounded-sm text-xs font-semibold bg-emerald-700 hover:bg-emerald-800 text-white disabled:opacity-50 cursor-pointer"
              >
                {submittingSettle ? 'Menyimpan...' : 'Konfirmasi Selesai'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: KOREKSI RESMI REKONSILIASI (WAJIB ALASAN & JEJAK AUDIT)        */}
      {/* ===================================================================== */}
      {correctingItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-2xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitCorrection}
            className="bg-white rounded-md border border-[#E5E5E3] shadow-xl max-w-md w-full p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-[#EAEAEA]">
              <div>
                <h4 className="text-sm font-bold text-[#252525] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-600" />
                  <span>Koreksi Resmi Rekonsiliasi Cash Advance</span>
                </h4>
                <p className="text-xs text-[#787774] mt-0.5">
                  {correctingItem.cashAdvance.advanceNumber} · {correctingItem.implementationName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCorrectingItem(null)}
                className="text-[#787774] hover:text-[#252525] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-md bg-amber-50/70 border border-amber-200 text-[11.5px] text-amber-900">
              Setiap perubahan nominal pada transaksi yang telah direkonsiliasi dicatat permanen ke riwayat koreksi &amp; Audit Trail MySQL.
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2 p-2.5 rounded bg-[#F7F7F5] border border-[#E5E5E3]">
                <div>
                  <span className="text-[11px] text-[#787774] block">Total Uang Muka</span>
                  <strong className="font-mono text-[#252525]">
                    {formatRupiah(correctingItem.reconciliation.totalAdvance)}
                  </strong>
                </div>
                <div>
                  <span className="text-[11px] text-[#787774] block">Realisasi Sebelumnya</span>
                  <strong className="font-mono text-[#252525]">
                    {formatRupiah(correctingItem.reconciliation.totalRealized)}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#252525] mb-1">
                  Nominal Realisasi Belanja Baru (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={correctionRealizedInput}
                  onChange={(e) => setCorrectionRealizedInput(e.target.value)}
                  required
                  className="w-full px-2.5 py-1.5 font-mono border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#252525] mb-1">
                  Alasan Koreksi (Wajib untuk Audit)
                </label>
                <textarea
                  rows={3}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  required
                  minLength={5}
                  placeholder="Jelaskan dasar dokumen atau bukti audit atas koreksi nominal ini..."
                  className="w-full px-2.5 py-1.5 border border-[#D4D4D0] rounded-sm focus:outline-none focus:border-[#1D4ED8]"
                />
              </div>

              {correctingItem.reconciliation.isSettled && (
                <label className="flex items-start gap-2 text-[11.5px] text-[#252525] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={correctionResetSettlement}
                    onChange={(e) => setCorrectionResetSettlement(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Buka kembali status penyelesaian (jika nominal kewajiban berubah dan perlu konfirmasi transfer ulang)
                  </span>
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EAEAEA]">
              <button
                type="button"
                onClick={() => setCorrectingItem(null)}
                className="px-3 py-1.5 rounded-sm text-xs font-medium bg-white border border-[#D4D4D0] text-[#252525] hover:bg-[#F7F7F5] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submittingCorrection}
                className="px-3.5 py-1.5 rounded-sm text-xs font-semibold bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-50 cursor-pointer"
              >
                {submittingCorrection ? 'Menyimpan...' : 'Simpan Koreksi Audit'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
