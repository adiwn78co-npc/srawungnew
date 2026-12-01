import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle2, X } from 'lucide-react';
import type { Activity, Outcome, Output, Program, User } from '../../types/index.js';
import type {
  InventoryAsset,
  InventoryBootstrapResponse,
  InventoryCategory,
  InventoryPermissions,
} from '../../types/inventory.js';
import { api } from '../../lib/api.js';
import { InventoryOverviewTab } from './InventoryOverviewTab.js';
import {
  InventoryRegisterTab,
  type RegisterPresetFilter,
} from './InventoryRegisterTab.js';
import { StockOpnameView } from './StockOpnameView.js';
import { InventoryReportsTab } from './InventoryReportsTab.js';
import { AssetFormModal } from './AssetFormModal.js';
import { AssetDetailDrawer } from './AssetDetailDrawer.js';

export type InventorySection = 'overview' | 'register' | 'reports';

interface InventoryModuleViewProps {
  section: InventorySection;
  onNavigateSection: (section: InventorySection) => void;
  programs: Program[];
  outcomes: Outcome[];
  outputs: Output[];
  activities: Activity[];
  users: User[];
  onRefreshGlobalAudit?: () => void;
}

const DEFAULT_PERMISSIONS: InventoryPermissions = {
  canManageAssets: false,
  canDeleteAssets: false,
  canApproveTransfers: false,
  canRunStockOpname: false,
};

export const InventoryModuleView: React.FC<InventoryModuleViewProps> = ({
  section,
  onNavigateSection,
  programs,
  outcomes,
  outputs,
  activities,
  users,
  onRefreshGlobalAudit,
}) => {
  const [data, setData] = useState<InventoryBootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [showStockOpname, setShowStockOpname] = useState(false);
  const [registerPresetFilter, setRegisterPresetFilter] = useState<RegisterPresetFilter | null>(
    null
  );
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [showAssetForm, setShowAssetForm] = useState(false);
  const [editingAsset, setEditingAsset] = useState<InventoryAsset | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 4500);
  }, []);

  const loadBootstrap = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.getInventoryBootstrap();
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load Inventory data.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  // Reset Stock Opname contextual view if user switches away from register
  useEffect(() => {
    if (section !== 'register') {
      setShowStockOpname(false);
    }
  }, [section]);

  const handleCategoryCreated = (category: InventoryCategory) => {
    setData((prev) =>
      prev ? { ...prev, categories: [...prev.categories, category] } : prev
    );
  };

  const handleAssetSaved = (asset: InventoryAsset, isEdit: boolean) => {
    setShowAssetForm(false);
    setEditingAsset(null);
    notify(isEdit ? `Updated ${asset.assetCode} — ${asset.name}.` : `Registered ${asset.assetCode} — ${asset.name}.`);
    loadBootstrap(true);
    if (onRefreshGlobalAudit) onRefreshGlobalAudit();
    if (isEdit && selectedAssetId === asset.id) {
      // Trigger drawer refresh by re-selecting
      setSelectedAssetId(null);
      setTimeout(() => setSelectedAssetId(asset.id), 10);
    }
  };

  const handleOpenAddAsset = () => {
    setEditingAsset(null);
    setShowAssetForm(true);
  };

  const handleEditFromDrawer = (asset: InventoryAsset) => {
    setEditingAsset(asset);
    setShowAssetForm(true);
  };

  const handleOpenRegisterFromOverview = (preset?: RegisterPresetFilter) => {
    setRegisterPresetFilter(preset || null);
    setShowStockOpname(false);
    onNavigateSection('register');
  };

  const assets = data?.assets || [];
  const categories = data?.categories || [];
  const locations = data?.locations || [];
  const donors = data?.donors || [];
  const permissions = data?.permissions || DEFAULT_PERMISSIONS;

  if (loading && !data) {
    return (
      <div className="py-16 text-center text-xs text-[#787774]">
        Loading Inventory &amp; Asset Management...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {toast && (
        <div className="px-3.5 py-2.5 rounded-lg bg-[#ECFDF5] border border-[#D1FAE5] text-xs text-[#0F7B6C] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-[#0F7B6C] hover:opacity-75 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && (
        <div className="px-3.5 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => loadBootstrap()}
            className="underline font-medium cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {section === 'overview' && (
        <InventoryOverviewTab
          assets={assets}
          permissions={permissions}
          onSelectAsset={(id) => setSelectedAssetId(id)}
          onOpenRegister={handleOpenRegisterFromOverview}
          onOpenAddAsset={handleOpenAddAsset}
        />
      )}

      {section === 'register' &&
        (showStockOpname ? (
          <StockOpnameView
            assets={assets}
            locations={locations}
            stockOpnameRecords={data?.stockOpnameRecords || []}
            permissions={permissions}
            onBack={() => setShowStockOpname(false)}
            onVerified={(msg) => {
              notify(msg);
              loadBootstrap(true);
              if (onRefreshGlobalAudit) onRefreshGlobalAudit();
            }}
          />
        ) : (
          <InventoryRegisterTab
            assets={assets}
            categories={categories}
            programs={programs}
            locations={locations}
            permissions={permissions}
            presetFilter={registerPresetFilter}
            onConsumePresetFilter={() => setRegisterPresetFilter(null)}
            onSelectAsset={(id) => setSelectedAssetId(id)}
            onOpenAddAsset={handleOpenAddAsset}
            onOpenStockOpname={() => setShowStockOpname(true)}
            onImported={(msg) => {
              notify(msg);
              loadBootstrap(true);
              if (onRefreshGlobalAudit) onRefreshGlobalAudit();
            }}
          />
        ))}

      {section === 'reports' && (
        <InventoryReportsTab
          assets={assets}
          programs={programs}
          locations={locations}
          donors={donors}
          assignments={data?.assignments || []}
          maintenance={data?.maintenance || []}
          disposals={data?.disposals || []}
          permissions={permissions}
          onSelectAsset={(id) => setSelectedAssetId(id)}
          onClosureSaved={(msg) => {
            notify(msg);
            loadBootstrap(true);
            if (onRefreshGlobalAudit) onRefreshGlobalAudit();
          }}
        />
      )}

      {/* Add / Edit Asset Modal */}
      {showAssetForm && (
        <AssetFormModal
          isOpen={showAssetForm}
          editingAsset={editingAsset}
          categories={categories}
          programs={programs}
          outcomes={outcomes}
          outputs={outputs}
          activities={activities}
          users={users}
          onClose={() => {
            setShowAssetForm(false);
            setEditingAsset(null);
          }}
          onSaved={handleAssetSaved}
          onCategoryCreated={handleCategoryCreated}
        />
      )}

      {/* Contextual Asset Detail Slide-Over Drawer */}
      <AssetDetailDrawer
        assetId={selectedAssetId}
        users={users}
        programs={programs}
        permissions={permissions}
        onClose={() => setSelectedAssetId(null)}
        onEdit={handleEditFromDrawer}
        onMutated={() => {
          loadBootstrap(true);
          if (onRefreshGlobalAudit) onRefreshGlobalAudit();
        }}
        onDeleted={(msg) => {
          setSelectedAssetId(null);
          notify(msg);
          loadBootstrap(true);
          if (onRefreshGlobalAudit) onRefreshGlobalAudit();
        }}
      />
    </div>
  );
};
