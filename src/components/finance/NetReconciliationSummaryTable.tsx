import React from 'react';
import { computeCashAdvanceReconciliation } from '../../lib/cashAdvanceReconciliation.js';
import { formatRupiah } from '../../lib/terbilang.js';

interface NetReconciliationSummaryTableProps {
  totalAdvance: number;
  totalSpent: number;
  grossRemaining?: number;
  grossShortfall?: number;
  minimumReconciliationAmount: number;
  programName?: string;
  isSettled?: boolean;
  hasData?: boolean;
  emptyStatusMessage?: string;
  variant?: 'screen' | 'print';
  advanceLabel?: string;
  spentLabel?: string;
  extraRows?: React.ReactNode;
}

function formatAccountingCell(val: number): string {
  if (!val || val === 0) return 'Rp 0';
  return formatRupiah(val);
}

function formatSignedRupiah(val: number): string {
  if (val === 0) return 'Rp 0';
  if (val < 0) return `-${formatRupiah(Math.abs(val))}`;
  return `+${formatRupiah(val)}`;
}

export const NetReconciliationSummaryTable: React.FC<NetReconciliationSummaryTableProps> = ({
  totalAdvance,
  totalSpent,
  grossRemaining,
  grossShortfall,
  minimumReconciliationAmount,
  programName,
  isSettled = false,
  hasData = true,
  emptyStatusMessage,
  variant = 'screen',
  advanceLabel = 'Total Uang Muka Diterima',
  spentLabel = 'Total Realisasi Belanja',
  extraRows,
}) => {
  const recon = computeCashAdvanceReconciliation({
    totalAdvance,
    totalRealized: totalSpent,
    grossRemaining,
    grossShortfall,
    minimumReconciliationAmount,
    programName,
    hasRealizationData: hasData,
    isReportSubmittedOrClosed: hasData,
    isSettled,
  });

  const percentUsed =
    recon.totalAdvance > 0 ? Math.round((recon.totalRealized / recon.totalAdvance) * 100) : 0;
  const netPercent =
    recon.totalAdvance > 0
      ? Math.round((Math.abs(recon.netBalance) / recon.totalAdvance) * 100)
      : 0;

  const isPrint = variant === 'print';
  const netRowBg = isPrint
    ? 'bg-[#EFEFEF]'
    : recon.netBalance > 0
      ? 'bg-emerald-50/80'
      : recon.netBalance < 0
        ? 'bg-rose-50/80'
        : 'bg-slate-50';
  const netTextColor = isPrint
    ? 'text-black'
    : recon.netBalance > 0
      ? 'text-emerald-900'
      : recon.netBalance < 0
        ? 'text-rose-800'
        : 'text-slate-800';

  const netDirectionBadge =
    recon.netBalance > 0
      ? 'Saldo Positif (Sisa Uang Muka)'
      : recon.netBalance < 0
        ? 'Saldo Negatif (Kekurangan)'
        : 'Seimbang (Rp 0)';

  const obligationRowLabel =
    recon.settlementType === 'RETURN_TO_PROGRAM_CASH'
      ? 'Nominal yang Harus Dikembalikan ke Kas Program'
      : recon.settlementType === 'PAY_TO_REQUESTER'
        ? 'Nominal yang Harus Dibayarkan kepada Pemohon'
        : 'Nominal Pengembalian / Pembayaran Tambahan';

  const statusText = !hasData && emptyStatusMessage ? emptyStatusMessage : recon.paymentStatusLabel;

  return (
    <table
      className={`w-full table-fixed border-collapse border border-black ${
        isPrint ? 'text-[12.5px]' : 'text-xs'
      }`}
    >
      <tbody>
        {/* 1. Total Uang Muka Diterima */}
        <tr>
          <td className="py-1.5 px-2.5 w-[44%] border border-black text-black font-normal bg-white">
            {advanceLabel}
          </td>
          <td className="py-1.5 px-3 w-[38%] border border-black text-right font-mono font-semibold text-black bg-white">
            {formatAccountingCell(recon.totalAdvance)}
          </td>
          <td className="py-1.5 px-2.5 w-[18%] border border-black text-center font-mono font-semibold text-slate-700 bg-white">
            {recon.totalAdvance > 0 ? '100%' : '0%'}
          </td>
        </tr>

        {/* 2. Total Realisasi Belanja */}
        <tr>
          <td className="py-1.5 px-2.5 border border-black text-black font-normal bg-white">
            {spentLabel}
          </td>
          <td className="py-1.5 px-3 border border-black text-right font-mono font-semibold text-black bg-white">
            {formatAccountingCell(recon.totalRealized)}
          </td>
          <td
            className={`py-1.5 px-2.5 border border-black text-center font-mono font-bold bg-white ${
              isPrint ? 'text-black' : 'text-[#1E3A8A]'
            }`}
          >
            {percentUsed}%
          </td>
        </tr>

        {/* 3. Net Balance (Selisih Bersih = Sisa Uang Muka - Kekurangan) */}
        <tr className={`${netRowBg} font-bold`}>
          <td className="py-1.5 px-2.5 border border-black text-black">
            <div>Net Balance (Selisih Bersih)</div>
            <div className="text-[10.5px] font-normal text-slate-600 mt-0.5">
              Rumus: Sisa Uang Muka ({formatAccountingCell(recon.grossRemaining)}) − Kekurangan (
              {formatAccountingCell(recon.grossShortfall)})
            </div>
          </td>
          <td className={`py-1.5 px-3 border border-black text-right font-mono ${netTextColor}`}>
            <div>{formatSignedRupiah(recon.netBalance)}</div>
            <div className="text-[10.5px] font-sans font-semibold mt-0.5">{netDirectionBadge}</div>
          </td>
          <td className={`py-1.5 px-2.5 border border-black text-center font-mono ${netTextColor}`}>
            {recon.netBalance === 0
              ? '0%'
              : `${recon.netBalance < 0 ? '-' : '+'}${netPercent}%`}
          </td>
        </tr>

        {/* 4. Jenis Penyelesaian */}
        <tr>
          <td className="py-1.5 px-2.5 border border-black text-black font-medium bg-white">
            Jenis Penyelesaian
          </td>
          <td colSpan={2} className="py-1.5 px-3 border border-black text-black font-semibold bg-white">
            {hasData ? recon.settlementTypeLabel : 'Menunggu Realisasi Belanja'}
          </td>
        </tr>

        {/* 5. Minimum Reconciliation Amount Berlaku */}
        <tr>
          <td className="py-1.5 px-2.5 border border-black text-black font-normal bg-white">
            Minimum Reconciliation Amount Berlaku
          </td>
          <td colSpan={2} className="py-1.5 px-3 border border-black font-mono font-semibold text-black bg-white">
            {formatAccountingCell(recon.minimumReconciliationAmount)}{' '}
            <span className="font-sans font-normal text-[11px] text-slate-600">
              (Standar aktif Pengaturan Finance)
            </span>
          </td>
        </tr>

        {/* 6. Tujuan Alokasi Dana */}
        <tr>
          <td className="py-1.5 px-2.5 border border-black text-black font-medium bg-white">
            Tujuan Alokasi Dana
          </td>
          <td
            colSpan={2}
            className={`py-1.5 px-3 border border-black font-semibold bg-white ${
              isPrint ? 'text-black' : 'text-[#1E3A8A]'
            }`}
          >
            {hasData ? recon.allocationTargetLabel : '-'}
          </td>
        </tr>

        {/* 7. Nominal yang Harus Dikembalikan / Dibayarkan */}
        <tr className={isPrint ? 'bg-[#EFEFEF] font-bold' : 'bg-[#D9E1F2]/70 font-bold'}>
          <td className="py-1.5 px-2.5 border border-black text-black">{obligationRowLabel}</td>
          <td colSpan={2} className="py-1.5 px-3 border border-black text-black">
            <span className="font-mono">{formatAccountingCell(hasData ? recon.obligationAmount : 0)}</span>
            {hasData && (
              <span className="block font-sans font-normal text-[11px] text-slate-700 mt-0.5">
                {recon.obligationDirectionLabel}
              </span>
            )}
          </td>
        </tr>

        {/* 8. Status Penyelesaian */}
        <tr className="font-bold bg-white">
          <td className="py-1.5 px-2.5 border border-black text-black">Status Penyelesaian</td>
          <td colSpan={2} className="py-1.5 px-3 border border-black text-center text-black font-bold">
            {statusText}
          </td>
        </tr>

        {extraRows}
      </tbody>
    </table>
  );
};
