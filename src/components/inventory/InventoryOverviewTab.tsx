import React, { useMemo } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import type { InventoryAsset, InventoryPermissions } from '../../types/inventory.js';
import {
  formatShortDate,
  getAttentionReason,
  getConditionStyle,
  getStatusStyle,
} from './inventoryHelpers.js';

interface InventoryOverviewTabProps {
  assets: InventoryAsset[];
  permissions: InventoryPermissions;
  onSelectAsset: (assetId: string) => void;
  onOpenRegister: (presetFilter?: { ownership?: string; status?: string; needsAttention?: boolean }) => void;
  onOpenAddAsset: () => void;
}

const OWNERSHIP_BUCKETS = [
  { key: 'WIJNA', label: 'WIJNA', match: (o: string) => o === 'WIJNA-Owned', barColor: 'bg-[#1F7A63]' },
  { key: 'Donor', label: 'Donor', match: (o: string) => o === 'Donor-Owned', barColor: 'bg-[#3867F5]' },
  { key: 'Project', label: 'Project', match: (o: string) => o === 'Project-Owned', barColor: 'bg-[#0F766E]' },
  { key: 'Partner', label: 'Partner', match: (o: string) => o === 'Partner-Owned', barColor: 'bg-[#6366F1]' },
  { key: 'Community', label: 'Community', match: (o: string) => o === 'Community-Owned', barColor: 'bg-[#D97706]' },
  {
    key: 'Other',
    label: 'Other',
    match: (o: string) =>
      o !== 'WIJNA-Owned' &&
      o !== 'Donor-Owned' &&
      o !== 'Project-Owned' &&
      o !== 'Partner-Owned' &&
      o !== 'Community-Owned',
    barColor: 'bg-[#787774]',
  },
];

export const InventoryOverviewTab: React.FC<InventoryOverviewTabProps> = ({
  assets,
  permissions,
  onSelectAsset,
  onOpenRegister,
  onOpenAddAsset,
}) => {
  const kpis = useMemo(() => {
    const total = assets.length;
    const wijnaOwned = assets.filter((a) => a.ownershipType === 'WIJNA-Owned').length;
    const donorOwned = assets.filter((a) => a.ownershipType === 'Donor-Owned').length;
    const inUse = assets.filter((a) => a.status === 'In Use' || a.status === 'Assigned').length;
    const inStorage = assets.filter((a) => a.status === 'In Storage' || a.status === 'Available').length;
    const needsAttention = assets.filter((a) => getAttentionReason(a) !== null).length;
    return [
      { label: 'Total Items', value: total, tone: 'text-[#252525]', onClick: () => onOpenRegister() },
      { label: 'WIJNA-Owned', value: wijnaOwned, tone: 'text-[#1F7A63]', onClick: () => onOpenRegister({ ownership: 'WIJNA-Owned' }) },
      { label: 'Donor-Owned', value: donorOwned, tone: 'text-[#3867F5]', onClick: () => onOpenRegister({ ownership: 'Donor-Owned' }) },
      { label: 'In Use', value: inUse, tone: 'text-[#252525]', onClick: () => onOpenRegister({ status: 'In Use' }) },
      { label: 'In Storage', value: inStorage, tone: 'text-[#5A5A58]', onClick: () => onOpenRegister({ status: 'In Storage' }) },
      {
        label: 'Needs Attention',
        value: needsAttention,
        tone: needsAttention > 0 ? 'text-[#B91C1C]' : 'text-[#5A5A58]',
        onClick: () => onOpenRegister({ needsAttention: true }),
      },
    ];
  }, [assets, onOpenRegister]);

  const byCategory = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of assets) {
      const cat = a.categoryName || 'Other Assets';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    const list = Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 7);
    const max = Math.max(1, ...list.map((i) => i.count));
    return { list, max };
  }, [assets]);

  const byOwnership = useMemo(() => {
    const total = Math.max(1, assets.length);
    return OWNERSHIP_BUCKETS.map((bucket) => {
      const count = assets.filter((a) => bucket.match(a.ownershipType)).length;
      const pct = assets.length > 0 ? Math.round((count / total) * 100) : 0;
      return { ...bucket, count, pct };
    });
  }, [assets]);

  const recentAssets = useMemo(() => {
    return [...assets]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 5);
  }, [assets]);

  const attentionAssets = useMemo(() => {
    return assets
      .map((asset) => ({ asset, reason: getAttentionReason(asset) }))
      .filter((item): item is { asset: InventoryAsset; reason: string } => Boolean(item.reason))
      .slice(0, 6);
  }, [assets]);

  return (
    <div className="space-y-4">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-[#252525] tracking-tight">
            Inventory Overview
          </h2>
          <p className="text-xs text-[#787774] mt-0.5">
            Organizational asset availability, ownership, and operational status.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenRegister()}
            className="px-3 py-1.5 rounded-md border border-[#E5E5E3] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#37352F] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <span>Open Asset Register</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#787774]" />
          </button>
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
        </div>
      </div>

      {/* Top Section: 6 Equal-Dimension Compact KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((kpi) => (
          <button
            key={kpi.label}
            type="button"
            onClick={kpi.onClick}
            className="text-left bg-white border border-[#E5E5E3] hover:border-[#CFCFCB] rounded-lg px-3.5 py-3 transition-colors cursor-pointer"
          >
            <div className="text-[11px] font-medium text-[#787774] truncate">{kpi.label}</div>
            <div className={`text-xl font-semibold mt-1 font-mono tabular-nums ${kpi.tone}`}>
              {kpi.value}
            </div>
          </button>
        ))}
      </div>

      {/* Main Section: 2-Column Proportional Visualizations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Left: Inventory by Category */}
        <div className="bg-white border border-[#E5E5E3] rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-[#252525]">Inventory by Category</h3>
            <span className="text-[11px] text-[#787774] tabular-nums">
              {byCategory.list.length} active categories
            </span>
          </div>
          {byCategory.list.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-8 text-xs text-[#787774]">
              No assets registered yet. Add your first item to view distribution.
            </div>
          ) : (
            <div className="space-y-2.5">
              {byCategory.list.map((item) => {
                const widthPct = Math.max(4, Math.round((item.count / byCategory.max) * 100));
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#37352F] truncate pr-3">{item.name}</span>
                      <span className="font-mono tabular-nums text-[#5A5A58] shrink-0">
                        {item.count}
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#F2F2EF] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1F7A63] rounded-full transition-all"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Inventory by Ownership */}
        <div className="bg-white border border-[#E5E5E3] rounded-lg p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-semibold text-[#252525]">Inventory by Ownership</h3>
            <span className="text-[11px] text-[#787774] tabular-nums">
              {assets.length} total items
            </span>
          </div>

          {/* Stacked proportional summary strip */}
          <div className="h-2.5 w-full bg-[#F2F2EF] rounded-full overflow-hidden flex mb-4">
            {assets.length > 0 &&
              byOwnership
                .filter((b) => b.count > 0)
                .map((bucket) => (
                  <div
                    key={bucket.key}
                    className={`${bucket.barColor} h-full transition-all`}
                    style={{ width: `${(bucket.count / assets.length) * 100}%` }}
                    title={`${bucket.label}: ${bucket.count} (${bucket.pct}%)`}
                  />
                ))}
          </div>

          <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-xs">
            {byOwnership.map((bucket) => (
              <div
                key={bucket.key}
                className="flex items-center justify-between py-1 border-b border-[#F2F2EF]"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className={`w-2 h-2 rounded-xs shrink-0 ${bucket.barColor}`} />
                  <span className="text-[#37352F] truncate">{bucket.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                  <span className="font-semibold text-[#252525]">{bucket.count}</span>
                  <span className="text-[11px] text-[#787774] w-9 text-right">{bucket.pct}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Section: Two Practical Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* Left: Recently Added Assets */}
        <div className="bg-white border border-[#E5E5E3] rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#EFEFED] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#252525]">Recently Added Assets</h3>
            <span className="text-[11px] text-[#787774]">Latest 5 registered</span>
          </div>
          {recentAssets.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#787774] space-y-2">
              <p>No assets have been registered yet.</p>
              {permissions.canManageAssets && (
                <button
                  type="button"
                  onClick={onOpenAddAsset}
                  className="px-3 py-1.5 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium cursor-pointer"
                >
                  Register First Asset
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-[#F2F2EF]">
              {recentAssets.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => onSelectAsset(a.id)}
                  className="w-full text-left px-4 py-2.5 hover:bg-[#FAFAF9] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#252525] truncate">{a.name}</div>
                    <div className="text-[11px] text-[#787774] mt-0.5 truncate">
                      <span className="font-mono">{a.assetCode}</span>
                      {' · '}
                      <span>{a.categoryName}</span>
                      {' · '}
                      <span>{a.location}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] text-[#5A5A58]">{a.ownershipType}</div>
                    <div className="text-[11px] text-[#787774] font-mono tabular-nums mt-0.5">
                      {formatShortDate(a.createdAt)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right: Needs Attention */}
        <div className="bg-white border border-[#E5E5E3] rounded-lg overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-[#EFEFED] flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#252525]">Needs Attention</h3>
            <span className="text-[11px] text-[#787774]">
              Damaged · Maintenance · Missing · Unverified
            </span>
          </div>
          {attentionAssets.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#787774]">
              All registered assets are in good operational standing.
            </div>
          ) : (
            <div className="divide-y divide-[#F2F2EF]">
              {attentionAssets.map(({ asset, reason }) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => onSelectAsset(asset.id)}
                  className="w-full text-left px-4 py-2.5 hover:bg-[#FAFAF9] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#252525] truncate">{asset.name}</div>
                    <div className="text-[11px] text-[#787774] mt-0.5 truncate">
                      <span className="font-mono">{asset.assetCode}</span>
                      {' · '}
                      <span>{asset.location}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-medium whitespace-nowrap ${
                        reason.includes('Damaged') || reason.includes('Beyond') || reason.includes('Missing')
                          ? getConditionStyle('Damaged')
                          : getStatusStyle('Under Maintenance')
                      }`}
                    >
                      {reason}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
