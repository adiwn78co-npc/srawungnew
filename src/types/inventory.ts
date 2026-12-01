export type AssetOwnershipType =
  | 'WIJNA-Owned'
  | 'Donor-Owned'
  | 'Project-Owned'
  | 'Partner-Owned'
  | 'Community-Owned'
  | 'Government-Owned'
  | 'Personal-Owned'
  | 'Other';

export type AssetCondition =
  | 'Excellent'
  | 'Good'
  | 'Fair'
  | 'Poor'
  | 'Damaged'
  | 'Beyond Repair';

export type AssetOperationalStatus =
  | 'Available'
  | 'In Use'
  | 'Assigned'
  | 'Borrowed'
  | 'In Storage'
  | 'Under Maintenance'
  | 'Transferred'
  | 'Donated'
  | 'Disposed'
  | 'Lost'
  | 'Written Off';

export type AssetDocumentType =
  | 'Photo'
  | 'Invoice'
  | 'Receipt'
  | 'Handover Document'
  | 'Other';

export type AssetAssignmentTargetType =
  | 'Staff'
  | 'Program'
  | 'Project'
  | 'Partner'
  | 'Community';

export type AssetMaintenanceStatus =
  | 'Scheduled'
  | 'In Progress'
  | 'Completed'
  | 'Cancelled';

export type AssetTransferType =
  | 'Transfer to Partner'
  | 'Transfer to Community'
  | 'Return to Donor'
  | 'Donated'
  | 'Disposed'
  | 'Written Off'
  | 'Ownership Change';

export type StockOpnameVerificationStatus =
  | 'Verified'
  | 'Not Found'
  | 'Location Mismatch'
  | 'Condition Mismatch'
  | 'Quantity Mismatch';

export type ProjectClosureDisposition =
  | 'Retain by WIJNA'
  | 'Transfer to Partner'
  | 'Transfer to Community'
  | 'Return to Donor'
  | 'Dispose'
  | 'Pending Decision';

export const ASSET_OWNERSHIP_OPTIONS: AssetOwnershipType[] = [
  'WIJNA-Owned',
  'Donor-Owned',
  'Project-Owned',
  'Partner-Owned',
  'Community-Owned',
  'Government-Owned',
  'Personal-Owned',
  'Other',
];

export const ASSET_FUNDING_SOURCE_OPTIONS: string[] = [
  'MCC',
  'WIJNA Internal Fund',
  'Other Donor',
  'Government Grant',
  'Partner Contribution',
  'Community Contribution',
  'Other',
];

export const ASSET_CONDITION_OPTIONS: AssetCondition[] = [
  'Excellent',
  'Good',
  'Fair',
  'Poor',
  'Damaged',
  'Beyond Repair',
];

export const ASSET_STATUS_OPTIONS: AssetOperationalStatus[] = [
  'Available',
  'In Use',
  'Assigned',
  'Borrowed',
  'In Storage',
  'Under Maintenance',
  'Transferred',
  'Donated',
  'Disposed',
  'Lost',
  'Written Off',
];

export const ASSET_DOCUMENT_TYPE_OPTIONS: AssetDocumentType[] = [
  'Photo',
  'Invoice',
  'Receipt',
  'Handover Document',
  'Other',
];

export const ASSET_ASSIGNMENT_TARGET_TYPES: AssetAssignmentTargetType[] = [
  'Staff',
  'Program',
  'Project',
  'Partner',
  'Community',
];

export const ASSET_TRANSFER_TYPE_OPTIONS: AssetTransferType[] = [
  'Transfer to Partner',
  'Transfer to Community',
  'Return to Donor',
  'Donated',
  'Disposed',
  'Written Off',
  'Ownership Change',
];

export const STOCK_OPNAME_STATUS_OPTIONS: StockOpnameVerificationStatus[] = [
  'Verified',
  'Not Found',
  'Location Mismatch',
  'Condition Mismatch',
  'Quantity Mismatch',
];

export const PROJECT_CLOSURE_DISPOSITION_OPTIONS: ProjectClosureDisposition[] = [
  'Retain by WIJNA',
  'Transfer to Partner',
  'Transfer to Community',
  'Return to Donor',
  'Dispose',
  'Pending Decision',
];

export interface InventoryCategory {
  id: string;
  code: string;
  name: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
}

export interface InventoryAsset {
  id: string;
  assetCode: string;
  name: string;
  categoryId?: string;
  categoryName: string;
  description?: string;
  brand?: string;
  model?: string;
  serialNumber?: string;
  quantity: number;
  unit: string;
  acquisitionDate?: string;
  acquisitionValue: number;
  currency: string;
  fundingSource?: string;
  donorName?: string;
  grantNumber?: string;
  invoiceNumber?: string;
  ownershipType: AssetOwnershipType;
  ownershipSpecify?: string;
  isGeneralOperations: boolean;
  programId?: string;
  programName?: string;
  projectName?: string;
  outcomeId?: string;
  outcomeName?: string;
  outputId?: string;
  outputName?: string;
  activityId?: string;
  activityName?: string;
  location: string;
  specificLocation?: string;
  responsibleUserId?: string;
  responsibleUserName?: string;
  department?: string;
  condition: AssetCondition;
  status: AssetOperationalStatus;
  lastInspectionDate?: string;
  lastOpnameStatus?: StockOpnameVerificationStatus | string;
  closureDisposition?: ProjectClosureDisposition;
  closureDecisionNotes?: string;
  closureDecidedBy?: string;
  closureDecidedAt?: string;
  remarks?: string;
  createdById?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
  documentsCount?: number;
}

export interface InventoryAssignment {
  id: string;
  assetId: string;
  assignedToType: AssetAssignmentTargetType;
  assignedToId?: string;
  assignedToName: string;
  assignmentDate: string;
  expectedReturnDate?: string;
  returnedDate?: string;
  notes?: string;
  status: 'Active' | 'Returned';
  recordedById?: string;
  recordedByName?: string;
  createdAt: string;
}

export interface InventoryMovement {
  id: string;
  assetId: string;
  previousLocation?: string;
  previousSpecificLocation?: string;
  newLocation: string;
  newSpecificLocation?: string;
  movementDate: string;
  reason?: string;
  responsibleUserId?: string;
  responsibleUserName?: string;
  recordedById?: string;
  recordedByName?: string;
  createdAt: string;
}

export interface InventoryMaintenance {
  id: string;
  assetId: string;
  maintenanceDate: string;
  description: string;
  cost: number;
  status: AssetMaintenanceStatus;
  vendorName?: string;
  completedDate?: string;
  recordedById?: string;
  recordedByName?: string;
  createdAt: string;
}

export interface InventoryDisposal {
  id: string;
  assetId: string;
  transferType: AssetTransferType;
  recipient?: string;
  actionDate: string;
  reason?: string;
  approvalStatus: string;
  approvedByName?: string;
  documentRef?: string;
  previousOwnership?: string;
  newOwnership?: string;
  recordedById?: string;
  recordedByName?: string;
  createdAt: string;
}

export interface InventoryStockOpnameRecord {
  id: string;
  assetId: string;
  auditPeriod: string;
  location?: string;
  verificationStatus: StockOpnameVerificationStatus;
  observedCondition?: AssetCondition;
  observedLocation?: string;
  observedQuantity?: number;
  notes?: string;
  verifiedById?: string;
  verifiedByName?: string;
  verifiedAt: string;
}

export interface InventoryDocument {
  id: string;
  assetId: string;
  docType: AssetDocumentType;
  fileName: string;
  mimeType?: string;
  fileSize?: number;
  dataUrl?: string;
  externalUrl?: string;
  notes?: string;
  uploadedById?: string;
  uploadedByName?: string;
  uploadedAt: string;
}

export interface InventoryHistoryEvent {
  id: string;
  type:
    | 'Created'
    | 'Assigned'
    | 'Moved'
    | 'Maintenance'
    | 'Ownership Change'
    | 'Transferred'
    | 'Stock Opname'
    | 'Closure Decision';
  title: string;
  description: string;
  actorName?: string;
  timestamp: string;
}

export interface InventoryAssetDetailBundle {
  asset: InventoryAsset;
  assignments: InventoryAssignment[];
  movements: InventoryMovement[];
  maintenance: InventoryMaintenance[];
  disposals: InventoryDisposal[];
  stockOpname: InventoryStockOpnameRecord[];
  documents: InventoryDocument[];
  history: InventoryHistoryEvent[];
}

export interface InventoryPermissions {
  canManageAssets: boolean;
  canDeleteAssets: boolean;
  canApproveTransfers: boolean;
  canRunStockOpname: boolean;
}

export interface InventoryBootstrapResponse {
  assets: InventoryAsset[];
  categories: InventoryCategory[];
  stockOpnameRecords: InventoryStockOpnameRecord[];
  assignments: InventoryAssignment[];
  maintenance: InventoryMaintenance[];
  disposals: InventoryDisposal[];
  locations: string[];
  donors: string[];
  permissions: InventoryPermissions;
}
