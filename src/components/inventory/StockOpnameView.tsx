import React, { useState, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { ArrowLeft, Check, Download } from 'lucide-react';
import type {
  AssetCondition,
  InventoryAsset,
  InventoryPermissions,
  InventoryStockOpnameRecord,
  StockOpnameVerificationStatus,
} from '../../types/inventory.js';
import {
  ASSET_CONDITION_OPTIONS,
  STOCK_OPNAME_STATUS_OPTIONS,
} from '../../types/inventory.js';
import { api } from '../../lib/api.js';
import { formatDateTimeShort, getConditionStyle } from './inventoryHelpers.js';

interface StockOpnameViewProps {
  assets: InventoryAsset[];
  locations: string[];
  stockOpnameRecords: InventoryStockOpnameRecord[];
  permissions: InventoryPermissions;
  onBack: () => void;
  onVerified: (message: string) => void;
}

interface RowDraft {
  verificationStatus: StockOpnameVerificationStatus;
  observedCondition: AssetCondition;
  observedLocation: string;
  notes: string;
}

function defaultPeriod(): string {
  const now = new Date();
  const q = Math.floor(now.getMonth() / 3) + 1;
  return `${now.getFullYear()}-Q${q}`;
}

export const StockOpnameView: React.FC<StockOpnameViewProps> = ({
  assets,
  locations,
  stockOpnameRecords,
  permissions,
  onBack,
  onVerified,
}) => {
  const [selectedLocation, setSelectedLocation] = useState('');
  const [auditPeriod, setAuditPeriod] = useState(defaultPeriod);
  const [drafts, setDrafts] = useState<Record<string, RowDraft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const locationOptions = useMemo(() => {
    const set = new Set<string>(locations);
    assets.forEach((a) => {
      if (a.location) set.add(a.location);
    });
    return Array.from(set).sort();
  }, [locations, assets]);

  const periodOptions = useMemo(() => {
    const year = new Date().getFullYear();
    const base = [
      `${year}-Q1`,
      `${year}-Q2`,
      `${year}-Q3`,
      `${year}-Q4`,
      `${year}-H1`,
      `${year}-H2`,
      `${year}-Annual`,
    ];
    stockOpnameRecords.forEach((r) => {
      if (r.auditPeriod && !base.includes(r.auditPeriod)) {
        base.push(r.auditPeriod);
      }
    });
    return base;
  }, [stockOpnameRecords]);

  // Scope excludes Disposed & Written Off items
  const scopedAssets = useMemo(() => {
    return assets.filter((a) => {
      if (a.status === 'Disposed' || a.status === 'Written Off') return false;
      if (selectedLocation && a.location !== selectedLocation) return false;
      return true;
    });
  }, [assets, selectedLocation]);

  // Latest opname record per asset for the selected auditPeriod
  const periodRecordByAssetId = useMemo(() => {
    const map = new Map<string, InventoryStockOpnameRecord>();
    for (const rec of stockOpnameRecords) {
      if (rec.auditPeriod !== auditPeriod) continue;
      const existing = map.get(rec.assetId);
      if (!existing || String(rec.verifiedAt) > String(existing.verifiedAt)) {
        map.set(rec.assetId, rec);
      }
    }
    return map;
  }, [stockOpnameRecords, auditPeriod]);

  const summary = useMemo(() => {
    let checked = 0;
    let verified = 0;
    let notFound = 0;
    let mismatch = 0;
    for (const a of scopedAssets) {
      const rec = periodRecordByAssetId.get(a.id);
      if (!rec) continue;
      checked += 1;
      if (rec.verificationStatus === 'Verified') verified += 1;
      else if (rec.verificationStatus === 'Not Found') notFound += 1;
      else mismatch += 1;
    }
    const total = scopedAssets.length;
    const pending = Math.max(0, total - checked);
    const pct = total > 0 ? Math.round((checked / total) * 100) : 0;
    return { total, checked, verified, notFound, mismatch, pending, pct };
  }, [scopedAssets, periodRecordByAssetId]);

  const getDraft = (asset: InventoryAsset): RowDraft => {
    if (drafts[asset.id]) return drafts[asset.id];
    const existing = periodRecordByAssetId.get(asset.id);
    return {
      verificationStatus: existing?.verificationStatus || 'Verified',
      observedCondition: (existing?.observedCondition as AssetCondition) || asset.condition,
      observedLocation: existing?.observedLocation || asset.location,
      notes: existing?.notes || '',
    };
  };

  const updateDraft = (asset: InventoryAsset, patch: Partial<RowDraft>) => {
    const current = getDraft(asset);
    setDrafts((prev) => ({
      ...prev,
      [asset.id]: { ...current, ...patch },
    }));
  };

  const handleSaveRow = async (asset: InventoryAsset) => {
    if (!permissions.canRunStockOpname) return;
    const draft = getDraft(asset);
    setSavingId(asset.id);
    setError(null);
    try {
      await api.recordStockOpname({
        assetId: asset.id,
        auditPeriod,
        location: selectedLocation || asset.location,
        verificationStatus: draft.verificationStatus,
        observedCondition: draft.observedCondition,
        observedLocation: draft.observedLocation.trim() || asset.location,
        observedQuantity: asset.quantity,
        notes: draft.notes.trim() || undefined,
      });
      onVerified(`Stock opname saved for ${asset.assetCode} (${draft.verificationStatus}).`);
    } catch (err: any) {
      setError(err.message || 'Failed to save verification record.');
    } finally {
      setSavingId(null);
    }
  };

  const handleExportOpname = () => {
    const rows = scopedAssets.map((a) => {
      const rec = periodRecordByAssetId.get(a.id);
      return {
        'Audit Period': auditPeriod,
        'Asset ID': a.assetCode,
        'Asset Name': a.name,
        Category: a.categoryName,
        'Recorded Location': a.location,
        'Observed Location': rec?.observedLocation || '',
        'Recorded Condition': a.condition,
        'Observed Condition': rec?.observedCondition || '',
        'Verification Status': rec?.verificationStatus || 'Pending',
        'Verified By': rec?.verifiedByName || '',
        'Verified At': rec?.verifiedAt ? formatDateTimeShort(rec.verifiedAt) : '',
        Notes: rec?.notes || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: 'No items in scope' }]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Stock Opname');
    XLSX.writeFile(wb, `WIJNA_Stock_Opname_${auditPeriod}.xlsx`);
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="px-2.5 py-1.5 rounded-md border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#37352F] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Register</span>
          </button>
          <div>
            <h2 className="text-base font-semibold text-[#252525] tracking-tight">
              Stock Opname Verification
            </h2>
            <p className="text-xs text-[#787774]">
              Verify physical asset presence, condition, and location by audit period.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportOpname}
          className="px-3 py-1.5 rounded-md border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#37352F] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#5A5A58]" />
          <span>Export Opname Summary</span>
        </button>
      </div>

      {/* Scope Controls + Progress Bar */}
      <div className="bg-white border border-[#E5E5E3] rounded-lg p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#787774] mb-1">
                Location Scope
              </label>
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-[#DCDCD8] rounded-md text-[#252525] min-w-[180px]"
              >
                <option value="">All Locations</option>
                {locationOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#787774] mb-1">
                Audit Period
              </label>
              <select
                value={auditPeriod}
                onChange={(e) => setAuditPeriod(e.target.value)}
                className="px-3 py-1.5 text-xs bg-white border border-[#DCDCD8] rounded-md text-[#252525] font-mono min-w-[140px]"
              >
                {periodOptions.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="text-right">
            <div className="text-xs font-semibold text-[#252525] font-mono tabular-nums">
              Verified: {summary.checked} / {summary.total} Items ({summary.pct}%)
            </div>
            <div className="text-[11px] text-[#787774] mt-0.5 flex items-center gap-3 justify-end font-mono tabular-nums">
              <span className="text-[#0F7B6C]">Verified: {summary.verified}</span>
              <span className="text-[#B45309]">Mismatch: {summary.mismatch}</span>
              <span className="text-[#B91C1C]">Not Found: {summary.notFound}</span>
              <span>Pending: {summary.pending}</span>
            </div>
          </div>
        </div>

        <div className="h-2 w-full bg-[#F2F2EF] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#1F7A63] rounded-full transition-all"
            style={{ width: `${summary.pct}%` }}
          />
        </div>
      </div>

      {error && (
        <div className="px-3.5 py-2.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Verification Table */}
      <div className="bg-white border border-[#E5E5E3] rounded-lg overflow-hidden">
        <div className="overflow-x-auto max-h-[60vh]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[#F7F7F5] border-b border-[#E5E5E3]">
              <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#5A5A58]">
                <th className="px-3 py-2.5 whitespace-nowrap">Asset ID</th>
                <th className="px-3 py-2.5">Item</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Condition</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Confirm Location</th>
                <th className="px-3 py-2.5 whitespace-nowrap">Verification Status</th>
                <th className="px-3 py-2.5">Notes</th>
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F2EF] text-xs">
              {scopedAssets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-[#787774]">
                    No active assets found in the selected location scope.
                  </td>
                </tr>
              ) : (
                scopedAssets.map((asset) => {
                  const rec = periodRecordByAssetId.get(asset.id);
                  const draft = getDraft(asset);
                  const isSaving = savingId === asset.id;

                  return (
                    <tr
                      key={asset.id}
                      className={rec ? 'bg-[#FAFAF9]/60' : 'bg-white hover:bg-[#FAFAF9]'}
                    >
                      <td className="px-3 py-2.5 font-mono text-[11px] text-[#37352F] whitespace-nowrap">
                        <div>{asset.assetCode}</div>
                        {rec && (
                          <div className="text-[10px] text-[#0F7B6C] mt-0.5">
                            Checked {formatDateTimeShort(rec.verifiedAt)}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 min-w-[160px] max-w-[220px]">
                        <div className="font-medium text-[#252525] truncate">{asset.name}</div>
                        <div className="text-[11px] text-[#787774] truncate">
                          {asset.categoryName} · {asset.location}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <select
                          value={draft.observedCondition}
                          onChange={(e) =>
                            updateDraft(asset, {
                              observedCondition: e.target.value as AssetCondition,
                            })
                          }
                          className="px-2 py-1 text-xs bg-white border border-[#DCDCD8] rounded text-[#252525]"
                        >
                          {ASSET_CONDITION_OPTIONS.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2.5 min-w-[150px]">
                        <input
                          type="text"
                          value={draft.observedLocation}
                          onChange={(e) =>
                            updateDraft(asset, { observedLocation: e.target.value })
                          }
                          className="w-full px-2 py-1 text-xs bg-white border border-[#DCDCD8] rounded text-[#252525]"
                        />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <select
                          value={draft.verificationStatus}
                          onChange={(e) =>
                            updateDraft(asset, {
                              verificationStatus: e.target.value as StockOpnameVerificationStatus,
                            })
                          }
                          className="px-2 py-1 text-xs bg-white border border-[#DCDCD8] rounded text-[#252525]"
                        >
                          {STOCK_OPNAME_STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2.5 min-w-[140px]">
                        <input
                          type="text"
                          value={draft.notes}
                          onChange={(e) => updateDraft(asset, { notes: e.target.value })}
                          placeholder="Optional note..."
                          className="w-full px-2 py-1 text-xs bg-white border border-[#DCDCD8] rounded text-[#252525]"
                        />
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={isSaving || !permissions.canRunStockOpname}
                          onClick={() => handleSaveRow(asset)}
                          className={`px-2.5 py-1 rounded text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 ${
                            rec
                              ? 'border border-[#DCDCD8] bg-white hover:bg-[#F4F4F2] text-[#37352F]'
                              : 'bg-[#1F7A63] hover:bg-[#17614E] text-white'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          <span>{isSaving ? 'Saving...' : rec ? 'Update' : 'Verify'}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Completion Summary */}
      {summary.checked > 0 && (
        <div className="bg-white border border-[#E5E5E3] rounded-lg p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#252525]">
              Completion Summary · {auditPeriod}
            </h3>
            <span className="text-[11px] font-mono text-[#5A5A58]">
              {summary.pending === 0 ? 'Audit Complete' : `${summary.pending} item(s) remaining`}
            </span>
          </div>
          {summary.notFound + summary.mismatch > 0 ? (
            <div className="divide-y divide-[#F2F2EF] border-t border-[#EFEFED]">
              {scopedAssets
                .filter((a) => {
                  const r = periodRecordByAssetId.get(a.id);
                  return r && r.verificationStatus !== 'Verified';
                })
                .map((a) => {
                  const r = periodRecordByAssetId.get(a.id)!;
                  return (
                    <div
                      key={a.id}
                      className="py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-[11px] text-[#5A5A58] mr-2">
                          {a.assetCode}
                        </span>
                        <span className="font-medium text-[#252525]">{a.name}</span>
                        {r.notes && (
                          <span className="text-[#787774] ml-2">— {r.notes}</span>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-medium shrink-0 ${
                          r.verificationStatus === 'Not Found'
                            ? getConditionStyle('Damaged')
                            : getConditionStyle('Fair')
                        }`}
                      >
                        {r.verificationStatus}
                      </span>
                    </div>
                  );
                })}
            </div>
          ) : (
            <p className="text-xs text-[#0F7B6C]">
              All {summary.verified} verified item(s) match recorded location and condition.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
