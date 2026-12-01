import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import type {
  AssetCondition,
  AssetOperationalStatus,
  InventoryAsset,
} from '../../types/inventory.js';

export function formatCurrencyIDR(value: number | undefined, currency = 'IDR'): string {
  const num = Number(value) || 0;
  if (currency && currency !== 'IDR') {
    return `${currency} ${num.toLocaleString('id-ID')}`;
  }
  return `Rp ${num.toLocaleString('id-ID')}`;
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const clean = String(iso).slice(0, 10);
  const d = new Date(`${clean}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatDateTimeShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function getConditionStyle(condition: AssetCondition | string): string {
  switch (condition) {
    case 'Excellent':
    case 'Good':
      return 'text-[#0F7B6C] bg-[#ECFDF5] border-[#D1FAE5]';
    case 'Fair':
      return 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
    case 'Poor':
      return 'text-[#C2410C] bg-[#FFF7ED] border-[#FED7AA]';
    case 'Damaged':
    case 'Beyond Repair':
      return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
    default:
      return 'text-[#5A5A58] bg-[#F4F4F2] border-[#E5E5E3]';
  }
}

export function getStatusStyle(status: AssetOperationalStatus | string): string {
  switch (status) {
    case 'Available':
    case 'In Use':
    case 'Assigned':
      return 'text-[#0F7B6C] bg-[#ECFDF5] border-[#D1FAE5]';
    case 'In Storage':
    case 'Borrowed':
      return 'text-[#37352F] bg-[#F4F4F2] border-[#E5E5E3]';
    case 'Under Maintenance':
      return 'text-[#B45309] bg-[#FFFBEB] border-[#FDE68A]';
    case 'Transferred':
    case 'Donated':
      return 'text-[#1D4ED8] bg-[#EFF6FF] border-[#DBEAFE]';
    case 'Disposed':
    case 'Lost':
    case 'Written Off':
      return 'text-[#B91C1C] bg-[#FEF2F2] border-[#FECACA]';
    default:
      return 'text-[#5A5A58] bg-[#F4F4F2] border-[#E5E5E3]';
  }
}

export function getAttentionReason(asset: InventoryAsset): string | null {
  if (asset.condition === 'Damaged' || asset.condition === 'Beyond Repair') {
    return asset.condition;
  }
  if (asset.status === 'Under Maintenance') {
    return 'Under Maintenance';
  }
  if (asset.status === 'Lost') {
    return 'Missing / Lost';
  }
  if (
    asset.lastOpnameStatus &&
    asset.lastOpnameStatus !== 'Verified'
  ) {
    return `Opname: ${asset.lastOpnameStatus}`;
  }
  if (!asset.lastInspectionDate && asset.status !== 'Disposed' && asset.status !== 'Written Off') {
    return 'Unverified in Stock Opname';
  }
  return null;
}

export function mapAssetToExportRow(a: InventoryAsset): Record<string, string | number> {
  return {
    'Asset ID': a.assetCode,
    'Asset Name': a.name,
    Category: a.categoryName,
    Description: a.description || '',
    Brand: a.brand || '',
    Model: a.model || '',
    'Serial Number': a.serialNumber || '',
    Quantity: a.quantity,
    Unit: a.unit,
    'Acquisition Date': a.acquisitionDate || '',
    'Acquisition Value': a.acquisitionValue,
    Currency: a.currency || 'IDR',
    Ownership:
      a.ownershipType === 'Other' && a.ownershipSpecify
        ? `Other (${a.ownershipSpecify})`
        : a.ownershipType,
    'Funding Source': a.fundingSource || '',
    Donor: a.donorName || '',
    'Grant Number': a.grantNumber || '',
    'Invoice Number': a.invoiceNumber || '',
    Program: a.isGeneralOperations
      ? 'Organizational / General Operations'
      : a.programName || 'Organizational / General Operations',
    Project: a.projectName || '',
    Outcome: a.outcomeName || '',
    Output: a.outputName || '',
    Activity: a.activityName || '',
    Location: a.location,
    'Specific Location': a.specificLocation || '',
    'Responsible Person': a.responsibleUserName || '',
    Department: a.department || '',
    Condition: a.condition,
    Status: a.status,
    'Last Inspection Date': a.lastInspectionDate || '',
    'Last Opname Status': a.lastOpnameStatus || '',
    'Closure Disposition': a.closureDisposition || 'Pending Decision',
    Remarks: a.remarks || '',
  };
}

export function exportAssetsToExcel(
  assets: InventoryAsset[],
  fileNamePrefix = 'WIJNA_Inventory_Asset_Register',
  sheetName = 'Assets'
): void {
  const rows = assets.map(mapAssetToExportRow);
  const ws = XLSX.utils.json_to_sheet(rows.length > 0 ? rows : [{ Info: 'No records found' }]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `${fileNamePrefix}_${dateStamp}.xlsx`);
}

export function downloadImportTemplateExcel(): void {
  const sampleRow = [
    {
      'Asset Name': 'ThinkPad X1 Carbon Gen 11',
      Category: 'IT & Electronics',
      Description: 'Program laptop for field reporting',
      Brand: 'Lenovo',
      Model: 'X1 Carbon',
      'Serial Number': 'PF4X9012',
      Quantity: 1,
      Unit: 'Unit',
      'Acquisition Date': new Date().toISOString().slice(0, 10),
      'Acquisition Value': 18500000,
      'Funding Source': 'MCC',
      Donor: 'MCC Indonesia',
      'Grant Number': 'MCC-2026-01',
      'Invoice Number': 'INV-2026-001',
      Ownership: 'WIJNA-Owned',
      Program: '',
      Project: '',
      Location: 'WIJNA Main Office',
      'Specific Location': 'Program Room 2F',
      'Responsible Person': '',
      Condition: 'Good',
      Status: 'In Use',
      Remarks: '',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRow);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Import Template');
  XLSX.writeFile(wb, 'WIJNA_Inventory_Import_Template.xlsx');
}

export function exportReportToPdf(
  reportTitle: string,
  subtitle: string,
  assets: InventoryAsset[]
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 36;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(37, 37, 37);
  doc.text(`WIJNA — ${reportTitle}`, margin, 40);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(110, 110, 106);
  doc.text(
    `${subtitle}  ·  Generated ${new Date().toLocaleDateString('en-GB')}  ·  Total Items: ${assets.length}`,
    margin,
    56
  );

  const columns = [
    { label: 'Asset ID', width: 92 },
    { label: 'Item', width: 145 },
    { label: 'Category', width: 95 },
    { label: 'Ownership', width: 82 },
    { label: 'Program / Project', width: 120 },
    { label: 'Location', width: 95 },
    { label: 'Condition', width: 65 },
    { label: 'Status', width: 76 },
  ];

  let y = 78;
  const drawHeader = () => {
    doc.setFillColor(247, 247, 245);
    doc.rect(margin, y - 12, pageWidth - margin * 2, 18, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(90, 90, 88);
    let x = margin + 4;
    for (const col of columns) {
      doc.text(col.label, x, y);
      x += col.width;
    }
    doc.setDrawColor(229, 229, 227);
    doc.line(margin, y + 6, pageWidth - margin, y + 6);
    y += 18;
  };

  drawHeader();

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(37, 37, 37);

  for (const a of assets) {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 44;
      drawHeader();
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(37, 37, 37);
    }

    const rowVals = [
      a.assetCode,
      a.name,
      a.categoryName,
      a.ownershipType,
      a.isGeneralOperations ? 'General Operations' : a.programName || a.projectName || 'General Operations',
      a.location,
      a.condition,
      a.status,
    ];

    let x = margin + 4;
    rowVals.forEach((val, idx) => {
      const maxChars = Math.floor(columns[idx].width / 4.6);
      const str = String(val || '—');
      const truncated = str.length > maxChars ? `${str.slice(0, maxChars - 1)}…` : str;
      doc.text(truncated, x, y);
      x += columns[idx].width;
    });

    doc.setDrawColor(240, 240, 238);
    doc.line(margin, y + 5, pageWidth - margin, y + 5);
    y += 16;
  }

  const slug = reportTitle.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  doc.save(`WIJNA_${slug}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
