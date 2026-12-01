import React, { useState, useMemo, useRef } from 'react';
import { X, Upload, Plus, Trash2 } from 'lucide-react';
import type { Activity, Outcome, Output, Program, User } from '../../types/index.js';
import type {
  AssetCondition,
  AssetDocumentType,
  AssetOperationalStatus,
  AssetOwnershipType,
  InventoryAsset,
  InventoryCategory,
} from '../../types/inventory.js';
import {
  ASSET_CONDITION_OPTIONS,
  ASSET_DOCUMENT_TYPE_OPTIONS,
  ASSET_FUNDING_SOURCE_OPTIONS,
  ASSET_OWNERSHIP_OPTIONS,
  ASSET_STATUS_OPTIONS,
} from '../../types/inventory.js';
import { api } from '../../lib/api.js';

interface PendingDocAttachment {
  docType: AssetDocumentType;
  fileName: string;
  mimeType?: string;
  fileSize?: number;
  dataUrl?: string;
}

interface AssetFormModalProps {
  isOpen: boolean;
  editingAsset: InventoryAsset | null;
  categories: InventoryCategory[];
  programs: Program[];
  outcomes: Outcome[];
  outputs: Output[];
  activities: Activity[];
  users: User[];
  onClose: () => void;
  onSaved: (asset: InventoryAsset, isEdit: boolean) => void;
  onCategoryCreated: (category: InventoryCategory) => void;
}

export const AssetFormModal: React.FC<AssetFormModalProps> = ({
  isOpen,
  editingAsset,
  categories,
  programs,
  outcomes,
  outputs,
  activities,
  users,
  onClose,
  onSaved,
  onCategoryCreated,
}) => {
  const [name, setName] = useState(editingAsset?.name || '');
  const [categoryId, setCategoryId] = useState(editingAsset?.categoryId || categories[0]?.id || '');
  const [categoryName, setCategoryName] = useState(
    editingAsset?.categoryName || categories[0]?.name || 'IT & Electronics'
  );
  const [showNewCategory, setShowNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [description, setDescription] = useState(editingAsset?.description || '');
  const [brand, setBrand] = useState(editingAsset?.brand || '');
  const [model, setModel] = useState(editingAsset?.model || '');
  const [serialNumber, setSerialNumber] = useState(editingAsset?.serialNumber || '');
  const [quantity, setQuantity] = useState(String(editingAsset?.quantity ?? 1));
  const [unit, setUnit] = useState(editingAsset?.unit || 'Unit');

  // Acquisition & Funding (separate from Ownership)
  const [acquisitionDate, setAcquisitionDate] = useState(
    editingAsset?.acquisitionDate || new Date().toISOString().slice(0, 10)
  );
  const [acquisitionValue, setAcquisitionValue] = useState(
    editingAsset?.acquisitionValue ? String(editingAsset.acquisitionValue) : ''
  );
  const [fundingSource, setFundingSource] = useState(
    editingAsset?.fundingSource || 'WIJNA Internal Fund'
  );
  const [donorName, setDonorName] = useState(editingAsset?.donorName || '');
  const [grantNumber, setGrantNumber] = useState(editingAsset?.grantNumber || '');
  const [invoiceNumber, setInvoiceNumber] = useState(editingAsset?.invoiceNumber || '');

  // Ownership
  const [ownershipType, setOwnershipType] = useState<AssetOwnershipType>(
    editingAsset?.ownershipType || 'WIJNA-Owned'
  );
  const [ownershipSpecify, setOwnershipSpecify] = useState(editingAsset?.ownershipSpecify || '');

  // Program Assignment
  const [isGeneralOperations, setIsGeneralOperations] = useState<boolean>(
    editingAsset ? editingAsset.isGeneralOperations : true
  );
  const [programId, setProgramId] = useState(editingAsset?.programId || '');
  const [projectName, setProjectName] = useState(editingAsset?.projectName || '');
  const [outcomeId, setOutcomeId] = useState(editingAsset?.outcomeId || '');
  const [outputId, setOutputId] = useState(editingAsset?.outputId || '');
  const [activityId, setActivityId] = useState(editingAsset?.activityId || '');

  // Location & Responsible Person
  const [location, setLocation] = useState(editingAsset?.location || 'WIJNA Main Office');
  const [specificLocation, setSpecificLocation] = useState(editingAsset?.specificLocation || '');
  const [responsibleUserId, setResponsibleUserId] = useState(editingAsset?.responsibleUserId || '');
  const [responsibleUserName, setResponsibleUserName] = useState(
    editingAsset?.responsibleUserName || ''
  );
  const [department, setDepartment] = useState(editingAsset?.department || '');

  // Condition & Status
  const [condition, setCondition] = useState<AssetCondition>(editingAsset?.condition || 'Good');
  const [status, setStatus] = useState<AssetOperationalStatus>(
    editingAsset?.status || 'Available'
  );

  // Documents (attached during Add)
  const [pendingDocs, setPendingDocs] = useState<PendingDocAttachment[]>([]);
  const [selectedDocType, setSelectedDocType] = useState<AssetDocumentType>('Photo');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Remarks
  const [remarks, setRemarks] = useState(editingAsset?.remarks || '');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filteredOutcomes = useMemo(
    () => outcomes.filter((o) => !programId || o.programId === programId),
    [outcomes, programId]
  );
  const filteredOutputs = useMemo(
    () =>
      outputs.filter((op) => {
        if (outcomeId) return op.outcomeId === outcomeId;
        if (programId) return op.programId === programId;
        return true;
      }),
    [outputs, outcomeId, programId]
  );
  const filteredActivities = useMemo(
    () =>
      activities.filter((act) => {
        if (outputId) return act.outputId === outputId;
        if (outcomeId) return act.outcomeId === outcomeId;
        if (programId) return act.programId === programId;
        return true;
      }),
    [activities, outputId, outcomeId, programId]
  );

  const activeUsers = useMemo(
    () => users.filter((u) => u.isActive && u.role !== 'admin'),
    [users]
  );

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError('Document file exceeds maximum 3 MB size limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setPendingDocs((prev) => [
        ...prev,
        {
          docType: selectedDocType,
          fileName: file.name,
          mimeType: file.type,
          fileSize: file.size,
          dataUrl: String(reader.result || ''),
        },
      ]);
      if (fileInputRef.current) fileInputRef.current.value = '';
    };
    reader.readAsDataURL(file);
  };

  const handleQuickAddCategory = async () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    setError(null);
    try {
      const res = await api.createInventoryCategory({ name: trimmed });
      onCategoryCreated(res.category);
      setCategoryId(res.category.id);
      setCategoryName(res.category.name);
      setNewCategoryName('');
      setShowNewCategory(false);
    } catch (err: any) {
      setError(err.message || 'Failed to create category.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Asset Name is required.');
      return;
    }
    if (ownershipType === 'Other' && !ownershipSpecify.trim()) {
      setError('Please specify the ownership when "Other" is selected.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const selectedProgram = programs.find((p) => p.id === programId);
      const selectedOutcome = outcomes.find((o) => o.id === outcomeId);
      const selectedOutput = outputs.find((op) => op.id === outputId);
      const selectedActivity = activities.find((a) => a.id === activityId);

      const payload = {
        name: name.trim(),
        categoryId: categoryId || undefined,
        categoryName: categoryName || 'Other Assets',
        description: description.trim() || undefined,
        brand: brand.trim() || undefined,
        model: model.trim() || undefined,
        serialNumber: serialNumber.trim() || undefined,
        quantity: Math.max(1, Number.parseInt(quantity, 10) || 1),
        unit: unit.trim() || 'Unit',
        acquisitionDate: acquisitionDate || undefined,
        acquisitionValue: Number(acquisitionValue) || 0,
        currency: 'IDR',
        fundingSource: fundingSource.trim() || undefined,
        donorName: donorName.trim() || undefined,
        grantNumber: grantNumber.trim() || undefined,
        invoiceNumber: invoiceNumber.trim() || undefined,
        ownershipType,
        ownershipSpecify: ownershipType === 'Other' ? ownershipSpecify.trim() : undefined,
        isGeneralOperations,
        programId: isGeneralOperations ? undefined : programId || undefined,
        programName: isGeneralOperations
          ? 'Organizational / General Operations'
          : selectedProgram?.name || undefined,
        projectName: isGeneralOperations ? undefined : projectName.trim() || undefined,
        outcomeId: isGeneralOperations ? undefined : outcomeId || undefined,
        outcomeName: isGeneralOperations ? undefined : selectedOutcome?.name || undefined,
        outputId: isGeneralOperations ? undefined : outputId || undefined,
        outputName: isGeneralOperations ? undefined : selectedOutput?.name || undefined,
        activityId: isGeneralOperations ? undefined : activityId || undefined,
        activityName: isGeneralOperations ? undefined : selectedActivity?.name || undefined,
        location: location.trim() || 'WIJNA Main Office',
        specificLocation: specificLocation.trim() || undefined,
        responsibleUserId: responsibleUserId || undefined,
        responsibleUserName: responsibleUserName.trim() || undefined,
        department: department.trim() || undefined,
        condition,
        status,
        remarks: remarks.trim() || undefined,
        documents: editingAsset ? undefined : pendingDocs,
      };

      const res = editingAsset
        ? await api.updateInventoryAsset(editingAsset.id, payload)
        : await api.createInventoryAsset(payload);

      if (editingAsset && pendingDocs.length > 0) {
        for (const d of pendingDocs) {
          await api.addInventoryDocument(editingAsset.id, d);
        }
      }

      onSaved(res.asset, Boolean(editingAsset));
    } catch (err: any) {
      setError(err.message || 'Failed to save asset.');
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-xs bg-white border border-[#DCDCD8] rounded-md text-[#252525] focus:outline-none focus:border-[#1F7A63]';
  const labelClass = 'block text-[11px] font-medium text-[#5A5A58] mb-1';

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white border border-[#E5E5E3] rounded-lg shadow-xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#EAEAEA] bg-[#FAFAF9] flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-sm font-semibold text-[#252525]">
              {editingAsset ? `Edit Asset · ${editingAsset.assetCode}` : 'Add Asset'}
            </h3>
            <p className="text-[11px] text-[#787774] mt-0.5">
              {editingAsset
                ? 'Update asset details, program assignment, ownership, or status.'
                : 'Register a new organizational or program asset into WIJNA Inventory.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#787774] hover:text-[#252525] hover:bg-[#EFEFED] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto flex-1 px-5 py-4 space-y-5">
          {error && (
            <div className="px-3 py-2 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          {/* 1. Basic Information */}
          <section className="space-y-3">
            <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
              Basic Information
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Asset Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Lenovo ThinkPad X1 Carbon"
                  className={inputClass}
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-[#5A5A58]">Category *</label>
                  <button
                    type="button"
                    onClick={() => setShowNewCategory((prev) => !prev)}
                    className="text-[11px] text-[#1F7A63] hover:underline font-medium cursor-pointer"
                  >
                    {showNewCategory ? 'Cancel' : '+ New Category'}
                  </button>
                </div>
                {showNewCategory ? (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="Category name..."
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={handleQuickAddCategory}
                      className="px-3 py-1.5 rounded-md bg-[#1F7A63] text-white text-xs font-medium shrink-0 cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <select
                    value={categoryName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCategoryName(val);
                      const found = categories.find((c) => c.name === val);
                      setCategoryId(found?.id || '');
                    }}
                    className={inputClass}
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              <div className="md:col-span-2">
                <label className={labelClass}>Description</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Short functional description or specifications"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Brand</label>
                <input
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="e.g., Lenovo, Canon, Honda"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Model</label>
                <input
                  type="text"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  placeholder="e.g., ThinkPad X1 Gen 11"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Serial Number</label>
                <input
                  type="text"
                  value={serialNumber}
                  onChange={(e) => setSerialNumber(e.target.value)}
                  placeholder="Manufacturer serial / plate number"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelClass}>Quantity</label>
                  <input
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Unit</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="Unit / Set / Kit"
                    className={inputClass}
                  />
                </div>
              </div>
            </div>
          </section>

          {/* 2. Acquisition & Funding + Ownership */}
          <section className="space-y-3">
            <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
              Acquisition, Funding &amp; Ownership
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Ownership *</label>
                <select
                  value={ownershipType}
                  onChange={(e) => setOwnershipType(e.target.value as AssetOwnershipType)}
                  className={inputClass}
                >
                  {ASSET_OWNERSHIP_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              {ownershipType === 'Other' ? (
                <div>
                  <label className={labelClass}>Specify Ownership *</label>
                  <input
                    type="text"
                    required
                    value={ownershipSpecify}
                    onChange={(e) => setOwnershipSpecify(e.target.value)}
                    placeholder="Specify legal/organizational owner"
                    className={inputClass}
                  />
                </div>
              ) : (
                <div>
                  <label className={labelClass}>Funding Source (Separate from Ownership)</label>
                  <select
                    value={fundingSource}
                    onChange={(e) => setFundingSource(e.target.value)}
                    className={inputClass}
                  >
                    {ASSET_FUNDING_SOURCE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {ownershipType === 'Other' && (
                <div>
                  <label className={labelClass}>Funding Source</label>
                  <select
                    value={fundingSource}
                    onChange={(e) => setFundingSource(e.target.value)}
                    className={inputClass}
                  >
                    {ASSET_FUNDING_SOURCE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className={labelClass}>Donor</label>
                <input
                  type="text"
                  value={donorName}
                  onChange={(e) => setDonorName(e.target.value)}
                  placeholder="e.g., MCC, USAID, Institutional Donor"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Grant / Project Code</label>
                <input
                  type="text"
                  value={grantNumber}
                  onChange={(e) => setGrantNumber(e.target.value)}
                  placeholder="e.g., MCC-2026-01"
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className={labelClass}>Acquisition Date</label>
                <input
                  type="date"
                  value={acquisitionDate}
                  onChange={(e) => setAcquisitionDate(e.target.value)}
                  className={`${inputClass} font-mono`}
                />
              </div>
              <div>
                <label className={labelClass}>Acquisition Value (IDR)</label>
                <input
                  type="number"
                  min={0}
                  value={acquisitionValue}
                  onChange={(e) => setAcquisitionValue(e.target.value)}
                  placeholder="0"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Invoice Number</label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="Invoice / receipt reference"
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>
          </section>

          {/* 3. Program Assignment */}
          <section className="space-y-3">
            <div className="flex items-center justify-between pb-1.5 border-b border-[#EFEFED]">
              <h4 className="text-xs font-semibold text-[#252525]">Program Assignment</h4>
              <label className="inline-flex items-center gap-2 text-xs text-[#37352F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isGeneralOperations}
                  onChange={(e) => {
                    setIsGeneralOperations(e.target.checked);
                    if (e.target.checked) {
                      setProgramId('');
                      setProjectName('');
                      setOutcomeId('');
                      setOutputId('');
                      setActivityId('');
                    }
                  }}
                  className="rounded border-[#DCDCD8] accent-[#1F7A63]"
                />
                <span>Organizational / General Operations</span>
              </label>
            </div>
            {!isGeneralOperations && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Program</label>
                  <select
                    value={programId}
                    onChange={(e) => {
                      setProgramId(e.target.value);
                      setOutcomeId('');
                      setOutputId('');
                      setActivityId('');
                    }}
                    className={inputClass}
                  >
                    <option value="">Select WIJNA Program...</option>
                    {programs.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.code ? `${p.code} — ` : ''}
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Project</label>
                  <input
                    type="text"
                    value={projectName}
                    onChange={(e) => setProjectName(e.target.value)}
                    placeholder="Specific project or sub-grant name"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Outcome</label>
                  <select
                    value={outcomeId}
                    onChange={(e) => {
                      setOutcomeId(e.target.value);
                      setOutputId('');
                      setActivityId('');
                    }}
                    className={inputClass}
                  >
                    <option value="">Select Outcome (optional)...</option>
                    {filteredOutcomes.map((oc) => (
                      <option key={oc.id} value={oc.id}>
                        {oc.outcomeNumber ? `${oc.outcomeNumber} — ` : ''}
                        {oc.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Output</label>
                  <select
                    value={outputId}
                    onChange={(e) => {
                      setOutputId(e.target.value);
                      setActivityId('');
                    }}
                    className={inputClass}
                  >
                    <option value="">Select Output (optional)...</option>
                    {filteredOutputs.map((op) => (
                      <option key={op.id} value={op.id}>
                        {op.outputNumber || op.code ? `${op.outputNumber || op.code} — ` : ''}
                        {op.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className={labelClass}>Activity</label>
                  <select
                    value={activityId}
                    onChange={(e) => setActivityId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Select Activity (optional)...</option>
                    {filteredActivities.map((act) => (
                      <option key={act.id} value={act.id}>
                        {act.activityNumber || act.code ? `${act.activityNumber || act.code} — ` : ''}
                        {act.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </section>

          {/* 4. Location, Responsibility, Condition & Status */}
          <section className="space-y-3">
            <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
              Location, Responsibility &amp; Operational State
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Location *</label>
                <input
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g., WIJNA Main Office, Field Office"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Specific Location</label>
                <input
                  type="text"
                  value={specificLocation}
                  onChange={(e) => setSpecificLocation(e.target.value)}
                  placeholder="e.g., Storage Cabinet B, Finance Desk"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Responsible Person</label>
                <select
                  value={responsibleUserId}
                  onChange={(e) => {
                    const uid = e.target.value;
                    setResponsibleUserId(uid);
                    const found = activeUsers.find((u) => u.id === uid);
                    if (found) {
                      setResponsibleUserName(found.name);
                      if (!department) setDepartment(found.department || '');
                    }
                  }}
                  className={inputClass}
                >
                  <option value="">Unassigned / Select Staff...</option>
                  {activeUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.roleTitle})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Department / Unit</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="e.g., Operations, MEAL, Finance"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Condition</label>
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as AssetCondition)}
                  className={inputClass}
                >
                  {ASSET_CONDITION_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as AssetOperationalStatus)}
                  className={inputClass}
                >
                  {ASSET_STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* 5. Documents & Remarks */}
          <section className="space-y-3">
            <h4 className="text-xs font-semibold text-[#252525] pb-1.5 border-b border-[#EFEFED]">
              Documents &amp; Remarks
            </h4>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedDocType}
                onChange={(e) => setSelectedDocType(e.target.value as AssetDocumentType)}
                className="px-2.5 py-1.5 text-xs bg-white border border-[#DCDCD8] rounded-md text-[#252525]"
              >
                {ASSET_DOCUMENT_TYPE_OPTIONS.map((dt) => (
                  <option key={dt} value={dt}>
                    {dt}
                  </option>
                ))}
              </select>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,.pdf,.xlsx,.xls,.doc,.docx,.csv,.txt"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-1.5 rounded-md border border-[#DCDCD8] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#37352F] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[#5A5A58]" />
                <span>Attach File (max 3 MB)</span>
              </button>
            </div>

            {pendingDocs.length > 0 && (
              <div className="divide-y divide-[#EFEFED] border border-[#E5E5E3] rounded-md">
                {pendingDocs.map((doc, idx) => (
                  <div
                    key={`${doc.fileName}-${idx}`}
                    className="px-3 py-2 flex items-center justify-between text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[#252525] truncate">{doc.fileName}</span>
                      <span className="text-[#787774] ml-2">· {doc.docType}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDocs((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="p-1 text-[#787774] hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className={labelClass}>Remarks</label>
              <textarea
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional operational notes or asset handling remarks..."
                className={inputClass}
              />
            </div>
          </section>

          {/* Footer */}
          <div className="pt-3 border-t border-[#EAEAEA] flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 rounded-md border border-[#DCDCD8] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#37352F] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-md bg-[#1F7A63] hover:bg-[#17614E] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : editingAsset ? 'Save Changes' : 'Register Asset'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
