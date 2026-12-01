import React, { useState, useMemo, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus,
  Upload,
  Download,
  ClipboardCheck,
  Search,
  X,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { Program } from '../../types/index.js';
import type {
  InventoryAsset,
  InventoryCategory,
  InventoryPermissions,
} from '../../types/inventory.js';
import {
  ASSET_CONDITION_OPTIONS,
  ASSET_OWNERSHIP_OPTIONS,
  ASSET_STATUS_OPTIONS,
} from '../../types/inventory.js';
import { api } from '../../lib/api.js';
import {
  downloadImportTemplateExcel,
  exportAssetsToExcel,
  getAttentionReason,
  getConditionStyle,
  getStatusStyle,
} from './inventoryHelpers.js';

export interface RegisterPresetFilter {
  ownership?: string;
  status?: string;
  needsAttention?: boolean;
}

interface InventoryRegisterTabProps {
  assets: InventoryAsset[];
  categories: InventoryCategory[];
  programs: Program[];
  locations: string[];
  permissions: InventoryPermissions;
  presetFilter?: RegisterPresetFilter | null;
  onConsumePresetFilter?: () => void;
  onSelectAsset: (assetId: string) => void;
  onOpenAddAsset: () => void;
  onOpenStockOpname: () => void;
  onImported: (message: string) => void;
}

const PAGE_SIZE = 15;

export const InventoryRegisterTab: React.FC<InventoryRegisterTabProps> = ({
  assets,
  categories,
  programs,
  locations,
  permissions,
  presetFilter,
  onConsumePresetFilter,
  onSelectAsset,
  onOpenAddAsset,
  onOpenStockOpname,
  onImported,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [ownershipFilter, setOwnershipFilter] = useState('');
  const [programFilter, setProgramFilter] = useState('');
  const [locationFilter, setLocationFilter] = useState('');
  const [conditionFilter, setConditionFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [needsAttentionOnly, setNeedsAttentionOnly] = useState(false);
  const [page, setPage] = useState(1);

  // Import Excel modal state
  const [showImportModal, setShowImportModal] = useState(false);
  const [importRows, setImportRows] = useState<Array<Record<string, any>>>([]);
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!presetFilter) return;
    setOwnershipFilter(presetFilter.ownership || '');
    setStatusFilter(presetFilter.status || '');
    setNeedsAttentionOnly(Boolean(presetFilter.needsAttention));
    setPage(1);
    if (onConsumePresetFilter) onConsumePresetFilter();
  }, [presetFilter, onConsumePresetFilter]);

  const programOptions = useMemo(() => {
    const set = new Set<string>();
    programs.forEach((p) => {
      if (p.name) set.add(p.name);
    });
    assets.forEach((a) => {
      if (!a.isGeneralOperations && a.programName) set.add(a.programName);
      if (a.projectName) set.add(a.projectName);
    });
    return Array.from(set).sort();
  }, [programs, assets]);

  const locationOptions = useMemo(() => {
    const set = new Set<string>(locations);
    assets.forEach((a) => {
      if (a.location) set.add(a.location);
    });
    return Array.from(set).sort();
  }, [locations, assets]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (q) {
        const hay = `${a.assetCode} ${a.name} ${a.brand || ''} ${a.model || ''} ${a.serialNumber || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (categoryFilter && a.categoryName !== categoryFilter) return false;
      if (ownershipFilter && a.ownershipType !== ownershipFilter) return false;
      if (programFilter) {
        if (programFilter === '__GENERAL__') {
          if (!a.isGeneralOperations && a.programName) return false;
        } else {
          const matchesProg = a.programName === programFilter || a.projectName === programFilter;
          if (!matchesProg) return false;
        }
      }
      if (locationFilter && a.location !== locationFilter) return false;
      if (conditionFilter && a.condition !== conditionFilter) return false;
      if (statusFilter) {
        if (statusFilter === 'In Use') {
          if (a.status !== 'In Use' && a.status !== 'Assigned') return false;
        } else if (statusFilter === 'In Storage') {
          if (a.status !== 'In Storage' && a.status !== 'Available') return false;
        } else if (a.status !== statusFilter) {
          return false;
        }
      }
      if (needsAttentionOnly && !getAttentionReason(a)) return false;
      return true;
    });
  }, [
    assets,
    search,
    categoryFilter,
    ownershipFilter,
    programFilter,
    locationFilter,
    conditionFilter,
    statusFilter,
    needsAttentionOnly,
  ]);

  const hasActiveFilters = Boolean(
    search.trim() ||
      categoryFilter ||
      ownershipFilter ||
      programFilter ||
      locationFilter ||
      conditionFilter ||
      statusFilter ||
      needsAttentionOnly
  );

  const clearFilters = () => {
    setSearch('');
    setCategoryFilter('');
    setOwnershipFilter('');
    setProgramFilter('');
    setLocationFilter('');
    setConditionFilter('');
    setStatusFilter('');
    setNeedsAttentionOnly(false);
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filteredAssets.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedAssets = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredAssets.slice(start, start + PAGE_SIZE);
  }, [filteredAssets, safePage]);

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportFileName(file.name);
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const wb = XLSX.read(data, { type: 'array' });
        const firstSheet = wb.SheetNames[0];
        if (!firstSheet) {
          setImportError('The uploaded workbook does not contain any sheets.');
          setImportRows([]);
          return;
        }
        const rows = XLSX.utils.sheet_to_json<Record<string, any>>(wb.Sheets[firstSheet], {
          defval: '',
        });
        const valid = rows.filter((r) =>
          Boolean(String(r['Asset Name'] || r.name || r.Name || r.Item || '').trim())
        );
        if (valid.length === 0) {
          setImportError('No rows with an "Asset Name" column were found.');
          setImportRows([]);
          return;
        }
        setImportRows(valid);
      } catch {
        setImportError('Failed to parse spreadsheet file. Please use .xlsx, .xls, or .csv.');
        setImportRows([]);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleConfirmImport = async () => {
    if (importRows.length === 0) return;
    setImporting(true);
    setImportError(null);
    try {
      const res = await api.importInventoryAssetsExcel(importRows);
      setShowImportModal(false);
      setImportRows([]);
      setImportFileName('');
      onImported(
        `Imported ${res.imported.length} asset(s)${res.skipped > 0 ? ` (${res.skipped} skipped)` : ''}.`
      );
    } catch (err: any) {
      setImportError(err.message || 'Failed to import assets.');
    } finally {
      setImporting(false);
    }
  };

  const selectClass =
    'px-2.5 py-1.5 text-xs bg-white border border-[#E5E5E3] rounded-md text-[#37352F] focus:outline-none focus:border-[#1F7A63] min-w-[110px]';

  return (
    <div className="space-y-3.5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#252525] tracking-tight">Asset Register</h2>
          <p className="text-xs text-[#787774] mt-0.5">
            Manage and monitor organizational assets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {permissions.canManageAssets && (
            <button
              type="button"
              onClick={onOpenAddAsset}
              className="px-3 py-1.5 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Asset</span>
            </button>
          )}
          {permissions.canRunStockOpname && (
            <button
              type="button"
              onClick={onOpenStockOpname}
              className="px-3 py-1.5 rounded-md border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#37352F] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-[#5A5A58]" />
              <span>Stock Opname</span>
            </button>
          )}
          {permissions.canManageAssets && (
            <button
              type="button"
              onClick={() => {
                setImportError(null);
                setImportRows([]);
                setImportFileName('');
                setShowImportModal(true);
              }}
              className="px-3 py-1.5 rounded-md border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#37352F] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5 text-[#5A5A58]" />
              <span>Import Excel</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => exportAssetsToExcel(filteredAssets, 'WIJNA_Asset_Register')}
            className="px-3 py-1.5 rounded-md border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#37352F] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#5A5A58]" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Compact Single-Row Search & Filter Bar */}
      <div className="bg-white border border-[#E5E5E3] rounded-lg p-2.5 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-[#787774] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name or Asset ID..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FAFAF9] border border-[#E5E5E3] rounded-md text-[#252525] focus:outline-none focus:bg-white focus:border-[#1F7A63]"
          />
        </div>

        <select
          aria-label="Filter by Category"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Ownership"
          value={ownershipFilter}
          onChange={(e) => {
            setOwnershipFilter(e.target.value);
            setPage(1);
          }}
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
          aria-label="Filter by Program or Project"
          value={programFilter}
          onChange={(e) => {
            setProgramFilter(e.target.value);
            setPage(1);
          }}
          className={`${selectClass} max-w-[165px]`}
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
          aria-label="Filter by Location"
          value={locationFilter}
          onChange={(e) => {
            setLocationFilter(e.target.value);
            setPage(1);
          }}
          className={`${selectClass} max-w-[150px]`}
        >
          <option value="">All Locations</option>
          {locationOptions.map((loc) => (
            <option key={loc} value={loc}>
              {loc}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Condition"
          value={conditionFilter}
          onChange={(e) => {
            setConditionFilter(e.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">All Conditions</option>
          {ASSET_CONDITION_OPTIONS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className={selectClass}
        >
          <option value="">All Status</option>
          {ASSET_STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        {needsAttentionOnly && (
          <button
            type="button"
            onClick={() => {
              setNeedsAttentionOnly(false);
              setPage(1);
            }}
            className="px-2.5 py-1.5 rounded-md bg-rose-50 border border-rose-200 text-[11px] font-medium text-rose-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <span>Needs Attention</span>
            <X className="w-3 h-3" />
          </button>
        )}

        {hasActiveFilters && (
          <button
            type="button"
            onClick={clearFilters}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#5A5A58] hover:text-[#252525] hover:bg-[#F4F4F2] cursor-pointer whitespace-nowrap"
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Main Clean 8-Column Table */}
      <div className="bg-white border border-[#E5E5E3] rounded-lg overflow-hidden">
        <div className="overflow-x-auto max-h-[64vh]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-[#F7F7F5] border-b border-[#E5E5E3]">
              <tr className="text-[11px] font-semibold uppercase tracking-wide text-[#5A5A58]">
                <th className="px-3.5 py-2.5 whitespace-nowrap">Asset ID</th>
                <th className="px-3.5 py-2.5">Item</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Category</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Ownership</th>
                <th className="px-3.5 py-2.5">Program</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Location</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Condition</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F2F2EF] text-xs">
              {paginatedAssets.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-[#787774]">
                    {assets.length === 0
                      ? 'No assets registered yet. Click "Add Asset" or "Import Excel" to begin.'
                      : 'No assets match the selected filters.'}
                  </td>
                </tr>
              ) : (
                paginatedAssets.map((asset) => {
                  const programDisplay = asset.isGeneralOperations
                    ? 'General Operations'
                    : asset.programName || asset.projectName || 'General Operations';
                  const ownershipDisplay =
                    asset.ownershipType === 'Other' && asset.ownershipSpecify
                      ? `Other (${asset.ownershipSpecify})`
                      : asset.ownershipType;

                  return (
                    <tr
                      key={asset.id}
                      onClick={() => onSelectAsset(asset.id)}
                      className="hover:bg-[#FAFAF9] transition-colors cursor-pointer"
                    >
                      <td className="px-3.5 py-2.5 font-mono text-[11px] font-medium text-[#37352F] whitespace-nowrap">
                        {asset.assetCode}
                      </td>
                      <td className="px-3.5 py-2.5 min-w-[180px] max-w-[260px]">
                        <div className="font-medium text-[#252525] truncate">{asset.name}</div>
                        {(asset.brand || asset.model) && (
                          <div className="text-[11px] text-[#787774] truncate">
                            {[asset.brand, asset.model].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#37352F] whitespace-nowrap">
                        {asset.categoryName}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#37352F] whitespace-nowrap">
                        {ownershipDisplay}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#5A5A58] max-w-[200px] truncate">
                        {programDisplay}
                      </td>
                      <td className="px-3.5 py-2.5 text-[#37352F] whitespace-nowrap">
                        {asset.location}
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-medium ${getConditionStyle(
                            asset.condition
                          )}`}
                        >
                          {asset.condition}
                        </span>
                      </td>
                      <td className="px-3.5 py-2.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-medium ${getStatusStyle(
                            asset.status
                          )}`}
                        >
                          {asset.status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="px-3.5 py-2.5 border-t border-[#EFEFED] bg-[#FAFAF9] flex items-center justify-between text-xs text-[#5A5A58]">
          <div className="font-mono tabular-nums text-[11px]">
            {filteredAssets.length === 0
              ? '0 items'
              : `Showing ${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(
                  safePage * PAGE_SIZE,
                  filteredAssets.length
                )} of ${filteredAssets.length} items`}
          </div>
          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1 rounded border border-[#E5E5E3] bg-white hover:bg-[#F4F4F2] disabled:opacity-40 cursor-pointer"
                aria-label="Previous page"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono tabular-nums px-1.5">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1 rounded border border-[#E5E5E3] bg-white hover:bg-[#F4F4F2] disabled:opacity-40 cursor-pointer"
                aria-label="Next page"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Compact Excel Import Modal */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E5E5E3] rounded-lg shadow-xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#EAEAEA] bg-[#FAFAF9] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#1F7A63]" />
                <h3 className="text-sm font-semibold text-[#252525]">Import Assets from Excel</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1 rounded text-[#787774] hover:text-[#252525] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <p className="text-[#5A5A58] leading-relaxed">
                Upload an <span className="font-mono">.xlsx</span>,{' '}
                <span className="font-mono">.xls</span>, or <span className="font-mono">.csv</span>{' '}
                file to register multiple assets at once. Asset IDs are generated automatically.
              </p>

              <div className="flex items-center justify-between gap-2 p-3 rounded-md bg-[#FAFAF9] border border-[#E5E5E3]">
                <span className="text-[#37352F]">Need the expected column layout?</span>
                <button
                  type="button"
                  onClick={downloadImportTemplateExcel}
                  className="text-[#1F7A63] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Template</span>
                </button>
              </div>

              <div>
                <input
                  ref={importInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleImportFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => importInputRef.current?.click()}
                  className="w-full py-6 border border-dashed border-[#CFCFCB] hover:border-[#1F7A63] rounded-lg bg-[#FAFAF9] text-center space-y-1 cursor-pointer transition-colors"
                >
                  <Upload className="w-4 h-4 text-[#5A5A58] mx-auto" />
                  <div className="font-medium text-[#252525]">
                    {importFileName || 'Choose Excel or CSV file'}
                  </div>
                  <div className="text-[11px] text-[#787774]">
                    Maximum 500 rows per import batch
                  </div>
                </button>
              </div>

              {importError && (
                <div className="px-3 py-2 rounded-md bg-rose-50 border border-rose-200 text-rose-800">
                  {importError}
                </div>
              )}

              {importRows.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-[#252525]">
                    Ready to import {importRows.length} asset(s) (previewing first 5):
                  </div>
                  <div className="border border-[#E5E5E3] rounded-md divide-y divide-[#F2F2EF] max-h-36 overflow-y-auto">
                    {importRows.slice(0, 5).map((r, idx) => (
                      <div
                        key={idx}
                        className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="font-medium text-[#252525] truncate">
                          {String(r['Asset Name'] || r.name || r.Name || r.Item || '')}
                        </span>
                        <span className="text-[#787774] shrink-0">
                          {String(r.Category || r.category || 'Other Assets')} ·{' '}
                          {String(r.Ownership || r.ownership || 'WIJNA-Owned')}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-[#EAEAEA] bg-[#FAFAF9] flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={importing}
                onClick={() => setShowImportModal(false)}
                className="px-3.5 py-1.5 rounded-md border border-[#DCDCD8] bg-white hover:bg-[#F4F4F2] text-xs font-medium text-[#37352F] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importing || importRows.length === 0}
                onClick={handleConfirmImport}
                className="px-3.5 py-1.5 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
              >
                {importing ? 'Importing...' : `Import ${importRows.length} Asset(s)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
