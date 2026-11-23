import type {
  CashAdvanceRecord,
  CashReconciliationAccountCategory,
  CashReconciliationLedgerEntry,
  CashReconciliationOverallStatus,
  CashReconciliationPaymentStatus,
  CashReconciliationSettlementType,
  ComputedCashReconciliation,
  FinanceReconciliationSettings,
  Program,
  Tor,
} from '../types/index.ts';

export const DEFAULT_MINIMUM_RECONCILIATION_AMOUNT = 12500;

export function createDefaultFinanceReconciliationSettings(): FinanceReconciliationSettings {
  return {
    minimumReconciliationAmount: DEFAULT_MINIMUM_RECONCILIATION_AMOUNT,
    updatedAt: new Date().toISOString(),
    updatedByName: 'Sistem WIJNA (Default)',
    approvedByName: 'Standar Awal WIJNA',
    pendingProposal: null,
    history: [],
  };
}

export function normalizeMinimumReconciliationAmount(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_MINIMUM_RECONCILIATION_AMOUNT;
  return Math.round(n);
}

export interface ComputeReconciliationInput {
  totalAdvance: number;
  totalRealized: number;
  grossRemaining?: number;
  grossShortfall?: number;
  minimumReconciliationAmount?: number;
  programName?: string;
  sourceCashName?: string;
  hasRealizationData?: boolean;
  isReportSubmittedOrClosed?: boolean;
  isSettled?: boolean;
}

/**
 * Menghitung Net Balance & Alokasi Kas Otomatis berdasarkan standar WIJNA:
 * Net Balance = Sisa Uang Muka - Kekurangan (= Total Uang Muka - Total Realisasi Belanja)
 */
export function computeCashAdvanceReconciliation(
  input: ComputeReconciliationInput
): ComputedCashReconciliation {
  const totalAdvance = Math.max(0, Math.round(Number(input.totalAdvance) || 0));
  const totalRealized = Math.max(0, Math.round(Number(input.totalRealized) || 0));
  const minAmount = normalizeMinimumReconciliationAmount(
    input.minimumReconciliationAmount ?? DEFAULT_MINIMUM_RECONCILIATION_AMOUNT
  );

  // Jika per-item grossRemaining & grossShortfall tersedia, validasi agar tetap konsisten dengan Net Balance
  const hasExplicitGross =
    typeof input.grossRemaining === 'number' &&
    Number.isFinite(input.grossRemaining) &&
    typeof input.grossShortfall === 'number' &&
    Number.isFinite(input.grossShortfall);

  const rawDiff = totalAdvance - totalRealized;
  const grossRemaining = hasExplicitGross
    ? Math.max(0, Math.round(input.grossRemaining!))
    : rawDiff > 0
      ? rawDiff
      : 0;
  const grossShortfall = hasExplicitGross
    ? Math.max(0, Math.round(input.grossShortfall!))
    : rawDiff < 0
      ? Math.abs(rawDiff)
      : 0;

  // Rumus utama: Net Balance = Sisa Uang Muka - Kekurangan
  const netBalance = hasExplicitGross ? grossRemaining - grossShortfall : rawDiff;
  const absNet = Math.abs(netBalance);

  const sourceProgram = (input.sourceCashName || input.programName || '').trim();
  const sourceCashLabel = sourceProgram
    ? `Kas Program (${sourceProgram})`
    : 'Kas Program Asal';

  const hasRealizationData = input.hasRealizationData !== false;
  const isReportSubmittedOrClosed = input.isReportSubmittedOrClosed !== false;
  const isSettledFlag = Boolean(input.isSettled);

  const direction: 'POSITIVE' | 'NEGATIVE' | 'ZERO' =
    netBalance > 0 ? 'POSITIVE' : netBalance < 0 ? 'NEGATIVE' : 'ZERO';

  let settlementType: CashReconciliationSettlementType = 'BALANCED';
  let settlementTypeLabel = 'Seimbang (Tidak Ada Selisih)';
  let allocationCategory: CashReconciliationAccountCategory = 'NONE';
  let allocationTargetLabel = 'Tidak Ada Alokasi Tambahan';
  let obligationAmount = 0;
  let obligationDirectionLabel = 'Tidak ada pengembalian atau pembayaran tambahan';
  let returnRequiredAmount = 0;
  let paymentRequiredAmount = 0;
  let generalCashAllocatedAmount = 0;
  let reconciliationCashAllocatedAmount = 0;
  let requiresManualSettlement = false;
  let isAutoCompleted = false;

  if (netBalance === 0) {
    settlementType = 'BALANCED';
    settlementTypeLabel = 'Seimbang (Net Balance Rp0)';
    allocationCategory = 'NONE';
    allocationTargetLabel = 'Tidak Ada Alokasi Tambahan';
    obligationAmount = 0;
    obligationDirectionLabel = 'Tidak ada pengembalian maupun pembayaran tambahan';
    isAutoCompleted = true;
  } else if (netBalance > 0 && netBalance < minAmount) {
    settlementType = 'AUTO_ALLOCATED_GENERAL_CASH';
    settlementTypeLabel = 'Alokasi Otomatis — Sisa di Bawah Batas Minimum';
    allocationCategory = 'KAS_UMUM_WIJNA';
    allocationTargetLabel = 'Reconciliation';
    obligationAmount = 0;
    obligationDirectionLabel = `Dialokasikan otomatis ke Reconciliation (Rp ${netBalance.toLocaleString('id-ID')})`;
    generalCashAllocatedAmount = netBalance;
    isAutoCompleted = true;
  } else if (netBalance > 0 && netBalance >= minAmount) {
    settlementType = 'RETURN_TO_PROGRAM_CASH';
    settlementTypeLabel = 'Pengembalian Sisa Uang Muka ke Kas Program';
    allocationCategory = 'KAS_PROGRAM';
    allocationTargetLabel = sourceCashLabel;
    obligationAmount = netBalance;
    obligationDirectionLabel = `Wajib dikembalikan oleh pemohon ke ${sourceCashLabel}`;
    returnRequiredAmount = netBalance;
    requiresManualSettlement = true;
  } else if (netBalance < 0 && absNet < minAmount) {
    settlementType = 'AUTO_ALLOCATED_RECONCILIATION_CASH';
    settlementTypeLabel = 'Alokasi Otomatis — Kekurangan di Bawah Batas Minimum';
    allocationCategory = 'KAS_REKONSILIASI';
    allocationTargetLabel = 'Dana WIJNA – Kas Rekonsiliasi';
    obligationAmount = 0;
    obligationDirectionLabel = `Ditanggung otomatis sebagai Dana WIJNA melalui Kas Rekonsiliasi (Rp ${absNet.toLocaleString('id-ID')})`;
    reconciliationCashAllocatedAmount = absNet;
    isAutoCompleted = true;
  } else {
    // netBalance < 0 && absNet >= minAmount
    settlementType = 'PAY_TO_REQUESTER';
    settlementTypeLabel = 'Kewajiban Pembayaran WIJNA kepada Pemohon';
    allocationCategory = 'PEMBAYARAN_PEMOHON';
    allocationTargetLabel = 'Pembayaran kepada Pemohon';
    obligationAmount = absNet;
    obligationDirectionLabel = 'Wajib dibayarkan WIJNA kepada pemohon';
    paymentRequiredAmount = absNet;
    requiresManualSettlement = true;
  }

  let paymentStatus: CashReconciliationPaymentStatus;
  let paymentStatusLabel: string;
  let reconciliationStatus: CashReconciliationOverallStatus;
  let isSettled = false;

  if (!hasRealizationData) {
    paymentStatus = 'MENUNGGU_REALISASI';
    paymentStatusLabel = 'Menunggu Realisasi Belanja';
    reconciliationStatus = 'Belum Selesai';
    isSettled = false;
  } else if (settlementType === 'BALANCED') {
    paymentStatus = 'SEIMBANG';
    paymentStatusLabel = 'Selesai (Seimbang)';
    reconciliationStatus = isReportSubmittedOrClosed ? 'Selesai' : 'Menunggu Rekonsiliasi';
    isSettled = isReportSubmittedOrClosed;
  } else if (settlementType === 'AUTO_ALLOCATED_GENERAL_CASH') {
    paymentStatus = 'SELESAI_OTOMATIS';
    paymentStatusLabel = 'Dialokasikan ke Reconciliation';
    reconciliationStatus = isReportSubmittedOrClosed ? 'Selesai' : 'Menunggu Rekonsiliasi';
    isSettled = isReportSubmittedOrClosed;
  } else if (settlementType === 'AUTO_ALLOCATED_RECONCILIATION_CASH') {
    paymentStatus = 'SELESAI_OTOMATIS';
    paymentStatusLabel = 'Dialokasikan ke Kas Rekonsiliasi';
    reconciliationStatus = isReportSubmittedOrClosed ? 'Selesai' : 'Menunggu Rekonsiliasi';
    isSettled = isReportSubmittedOrClosed;
  } else if (settlementType === 'RETURN_TO_PROGRAM_CASH') {
    if (isSettledFlag) {
      paymentStatus = 'SUDAH_DIKEMBALIKAN';
      paymentStatusLabel = 'Sudah Dikembalikan ke Kas Program';
      reconciliationStatus = 'Selesai';
      isSettled = true;
    } else {
      paymentStatus = 'MENUNGGU_PENGEMBALIAN';
      paymentStatusLabel = 'Wajib Dikembalikan ke Kas Program';
      reconciliationStatus = 'Menunggu Rekonsiliasi';
      isSettled = false;
    }
  } else {
    // PAY_TO_REQUESTER
    if (isSettledFlag) {
      paymentStatus = 'SUDAH_DIBAYARKAN';
      paymentStatusLabel = 'Sudah Dibayarkan kepada Pemohon';
      reconciliationStatus = 'Selesai';
      isSettled = true;
    } else {
      paymentStatus = 'MENUNGGU_PEMBAYARAN';
      paymentStatusLabel = 'Wajib Dibayarkan kepada Pemohon';
      reconciliationStatus = 'Menunggu Rekonsiliasi';
      isSettled = false;
    }
  }

  const returnCompletedAmount =
    settlementType === 'RETURN_TO_PROGRAM_CASH' && isSettled ? returnRequiredAmount : 0;
  const returnOutstandingAmount = Math.max(0, returnRequiredAmount - returnCompletedAmount);

  const paymentCompletedAmount =
    settlementType === 'PAY_TO_REQUESTER' && isSettled ? paymentRequiredAmount : 0;
  const paymentOutstandingAmount = Math.max(0, paymentRequiredAmount - paymentCompletedAmount);

  const formulaNote =
    grossRemaining > 0 && grossShortfall > 0
      ? `Rp ${grossRemaining.toLocaleString('id-ID')} (Sisa) − Rp ${grossShortfall.toLocaleString('id-ID')} (Kekurangan) = ${netBalance < 0 ? '-' : ''}Rp ${absNet.toLocaleString('id-ID')}`
      : `Rp ${totalAdvance.toLocaleString('id-ID')} (Uang Muka) − Rp ${totalRealized.toLocaleString('id-ID')} (Realisasi) = ${netBalance < 0 ? '-' : ''}Rp ${absNet.toLocaleString('id-ID')}`;

  return {
    totalAdvance,
    totalRealized,
    grossRemaining,
    grossShortfall,
    netBalance,
    minimumReconciliationAmount: minAmount,
    direction,
    settlementType,
    settlementTypeLabel,
    allocationCategory,
    allocationTargetLabel,
    obligationAmount,
    obligationDirectionLabel,
    returnRequiredAmount,
    returnCompletedAmount,
    returnOutstandingAmount,
    paymentRequiredAmount,
    paymentCompletedAmount,
    paymentOutstandingAmount,
    generalCashAllocatedAmount,
    reconciliationCashAllocatedAmount,
    paymentStatus,
    paymentStatusLabel,
    reconciliationStatus,
    requiresManualSettlement,
    isAutoCompleted,
    isSettled,
    sourceCashLabel,
    formulaNote,
  };
}

/**
 * Menentukan total realisasi belanja serta breakdown sisa/kekurangan per pos dari sebuah Cash Advance
 * berdasarkan sumber data yang paling akurat (cashAdvanceSummaries -> ca.items.actualSpent -> ca.realizedAmount).
 */
export function resolveCashAdvanceRealizationMetrics(
  ca: CashAdvanceRecord,
  cashAdvanceSummaries?: Record<string, any>
): {
  totalAdvance: number;
  totalRealized: number;
  grossRemaining: number;
  grossShortfall: number;
  hasRealizationData: boolean;
} {
  const totalAdvance = Math.max(0, Math.round(Number(ca.totalAmount) || 0));

  // 1. Cek baris realisasi di cashAdvanceSummaries untuk torId terkait
  const torSummary = ca.torId ? cashAdvanceSummaries?.[ca.torId] : undefined;
  const rawSummaryList = Array.isArray(torSummary?.summaryRows)
    ? torSummary.summaryRows
    : Array.isArray(torSummary?.rows)
      ? torSummary.rows
      : [];
  const summaryRows: any[] = rawSummaryList.filter(
    (r: any) =>
      r &&
      (r.caId === ca.id ||
        r.cashAdvanceId === ca.id ||
        (r.caNumber && ca.advanceNumber && r.caNumber === ca.advanceNumber) ||
        (r.advanceNumber && ca.advanceNumber && r.advanceNumber === ca.advanceNumber))
  );

  if (summaryRows.length > 0) {
    let sumRealized = 0;
    let sumGrossRemaining = 0;
    let sumGrossShortfall = 0;
    let anySpentValue = false;

    for (const row of summaryRows) {
      const budget = Math.max(
        0,
        Math.round(Number(row.advanceAmount ?? row.totalBudget ?? row.totalAmount ?? 0) || 0)
      );
      const spent = Math.max(0, Math.round(Number(row.actualSpent ?? 0) || 0));
      if (row.actualSpent !== undefined && row.actualSpent !== null && Number(row.actualSpent) > 0) {
        anySpentValue = true;
      }
      sumRealized += spent;
      const diff = budget - spent;
      if (diff >= 0) sumGrossRemaining += diff;
      else sumGrossShortfall += Math.abs(diff);
    }

    // Jika laporan sudah ditutup dan ca.realizedAmount tersimpan eksplisit, pastikan tetap konsisten
    if (!anySpentValue && typeof ca.realizedAmount === 'number' && ca.realizedAmount > 0) {
      const realized = Math.max(0, Math.round(ca.realizedAmount));
      const diff = totalAdvance - realized;
      return {
        totalAdvance,
        totalRealized: realized,
        grossRemaining: diff > 0 ? diff : 0,
        grossShortfall: diff < 0 ? Math.abs(diff) : 0,
        hasRealizationData: true,
      };
    }

    const hasRealizationData = Boolean(
      ca.isReported ||
        ca.reportApprovalStatus === 'Telah Disetujui' ||
        anySpentValue ||
        (typeof ca.realizedAmount === 'number' && ca.realizedAmount > 0)
    );

    return {
      totalAdvance,
      totalRealized: hasRealizationData ? sumRealized : 0,
      grossRemaining: hasRealizationData ? sumGrossRemaining : 0,
      grossShortfall: hasRealizationData ? sumGrossShortfall : 0,
      hasRealizationData,
    };
  }

  // 2. Cek item-level actualSpent di ca.items
  const items = Array.isArray(ca.items) ? ca.items : [];
  const hasItemActuals = items.some(
    (it) => typeof it.actualSpent === 'number' && Number.isFinite(it.actualSpent) && it.actualSpent > 0
  );
  if (hasItemActuals) {
    let sumRealized = 0;
    let sumGrossRemaining = 0;
    let sumGrossShortfall = 0;
    for (const it of items) {
      const budget = Math.max(0, Math.round(Number(it.totalAmount) || 0));
      const spent = Math.max(0, Math.round(Number(it.actualSpent) || 0));
      sumRealized += spent;
      const diff = budget - spent;
      if (diff >= 0) sumGrossRemaining += diff;
      else sumGrossShortfall += Math.abs(diff);
    }
    return {
      totalAdvance,
      totalRealized: sumRealized,
      grossRemaining: sumGrossRemaining,
      grossShortfall: sumGrossShortfall,
      hasRealizationData: true,
    };
  }

  // 3. Fallback ke ca.realizedAmount jika dilaporkan / selesai
  const hasRealizedField =
    Boolean(ca.isReported) ||
    ca.reportApprovalStatus === 'Telah Disetujui' ||
    (typeof ca.realizedAmount === 'number' && Number.isFinite(ca.realizedAmount) && ca.realizedAmount > 0);
  const realized = hasRealizedField ? Math.max(0, Math.round(Number(ca.realizedAmount) || 0)) : 0;
  const diff = totalAdvance - realized;
  return {
    totalAdvance,
    totalRealized: realized,
    grossRemaining: hasRealizedField && diff > 0 ? diff : 0,
    grossShortfall: hasRealizedField && diff < 0 ? Math.abs(diff) : 0,
    hasRealizationData: hasRealizedField,
  };
}

export interface ImplementationCashAdvanceItemView {
  cashAdvance: CashAdvanceRecord;
  ledgerEntry?: CashReconciliationLedgerEntry;
  reconciliation: ComputedCashReconciliation;
  implementationKey: string;
  implementationName: string;
  implementationCode: string;
  programId: string;
  disbursedDate: string;
  isDisbursed: boolean;
}

export interface ImplementationSummaryRow {
  implementationKey: string;
  programId: string;
  implementationCode: string;
  implementationName: string;
  periodLabel: string;
  donorName: string;
  totalCashAdvanceCount: number;
  completedCashAdvanceCount: number;
  unfinishedCashAdvanceCount: number;
  totalCashAdvanceAmount: number;
  totalRealizedAmount: number;
  totalNetBalance: number;
  totalReturnRequired: number;
  totalReturnCompleted: number;
  totalReturnOutstanding: number;
  totalPaymentRequired: number;
  totalPaymentCompleted: number;
  totalPaymentOutstanding: number;
  totalGeneralCashAllocated: number;
  totalReconciliationCashAllocated: number;
  realizationPercent: number;
  completionPercent: number;
  status: CashReconciliationOverallStatus;
  items: ImplementationCashAdvanceItemView[];
}

export interface ImplementationDashboardTotals {
  totalImplementations: number;
  totalCashAdvanceCount: number;
  totalCashAdvanceAmount: number;
  totalRealizedAmount: number;
  totalNetBalance: number;
  totalReturnRequired: number;
  totalReturnCompleted: number;
  totalReturnOutstanding: number;
  totalPaymentRequired: number;
  totalPaymentCompleted: number;
  totalPaymentOutstanding: number;
  totalGeneralCashAllocated: number;
  totalReconciliationCashAllocated: number;
  unfinishedTransactionsCount: number;
}

export function buildImplementationCashAdvanceSummary(params: {
  cashAdvances: CashAdvanceRecord[];
  programs: Program[];
  tors: Tor[];
  cashAdvanceSummaries?: Record<string, any>;
  ledgerEntries?: CashReconciliationLedgerEntry[];
  minimumReconciliationAmount: number;
}): {
  implementations: ImplementationSummaryRow[];
  allItems: ImplementationCashAdvanceItemView[];
  totals: ImplementationDashboardTotals;
} {
  const {
    cashAdvances,
    programs,
    tors,
    cashAdvanceSummaries,
    ledgerEntries = [],
    minimumReconciliationAmount,
  } = params;

  const programById = new Map<string, Program>();
  const programByName = new Map<string, Program>();
  for (const p of programs || []) {
    if (!p) continue;
    if (p.id) programById.set(p.id, p);
    if (p.name) programByName.set(p.name.trim().toLowerCase(), p);
  }

  const torById = new Map<string, Tor>();
  for (const t of tors || []) {
    if (t?.id) torById.set(t.id, t);
  }

  const ledgerByCaId = new Map<string, CashReconciliationLedgerEntry>();
  for (const entry of ledgerEntries || []) {
    if (entry?.cashAdvanceId) ledgerByCaId.set(entry.cashAdvanceId, entry);
  }

  // Pastikan setiap Cash Advance hanya dihitung satu kali (deduplikasi berdasarkan id)
  const seenCaIds = new Set<string>();
  const allItems: ImplementationCashAdvanceItemView[] = [];
  const groupedMap = new Map<string, ImplementationSummaryRow>();

  for (const ca of cashAdvances || []) {
    if (!ca || !ca.id || seenCaIds.has(ca.id)) continue;
    seenCaIds.add(ca.id);

    const parentTor = ca.torId ? torById.get(ca.torId) : undefined;
    const resolvedProgramId = ca.programId || parentTor?.programId || '';
    const matchedProgram =
      (resolvedProgramId ? programById.get(resolvedProgramId) : undefined) ||
      (ca.programName ? programByName.get(ca.programName.trim().toLowerCase()) : undefined) ||
      (parentTor?.programName
        ? programByName.get(parentTor.programName.trim().toLowerCase())
        : undefined);

    const implementationName =
      matchedProgram?.name ||
      ca.programName ||
      parentTor?.programName ||
      ca.activityTitle ||
      'Implementasi Tanpa Program';
    const implementationCode = matchedProgram?.code || '';
    const implementationKey = matchedProgram?.id || resolvedProgramId || `name:${implementationName.toLowerCase()}`;

    const ledger = ledgerByCaId.get(ca.id);
    const liveMetrics = resolveCashAdvanceRealizationMetrics(ca, cashAdvanceSummaries);

    // Jika transaksi sudah dikunci/diselesaikan di ledger, gunakan angka ledger agar tidak berubah diam-diam
    const useLockedLedgerValues = Boolean(ledger?.isLocked);
    const totalAdvance = useLockedLedgerValues ? ledger!.totalAdvance : liveMetrics.totalAdvance;
    const totalRealized = useLockedLedgerValues ? ledger!.totalRealized : liveMetrics.totalRealized;
    const grossRemaining = useLockedLedgerValues ? ledger!.grossRemaining : liveMetrics.grossRemaining;
    const grossShortfall = useLockedLedgerValues ? ledger!.grossShortfall : liveMetrics.grossShortfall;
    const effectiveMinAmount = useLockedLedgerValues
      ? ledger!.appliedMinimumAmount
      : minimumReconciliationAmount;

    const isDisbursed = Boolean(
      ca.signatures?.disbursedBy?.isDisbursed ||
        ca.status === 'Dicairkan' ||
        ca.isReported
    );
    const isReportSubmittedOrClosed = Boolean(
      ca.isReported ||
        ca.reportApprovalStatus === 'Telah Disetujui' ||
        ledger?.isSettled
    );

    const reconciliation = computeCashAdvanceReconciliation({
      totalAdvance,
      totalRealized,
      grossRemaining,
      grossShortfall,
      minimumReconciliationAmount: effectiveMinAmount,
      programName: implementationName,
      sourceCashName: ledger?.sourceCashName || implementationName,
      hasRealizationData: useLockedLedgerValues ? true : liveMetrics.hasRealizationData,
      isReportSubmittedOrClosed,
      isSettled: Boolean(ledger?.isSettled),
    });

    const disbursedDate =
      ca.signatures?.disbursedBy?.date ||
      ca.signatures?.disbursedBy?.confirmedAt ||
      ledger?.disbursedDate ||
      '';

    const itemView: ImplementationCashAdvanceItemView = {
      cashAdvance: ca,
      ledgerEntry: ledger,
      reconciliation,
      implementationKey,
      implementationName,
      implementationCode,
      programId: matchedProgram?.id || resolvedProgramId,
      disbursedDate,
      isDisbursed,
    };
    allItems.push(itemView);

    // Transaksi berstatus Ditolak tetap masuk daftar detail (jika user filter), namun tidak menambah akumulasi kewajiban keuangan implementasi
    const isExcludedFromTotals = ca.status === 'Ditolak';

    let group = groupedMap.get(implementationKey);
    if (!group) {
      const periodLabel =
        matchedProgram?.startDate && matchedProgram?.endDate
          ? `${matchedProgram.startDate} s.d. ${matchedProgram.endDate}`
          : ca.activityStartDate && ca.activityEndDate
            ? `${ca.activityStartDate} s.d. ${ca.activityEndDate}`
            : '-';
      group = {
        implementationKey,
        programId: matchedProgram?.id || resolvedProgramId,
        implementationCode,
        implementationName,
        periodLabel,
        donorName: matchedProgram?.location || matchedProgram?.picName || '-',
        totalCashAdvanceCount: 0,
        completedCashAdvanceCount: 0,
        unfinishedCashAdvanceCount: 0,
        totalCashAdvanceAmount: 0,
        totalRealizedAmount: 0,
        totalNetBalance: 0,
        totalReturnRequired: 0,
        totalReturnCompleted: 0,
        totalReturnOutstanding: 0,
        totalPaymentRequired: 0,
        totalPaymentCompleted: 0,
        totalPaymentOutstanding: 0,
        totalGeneralCashAllocated: 0,
        totalReconciliationCashAllocated: 0,
        realizationPercent: 0,
        completionPercent: 0,
        status: 'Belum Selesai',
        items: [],
      };
      groupedMap.set(implementationKey, group);
    }

    group.items.push(itemView);

    if (!isExcludedFromTotals) {
      group.totalCashAdvanceCount += 1;
      group.totalCashAdvanceAmount += reconciliation.totalAdvance;
      group.totalRealizedAmount += reconciliation.totalRealized;
      group.totalNetBalance += reconciliation.netBalance;
      group.totalReturnRequired += reconciliation.returnRequiredAmount;
      group.totalReturnCompleted += reconciliation.returnCompletedAmount;
      group.totalReturnOutstanding += reconciliation.returnOutstandingAmount;
      group.totalPaymentRequired += reconciliation.paymentRequiredAmount;
      group.totalPaymentCompleted += reconciliation.paymentCompletedAmount;
      group.totalPaymentOutstanding += reconciliation.paymentOutstandingAmount;
      group.totalGeneralCashAllocated += reconciliation.generalCashAllocatedAmount;
      group.totalReconciliationCashAllocated += reconciliation.reconciliationCashAllocatedAmount;

      if (reconciliation.reconciliationStatus === 'Selesai') {
        group.completedCashAdvanceCount += 1;
      } else {
        group.unfinishedCashAdvanceCount += 1;
      }
    }
  }

  const implementations: ImplementationSummaryRow[] = Array.from(groupedMap.values())
    .map((group) => {
      const activeItems = group.items.filter((i) => i.cashAdvance.status !== 'Ditolak');
      const realizationPercent =
        group.totalCashAdvanceAmount > 0
          ? Math.round((group.totalRealizedAmount / group.totalCashAdvanceAmount) * 1000) / 10
          : 0;
      const completionPercent =
        group.totalCashAdvanceCount > 0
          ? Math.round((group.completedCashAdvanceCount / group.totalCashAdvanceCount) * 100)
          : 0;

      let status: CashReconciliationOverallStatus = 'Belum Selesai';
      if (activeItems.length > 0 && group.unfinishedCashAdvanceCount === 0) {
        status = 'Selesai';
      } else if (
        activeItems.some((i) => i.reconciliation.reconciliationStatus === 'Menunggu Rekonsiliasi') &&
        !activeItems.some((i) => i.reconciliation.reconciliationStatus === 'Belum Selesai')
      ) {
        status = 'Menunggu Rekonsiliasi';
      } else {
        status = 'Belum Selesai';
      }

      return {
        ...group,
        realizationPercent,
        completionPercent,
        status,
      };
    })
    .sort((a, b) => b.totalCashAdvanceAmount - a.totalCashAdvanceAmount);

  const totals: ImplementationDashboardTotals = implementations.reduce(
    (acc, impl) => {
      acc.totalImplementations += 1;
      acc.totalCashAdvanceCount += impl.totalCashAdvanceCount;
      acc.totalCashAdvanceAmount += impl.totalCashAdvanceAmount;
      acc.totalRealizedAmount += impl.totalRealizedAmount;
      acc.totalNetBalance += impl.totalNetBalance;
      acc.totalReturnRequired += impl.totalReturnRequired;
      acc.totalReturnCompleted += impl.totalReturnCompleted;
      acc.totalReturnOutstanding += impl.totalReturnOutstanding;
      acc.totalPaymentRequired += impl.totalPaymentRequired;
      acc.totalPaymentCompleted += impl.totalPaymentCompleted;
      acc.totalPaymentOutstanding += impl.totalPaymentOutstanding;
      acc.totalGeneralCashAllocated += impl.totalGeneralCashAllocated;
      acc.totalReconciliationCashAllocated += impl.totalReconciliationCashAllocated;
      acc.unfinishedTransactionsCount += impl.unfinishedCashAdvanceCount;
      return acc;
    },
    {
      totalImplementations: 0,
      totalCashAdvanceCount: 0,
      totalCashAdvanceAmount: 0,
      totalRealizedAmount: 0,
      totalNetBalance: 0,
      totalReturnRequired: 0,
      totalReturnCompleted: 0,
      totalReturnOutstanding: 0,
      totalPaymentRequired: 0,
      totalPaymentCompleted: 0,
      totalPaymentOutstanding: 0,
      totalGeneralCashAllocated: 0,
      totalReconciliationCashAllocated: 0,
      unfinishedTransactionsCount: 0,
    }
  );

  return { implementations, allItems, totals };
}
