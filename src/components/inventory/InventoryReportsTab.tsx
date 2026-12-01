import React, { useState, useMemo } from 'react';
import { Download, FileText, Check } from 'lucide-react';
import type { Program } from '../../types/index.js';
import type {
  InventoryAsset,
  InventoryAssignment,
  InventoryDisposal,
  InventoryMaintenance,
  InventoryPermissions,
  ProjectClosureDisposition,
} from '../../types/inventory.js';
import {
  ASSET_OWNERSHIP_OPTIONS,
  PROJECT_CLOSURE_DISPOSITION_OPTIONS,
} from '../../types/inventory.js';
import { api } from '../../lib/api.js';
import {
  exportAssetsToExcel,
  exportReportToPdf,
  formatCurrencyIDR,
  formatShortDate,
  getConditionStyle,
  getStatusStyle,
} from './inventoryHelpers.js';

export type InventoryReportType =
  | 'Complete Asset Register'
  | 'Assets by Ownership'
  | 'Assets by Donor'
  | 'Assets by Program'
  | 'Assets by Project'
  | 'Assets by Category'
  | 'Assets by Location'
  | 'Assets by Condition'
  | 'Assets by Status'
  | 'Assets Under Maintenance'
  | 'Assets Assigned'
  | 'Project Closure Inventory';

const PREDEFINED_REPORTS: InventoryReportType[] = [
  'Complete Asset Register',
  'Assets by Ownership',
  'Assets by Donor',
  'Assets by Program',
  'Assets by Project',
  'Assets by Category',
  'Assets by Location',
  'Assets by Condition',
  'Assets by Status',
  'Assets Under Maintenance',
  'Assets Assigned',
  'Project Closure Inventory',
];

interface InventoryReportsTabProps {
  assets: InventoryAsset[];
  programs: Program[];
  locations: string[];
  donors: string[];
  assignments: InventoryAssignment[];
  maintenance: InventoryMaintenance[];
  disposals: InventoryDisposal[];
  permissions: InventoryPermissions;
  onSelectAsset: (assetId: string) => void;
  onClosureSaved: (message: string) => void;
}

export const InventoryReportsTab: React.FC<InventoryReportsTabProps> = ({
  assets,
  programs,
  locations,
  donors,
  disposals,
  permissions,
  onSelectAsset,
  onClosureSaved,
}) => {
  const [reportType, setReportType] = useState<InventoryReportType>('Complete Asset Register');
  const [periodYear, setPeriodYear] = useState('');
  const [donorFilter, setDonorFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [ownershipFilter, setOwnershipFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');

  // Project Closure inline edits
  const [closureDrafts, setClosureDrafts] = useState<
    Record<string, { disposition: ProjectClosureDisposition; notes: string }>
  >({});
  const [savingClosureId, setSavingClosureId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const yearOptions = useMemo(() => {
    const set = new Set<string>();
    assets.forEach((a) => {
      if (a.acquisitionDate && a.acquisitionDate.length >= 4) {
        set.add(a.acquisitionDate.slice(0, 4));
      }
    });
    return Array.from(set).sort().reverse();
  }, [assets]);

  const donorOptions = useMemo(() => {
    const set = new Set<string>(donors);
    assets.forEach((a) => {
      if (a.donorName) set.add(a.donorName);
    });
    return Array.from(set).sort();
  }, [donors, assets]);

  const programOptions = useMemo(() => {
    const set = new Set<string>();
    programs.forEach((p) => {
      if (p.name) set.add(p.name);
    });
    assets.forEach((a) => {
      if (!a.isGeneralOperations && a.programName) set.add(a.programName);
    });
    return Array.from(set).sort();
  }, [programs, assets]);

  const projectOptions = useMemo(() => {
    const set = new Set<string>();
    assets.forEach((a) => {
      if (a.projectName) set.add(a.projectName);
    });
    return Array.from(set).sort();
  }, [assets]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>(locations);
    assets.forEach((a) => {
      if (a.location) set.add(a.location);
    });
    return Array.from(set).sort();
  }, [locations, assets]);

  const filteredAssets = useMemo(() => {
    return assets.filter((a) => {
      if (periodYear && (!a.acquisitionDate || !a.acquisitionDate.startsWith(periodYear))) {
        return false;
      }
      if (donorFilter && a.donorName !== donorFilter) return false;
      if (programFilter) {
        if (programFilter === '__GENERAL__') {
          if (!a.isGeneralOperations && a.programName) return false;
        } else if (a.programName !== programFilter) {
          return false;
        }
      }
      if (projectFilter && a.projectName !== projectFilter) return false;
      if (ownershipFilter && a.ownershipType !== ownershipFilter) return false;
      if (locationFilter && a.location !== locationFilter) return false;

      if (reportType === 'Assets Under Maintenance' && a.status !== 'Under Maintenance') {
        return false;
      }
      if (reportType === 'Assets Assigned' && a.status !== 'Assigned' && a.status !== 'In Use') {
        return false;
      }
      return true;
    });
  }, [
    assets,
    periodYear,
    donorFilter,
    programFilter,
    projectFilter,
    ownershipFilter,
    locationFilter,
    reportType,
  ]);

  const groupedSummary = useMemo(() => {
    let extractor: ((a: InventoryAsset) => string) | null = null;
    switch (reportType) {
      case 'Assets by Ownership':
        extractor = (a) =>
          a.ownershipType === 'Other' && a.ownershipSpecify
            ? `Other (${a.ownershipSpecify})`
            : a.ownershipType;
        break;
      case 'Assets by Donor':
        extractor = (a) => a.donorName || a.fundingSource || 'Unspecified Donor / Internal';
        break;
      case 'Assets by Program':
        extractor = (a) =>
          a.isGeneralOperations
            ? 'Organizational / General Operations'
            : a.programName || 'Organizational / General Operations';
        break;
      case 'Assets by Project':
        extractor = (a) => a.projectName || 'No Specific Project';
        break;
      case 'Assets by Category':
        extractor = (a) => a.categoryName || 'Other Assets';
        break;
      case 'Assets by Location':
        extractor = (a) => a.location || 'Unspecified';
        break;
      case 'Assets by Condition':
        extractor = (a) => a.condition;
        break;
      case 'Assets by Status':
        extractor = (a) => a.status;
        break;
      default:
        extractor = null;
    }

    if (!extractor) return null;

    const map = new Map<string, { label: string; count: number; totalQty: number; totalValue: number }>();
    for (const a of filteredAssets) {
      const key = extractor(a);
      const curr = map.get(key) || { label: key, count: 0, totalQty: 0, totalValue: 0 };
      curr.count += 1;
      curr.totalQty += Number(a.quantity) || 1;
      curr.totalValue += Number(a.acquisitionValue) || 0;
      map.set(key, curr);
    }
    const list = Array.from(map.values()).sort((x, y) => y.count - x.count);
    const totalCount = Math.max(1, filteredAssets.length);
    return list.map((item) => ({
      ...item,
      sharePct: Math.round((item.count / totalCount) * 100),
    }));
  }, [reportType, filteredAssets]);

  // Project Closure Summary counts
  const closureStats = useMemo(() => {
    const ids = new Set(filteredAssets.map((a) => a.id));
    const relevantDisposals = disposals.filter((d) => ids.has(d.assetId));

    const transferredPartnerIds = new Set(
      relevantDisposals
        .filter((d) => d.transferType === 'Transfer to Partner')
        .map((d) => d.assetId)
    );
    const transferredCommunityIds = new Set(
      relevantDisposals
        .filter((d) => d.transferType === 'Transfer to Community')
        .map((d) => d.assetId)
    );
    const returnedDonorIds = new Set(
      relevantDisposals
        .filter((d) => d.transferType === 'Return to Donor')
        .map((d) => d.assetId)
    );

    const purchased = filteredAssets.length;
    const remaining = filteredAssets.filter(
      (a) =>
        a.status !== 'Transferred' &&
        a.status !== 'Donated' &&
        a.status !== 'Disposed' &&
        a.status !== 'Written Off' &&
        a.status !== 'Lost'
    ).length;
    const wijnaOwned = filteredAssets.filter((a) => a.ownershipType === 'WIJNA-Owned').length;
    const donorOwned = filteredAssets.filter((a) => a.ownershipType === 'Donor-Owned').length;
    const transferredPartner = filteredAssets.filter(
      (a) => transferredPartnerIds.has(a.id) || a.closureDisposition === 'Transfer to Partner'
    ).length;
    const transferredCommunity = filteredAssets.filter(
      (a) => transferredCommunityIds.has(a.id) || a.closureDisposition === 'Transfer to Community'
    ).length;
    const returnedDonor = filteredAssets.filter(
      (a) => returnedDonorIds.has(a.id) || a.closureDisposition === 'Return to Donor'
    ).length;
    const disposed = filteredAssets.filter(
      (a) =>
        a.status === 'Disposed' ||
        a.status === 'Written Off' ||
        a.closureDisposition === 'Dispose'
    ).length;

    return [
      { label: 'Assets Purchased', value: purchased },
      { label: 'Assets Remaining', value: remaining },
      { label: 'WIJNA-Owned', value: wijnaOwned },
      { label: 'Donor-Owned', value: donorOwned },
      { label: 'Transferred to Partner', value: transferredPartner },
      { label: 'Transferred to Community', value: transferredCommunity },
      { label: 'Returned to Donor', value: returnedDonor },
      { label: 'Disposed', value: disposed },
    ];
  }, [filteredAssets, disposals]);

  const totalAcquisitionValue = useMemo(
    () => filteredAssets.reduce((sum, a) => sum + (Number(a.acquisitionValue) || 0), 0),
    [filteredAssets]
  );

  const hasFilters = Boolean(
    periodYear || donorFilter || programFilter || projectFilter || ownershipFilter || locationFilter
  );

  const subtitle = useMemo(() => {
    const parts: string[] = [];
    if (periodYear) parts.push(`Year ${periodYear}`);
    if (donorFilter) parts.push(`Donor: ${donorFilter}`);
    if (programFilter) {
      parts.push(
        `Program: ${programFilter === '__GENERAL__' ? 'General Operations' : programFilter}`
      );
    }
    if (projectFilter) parts.push(`Project: ${projectFilter}`);
    if (ownershipFilter) parts.push(`Ownership: ${ownershipFilter}`);
    if (locationFilter) parts.push(`Location: ${locationFilter}`);
    return parts.length > 0 ? parts.join(' · ') : 'All organizational assets';
  }, [periodYear, donorFilter, programFilter, projectFilter, ownershipFilter, locationFilter]);

  const getClosureDraft = (asset: InventoryAsset) => {
    if (closureDrafts[asset.id]) return closureDrafts[asset.id];
    return {
      disposition: (asset.closureDisposition || 'Pending Decision') as ProjectClosureDisposition,
      notes: asset.closureDecisionNotes || '',
    };
  };

  const handleSaveClosure = async (asset: InventoryAsset) => {
    if (!permissions.canApproveTransfers) return;
    const draft = getClosureDraft(asset);
    setSavingClosureId(asset.id);
    setError(null);
    try {
      await api.updateProjectClosureDisposition(asset.id, {
        closureDisposition: draft.disposition,
        closureDecisionNotes: draft.notes.trim() || undefined,
      });
      onClosureSaved(`Saved closure decision for ${asset.assetCode}: ${draft.disposition}.`);
    } catch (err: any) {
      setError(err.message || 'Failed to save closure disposition.');
    } finally {
      setSavingClosureId(null);
    }
  };

  const selectClass =
    'px-2.5 py-1.5 text-xs bg-white border border-[#E5E5E3] rounded-md text-[#37352F] focus:outline-none focus:border-[#1F7A63] min-w-[115px]';

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#252525] tracking-tight">
            Inventory Reports &amp; Project Closure
          </h2>
          <p className="text-xs text-[#787774] mt-0.5">
            Generate donor-ready registers, audit summaries, and project closure asset dispositions.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              exportAssetsToExcel(
                filteredAssets,
                `WIJNA_${reportType.replace(/\s+/g, '_')}`,
                reportType
              )
            }
            className="px-3 py-1.5 rounded-md border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#37352F] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#5A5A58]" />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => exportReportToPdf(reportType, subtitle, filteredAssets)}
            className="px-3 py-1.5 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {/* Report Selector + Filter Bar */}
      <div className="bg-white border border-[#E5E5E3] rounded-lg p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#EFEFED]">
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs font-semibold text-[#252525]">Report:</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value as InventoryReportType)}
              className="px-3 py-1.5 text-xs font-medium bg-[#FAFAF9] border border-[#DCDCD8] rounded-md text-[#252525] focus:outline-none focus:border-[#1F7A63] min-w-[230px]"
            >
              {PREDEFINED_REPORTS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div className="text-xs text-[#5A5A58] font-mono tabular-nums">
            {filteredAssets.length} items · Total Value:{' '}
            <span className="font-semibold text-[#252525]">
              {formatCurrencyIDR(totalAcquisitionValue)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by Acquisition Year"
            value={periodYear}
            onChange={(e) => setPeriodYear(e.target.value)}
            className={selectClass}
          >
            <option value="">All Periods</option>
            {yearOptions.map((y) => (
              <option key={y} value={y}>
                Year {y}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Donor"
            value={donorFilter}
            onChange={(e) => setDonorFilter(e.target.value)}
            className={selectClass}
          >
            <option value="">All Donors</option>
            {donorOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Program"
            value={programFilter}
            onChange={(e) => setProgramFilter(e.target.value)}
            className={`${selectClass} max-w-[180px]`}
          >
            <option value="">All Programs</option>
            <option value="__GENERAL__">General Operations</option>
            {programOptions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Project"
            value={projectFilter}
            onChange={(e) => setProjectFilter(e.target.value)}
            className={`${selectClass} max-w-[160px]`}
          >
            <option value="">All Projects</option>
            {projectOptions.map((pr) => (
              <option key={pr} value={pr}>
                {pr}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Ownership"
            value={ownershipFilter}
            onChange={(e) => setOwnershipFilter(e.target.value)}
            className={selectClass}
          >
            <option value="">All Ownership</option>
            {ASSET_OWNERSHIP_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by Location"
            value={locationFilter}
            onChange={(e) => setLocationFilter(e.target.value)}
            className={selectClass}
          >
            <option value="">All Locations</option>
            {locationOptions.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setPeriodYear('');
                setDonorFilter('');
                setProgramFilter('');
                setProjectFilter('');
                setOwnershipFilter('');
                setLocationFilter('');
              }}
              className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#5A5A58] hover:text-[#252525] hover:bg-[#F4F4F2] cursor-pointer"
            >
              Clear Filters
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Project Closure Asset Summary View */}
      {reportType === 'Project Closure Inventory' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {closureStats.map((st) => (
              <div
                key={st.label}
                className="bg-white border border-[#E5E5E3] rounded-lg px-3.5 py-3"
              >
                <div className="text-[11px] font-medium text-[#787774] truncate">{st.label}</div>
                <div className="text-lg font-semibold text-[#252525] font-mono tabular-nums mt-1">
                  {st.value}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-[#E5E5E3] rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-[#EFEFED] flex items-center justify-between">
              <div>
                <h3 className="text-xs font-semibold text-[#252525]">
                  Project Closure Disposition Plan
                </h3>
                <p className="text-[11px] text-[#787774]">
                  Document final disposition decisions per asset for donor &amp; internal closure audit.
                </p>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#F7F7F5] border-b border-[#E5E5E3]">
                  <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#5A5A58]">
                    <th className="px-3.5 py-2.5 whitespace-nowrap">Asset ID</th>
                    <th className="px-3.5 py-2.5">Item</th>
                    <th className="px-3.5 py-2.5 whitespace-nowrap">Ownership</th>
                    <th className="px-3.5 py-2.5 whitespace-nowrap">Donor</th>
                    <th className="px-3.5 py-2.5 whitespace-nowrap">Recommended Disposition</th>
                    <th className="px-3.5 py-2.5">Final Decision Documentation</th>
                    {permissions.canApproveTransfers && (
                      <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Save</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F2F2EF] text-xs">
                  {filteredAssets.length === 0 ? (
                    <tr>
                      <td
                        colSpan={permissions.canApproveTransfers ? 7 : 6}
                        className="px-4 py-8 text-center text-[#787774]"
                      >
                        No assets in the selected program or filter scope.
                      </td>
                    </tr>
                  ) : (
                    filteredAssets.map((a) => {
                      const draft = getClosureDraft(a);
                      const isSaving = savingClosureId === a.id;
                      return (
                        <tr key={a.id} className="hover:bg-[#FAFAF9]">
                          <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#37352F] whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onSelectAsset(a.id)}
                              className="hover:underline text-[#1F7A63] cursor-pointer"
                            >
                              {a.assetCode}
                            </button>
                          </td>
                          <td className="px-3.5 py-2.5 min-w-[160px]">
                            <div className="font-medium text-[#252525]">{a.name}</div>
                            <div className="text-[11px] text-[#787774]">
                              {a.isGeneralOperations
                                ? 'General Operations'
                                : a.programName || a.projectName || 'General Operations'}
                            </div>
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-[#37352F]">
                            {a.ownershipType}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap text-[#5A5A58]">
                            {a.donorName || '—'}
                          </td>
                          <td className="px-3.5 py-2.5 whitespace-nowrap">
                            {permissions.canApproveTransfers ? (
                              <select
                                value={draft.disposition}
                                onChange={(e) =>
                                  setClosureDrafts((prev) => ({
                                    ...prev,
                                    [a.id]: {
                                      ...draft,
                                      disposition: e.target.value as ProjectClosureDisposition,
                                    },
                                  }))
                                }
                                className="px-2 py-1 text-xs bg-white border border-[#DCDCD8] rounded text-[#252525]"
                              >
                                {PROJECT_CLOSURE_DISPOSITION_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[#37352F]">{draft.disposition}</span>
                            )}
                          </td>
                          <td className="px-3.5 py-2.5 min-w-[200px]">
                            {permissions.canApproveTransfers ? (
                              <div className="space-y-1">
                                <input
                                  type="text"
                                  value={draft.notes}
                                  onChange={(e) =>
                                    setClosureDrafts((prev) => ({
                                      ...prev,
                                      [a.id]: { ...draft, notes: e.target.value },
                                    }))
                                  }
                                  placeholder="Handover ref, donor approval, or decision notes..."
                                  className="w-full px-2 py-1 text-xs bg-white border border-[#DCDCD8] rounded text-[#252525]"
                                />
                                {a.closureDecidedBy && (
                                  <div className="text-[10px] text-[#787774]">
                                    Recorded by {a.closureDecidedBy} ·{' '}
                                    {formatShortDate(a.closureDecidedAt)}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <span className="text-[#5A5A58]">
                                {a.closureDecisionNotes || '—'}
                              </span>
                            )}
                          </td>
                          {permissions.canApproveTransfers && (
                            <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => handleSaveClosure(a)}
                                className="px-2.5 py-1 rounded bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Check className="w-3 h-3" />
                                <span>{isSaving ? 'Saving...' : 'Save'}</span>
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Grouped Summary Table for Grouped Report Types */}
      {groupedSummary && (
        <div className="bg-white border border-[#E5E5E3] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EFEFED]">
            <h3 className="text-xs font-semibold text-[#252525]">{reportType} — Summary</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-[#F7F7F5] border-b border-[#E5E5E3]">
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#5A5A58]">
                  <th className="px-4 py-2.5">Group</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Asset Records</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Total Units</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Acquisition Value</th>
                  <th className="px-4 py-2.5 text-right whitespace-nowrap">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F2EF] text-xs">
                {groupedSummary.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#787774]">
                      No matching asset records.
                    </td>
                  </tr>
                ) : (
                  groupedSummary.map((row) => (
                    <tr key={row.label} className="hover:bg-[#FAFAF9]">
                      <td className="px-4 py-2.5 font-medium text-[#252525]">{row.label}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#37352F]">
                        {row.count}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#5A5A58]">
                        {row.totalQty}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#252525]">
                        {formatCurrencyIDR(row.totalValue)}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#787774]">
                        {row.sharePct}%
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Detailed Asset Table (for non-Project Closure reports) */}
      {reportType !== 'Project Closure Inventory' && (
        <div className="bg-white border border-[#E5E5E3] rounded-lg overflow-hidden">
          <div className="px-4 py-3 border-b border-[#EFEFED] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#252525]">
              {reportType} — Item Listing
            </h3>
            <span className="text-[11px] font-mono tabular-nums text-[#787774]">
              {filteredAssets.length} records
            </span>
          </div>
          <div className="overflow-x-auto max-h-[52vh]">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-[#F7F7F5] border-b border-[#E5E5E3]">
                <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#5A5A58]">
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Asset ID</th>
                  <th className="px-3.5 py-2.5">Item</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Ownership</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Donor</th>
                  <th className="px-3.5 py-2.5">Program</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Location</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Condition</th>
                  <th className="px-3.5 py-2.5 whitespace-nowrap">Status</th>
                  <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F2F2EF] text-xs">
                {filteredAssets.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center text-[#787774]">
                      No assets found for the selected report criteria.
                    </td>
                  </tr>
                ) : (
                  filteredAssets.map((a) => (
                    <tr
                      key={a.id}
                      onClick={() => onSelectAsset(a.id)}
                      className="hover:bg-[#FAFAF9] cursor-pointer"
                    >
                      <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#37352F] whitespace-nowrap">
                        {a.assetCode}
                      </td>
                      <td className="px-3.5 py-2.5 font-medium text-[#252525] max-w-[220px] truncate">
                        {a.name}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#37352F] whitespace-nowrap">
                        {a.ownershipType}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#5A5A58] whitespace-nowrap">
                        {a.donorName || '—'}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#5A5A58] max-w-[170px] truncate">
                        {a.isGeneralOperations
                          ? 'General Operations'
                          : a.programName || a.projectName || 'General Operations'}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#37352F] whitespace-nowrap">
                        {a.location}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-medium ${getConditionStyle(
                            a.condition
                          )}`}
                        >
                          {a.condition}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-medium ${getStatusStyle(
                            a.status
                          )}`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 text-right font-mono tabular-nums text-[#252525] whitespace-nowrap">
                        {formatCurrencyIDR(a.acquisitionValue, a.currency)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
