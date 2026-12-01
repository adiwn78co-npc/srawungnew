import crypto from 'crypto';
import type { MysqlPoolLike } from './mysqlPool.ts';
import { verifyAndGetMysqlPool } from './mysqlPool.ts';
import type { User } from '../types/index.ts';
import type {
  AssetCondition,
  AssetDocumentType,
  AssetMaintenanceStatus,
  AssetOperationalStatus,
  AssetOwnershipType,
  AssetTransferType,
  InventoryAsset,
  InventoryAssetDetailBundle,
  InventoryAssignment,
  InventoryBootstrapResponse,
  InventoryCategory,
  InventoryDisposal,
  InventoryDocument,
  InventoryHistoryEvent,
  InventoryMaintenance,
  InventoryMovement,
  InventoryPermissions,
  InventoryStockOpnameRecord,
  ProjectClosureDisposition,
  StockOpnameVerificationStatus,
} from '../types/inventory.ts';

let inventorySchemaEnsured = false;

const DEFAULT_INVENTORY_CATEGORIES: Array<{
  id: string;
  code: string;
  name: string;
  description: string;
}> = [
  { id: 'cat-it', code: 'IT', name: 'IT & Electronics', description: 'Laptops, desktops, monitors, printers, projectors, tablets' },
  { id: 'cat-furn', code: 'FRN', name: 'Office Furniture', description: 'Desks, ergonomic chairs, cabinets, meeting tables' },
  { id: 'cat-field', code: 'FLD', name: 'Field & Program Equipment', description: 'Field kits, tents, measuring instruments, facilitation tools' },
  { id: 'cat-av', code: 'AVD', name: 'Audio Visual & Documentation', description: 'Cameras, tripods, microphones, audio recorders, PA systems' },
  { id: 'cat-veh', code: 'VEH', name: 'Vehicles & Transport', description: 'Motorcycles, operational vehicles, safety gear' },
  { id: 'cat-net', code: 'NET', name: 'Communication & Network', description: 'Routers, modems, switches, conference speakers, phones' },
  { id: 'cat-trn', code: 'TRN', name: 'Training & Workshop Supplies', description: 'Whiteboards, flipchart stands, portable screens, training kits' },
  { id: 'cat-app', code: 'APP', name: 'Office Appliances', description: 'AC units, water dispensers, refrigerators, backup power / UPS' },
  { id: 'cat-oth', code: 'OTH', name: 'Other Assets', description: 'General organizational assets outside main categories' },
];

const ALLOWED_DOCUMENT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
  'text/csv',
]);

const MAX_DOCUMENT_DATA_URL_LENGTH = 4_200_000; // ~3 MB binary base64

export function resolveInventoryPermissions(user: User): InventoryPermissions {
  const role = user.role;
  const canManageAssets =
    role === 'system_admin' ||
    role === 'admin' ||
    role === 'director' ||
    role === 'finance' ||
    role === 'hr' ||
    role === 'program_manager' ||
    role === 'meal' ||
    Boolean(user.permissions?.canManagePrograms);

  const canDeleteAssets =
    role === 'system_admin' ||
    role === 'admin' ||
    role === 'director' ||
    role === 'finance';

  const canApproveTransfers =
    role === 'system_admin' ||
    role === 'admin' ||
    role === 'director' ||
    role === 'finance' ||
    role === 'program_manager';

  return {
    canManageAssets,
    canDeleteAssets,
    canApproveTransfers,
    canRunStockOpname: true,
  };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
}

function cleanStr(val: unknown, maxLen: number): string | null {
  if (val === null || val === undefined) return null;
  const s = String(val).trim();
  if (!s) return null;
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function sanitizeExternalUrl(val: unknown): string | null {
  const raw = cleanStr(val, 1000);
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function ensureInventoryTables(pool?: MysqlPoolLike): Promise<MysqlPoolLike> {
  const activePool = pool || (await verifyAndGetMysqlPool());
  if (inventorySchemaEnsured) {
    return activePool;
  }

  const ddlStatements = [
    `CREATE TABLE IF NOT EXISTS inventory_categories (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      code VARCHAR(32) NOT NULL,
      name VARCHAR(160) NOT NULL,
      description TEXT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at VARCHAR(64) NOT NULL,
      UNIQUE KEY uq_inv_cat_name (name)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS inventory_assets (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      asset_code VARCHAR(64) NOT NULL,
      name VARCHAR(255) NOT NULL,
      category_id VARCHAR(128) NULL,
      category_name VARCHAR(160) NOT NULL,
      description TEXT NULL,
      brand VARCHAR(160) NULL,
      model VARCHAR(160) NULL,
      serial_number VARCHAR(160) NULL,
      quantity INT NOT NULL DEFAULT 1,
      unit VARCHAR(48) NOT NULL DEFAULT 'Unit',
      acquisition_date VARCHAR(32) NULL,
      acquisition_value DECIMAL(18, 2) NOT NULL DEFAULT 0,
      currency VARCHAR(16) NOT NULL DEFAULT 'IDR',
      funding_source VARCHAR(160) NULL,
      donor_name VARCHAR(255) NULL,
      grant_number VARCHAR(128) NULL,
      invoice_number VARCHAR(128) NULL,
      ownership_type VARCHAR(64) NOT NULL DEFAULT 'WIJNA-Owned',
      ownership_specify VARCHAR(255) NULL,
      is_general_operations TINYINT(1) NOT NULL DEFAULT 1,
      program_id VARCHAR(128) NULL,
      program_name VARCHAR(255) NULL,
      project_name VARCHAR(255) NULL,
      outcome_id VARCHAR(128) NULL,
      outcome_name TEXT NULL,
      output_id VARCHAR(128) NULL,
      output_name TEXT NULL,
      activity_id VARCHAR(128) NULL,
      activity_name TEXT NULL,
      location VARCHAR(255) NOT NULL DEFAULT 'WIJNA Main Office',
      specific_location VARCHAR(255) NULL,
      responsible_user_id VARCHAR(128) NULL,
      responsible_user_name VARCHAR(255) NULL,
      department VARCHAR(160) NULL,
      asset_condition VARCHAR(48) NOT NULL DEFAULT 'Good',
      operational_status VARCHAR(64) NOT NULL DEFAULT 'Available',
      last_inspection_date VARCHAR(32) NULL,
      last_opname_status VARCHAR(64) NULL,
      closure_disposition VARCHAR(64) NULL DEFAULT 'Pending Decision',
      closure_decision_notes TEXT NULL,
      closure_decided_by VARCHAR(255) NULL,
      closure_decided_at VARCHAR(64) NULL,
      remarks TEXT NULL,
      created_by_id VARCHAR(128) NULL,
      created_by_name VARCHAR(255) NULL,
      created_at VARCHAR(64) NOT NULL,
      updated_at VARCHAR(64) NOT NULL,
      UNIQUE KEY uq_inv_asset_code (asset_code),
      INDEX idx_inv_assets_category (category_name),
      INDEX idx_inv_assets_ownership (ownership_type),
      INDEX idx_inv_assets_program (program_id),
      INDEX idx_inv_assets_location (location),
      INDEX idx_inv_assets_condition (asset_condition),
      INDEX idx_inv_assets_status (operational_status),
      INDEX idx_inv_assets_created (created_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS inventory_assignments (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      asset_id VARCHAR(128) NOT NULL,
      assigned_to_type VARCHAR(48) NOT NULL,
      assigned_to_id VARCHAR(128) NULL,
      assigned_to_name VARCHAR(255) NOT NULL,
      assignment_date VARCHAR(32) NOT NULL,
      expected_return_date VARCHAR(32) NULL,
      returned_date VARCHAR(32) NULL,
      notes TEXT NULL,
      status VARCHAR(32) NOT NULL DEFAULT 'Active',
      recorded_by_id VARCHAR(128) NULL,
      recorded_by_name VARCHAR(255) NULL,
      created_at VARCHAR(64) NOT NULL,
      INDEX idx_inv_assign_asset (asset_id),
      INDEX idx_inv_assign_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS inventory_movements (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      asset_id VARCHAR(128) NOT NULL,
      previous_location VARCHAR(255) NULL,
      previous_specific_location VARCHAR(255) NULL,
      new_location VARCHAR(255) NOT NULL,
      new_specific_location VARCHAR(255) NULL,
      movement_date VARCHAR(32) NOT NULL,
      reason TEXT NULL,
      responsible_user_id VARCHAR(128) NULL,
      responsible_user_name VARCHAR(255) NULL,
      recorded_by_id VARCHAR(128) NULL,
      recorded_by_name VARCHAR(255) NULL,
      created_at VARCHAR(64) NOT NULL,
      INDEX idx_inv_move_asset (asset_id),
      INDEX idx_inv_move_date (movement_date)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS inventory_maintenance (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      asset_id VARCHAR(128) NOT NULL,
      maintenance_date VARCHAR(32) NOT NULL,
      description TEXT NOT NULL,
      cost DECIMAL(18, 2) NOT NULL DEFAULT 0,
      status VARCHAR(48) NOT NULL DEFAULT 'In Progress',
      vendor_name VARCHAR(255) NULL,
      completed_date VARCHAR(32) NULL,
      recorded_by_id VARCHAR(128) NULL,
      recorded_by_name VARCHAR(255) NULL,
      created_at VARCHAR(64) NOT NULL,
      INDEX idx_inv_maint_asset (asset_id),
      INDEX idx_inv_maint_status (status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS inventory_disposals (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      asset_id VARCHAR(128) NOT NULL,
      transfer_type VARCHAR(64) NOT NULL,
      recipient VARCHAR(255) NULL,
      action_date VARCHAR(32) NOT NULL,
      reason TEXT NULL,
      approval_status VARCHAR(64) NOT NULL DEFAULT 'Approved',
      approved_by_name VARCHAR(255) NULL,
      document_ref VARCHAR(255) NULL,
      previous_ownership VARCHAR(64) NULL,
      new_ownership VARCHAR(64) NULL,
      recorded_by_id VARCHAR(128) NULL,
      recorded_by_name VARCHAR(255) NULL,
      created_at VARCHAR(64) NOT NULL,
      INDEX idx_inv_disp_asset (asset_id),
      INDEX idx_inv_disp_type (transfer_type)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS inventory_stock_opname (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      asset_id VARCHAR(128) NOT NULL,
      audit_period VARCHAR(64) NOT NULL,
      location VARCHAR(255) NULL,
      verification_status VARCHAR(48) NOT NULL,
      observed_condition VARCHAR(48) NULL,
      observed_location VARCHAR(255) NULL,
      observed_quantity INT NULL,
      notes TEXT NULL,
      verified_by_id VARCHAR(128) NULL,
      verified_by_name VARCHAR(255) NULL,
      verified_at VARCHAR(64) NOT NULL,
      INDEX idx_inv_opname_asset (asset_id),
      INDEX idx_inv_opname_period (audit_period)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS inventory_documents (
      id VARCHAR(128) NOT NULL PRIMARY KEY,
      asset_id VARCHAR(128) NOT NULL,
      doc_type VARCHAR(64) NOT NULL DEFAULT 'Other',
      file_name VARCHAR(255) NOT NULL,
      mime_type VARCHAR(128) NULL,
      file_size INT NULL,
      data_url MEDIUMTEXT NULL,
      external_url TEXT NULL,
      notes TEXT NULL,
      uploaded_by_id VARCHAR(128) NULL,
      uploaded_by_name VARCHAR(255) NULL,
      uploaded_at VARCHAR(64) NOT NULL,
      INDEX idx_inv_doc_asset (asset_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  for (const ddl of ddlStatements) {
    await activePool.query(ddl);
  }

  const nowIso = new Date().toISOString();
  for (const cat of DEFAULT_INVENTORY_CATEGORIES) {
    await activePool.query(
      `INSERT IGNORE INTO inventory_categories (id, code, name, description, is_active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`,
      [cat.id, cat.code, cat.name, cat.description, nowIso]
    );
  }

  inventorySchemaEnsured = true;
  return activePool;
}

function mapCategoryRow(r: any): InventoryCategory {
  return {
    id: String(r.id),
    code: String(r.code || 'AST'),
    name: String(r.name),
    description: r.description || undefined,
    isActive: Boolean(Number(r.is_active ?? 1)),
    createdAt: String(r.created_at || ''),
  };
}

function mapAssetRow(r: any): InventoryAsset {
  return {
    id: String(r.id),
    assetCode: String(r.asset_code),
    name: String(r.name),
    categoryId: r.category_id || undefined,
    categoryName: String(r.category_name || 'Other Assets'),
    description: r.description || undefined,
    brand: r.brand || undefined,
    model: r.model || undefined,
    serialNumber: r.serial_number || undefined,
    quantity: Number(r.quantity) || 1,
    unit: String(r.unit || 'Unit'),
    acquisitionDate: r.acquisition_date || undefined,
    acquisitionValue: Number(r.acquisition_value) || 0,
    currency: String(r.currency || 'IDR'),
    fundingSource: r.funding_source || undefined,
    donorName: r.donor_name || undefined,
    grantNumber: r.grant_number || undefined,
    invoiceNumber: r.invoice_number || undefined,
    ownershipType: (r.ownership_type || 'WIJNA-Owned') as AssetOwnershipType,
    ownershipSpecify: r.ownership_specify || undefined,
    isGeneralOperations: Boolean(Number(r.is_general_operations ?? 1)),
    programId: r.program_id || undefined,
    programName: r.program_name || undefined,
    projectName: r.project_name || undefined,
    outcomeId: r.outcome_id || undefined,
    outcomeName: r.outcome_name || undefined,
    outputId: r.output_id || undefined,
    outputName: r.output_name || undefined,
    activityId: r.activity_id || undefined,
    activityName: r.activity_name || undefined,
    location: String(r.location || 'WIJNA Main Office'),
    specificLocation: r.specific_location || undefined,
    responsibleUserId: r.responsible_user_id || undefined,
    responsibleUserName: r.responsible_user_name || undefined,
    department: r.department || undefined,
    condition: (r.asset_condition || 'Good') as AssetCondition,
    status: (r.operational_status || 'Available') as AssetOperationalStatus,
    lastInspectionDate: r.last_inspection_date || undefined,
    lastOpnameStatus: r.last_opname_status || undefined,
    closureDisposition: (r.closure_disposition || 'Pending Decision') as ProjectClosureDisposition,
    closureDecisionNotes: r.closure_decision_notes || undefined,
    closureDecidedBy: r.closure_decided_by || undefined,
    closureDecidedAt: r.closure_decided_at || undefined,
    remarks: r.remarks || undefined,
    createdById: r.created_by_id || undefined,
    createdByName: r.created_by_name || undefined,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
    documentsCount: r.documents_count !== undefined ? Number(r.documents_count) : undefined,
  };
}

function mapAssignmentRow(r: any): InventoryAssignment {
  return {
    id: String(r.id),
    assetId: String(r.asset_id),
    assignedToType: r.assigned_to_type,
    assignedToId: r.assigned_to_id || undefined,
    assignedToName: String(r.assigned_to_name),
    assignmentDate: String(r.assignment_date),
    expectedReturnDate: r.expected_return_date || undefined,
    returnedDate: r.returned_date || undefined,
    notes: r.notes || undefined,
    status: r.status === 'Returned' ? 'Returned' : 'Active',
    recordedById: r.recorded_by_id || undefined,
    recordedByName: r.recorded_by_name || undefined,
    createdAt: String(r.created_at || ''),
  };
}

function mapMovementRow(r: any): InventoryMovement {
  return {
    id: String(r.id),
    assetId: String(r.asset_id),
    previousLocation: r.previous_location || undefined,
    previousSpecificLocation: r.previous_specific_location || undefined,
    newLocation: String(r.new_location),
    newSpecificLocation: r.new_specific_location || undefined,
    movementDate: String(r.movement_date),
    reason: r.reason || undefined,
    responsibleUserId: r.responsible_user_id || undefined,
    responsibleUserName: r.responsible_user_name || undefined,
    recordedById: r.recorded_by_id || undefined,
    recordedByName: r.recorded_by_name || undefined,
    createdAt: String(r.created_at || ''),
  };
}

function mapMaintenanceRow(r: any): InventoryMaintenance {
  return {
    id: String(r.id),
    assetId: String(r.asset_id),
    maintenanceDate: String(r.maintenance_date),
    description: String(r.description),
    cost: Number(r.cost) || 0,
    status: (r.status || 'In Progress') as AssetMaintenanceStatus,
    vendorName: r.vendor_name || undefined,
    completedDate: r.completed_date || undefined,
    recordedById: r.recorded_by_id || undefined,
    recordedByName: r.recorded_by_name || undefined,
    createdAt: String(r.created_at || ''),
  };
}

function mapDisposalRow(r: any): InventoryDisposal {
  return {
    id: String(r.id),
    assetId: String(r.asset_id),
    transferType: r.transfer_type as AssetTransferType,
    recipient: r.recipient || undefined,
    actionDate: String(r.action_date),
    reason: r.reason || undefined,
    approvalStatus: String(r.approval_status || 'Approved'),
    approvedByName: r.approved_by_name || undefined,
    documentRef: r.document_ref || undefined,
    previousOwnership: r.previous_ownership || undefined,
    newOwnership: r.new_ownership || undefined,
    recordedById: r.recorded_by_id || undefined,
    recordedByName: r.recorded_by_name || undefined,
    createdAt: String(r.created_at || ''),
  };
}

function mapOpnameRow(r: any): InventoryStockOpnameRecord {
  return {
    id: String(r.id),
    assetId: String(r.asset_id),
    auditPeriod: String(r.audit_period),
    location: r.location || undefined,
    verificationStatus: r.verification_status as StockOpnameVerificationStatus,
    observedCondition: r.observed_condition || undefined,
    observedLocation: r.observed_location || undefined,
    observedQuantity:
      r.observed_quantity !== null && r.observed_quantity !== undefined
        ? Number(r.observed_quantity)
        : undefined,
    notes: r.notes || undefined,
    verifiedById: r.verified_by_id || undefined,
    verifiedByName: r.verified_by_name || undefined,
    verifiedAt: String(r.verified_at || ''),
  };
}

function mapDocumentRow(r: any): InventoryDocument {
  return {
    id: String(r.id),
    assetId: String(r.asset_id),
    docType: (r.doc_type || 'Other') as AssetDocumentType,
    fileName: String(r.file_name),
    mimeType: r.mime_type || undefined,
    fileSize: r.file_size !== null && r.file_size !== undefined ? Number(r.file_size) : undefined,
    dataUrl: r.data_url || undefined,
    externalUrl: r.external_url || undefined,
    notes: r.notes || undefined,
    uploadedById: r.uploaded_by_id || undefined,
    uploadedByName: r.uploaded_by_name || undefined,
    uploadedAt: String(r.uploaded_at || ''),
  };
}

async function generateUniqueAssetCode(
  pool: MysqlPoolLike,
  categoryCode: string,
  acquisitionDate?: string | null
): Promise<string> {
  const cleanCat = (categoryCode || 'AST').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4) || 'AST';
  const yearMatch = String(acquisitionDate || '').match(/^(\d{4})/);
  const year = yearMatch ? yearMatch[1] : String(new Date().getFullYear());
  const prefix = `WJN-${cleanCat}-${year}-`;

  const [rows]: any = await pool.query(
    `SELECT asset_code FROM inventory_assets WHERE asset_code LIKE ? ORDER BY asset_code DESC LIMIT 20`,
    [`${prefix}%`]
  );
  let maxSeq = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const code = String(row.asset_code || '');
    const seqPart = code.slice(prefix.length);
    const num = Number.parseInt(seqPart, 10);
    if (!Number.isNaN(num) && num > maxSeq) {
      maxSeq = num;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export async function getInventoryBootstrap(currentUser: User): Promise<InventoryBootstrapResponse> {
  const pool = await ensureInventoryTables();

  const [catRows]: any = await pool.query(
    `SELECT * FROM inventory_categories WHERE is_active = 1 ORDER BY name ASC`
  );
  const [assetRows]: any = await pool.query(
    `SELECT a.*, (SELECT COUNT(*) FROM inventory_documents d WHERE d.asset_id = a.id) AS documents_count
     FROM inventory_assets a
     ORDER BY a.created_at DESC`
  );
  const [opnameRows]: any = await pool.query(
    `SELECT * FROM inventory_stock_opname ORDER BY verified_at DESC LIMIT 1000`
  );
  const [assignRows]: any = await pool.query(
    `SELECT * FROM inventory_assignments ORDER BY created_at DESC LIMIT 500`
  );
  const [maintRows]: any = await pool.query(
    `SELECT * FROM inventory_maintenance ORDER BY created_at DESC LIMIT 500`
  );
  const [dispRows]: any = await pool.query(
    `SELECT * FROM inventory_disposals ORDER BY created_at DESC LIMIT 500`
  );

  const assets = (Array.isArray(assetRows) ? assetRows : []).map(mapAssetRow);
  const categories = (Array.isArray(catRows) ? catRows : []).map(mapCategoryRow);
  const locations = Array.from(
    new Set(assets.map((a) => a.location).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));
  const donors = Array.from(
    new Set(assets.map((a) => a.donorName).filter((d): d is string => Boolean(d)))
  ).sort((a, b) => a.localeCompare(b));

  return {
    assets,
    categories,
    stockOpnameRecords: (Array.isArray(opnameRows) ? opnameRows : []).map(mapOpnameRow),
    assignments: (Array.isArray(assignRows) ? assignRows : []).map(mapAssignmentRow),
    maintenance: (Array.isArray(maintRows) ? maintRows : []).map(mapMaintenanceRow),
    disposals: (Array.isArray(dispRows) ? dispRows : []).map(mapDisposalRow),
    locations,
    donors,
    permissions: resolveInventoryPermissions(currentUser),
  };
}

export async function getInventoryAssetDetail(
  assetId: string
): Promise<InventoryAssetDetailBundle | null> {
  const pool = await ensureInventoryTables();
  const [assetRows]: any = await pool.query(
    `SELECT * FROM inventory_assets WHERE id = ? LIMIT 1`,
    [assetId]
  );
  if (!Array.isArray(assetRows) || assetRows.length === 0) {
    return null;
  }
  const asset = mapAssetRow(assetRows[0]);

  const [[assignRows], [moveRows], [maintRows], [dispRows], [opnameRows], [docRows]]: any =
    await Promise.all([
      pool.query(`SELECT * FROM inventory_assignments WHERE asset_id = ? ORDER BY created_at DESC`, [assetId]),
      pool.query(`SELECT * FROM inventory_movements WHERE asset_id = ? ORDER BY created_at DESC`, [assetId]),
      pool.query(`SELECT * FROM inventory_maintenance WHERE asset_id = ? ORDER BY created_at DESC`, [assetId]),
      pool.query(`SELECT * FROM inventory_disposals WHERE asset_id = ? ORDER BY created_at DESC`, [assetId]),
      pool.query(`SELECT * FROM inventory_stock_opname WHERE asset_id = ? ORDER BY verified_at DESC`, [assetId]),
      pool.query(`SELECT * FROM inventory_documents WHERE asset_id = ? ORDER BY uploaded_at DESC`, [assetId]),
    ]);

  const assignments = (Array.isArray(assignRows) ? assignRows : []).map(mapAssignmentRow);
  const movements = (Array.isArray(moveRows) ? moveRows : []).map(mapMovementRow);
  const maintenance = (Array.isArray(maintRows) ? maintRows : []).map(mapMaintenanceRow);
  const disposals = (Array.isArray(dispRows) ? dispRows : []).map(mapDisposalRow);
  const stockOpname = (Array.isArray(opnameRows) ? opnameRows : []).map(mapOpnameRow);
  const documents = (Array.isArray(docRows) ? docRows : []).map(mapDocumentRow);

  const history: InventoryHistoryEvent[] = [];

  history.push({
    id: `hist-create-${asset.id}`,
    type: 'Created',
    title: 'Asset Registered',
    description: `Registered ${asset.name} (${asset.assetCode}) · ${asset.ownershipType}${
      asset.location ? ` · Location: ${asset.location}` : ''
    }`,
    actorName: asset.createdByName || 'System',
    timestamp: asset.createdAt,
  });

  for (const a of assignments) {
    history.push({
      id: `hist-assign-${a.id}`,
      type: 'Assigned',
      title: `Assigned to ${a.assignedToType}: ${a.assignedToName}`,
      description: `${a.assignmentDate}${a.expectedReturnDate ? ` (Expected return: ${a.expectedReturnDate})` : ''}${
        a.notes ? ` — ${a.notes}` : ''
      }`,
      actorName: a.recordedByName,
      timestamp: a.createdAt,
    });
  }

  for (const m of movements) {
    history.push({
      id: `hist-move-${m.id}`,
      type: 'Moved',
      title: `Moved to ${m.newLocation}`,
      description: `From ${m.previousLocation || 'Unspecified'} → ${m.newLocation}${
        m.newSpecificLocation ? ` (${m.newSpecificLocation})` : ''
      }${m.reason ? ` — ${m.reason}` : ''}`,
      actorName: m.recordedByName || m.responsibleUserName,
      timestamp: m.createdAt,
    });
  }

  for (const mt of maintenance) {
    history.push({
      id: `hist-maint-${mt.id}`,
      type: 'Maintenance',
      title: `Maintenance (${mt.status})`,
      description: `${mt.description}${mt.cost > 0 ? ` · Cost: Rp ${mt.cost.toLocaleString('id-ID')}` : ''}`,
      actorName: mt.recordedByName,
      timestamp: mt.createdAt,
    });
  }

  for (const d of disposals) {
    history.push({
      id: `hist-disp-${d.id}`,
      type: d.transferType === 'Ownership Change' ? 'Ownership Change' : 'Transferred',
      title: d.transferType === 'Ownership Change' ? 'Ownership Changed' : d.transferType,
      description:
        d.transferType === 'Ownership Change'
          ? `${d.previousOwnership || '-'} → ${d.newOwnership || '-'}${d.reason ? ` — ${d.reason}` : ''}`
          : `${d.recipient ? `Recipient: ${d.recipient} · ` : ''}${d.reason || d.transferType}${
              d.approvalStatus ? ` (${d.approvalStatus})` : ''
            }`,
      actorName: d.approvedByName || d.recordedByName,
      timestamp: d.createdAt,
    });
  }

  for (const op of stockOpname) {
    history.push({
      id: `hist-opname-${op.id}`,
      type: 'Stock Opname',
      title: `Stock Opname (${op.auditPeriod}): ${op.verificationStatus}`,
      description: `Condition: ${op.observedCondition || asset.condition} · Location: ${
        op.observedLocation || op.location || asset.location
      }${op.notes ? ` — ${op.notes}` : ''}`,
      actorName: op.verifiedByName,
      timestamp: op.verifiedAt,
    });
  }

  if (asset.closureDecidedAt && asset.closureDisposition && asset.closureDisposition !== 'Pending Decision') {
    history.push({
      id: `hist-closure-${asset.id}`,
      type: 'Closure Decision',
      title: `Project Closure Disposition: ${asset.closureDisposition}`,
      description: asset.closureDecisionNotes || `Marked as ${asset.closureDisposition}`,
      actorName: asset.closureDecidedBy,
      timestamp: asset.closureDecidedAt,
    });
  }

  history.sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));

  return {
    asset,
    assignments,
    movements,
    maintenance,
    disposals,
    stockOpname,
    documents,
    history,
  };
}

export async function createInventoryCategory(
  payload: { name: string; code?: string; description?: string },
  _currentUser: User
): Promise<InventoryCategory> {
  const pool = await ensureInventoryTables();
  const name = cleanStr(payload.name, 160);
  if (!name) {
    throw Object.assign(new Error('Category name is required.'), { status: 400 });
  }
  const code = (
    cleanStr(payload.code, 16) ||
    name.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() ||
    'CAT'
  ).toUpperCase();
  const id = makeId('cat');
  const nowIso = new Date().toISOString();

  await pool.query(
    `INSERT INTO inventory_categories (id, code, name, description, is_active, created_at)
     VALUES (?, ?, ?, ?, 1, ?)`,
    [id, code, name, cleanStr(payload.description, 500), nowIso]
  );

  return {
    id,
    code,
    name,
    description: cleanStr(payload.description, 500) || undefined,
    isActive: true,
    createdAt: nowIso,
  };
}

export async function createInventoryAsset(
  payload: any,
  currentUser: User
): Promise<InventoryAsset> {
  const pool = await ensureInventoryTables();
  const name = cleanStr(payload?.name, 255);
  if (!name) {
    throw Object.assign(new Error('Asset Name is required.'), { status: 400 });
  }

  const nowIso = new Date().toISOString();
  const categoryName = cleanStr(payload?.categoryName, 160) || 'Other Assets';
  let categoryId = cleanStr(payload?.categoryId, 128);
  let categoryCode = 'AST';

  const [catRows]: any = await pool.query(
    `SELECT id, code, name FROM inventory_categories WHERE id = ? OR LOWER(name) = LOWER(?) LIMIT 1`,
    [categoryId || '', categoryName]
  );
  if (Array.isArray(catRows) && catRows.length > 0) {
    categoryId = String(catRows[0].id);
    categoryCode = String(catRows[0].code || 'AST');
  }

  const acquisitionDate = cleanStr(payload?.acquisitionDate, 32);
  const requestedCode = cleanStr(payload?.assetCode, 64);
  let assetCode = requestedCode || (await generateUniqueAssetCode(pool, categoryCode, acquisitionDate));

  // Ensure code uniqueness if custom code provided
  if (requestedCode) {
    const [existing]: any = await pool.query(
      `SELECT id FROM inventory_assets WHERE asset_code = ? LIMIT 1`,
      [requestedCode]
    );
    if (Array.isArray(existing) && existing.length > 0) {
      assetCode = await generateUniqueAssetCode(pool, categoryCode, acquisitionDate);
    }
  }

  const id = makeId('ast');
  const isGeneralOps =
    payload?.isGeneralOperations !== undefined
      ? Boolean(payload.isGeneralOperations)
      : !payload?.programId;

  const quantity = Math.max(1, Number.parseInt(String(payload?.quantity ?? 1), 10) || 1);
  const acquisitionValue = Math.max(0, Number(payload?.acquisitionValue) || 0);
  const ownershipType = cleanStr(payload?.ownershipType, 64) || 'WIJNA-Owned';
  const ownershipSpecify =
    ownershipType === 'Other' ? cleanStr(payload?.ownershipSpecify, 255) : null;

  await pool.query(
    `INSERT INTO inventory_assets (
      id, asset_code, name, category_id, category_name, description,
      brand, model, serial_number, quantity, unit,
      acquisition_date, acquisition_value, currency, funding_source, donor_name, grant_number, invoice_number,
      ownership_type, ownership_specify,
      is_general_operations, program_id, program_name, project_name,
      outcome_id, outcome_name, output_id, output_name, activity_id, activity_name,
      location, specific_location, responsible_user_id, responsible_user_name, department,
      asset_condition, operational_status, last_inspection_date,
      closure_disposition, remarks, created_by_id, created_by_name, created_at, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?,
      ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?, ?
    )`,
    [
      id,
      assetCode,
      name,
      categoryId,
      categoryName,
      cleanStr(payload?.description, 2000),
      cleanStr(payload?.brand, 160),
      cleanStr(payload?.model, 160),
      cleanStr(payload?.serialNumber, 160),
      quantity,
      cleanStr(payload?.unit, 48) || 'Unit',
      acquisitionDate,
      acquisitionValue,
      cleanStr(payload?.currency, 16) || 'IDR',
      cleanStr(payload?.fundingSource, 160),
      cleanStr(payload?.donorName, 255),
      cleanStr(payload?.grantNumber, 128),
      cleanStr(payload?.invoiceNumber, 128),
      ownershipType,
      ownershipSpecify,
      isGeneralOps ? 1 : 0,
      isGeneralOps ? null : cleanStr(payload?.programId, 128),
      isGeneralOps ? 'Organizational / General Operations' : cleanStr(payload?.programName, 255),
      isGeneralOps ? null : cleanStr(payload?.projectName, 255),
      isGeneralOps ? null : cleanStr(payload?.outcomeId, 128),
      isGeneralOps ? null : cleanStr(payload?.outcomeName, 1000),
      isGeneralOps ? null : cleanStr(payload?.outputId, 128),
      isGeneralOps ? null : cleanStr(payload?.outputName, 1000),
      isGeneralOps ? null : cleanStr(payload?.activityId, 128),
      isGeneralOps ? null : cleanStr(payload?.activityName, 1000),
      cleanStr(payload?.location, 255) || 'WIJNA Main Office',
      cleanStr(payload?.specificLocation, 255),
      cleanStr(payload?.responsibleUserId, 128),
      cleanStr(payload?.responsibleUserName, 255),
      cleanStr(payload?.department, 160),
      cleanStr(payload?.condition, 48) || 'Good',
      cleanStr(payload?.status, 64) || 'Available',
      cleanStr(payload?.lastInspectionDate, 32),
      cleanStr(payload?.closureDisposition, 64) || 'Pending Decision',
      cleanStr(payload?.remarks, 2000),
      currentUser.id,
      currentUser.name,
      nowIso,
      nowIso,
    ]
  );

  // Optional initial documents attached during creation
  if (Array.isArray(payload?.documents) && payload.documents.length > 0) {
    for (const doc of payload.documents.slice(0, 10)) {
      try {
        await addInventoryDocument(id, doc, currentUser);
      } catch {
        // skip invalid optional attachment without aborting asset creation
      }
    }
  }

  const [rows]: any = await pool.query(`SELECT * FROM inventory_assets WHERE id = ? LIMIT 1`, [id]);
  return mapAssetRow(rows[0]);
}

export async function updateInventoryAsset(
  assetId: string,
  payload: any,
  currentUser: User
): Promise<InventoryAsset | null> {
  const pool = await ensureInventoryTables();
  const [existingRows]: any = await pool.query(
    `SELECT * FROM inventory_assets WHERE id = ? LIMIT 1`,
    [assetId]
  );
  if (!Array.isArray(existingRows) || existingRows.length === 0) {
    return null;
  }
  const existing = mapAssetRow(existingRows[0]);
  const nowIso = new Date().toISOString();

  const name = cleanStr(payload?.name, 255) || existing.name;
  const categoryName = cleanStr(payload?.categoryName, 160) || existing.categoryName;
  const categoryId = cleanStr(payload?.categoryId, 128) ?? existing.categoryId ?? null;
  const isGeneralOps =
    payload?.isGeneralOperations !== undefined
      ? Boolean(payload.isGeneralOperations)
      : existing.isGeneralOperations;

  const newOwnership = (cleanStr(payload?.ownershipType, 64) || existing.ownershipType) as AssetOwnershipType;
  const newOwnershipSpecify =
    newOwnership === 'Other'
      ? cleanStr(payload?.ownershipSpecify, 255) ?? existing.ownershipSpecify ?? null
      : null;

  const quantity =
    payload?.quantity !== undefined
      ? Math.max(1, Number.parseInt(String(payload.quantity), 10) || 1)
      : existing.quantity;
  const acquisitionValue =
    payload?.acquisitionValue !== undefined
      ? Math.max(0, Number(payload.acquisitionValue) || 0)
      : existing.acquisitionValue;

  await pool.query(
    `UPDATE inventory_assets SET
      name = ?, category_id = ?, category_name = ?, description = ?,
      brand = ?, model = ?, serial_number = ?, quantity = ?, unit = ?,
      acquisition_date = ?, acquisition_value = ?, currency = ?,
      funding_source = ?, donor_name = ?, grant_number = ?, invoice_number = ?,
      ownership_type = ?, ownership_specify = ?,
      is_general_operations = ?, program_id = ?, program_name = ?, project_name = ?,
      outcome_id = ?, outcome_name = ?, output_id = ?, output_name = ?,
      activity_id = ?, activity_name = ?,
      location = ?, specific_location = ?, responsible_user_id = ?, responsible_user_name = ?, department = ?,
      asset_condition = ?, operational_status = ?, last_inspection_date = ?,
      remarks = ?, updated_at = ?
     WHERE id = ?`,
    [
      name,
      categoryId,
      categoryName,
      payload?.description !== undefined ? cleanStr(payload.description, 2000) : existing.description || null,
      payload?.brand !== undefined ? cleanStr(payload.brand, 160) : existing.brand || null,
      payload?.model !== undefined ? cleanStr(payload.model, 160) : existing.model || null,
      payload?.serialNumber !== undefined ? cleanStr(payload.serialNumber, 160) : existing.serialNumber || null,
      quantity,
      cleanStr(payload?.unit, 48) || existing.unit,
      payload?.acquisitionDate !== undefined ? cleanStr(payload.acquisitionDate, 32) : existing.acquisitionDate || null,
      acquisitionValue,
      cleanStr(payload?.currency, 16) || existing.currency,
      payload?.fundingSource !== undefined ? cleanStr(payload.fundingSource, 160) : existing.fundingSource || null,
      payload?.donorName !== undefined ? cleanStr(payload.donorName, 255) : existing.donorName || null,
      payload?.grantNumber !== undefined ? cleanStr(payload.grantNumber, 128) : existing.grantNumber || null,
      payload?.invoiceNumber !== undefined ? cleanStr(payload.invoiceNumber, 128) : existing.invoiceNumber || null,
      newOwnership,
      newOwnershipSpecify,
      isGeneralOps ? 1 : 0,
      isGeneralOps ? null : cleanStr(payload?.programId, 128),
      isGeneralOps ? 'Organizational / General Operations' : cleanStr(payload?.programName, 255),
      isGeneralOps ? null : cleanStr(payload?.projectName, 255),
      isGeneralOps ? null : cleanStr(payload?.outcomeId, 128),
      isGeneralOps ? null : cleanStr(payload?.outcomeName, 1000),
      isGeneralOps ? null : cleanStr(payload?.outputId, 128),
      isGeneralOps ? null : cleanStr(payload?.outputName, 1000),
      isGeneralOps ? null : cleanStr(payload?.activityId, 128),
      isGeneralOps ? null : cleanStr(payload?.activityName, 1000),
      cleanStr(payload?.location, 255) || existing.location,
      payload?.specificLocation !== undefined ? cleanStr(payload.specificLocation, 255) : existing.specificLocation || null,
      payload?.responsibleUserId !== undefined ? cleanStr(payload.responsibleUserId, 128) : existing.responsibleUserId || null,
      payload?.responsibleUserName !== undefined ? cleanStr(payload.responsibleUserName, 255) : existing.responsibleUserName || null,
      payload?.department !== undefined ? cleanStr(payload.department, 160) : existing.department || null,
      cleanStr(payload?.condition, 48) || existing.condition,
      cleanStr(payload?.status, 64) || existing.status,
      payload?.lastInspectionDate !== undefined ? cleanStr(payload.lastInspectionDate, 32) : existing.lastInspectionDate || null,
      payload?.remarks !== undefined ? cleanStr(payload.remarks, 2000) : existing.remarks || null,
      nowIso,
      assetId,
    ]
  );

  // Automatically log ownership change into inventory_disposals history if ownership changed
  if (newOwnership !== existing.ownershipType) {
    await pool.query(
      `INSERT INTO inventory_disposals (
        id, asset_id, transfer_type, recipient, action_date, reason,
        approval_status, approved_by_name, previous_ownership, new_ownership,
        recorded_by_id, recorded_by_name, created_at
      ) VALUES (?, ?, 'Ownership Change', ?, ?, ?, 'Approved', ?, ?, ?, ?, ?, ?)`,
      [
        makeId('disp'),
        assetId,
        newOwnership === 'Other' && newOwnershipSpecify ? newOwnershipSpecify : newOwnership,
        nowIso.slice(0, 10),
        `Ownership updated from ${existing.ownershipType} to ${newOwnership}`,
        currentUser.name,
        existing.ownershipType,
        newOwnership,
        currentUser.id,
        currentUser.name,
        nowIso,
      ]
    );
  }

  const [updatedRows]: any = await pool.query(
    `SELECT * FROM inventory_assets WHERE id = ? LIMIT 1`,
    [assetId]
  );
  return mapAssetRow(updatedRows[0]);
}

export async function deleteInventoryAsset(assetId: string): Promise<InventoryAsset | null> {
  const pool = await ensureInventoryTables();
  const [rows]: any = await pool.query(
    `SELECT * FROM inventory_assets WHERE id = ? LIMIT 1`,
    [assetId]
  );
  if (!Array.isArray(rows) || rows.length === 0) {
    return null;
  }
  const target = mapAssetRow(rows[0]);

  await Promise.all([
    pool.query(`DELETE FROM inventory_assignments WHERE asset_id = ?`, [assetId]),
    pool.query(`DELETE FROM inventory_movements WHERE asset_id = ?`, [assetId]),
    pool.query(`DELETE FROM inventory_maintenance WHERE asset_id = ?`, [assetId]),
    pool.query(`DELETE FROM inventory_disposals WHERE asset_id = ?`, [assetId]),
    pool.query(`DELETE FROM inventory_stock_opname WHERE asset_id = ?`, [assetId]),
    pool.query(`DELETE FROM inventory_documents WHERE asset_id = ?`, [assetId]),
  ]);
  await pool.query(`DELETE FROM inventory_assets WHERE id = ?`, [assetId]);

  return target;
}

export async function recordInventoryAssignment(
  assetId: string,
  payload: {
    assignedToType: string;
    assignedToId?: string;
    assignedToName: string;
    assignmentDate?: string;
    expectedReturnDate?: string;
    notes?: string;
  },
  currentUser: User
): Promise<InventoryAssignment> {
  const pool = await ensureInventoryTables();
  const assignedToName = cleanStr(payload.assignedToName, 255);
  if (!assignedToName) {
    throw Object.assign(new Error('Assigned To name is required.'), { status: 400 });
  }
  const nowIso = new Date().toISOString();
  const assignmentDate = cleanStr(payload.assignmentDate, 32) || nowIso.slice(0, 10);
  const assignedToType = cleanStr(payload.assignedToType, 48) || 'Staff';
  const id = makeId('asgn');

  // Close previous active assignments
  await pool.query(
    `UPDATE inventory_assignments SET status = 'Returned', returned_date = ? WHERE asset_id = ? AND status = 'Active'`,
    [assignmentDate, assetId]
  );

  await pool.query(
    `INSERT INTO inventory_assignments (
      id, asset_id, assigned_to_type, assigned_to_id, assigned_to_name,
      assignment_date, expected_return_date, notes, status,
      recorded_by_id, recorded_by_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?, ?)`,
    [
      id,
      assetId,
      assignedToType,
      cleanStr(payload.assignedToId, 128),
      assignedToName,
      assignmentDate,
      cleanStr(payload.expectedReturnDate, 32),
      cleanStr(payload.notes, 1000),
      currentUser.id,
      currentUser.name,
      nowIso,
    ]
  );

  // Sync operational status & responsible person when assigned to staff
  if (assignedToType === 'Staff') {
    await pool.query(
      `UPDATE inventory_assets SET operational_status = 'Assigned', responsible_user_id = COALESCE(?, responsible_user_id), responsible_user_name = ?, updated_at = ? WHERE id = ?`,
      [cleanStr(payload.assignedToId, 128), assignedToName, nowIso, assetId]
    );
  } else {
    await pool.query(
      `UPDATE inventory_assets SET operational_status = 'Assigned', updated_at = ? WHERE id = ?`,
      [nowIso, assetId]
    );
  }

  const [rows]: any = await pool.query(`SELECT * FROM inventory_assignments WHERE id = ? LIMIT 1`, [id]);
  return mapAssignmentRow(rows[0]);
}

export async function recordInventoryMovement(
  assetId: string,
  payload: {
    newLocation: string;
    newSpecificLocation?: string;
    movementDate?: string;
    reason?: string;
    responsibleUserId?: string;
    responsibleUserName?: string;
  },
  currentUser: User
): Promise<InventoryMovement> {
  const pool = await ensureInventoryTables();
  const newLocation = cleanStr(payload.newLocation, 255);
  if (!newLocation) {
    throw Object.assign(new Error('New Location is required.'), { status: 400 });
  }
  const [assetRows]: any = await pool.query(
    `SELECT location, specific_location, responsible_user_id, responsible_user_name FROM inventory_assets WHERE id = ? LIMIT 1`,
    [assetId]
  );
  if (!Array.isArray(assetRows) || assetRows.length === 0) {
    throw Object.assign(new Error('Asset not found.'), { status: 404 });
  }
  const prev = assetRows[0];
  const nowIso = new Date().toISOString();
  const movementDate = cleanStr(payload.movementDate, 32) || nowIso.slice(0, 10);
  const id = makeId('mov');

  const respId = cleanStr(payload.responsibleUserId, 128) || prev.responsible_user_id || null;
  const respName = cleanStr(payload.responsibleUserName, 255) || prev.responsible_user_name || null;

  await pool.query(
    `INSERT INTO inventory_movements (
      id, asset_id, previous_location, previous_specific_location,
      new_location, new_specific_location, movement_date, reason,
      responsible_user_id, responsible_user_name, recorded_by_id, recorded_by_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      assetId,
      prev.location || null,
      prev.specific_location || null,
      newLocation,
      cleanStr(payload.newSpecificLocation, 255),
      movementDate,
      cleanStr(payload.reason, 1000),
      respId,
      respName,
      currentUser.id,
      currentUser.name,
      nowIso,
    ]
  );

  await pool.query(
    `UPDATE inventory_assets SET location = ?, specific_location = ?, responsible_user_id = ?, responsible_user_name = ?, updated_at = ? WHERE id = ?`,
    [newLocation, cleanStr(payload.newSpecificLocation, 255), respId, respName, nowIso, assetId]
  );

  const [rows]: any = await pool.query(`SELECT * FROM inventory_movements WHERE id = ? LIMIT 1`, [id]);
  return mapMovementRow(rows[0]);
}

export async function recordInventoryMaintenance(
  assetId: string,
  payload: {
    maintenanceDate?: string;
    description: string;
    cost?: number;
    status?: AssetMaintenanceStatus;
    vendorName?: string;
    completedDate?: string;
  },
  currentUser: User
): Promise<InventoryMaintenance> {
  const pool = await ensureInventoryTables();
  const description = cleanStr(payload.description, 2000);
  if (!description) {
    throw Object.assign(new Error('Maintenance description is required.'), { status: 400 });
  }
  const nowIso = new Date().toISOString();
  const maintenanceDate = cleanStr(payload.maintenanceDate, 32) || nowIso.slice(0, 10);
  const status = (cleanStr(payload.status, 48) || 'In Progress') as AssetMaintenanceStatus;
  const cost = Math.max(0, Number(payload.cost) || 0);
  const id = makeId('mnt');

  await pool.query(
    `INSERT INTO inventory_maintenance (
      id, asset_id, maintenance_date, description, cost, status,
      vendor_name, completed_date, recorded_by_id, recorded_by_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      assetId,
      maintenanceDate,
      description,
      cost,
      status,
      cleanStr(payload.vendorName, 255),
      status === 'Completed' ? cleanStr(payload.completedDate, 32) || nowIso.slice(0, 10) : cleanStr(payload.completedDate, 32),
      currentUser.id,
      currentUser.name,
      nowIso,
    ]
  );

  if (status === 'In Progress' || status === 'Scheduled') {
    await pool.query(
      `UPDATE inventory_assets SET operational_status = 'Under Maintenance', updated_at = ? WHERE id = ?`,
      [nowIso, assetId]
    );
  } else if (status === 'Completed') {
    await pool.query(
      `UPDATE inventory_assets SET operational_status = CASE WHEN operational_status = 'Under Maintenance' THEN 'Available' ELSE operational_status END, last_inspection_date = ?, updated_at = ? WHERE id = ?`,
      [nowIso.slice(0, 10), nowIso, assetId]
    );
  }

  const [rows]: any = await pool.query(`SELECT * FROM inventory_maintenance WHERE id = ? LIMIT 1`, [id]);
  return mapMaintenanceRow(rows[0]);
}

export async function recordInventoryTransferOrDisposal(
  assetId: string,
  payload: {
    transferType: AssetTransferType;
    recipient?: string;
    actionDate?: string;
    reason?: string;
    approvalStatus?: string;
    approvedByName?: string;
    documentRef?: string;
    newOwnership?: AssetOwnershipType;
  },
  currentUser: User
): Promise<InventoryDisposal> {
  const pool = await ensureInventoryTables();
  const [assetRows]: any = await pool.query(
    `SELECT ownership_type FROM inventory_assets WHERE id = ? LIMIT 1`,
    [assetId]
  );
  if (!Array.isArray(assetRows) || assetRows.length === 0) {
    throw Object.assign(new Error('Asset not found.'), { status: 404 });
  }
  const prevOwnership = assetRows[0].ownership_type;
  const nowIso = new Date().toISOString();
  const actionDate = cleanStr(payload.actionDate, 32) || nowIso.slice(0, 10);
  const transferType = (cleanStr(payload.transferType, 64) || 'Transfer to Partner') as AssetTransferType;
  const id = makeId('dsp');

  let nextStatus: AssetOperationalStatus | null = null;
  let nextOwnership: string | null = payload.newOwnership || null;
  let nextClosure: ProjectClosureDisposition | null = null;

  if (transferType === 'Transfer to Partner') {
    nextStatus = 'Transferred';
    nextOwnership = nextOwnership || 'Partner-Owned';
    nextClosure = 'Transfer to Partner';
  } else if (transferType === 'Transfer to Community') {
    nextStatus = 'Transferred';
    nextOwnership = nextOwnership || 'Community-Owned';
    nextClosure = 'Transfer to Community';
  } else if (transferType === 'Return to Donor') {
    nextStatus = 'Transferred';
    nextOwnership = nextOwnership || 'Donor-Owned';
    nextClosure = 'Return to Donor';
  } else if (transferType === 'Donated') {
    nextStatus = 'Donated';
  } else if (transferType === 'Disposed') {
    nextStatus = 'Disposed';
    nextClosure = 'Dispose';
  } else if (transferType === 'Written Off') {
    nextStatus = 'Written Off';
    nextClosure = 'Dispose';
  }

  await pool.query(
    `INSERT INTO inventory_disposals (
      id, asset_id, transfer_type, recipient, action_date, reason,
      approval_status, approved_by_name, document_ref,
      previous_ownership, new_ownership, recorded_by_id, recorded_by_name, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      assetId,
      transferType,
      cleanStr(payload.recipient, 255),
      actionDate,
      cleanStr(payload.reason, 2000),
      cleanStr(payload.approvalStatus, 64) || 'Approved',
      cleanStr(payload.approvedByName, 255) || currentUser.name,
      cleanStr(payload.documentRef, 255),
      prevOwnership,
      nextOwnership,
      currentUser.id,
      currentUser.name,
      nowIso,
    ]
  );

  await pool.query(
    `UPDATE inventory_assets SET
      operational_status = COALESCE(?, operational_status),
      ownership_type = COALESCE(?, ownership_type),
      closure_disposition = COALESCE(?, closure_disposition),
      updated_at = ?
     WHERE id = ?`,
    [nextStatus, nextOwnership, nextClosure, nowIso, assetId]
  );

  const [rows]: any = await pool.query(`SELECT * FROM inventory_disposals WHERE id = ? LIMIT 1`, [id]);
  return mapDisposalRow(rows[0]);
}

export async function recordStockOpnameEntry(
  payload: {
    assetId: string;
    auditPeriod: string;
    location?: string;
    verificationStatus: StockOpnameVerificationStatus;
    observedCondition?: AssetCondition;
    observedLocation?: string;
    observedQuantity?: number;
    notes?: string;
  },
  currentUser: User
): Promise<InventoryStockOpnameRecord> {
  const pool = await ensureInventoryTables();
  const assetId = cleanStr(payload.assetId, 128);
  const auditPeriod = cleanStr(payload.auditPeriod, 64);
  if (!assetId || !auditPeriod) {
    throw Object.assign(new Error('Asset ID and Audit Period are required.'), { status: 400 });
  }
  const nowIso = new Date().toISOString();
  const id = makeId('opn');
  const status = (cleanStr(payload.verificationStatus, 48) || 'Verified') as StockOpnameVerificationStatus;

  // Replace existing entry for same asset + audit period so progress counts stay exact
  await pool.query(
    `DELETE FROM inventory_stock_opname WHERE asset_id = ? AND audit_period = ?`,
    [assetId, auditPeriod]
  );

  await pool.query(
    `INSERT INTO inventory_stock_opname (
      id, asset_id, audit_period, location, verification_status,
      observed_condition, observed_location, observed_quantity, notes,
      verified_by_id, verified_by_name, verified_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      assetId,
      auditPeriod,
      cleanStr(payload.location, 255),
      status,
      cleanStr(payload.observedCondition, 48),
      cleanStr(payload.observedLocation, 255),
      payload.observedQuantity !== undefined && payload.observedQuantity !== null
        ? Math.max(0, Number(payload.observedQuantity) || 0)
        : null,
      cleanStr(payload.notes, 1000),
      currentUser.id,
      currentUser.name,
      nowIso,
    ]
  );

  // Sync inspection date, condition, location, and opname status on asset
  const updates: string[] = ['last_inspection_date = ?', 'last_opname_status = ?', 'updated_at = ?'];
  const vals: any[] = [nowIso.slice(0, 10), status, nowIso];

  if (payload.observedCondition) {
    updates.push('asset_condition = ?');
    vals.push(cleanStr(payload.observedCondition, 48));
  }
  if (payload.observedLocation) {
    updates.push('location = ?');
    vals.push(cleanStr(payload.observedLocation, 255));
  }
  if (status === 'Not Found') {
    updates.push("operational_status = 'Lost'");
  }
  vals.push(assetId);

  await pool.query(`UPDATE inventory_assets SET ${updates.join(', ')} WHERE id = ?`, vals);

  const [rows]: any = await pool.query(
    `SELECT * FROM inventory_stock_opname WHERE id = ? LIMIT 1`,
    [id]
  );
  return mapOpnameRow(rows[0]);
}

export async function addInventoryDocument(
  assetId: string,
  payload: {
    docType?: AssetDocumentType;
    fileName: string;
    mimeType?: string;
    fileSize?: number;
    dataUrl?: string;
    externalUrl?: string;
    notes?: string;
  },
  currentUser: User
): Promise<InventoryDocument> {
  const pool = await ensureInventoryTables();
  const fileName = cleanStr(payload.fileName, 255);
  if (!fileName) {
    throw Object.assign(new Error('Document file name is required.'), { status: 400 });
  }

  let safeDataUrl: string | null = null;
  let safeMime: string | null = cleanStr(payload.mimeType, 128);

  if (payload.dataUrl) {
    const rawDataUrl = String(payload.dataUrl).trim();
    if (rawDataUrl.length > MAX_DOCUMENT_DATA_URL_LENGTH) {
      throw Object.assign(new Error('File size exceeds maximum 3 MB limit.'), { status: 400 });
    }
    const mimeMatch = rawDataUrl.match(/^data:([a-zA-Z0-9.+/-]+);base64,/);
    if (!mimeMatch) {
      throw Object.assign(new Error('Invalid file encoding format.'), { status: 400 });
    }
    const detectedMime = mimeMatch[1].toLowerCase();
    if (!ALLOWED_DOCUMENT_MIMES.has(detectedMime)) {
      throw Object.assign(
        new Error('Unsupported file type. Allowed: JPG, PNG, WEBP, PDF, Excel, Word, CSV, TXT.'),
        { status: 400 }
      );
    }
    safeMime = detectedMime;
    safeDataUrl = rawDataUrl;
  }

  const safeExternalUrl = sanitizeExternalUrl(payload.externalUrl);
  if (payload.externalUrl && !safeExternalUrl) {
    throw Object.assign(new Error('External link must be a valid http:// or https:// URL.'), {
      status: 400,
    });
  }

  const id = makeId('doc');
  const nowIso = new Date().toISOString();

  await pool.query(
    `INSERT INTO inventory_documents (
      id, asset_id, doc_type, file_name, mime_type, file_size,
      data_url, external_url, notes, uploaded_by_id, uploaded_by_name, uploaded_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      assetId,
      cleanStr(payload.docType, 64) || 'Other',
      fileName,
      safeMime,
      payload.fileSize ? Number(payload.fileSize) : null,
      safeDataUrl,
      safeExternalUrl,
      cleanStr(payload.notes, 500),
      currentUser.id,
      currentUser.name,
      nowIso,
    ]
  );

  const [rows]: any = await pool.query(`SELECT * FROM inventory_documents WHERE id = ? LIMIT 1`, [id]);
  return mapDocumentRow(rows[0]);
}

export async function deleteInventoryDocument(documentId: string): Promise<boolean> {
  const pool = await ensureInventoryTables();
  const [res]: any = await pool.query(`DELETE FROM inventory_documents WHERE id = ?`, [documentId]);
  return Boolean(res?.affectedRows > 0);
}

export async function updateProjectClosureDisposition(
  assetId: string,
  payload: {
    closureDisposition: ProjectClosureDisposition;
    closureDecisionNotes?: string;
  },
  currentUser: User
): Promise<InventoryAsset | null> {
  const pool = await ensureInventoryTables();
  const nowIso = new Date().toISOString();
  const disposition = (cleanStr(payload.closureDisposition, 64) || 'Pending Decision') as ProjectClosureDisposition;

  const [res]: any = await pool.query(
    `UPDATE inventory_assets SET
      closure_disposition = ?,
      closure_decision_notes = ?,
      closure_decided_by = ?,
      closure_decided_at = ?,
      updated_at = ?
     WHERE id = ?`,
    [
      disposition,
      cleanStr(payload.closureDecisionNotes, 1000),
      currentUser.name,
      nowIso,
      nowIso,
      assetId,
    ]
  );

  if (!res?.affectedRows) {
    return null;
  }

  const [rows]: any = await pool.query(`SELECT * FROM inventory_assets WHERE id = ? LIMIT 1`, [assetId]);
  return mapAssetRow(rows[0]);
}

export async function bulkImportInventoryAssets(
  rows: Array<Record<string, any>>,
  currentUser: User
): Promise<{ imported: InventoryAsset[]; skipped: number }> {
  const imported: InventoryAsset[] = [];
  let skipped = 0;

  for (const row of rows.slice(0, 500)) {
    const name = cleanStr(row.name || row['Asset Name'] || row['Item'] || row['Nama Aset'], 255);
    if (!name) {
      skipped++;
      continue;
    }
    const created = await createInventoryAsset(
      {
        assetCode: row.assetCode || row['Asset ID'] || row['Kode Aset'],
        name,
        categoryName: row.categoryName || row['Category'] || row['Kategori'] || 'Other Assets',
        description: row.description || row['Description'] || row['Deskripsi'],
        brand: row.brand || row['Brand'] || row['Merek'],
        model: row.model || row['Model'],
        serialNumber: row.serialNumber || row['Serial Number'] || row['No Seri'],
        quantity: row.quantity || row['Quantity'] || row['Jumlah'] || 1,
        unit: row.unit || row['Unit'] || row['Satuan'] || 'Unit',
        acquisitionDate: row.acquisitionDate || row['Acquisition Date'] || row['Tanggal Perolehan'],
        acquisitionValue: row.acquisitionValue || row['Acquisition Value'] || row['Nilai Perolehan'] || 0,
        fundingSource: row.fundingSource || row['Funding Source'] || row['Sumber Dana'],
        donorName: row.donorName || row['Donor'] || row['Nama Donor'],
        grantNumber: row.grantNumber || row['Grant Number'] || row['Kode Grant'],
        invoiceNumber: row.invoiceNumber || row['Invoice Number'] || row['No Invoice'],
        ownershipType: row.ownershipType || row['Ownership'] || row['Kepemilikan'] || 'WIJNA-Owned',
        ownershipSpecify: row.ownershipSpecify || row['Specify Ownership'],
        isGeneralOperations: !Boolean(row.programName || row['Program']),
        programName: row.programName || row['Program'],
        projectName: row.projectName || row['Project'],
        location: row.location || row['Location'] || row['Lokasi'] || 'WIJNA Main Office',
        specificLocation: row.specificLocation || row['Specific Location'],
        responsibleUserName: row.responsibleUserName || row['Responsible Person'] || row['Penanggung Jawab'],
        department: row.department || row['Department'],
        condition: row.condition || row['Condition'] || row['Kondisi'] || 'Good',
        status: row.status || row['Status'] || 'Available',
        remarks: row.remarks || row['Remarks'] || row['Catatan'],
      },
      currentUser
    );
    imported.push(created);
  }

  return { imported, skipped };
}
