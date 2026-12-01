import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Pencil,
  UserCheck,
  ArrowRightLeft,
  Wrench,
  MoreHorizontal,
  MapPin,
  FileText,
  Download,
  Upload,
  Trash2,
  ExternalLink,
} from 'lucide-react';
import type { Program, User } from '../../types/index.js';
import type {
  AssetAssignmentTargetType,
  AssetDocumentType,
  AssetMaintenanceStatus,
  AssetOwnershipType,
  AssetTransferType,
  InventoryAsset,
  InventoryAssetDetailBundle,
  InventoryPermissions,
} from '../../types/inventory.js';
import {
  ASSET_ASSIGNMENT_TARGET_TYPES,
  ASSET_DOCUMENT_TYPE_OPTIONS,
  ASSET_OWNERSHIP_OPTIONS,
  ASSET_TRANSFER_TYPE_OPTIONS,
} from '../../types/inventory.js';
import { api } from '../../lib/api.js';
import {
  formatCurrencyIDR,
  formatDateTimeShort,
  formatShortDate,
  getConditionStyle,
  getStatusStyle,
} from './inventoryHelpers.js';

interface AssetDetailDrawerProps {
  assetId: string | null;
  users: User[];
  programs: Program[];
  permissions: InventoryPermissions;
  onClose: () => void;
  onEdit: (asset: InventoryAsset) => void;
  onMutated: () => void;
  onDeleted: (message: string) => void;
}

type ContextualPanel = null | 'assign' | 'move' | 'maintenance' | 'transfer' | 'document' | 'delete';

export const AssetDetailDrawer: React.FC<AssetDetailDrawerProps> = ({
  assetId,
  users,
  programs,
  permissions,
  onClose,
  onEdit,
  onMutated,
  onDeleted,
}) => {
  const [detail, setDetail] = useState<InventoryAssetDetailBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [activePanel, setActivePanel] = useState<ContextualPanel>(null);
  const [submitting, setSubmitting] = useState(false);

  // Assign form state
  const [assignType, setAssignType] = useState<AssetAssignmentTargetType>('Staff');
  const [assignTargetId, setAssignTargetId] = useState('');
  const [assignTargetName, setAssignTargetName] = useState('');
  const [assignDate, setAssignDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [assignExpectedReturn, setAssignExpectedReturn] = useState('');
  const [assignNotes, setAssignNotes] = useState('');

  // Move form state
  const [moveLocation, setMoveLocation] = useState('');
  const [moveSpecificLocation, setMoveSpecificLocation] = useState('');
  const [moveDate, setMoveDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [moveReason, setMoveReason] = useState('');
  const [moveRespUserId, setMoveRespUserId] = useState('');

  // Maintenance form state
  const [maintDate, setMaintDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [maintDesc, setMaintDesc] = useState('');
  const [maintCost, setMaintCost] = useState('');
  const [maintStatus, setMaintStatus] = useState<AssetMaintenanceStatus>('In Progress');
  const [maintVendor, setMaintVendor] = useState('');

  // Transfer / Disposal form state
  const [transferType, setTransferType] = useState<AssetTransferType>('Transfer to Partner');
  const [transferRecipient, setTransferRecipient] = useState('');
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [transferReason, setTransferReason] = useState('');
  const [transferApproval, setTransferApproval] = useState('Approved');
  const [transferDocRef, setTransferDocRef] = useState('');
  const [transferNewOwnership, setTransferNewOwnership] = useState<AssetOwnershipType | ''>('');

  // Document upload state
  const [docType, setDocType] = useState<AssetDocumentType>('Photo');
  const [docFileName, setDocFileName] = useState('');
  const [docMime, setDocMime] = useState<string | undefined>();
  const [docSize, setDocSize] = useState<number | undefined>();
  const [docDataUrl, setDocDataUrl] = useState<string | undefined>();
  const [docExternalUrl, setDocExternalUrl] = useState('');
  const docInputRef = useRef<HTMLInputElement | null>(null);

  const loadDetail = async (id: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getInventoryAssetDetail(id);
      setDetail(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load asset details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (assetId) {
      setActivePanel(null);
      setShowMoreMenu(false);
      loadDetail(assetId);
    } else {
      setDetail(null);
    }
  }, [assetId]);

  if (!assetId) return null;

  const asset = detail?.asset;
  const activeUsers = users.filter((u) => u.isActive && u.role !== 'admin');

  const inputClass =
    'w-full px-2.5 py-1.5 text-xs bg-white border border-[#DCDCD8] rounded-md text-[#252525] focus:outline-none focus:border-[#1F7A63]';

  const handleAssignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset || !assignTargetName.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.assignInventoryAsset(asset.id, {
        assignedToType: assignType,
        assignedToId: assignTargetId || undefined,
        assignedToName: assignTargetName.trim(),
        assignmentDate: assignDate,
        expectedReturnDate: assignExpectedReturn || undefined,
        notes: assignNotes.trim() || undefined,
      });
      setDetail(res.detail);
      setActivePanel(null);
      setAssignTargetId('');
      setAssignTargetName('');
      setAssignNotes('');
      onMutated();
    } catch (err: any) {
      setError(err.message || 'Failed to record assignment.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMoveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset || !moveLocation.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const resp = activeUsers.find((u) => u.id === moveRespUserId);
      const res = await api.moveInventoryAsset(asset.id, {
        newLocation: moveLocation.trim(),
        newSpecificLocation: moveSpecificLocation.trim() || undefined,
        movementDate: moveDate,
        reason: moveReason.trim() || undefined,
        responsibleUserId: resp?.id || undefined,
        responsibleUserName: resp?.name || undefined,
      });
      setDetail(res.detail);
      setActivePanel(null);
      setMoveLocation('');
      setMoveSpecificLocation('');
      setMoveReason('');
      onMutated();
    } catch (err: any) {
      setError(err.message || 'Failed to record movement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMaintenanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset || !maintDesc.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.logInventoryMaintenance(asset.id, {
        maintenanceDate: maintDate,
        description: maintDesc.trim(),
        cost: Number(maintCost) || 0,
        status: maintStatus,
        vendorName: maintVendor.trim() || undefined,
      });
      setDetail(res.detail);
      setActivePanel(null);
      setMaintDesc('');
      setMaintCost('');
      setMaintVendor('');
      onMutated();
    } catch (err: any) {
      setError(err.message || 'Failed to log maintenance.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransferSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.transferInventoryAsset(asset.id, {
        transferType,
        recipient: transferRecipient.trim() || undefined,
        actionDate: transferDate,
        reason: transferReason.trim() || undefined,
        approvalStatus: transferApproval,
        documentRef: transferDocRef.trim() || undefined,
        newOwnership: transferNewOwnership || undefined,
      });
      setDetail(res.detail);
      setActivePanel(null);
      setTransferRecipient('');
      setTransferReason('');
      setTransferDocRef('');
      onMutated();
    } catch (err: any) {
      setError(err.message || 'Failed to record transfer/disposal.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDocumentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    const finalName = docFileName.trim() || (docExternalUrl ? 'External Document Link' : '');
    if (!finalName || (!docDataUrl && !docExternalUrl.trim())) {
      setError('Select a file or provide a valid document link.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.addInventoryDocument(asset.id, {
        docType,
        fileName: finalName,
        mimeType: docMime,
        fileSize: docSize,
        dataUrl: docDataUrl,
        externalUrl: docExternalUrl.trim() || undefined,
      });
      setDetail(res.detail);
      setActivePanel(null);
      setDocFileName('');
      setDocDataUrl(undefined);
      setDocExternalUrl('');
      onMutated();
    } catch (err: any) {
      setError(err.message || 'Failed to attach document.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteAsset = async () => {
    if (!asset) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.deleteInventoryAsset(asset.id);
      onDeleted(res.message || `Asset ${asset.assetCode} deleted.`);
    } catch (err: any) {
      setError(err.message || 'Failed to delete asset.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveDocument = async (docId: string) => {
    if (!asset) return;
    try {
      await api.deleteInventoryDocument(docId);
      await loadDetail(asset.id);
      onMutated();
    } catch (err: any) {
      setError(err.message || 'Failed to remove document.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/35">
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl bg-white h-full border-l border-[#E5E5E3] shadow-2xl flex flex-col overflow-hidden">
        {/* Drawer Header */}
        <div className="px-5 py-4 border-b border-[#EAEAEA] bg-[#FAFAF9] shrink-0 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] text-[#787774]">
                <span className="font-mono font-semibold text-[#37352F]">
                  {asset?.assetCode || '...'}
                </span>
                <span>·</span>
                <span>{asset?.categoryName || 'Loading'}</span>
              </div>
              <h3 className="text-base font-semibold text-[#252525] mt-0.5 truncate">
                {asset?.name || 'Loading asset...'}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md text-[#787774] hover:text-[#252525] hover:bg-[#EFEFED] cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {asset && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium ${getConditionStyle(
                    asset.condition
                  )}`}
                >
                  {asset.condition}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium ${getStatusStyle(
                    asset.status
                  )}`}
                >
                  {asset.status}
                </span>
              </div>

              {/* Clean Contextual Action Bar */}
              <div className="flex items-center gap-1.5 relative">
                {permissions.canManageAssets && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEdit(asset)}
                      className="px-2.5 py-1.5 rounded-md border border-[#DCDCD8] bg-white hover:bg-[#F3F3F1] text-xs font-medium text-[#252525] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Pencil className="w-3.5 h-3.5 text-[#5A5A58]" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActivePanel(activePanel === 'assign' ? null : 'assign')}
                      className="px-2.5 py-1.5 rounded-md border border-[#DCDCD8] bg-white hover:bg-[#F3F3F1] text-xs font-medium text-[#252525] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <UserCheck className="w-3.5 h-3.5 text-[#5A5A58]" />
                      <span>Assign</span>
                    </button>
                  </>
                )}
                {permissions.canApproveTransfers && (
                  <button
                    type="button"
                    onClick={() => setActivePanel(activePanel === 'transfer' ? null : 'transfer')}
                    className="px-2.5 py-1.5 rounded-md border border-[#DCDCD8] bg-white hover:bg-[#F3F3F1] text-xs font-medium text-[#252525] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <ArrowRightLeft className="w-3.5 h-3.5 text-[#5A5A58]" />
                    <span>Transfer</span>
                  </button>
                )}
                {permissions.canManageAssets && (
                  <button
                    type="button"
                    onClick={() =>
                      setActivePanel(activePanel === 'maintenance' ? null : 'maintenance')
                    }
                    className="px-2.5 py-1.5 rounded-md border border-[#DCDCD8] bg-white hover:bg-[#F3F3F1] text-xs font-medium text-[#252525] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Wrench className="w-3.5 h-3.5 text-[#5A5A58]" />
                    <span>Maintenance</span>
                  </button>
                )}

                {(permissions.canManageAssets || permissions.canDeleteAssets) && (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setShowMoreMenu((prev) => !prev)}
                      className="p-1.5 rounded-md border border-[#DCDCD8] bg-white hover:bg-[#F3F3F1] text-[#37352F] cursor-pointer"
                      title="More Actions"
                    >
                      <MoreHorizontal className="w-4 h-4" />
                    </button>
                    {showMoreMenu && (
                      <div className="absolute right-0 mt-1 w-44 bg-white border border-[#E5E5E3] rounded-md shadow-lg py-1 z-30 text-xs">
                        {permissions.canManageAssets && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreMenu(false);
                                setMoveLocation(asset.location);
                                setMoveSpecificLocation(asset.specificLocation || '');
                                setActivePanel('move');
                              }}
                              className="w-full text-left px-3 py-1.5 hover:bg-[#F7F7F5] text-[#252525] flex items-center gap-2 cursor-pointer"
                            >
                              <MapPin className="w-3.5 h-3.5 text-[#5A5A58]" />
                              <span>Move Location</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setShowMoreMenu(false);
                                setActivePanel('document');
                              }}
                              className="w-full text-left px-3 py-1.5 hover:bg-[#F7F7F5] text-[#252525] flex items-center gap-2 cursor-pointer"
                            >
                              <Upload className="w-3.5 h-3.5 text-[#5A5A58]" />
                              <span>Attach Document</span>
                            </button>
                          </>
                        )}
                        {permissions.canDeleteAssets && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreMenu(false);
                              setActivePanel('delete');
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-rose-50 text-rose-700 flex items-center gap-2 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete Asset</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {error && (
            <div className="px-3 py-2 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          {/* Inline Contextual Action Panels */}
          {activePanel === 'assign' && asset && (
            <form
              onSubmit={handleAssignSubmit}
              className="p-3.5 rounded-lg bg-[#FAFAF9] border border-[#E5E5E3] space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#252525]">Assign Asset</h4>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-[11px] text-[#787774] hover:text-[#252525] cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Assign To Type</label>
                  <select
                    value={assignType}
                    onChange={(e) => {
                      setAssignType(e.target.value as AssetAssignmentTargetType);
                      setAssignTargetId('');
                      setAssignTargetName('');
                    }}
                    className={inputClass}
                  >
                    {ASSET_ASSIGNMENT_TARGET_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Assigned To *</label>
                  {assignType === 'Staff' ? (
                    <select
                      required
                      value={assignTargetId}
                      onChange={(e) => {
                        setAssignTargetId(e.target.value);
                        const u = activeUsers.find((usr) => usr.id === e.target.value);
                        setAssignTargetName(u?.name || '');
                      }}
                      className={inputClass}
                    >
                      <option value="">Select Staff...</option>
                      {activeUsers.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  ) : assignType === 'Program' ? (
                    <select
                      required
                      value={assignTargetId}
                      onChange={(e) => {
                        setAssignTargetId(e.target.value);
                        const p = programs.find((pr) => pr.id === e.target.value);
                        setAssignTargetName(p?.name || '');
                      }}
                      className={inputClass}
                    >
                      <option value="">Select Program...</option>
                      {programs.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      required
                      value={assignTargetName}
                      onChange={(e) => setAssignTargetName(e.target.value)}
                      placeholder={`Enter ${assignType} name...`}
                      className={inputClass}
                    />
                  )}
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Assignment Date</label>
                  <input
                    type="date"
                    required
                    value={assignDate}
                    onChange={(e) => setAssignDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">
                    Expected Return Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={assignExpectedReturn}
                    onChange={(e) => setAssignExpectedReturn(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Notes</label>
                  <input
                    type="text"
                    value={assignNotes}
                    onChange={(e) => setAssignNotes(e.target.value)}
                    placeholder="Handover condition or assignment notes..."
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Confirm Assignment'}
                </button>
              </div>
            </form>
          )}

          {activePanel === 'move' && asset && (
            <form
              onSubmit={handleMoveSubmit}
              className="p-3.5 rounded-lg bg-[#FAFAF9] border border-[#E5E5E3] space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#252525]">Record Asset Movement</h4>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-[11px] text-[#787774] hover:text-[#252525] cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="text-[11px] text-[#5A5A58]">
                Previous Location: <span className="font-medium text-[#252525]">{asset.location}</span>
                {asset.specificLocation ? ` (${asset.specificLocation})` : ''}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">New Location *</label>
                  <input
                    type="text"
                    required
                    value={moveLocation}
                    onChange={(e) => setMoveLocation(e.target.value)}
                    placeholder="e.g., Field Office Sulawesi"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Specific Location</label>
                  <input
                    type="text"
                    value={moveSpecificLocation}
                    onChange={(e) => setMoveSpecificLocation(e.target.value)}
                    placeholder="Room / shelf / desk"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Movement Date</label>
                  <input
                    type="date"
                    required
                    value={moveDate}
                    onChange={(e) => setMoveDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Responsible Person</label>
                  <select
                    value={moveRespUserId}
                    onChange={(e) => setMoveRespUserId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Keep current ({asset.responsibleUserName || 'Unassigned'})</option>
                    {activeUsers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Reason</label>
                  <input
                    type="text"
                    value={moveReason}
                    onChange={(e) => setMoveReason(e.target.value)}
                    placeholder="Reason for relocation..."
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Movement'}
                </button>
              </div>
            </form>
          )}

          {activePanel === 'maintenance' && asset && (
            <form
              onSubmit={handleMaintenanceSubmit}
              className="p-3.5 rounded-lg bg-[#FAFAF9] border border-[#E5E5E3] space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#252525]">Log Maintenance</h4>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-[11px] text-[#787774] hover:text-[#252525] cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={maintDate}
                    onChange={(e) => setMaintDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Status</label>
                  <select
                    value={maintStatus}
                    onChange={(e) => setMaintStatus(e.target.value as AssetMaintenanceStatus)}
                    className={inputClass}
                  >
                    <option value="Scheduled">Scheduled</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Cost (IDR)</label>
                  <input
                    type="number"
                    min={0}
                    value={maintCost}
                    onChange={(e) => setMaintCost(e.target.value)}
                    placeholder="0"
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Vendor / Technician</label>
                  <input
                    type="text"
                    value={maintVendor}
                    onChange={(e) => setMaintVendor(e.target.value)}
                    placeholder="Service provider (optional)"
                    className={inputClass}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Description *</label>
                  <input
                    type="text"
                    required
                    value={maintDesc}
                    onChange={(e) => setMaintDesc(e.target.value)}
                    placeholder="Repair or routine maintenance description..."
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Save Maintenance Log'}
                </button>
              </div>
            </form>
          )}

          {activePanel === 'transfer' && asset && (
            <form
              onSubmit={handleTransferSubmit}
              className="p-3.5 rounded-lg bg-[#FAFAF9] border border-[#E5E5E3] space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#252525]">
                  Transfer, Ownership Change or Disposal
                </h4>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-[11px] text-[#787774] hover:text-[#252525] cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Transfer Type</label>
                  <select
                    value={transferType}
                    onChange={(e) => setTransferType(e.target.value as AssetTransferType)}
                    className={inputClass}
                  >
                    {ASSET_TRANSFER_TYPE_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Recipient</label>
                  <input
                    type="text"
                    value={transferRecipient}
                    onChange={(e) => setTransferRecipient(e.target.value)}
                    placeholder="Partner, community, or donor name"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Approval Status</label>
                  <select
                    value={transferApproval}
                    onChange={(e) => setTransferApproval(e.target.value)}
                    className={inputClass}
                  >
                    <option value="Approved">Approved</option>
                    <option value="Pending Director Approval">Pending Director Approval</option>
                  </select>
                </div>
                {transferType === 'Ownership Change' && (
                  <div>
                    <label className="block text-[11px] text-[#5A5A58] mb-1">New Ownership</label>
                    <select
                      value={transferNewOwnership}
                      onChange={(e) =>
                        setTransferNewOwnership(e.target.value as AssetOwnershipType)
                      }
                      className={inputClass}
                    >
                      <option value="">Select new ownership...</option>
                      {ASSET_OWNERSHIP_OPTIONS.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">
                    Handover / Disposal Document Ref
                  </label>
                  <input
                    type="text"
                    value={transferDocRef}
                    onChange={(e) => setTransferDocRef(e.target.value)}
                    placeholder="e.g., BAST-2026-004"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Reason</label>
                  <input
                    type="text"
                    value={transferReason}
                    onChange={(e) => setTransferReason(e.target.value)}
                    placeholder="Reason for transfer, handover, or disposal..."
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium cursor-pointer"
                >
                  {submitting ? 'Saving...' : 'Record Action'}
                </button>
              </div>
            </form>
          )}

          {activePanel === 'document' && asset && (
            <form
              onSubmit={handleDocumentSubmit}
              className="p-3.5 rounded-lg bg-[#FAFAF9] border border-[#E5E5E3] space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#252525]">Attach Document</h4>
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="text-[11px] text-[#787774] hover:text-[#252525] cursor-pointer"
                >
                  Close
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Document Type</label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as AssetDocumentType)}
                    className={inputClass}
                  >
                    {ASSET_DOCUMENT_TYPE_OPTIONS.map((dt) => (
                      <option key={dt} value={dt}>
                        {dt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-[#5A5A58] mb-1">Upload File (max 3 MB)</label>
                  <input
                    ref={docInputRef}
                    type="file"
                    accept="image/*,.pdf,.xlsx,.xls,.doc,.docx,.csv,.txt"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.size > 3 * 1024 * 1024) {
                        setError('File exceeds 3 MB limit.');
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () => {
                        setDocFileName(file.name);
                        setDocMime(file.type);
                        setDocSize(file.size);
                        setDocDataUrl(String(reader.result || ''));
                      };
                      reader.readAsDataURL(file);
                    }}
                    className="w-full text-[11px] text-[#5A5A58]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] text-[#5A5A58] mb-1">
                    Or External Link (https://...)
                  </label>
                  <input
                    type="url"
                    value={docExternalUrl}
                    onChange={(e) => setDocExternalUrl(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3 py-1.5 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium cursor-pointer"
                >
                  {submitting ? 'Uploading...' : 'Save Document'}
                </button>
              </div>
            </form>
          )}

          {activePanel === 'delete' && asset && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 space-y-2.5 text-xs">
              <div className="font-semibold text-rose-900">
                Permanently delete {asset.assetCode} — {asset.name}?
              </div>
              <p className="text-[11px] text-rose-800">
                This removes the asset and its associated logs from the inventory register. The deletion is recorded in the WIJNA system Audit Trail.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setActivePanel(null)}
                  className="px-3 py-1.5 rounded-md border border-rose-300 bg-white text-rose-800 font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDeleteAsset}
                  className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
                >
                  {submitting ? 'Deleting...' : 'Confirm Delete'}
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-[#787774]">Loading asset details...</div>
          ) : asset ? (
            <>
              {/* Section 1: Basic Information */}
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
                  Basic Information
                </h4>
                {asset.description && (
                  <p className="text-xs text-[#37352F] leading-relaxed">{asset.description}</p>
                )}
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-xs">
                  <div>
                    <dt className="text-[11px] text-[#787774]">Brand</dt>
                    <dd className="text-[#252525] font-medium mt-0.5">{asset.brand || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Model</dt>
                    <dd className="text-[#252525] font-medium mt-0.5">{asset.model || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Serial Number</dt>
                    <dd className="text-[#252525] font-mono mt-0.5">{asset.serialNumber || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Quantity</dt>
                    <dd className="text-[#252525] font-mono tabular-nums mt-0.5">
                      {asset.quantity} {asset.unit}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Acquisition Date</dt>
                    <dd className="text-[#252525] font-mono tabular-nums mt-0.5">
                      {formatShortDate(asset.acquisitionDate)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Acquisition Value</dt>
                    <dd className="text-[#252525] font-mono tabular-nums font-medium mt-0.5">
                      {formatCurrencyIDR(asset.acquisitionValue, asset.currency)}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Section 2: Ownership & Funding */}
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
                  Ownership &amp; Funding
                </h4>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                  <div>
                    <dt className="text-[11px] text-[#787774]">Ownership</dt>
                    <dd className="text-[#252525] font-medium mt-0.5">
                      {asset.ownershipType === 'Other' && asset.ownershipSpecify
                        ? `Other — ${asset.ownershipSpecify}`
                        : asset.ownershipType}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Funding Source</dt>
                    <dd className="text-[#252525] font-medium mt-0.5">
                      {asset.fundingSource || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Donor</dt>
                    <dd className="text-[#252525] mt-0.5">{asset.donorName || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Grant / Project Code</dt>
                    <dd className="text-[#252525] font-mono mt-0.5">
                      {asset.grantNumber || '—'}
                    </dd>
                  </div>
                  {asset.invoiceNumber && (
                    <div>
                      <dt className="text-[11px] text-[#787774]">Invoice Number</dt>
                      <dd className="text-[#252525] font-mono mt-0.5">{asset.invoiceNumber}</dd>
                    </div>
                  )}
                </dl>
              </section>

              {/* Section 3: Program Assignment */}
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
                  Program Assignment
                </h4>
                {asset.isGeneralOperations ? (
                  <div className="text-xs text-[#37352F] font-medium">
                    Organizational / General Operations
                  </div>
                ) : (
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <dt className="text-[11px] text-[#787774]">Program</dt>
                      <dd className="text-[#252525] font-medium mt-0.5">
                        {asset.programName || '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#787774]">Project</dt>
                      <dd className="text-[#252525] mt-0.5">{asset.projectName || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#787774]">Outcome</dt>
                      <dd className="text-[#252525] mt-0.5">{asset.outcomeName || '—'}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-[#787774]">Output</dt>
                      <dd className="text-[#252525] mt-0.5">{asset.outputName || '—'}</dd>
                    </div>
                    <div className="sm:col-span-2">
                      <dt className="text-[11px] text-[#787774]">Activity</dt>
                      <dd className="text-[#252525] mt-0.5">{asset.activityName || '—'}</dd>
                    </div>
                  </dl>
                )}
              </section>

              {/* Section 4: Location & Responsibility */}
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
                  Location &amp; Responsibility
                </h4>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                  <div>
                    <dt className="text-[11px] text-[#787774]">Current Location</dt>
                    <dd className="text-[#252525] font-medium mt-0.5">{asset.location}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Specific Location</dt>
                    <dd className="text-[#252525] mt-0.5">{asset.specificLocation || '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Responsible Person</dt>
                    <dd className="text-[#252525] font-medium mt-0.5">
                      {asset.responsibleUserName || 'Unassigned'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Department / Program</dt>
                    <dd className="text-[#252525] mt-0.5">
                      {asset.department || asset.programName || '—'}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* Section 5: Condition & Status */}
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
                  Condition &amp; Status
                </h4>
                <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2.5 text-xs">
                  <div>
                    <dt className="text-[11px] text-[#787774]">Condition</dt>
                    <dd className="text-[#252525] font-medium mt-0.5">{asset.condition}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Operational Status</dt>
                    <dd className="text-[#252525] font-medium mt-0.5">{asset.status}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-[#787774]">Last Inspection Date</dt>
                    <dd className="text-[#252525] font-mono tabular-nums mt-0.5">
                      {formatShortDate(asset.lastInspectionDate)}
                    </dd>
                  </div>
                </dl>
                {asset.remarks && (
                  <p className="text-xs text-[#5A5A58] pt-1">Remarks: {asset.remarks}</p>
                )}
              </section>

              {/* Section 6: Documents */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between pb-1.5 border-b border-[#EFEFED]">
                  <h4 className="text-xs font-semibold text-[#252525]">
                    Documents ({detail?.documents.length || 0})
                  </h4>
                  {permissions.canManageAssets && (
                    <button
                      type="button"
                      onClick={() =>
                        setActivePanel(activePanel === 'document' ? null : 'document')
                      }
                      className="text-[11px] font-medium text-[#1F7A63] hover:underline cursor-pointer"
                    >
                      + Attach Document
                    </button>
                  )}
                </div>
                {!detail?.documents.length ? (
                  <div className="text-xs text-[#787774]">No documents attached yet.</div>
                ) : (
                  <div className="divide-y divide-[#F2F2EF] border border-[#E5E5E3] rounded-md">
                    {detail.documents.map((doc) => (
                      <div
                        key={doc.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-3.5 h-3.5 text-[#787774] shrink-0" />
                          <div className="min-w-0">
                            <div className="font-medium text-[#252525] truncate">
                              {doc.fileName}
                            </div>
                            <div className="text-[11px] text-[#787774]">
                              {doc.docType} · {formatShortDate(doc.uploadedAt)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {doc.dataUrl && (
                            <a
                              href={doc.dataUrl}
                              download={doc.fileName}
                              className="p-1 text-[#5A5A58] hover:text-[#1F7A63]"
                              title="Download"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {doc.externalUrl && (
                            <a
                              href={doc.externalUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1 text-[#5A5A58] hover:text-[#1F7A63]"
                              title="Open Link"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          {permissions.canManageAssets && (
                            <button
                              type="button"
                              onClick={() => handleRemoveDocument(doc.id)}
                              className="p-1 text-[#787774] hover:text-rose-700 cursor-pointer"
                              title="Remove"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Section 7: Activity History */}
              <section className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
                  Activity History
                </h4>
                {!detail?.history.length ? (
                  <div className="text-xs text-[#787774]">No activity history recorded yet.</div>
                ) : (
                  <ol className="space-y-2.5">
                    {detail.history.map((ev) => (
                      <li
                        key={ev.id}
                        className="flex items-start justify-between gap-3 pb-2.5 border-b border-[#F4F4F2] last:border-b-0"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-[#252525]">{ev.title}</div>
                          <div className="text-[11px] text-[#5A5A58] mt-0.5 leading-snug">
                            {ev.description}
                          </div>
                          {ev.actorName && (
                            <div className="text-[10.5px] text-[#787774] mt-0.5">
                              By {ev.actorName} · {ev.type}
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] font-mono tabular-nums text-[#787774] shrink-0">
                          {formatDateTimeShort(ev.timestamp)}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
};
