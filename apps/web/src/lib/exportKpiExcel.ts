import * as XLSX from 'xlsx';
import type {
  DashboardKpiDetail,
  DashboardKpiDetailColumn,
  DashboardKpiDetailRow,
} from './types';

const MISSING_TS_CANDIDATE_COLUMNS: DashboardKpiDetailColumn[] = [
  { key: 'month', label: 'Month' },
  { key: 'publicId', label: 'ID' },
  { key: 'name', label: 'Employee' },
  { key: 'client', label: 'Client' },
  { key: 'role', label: 'Role' },
  { key: 'status', label: 'Status' },
  { key: 'releasedAt', label: 'Released / end' },
];

function sanitizeFilenamePart(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80);
}

function cellValue(value: string | number | null | undefined): string | number {
  if (value == null) return '';
  return value;
}

export function downloadKpiExcel(opts: {
  title: string;
  columns: DashboardKpiDetailColumn[];
  rows: DashboardKpiDetailRow[];
  filenameBase: string;
}) {
  const headers = opts.columns.map((c) => c.label);
  const data = opts.rows.map((row) =>
    opts.columns.map((col) => cellValue(row[col.key])),
  );
  const sheet = XLSX.utils.aoa_to_sheet([headers, ...data]);
  const workbook = XLSX.utils.book_new();
  const sheetName = (opts.title || 'KPI').slice(0, 31) || 'KPI';
  XLSX.utils.book_append_sheet(workbook, sheet, sheetName);

  const date = new Date().toISOString().slice(0, 10);
  const base = sanitizeFilenamePart(opts.filenameBase) || 'kpi';
  XLSX.writeFile(workbook, `${base}-${date}.xlsx`);
}

/** Flatten missing-ts detail into employee-level rows when candidatesByMonth exists. */
export function resolveKpiExportPayload(detail: DashboardKpiDetail): {
  title: string;
  columns: DashboardKpiDetailColumn[];
  rows: DashboardKpiDetailRow[];
} {
  if (
    detail.kpi === 'missing-ts' &&
    detail.candidatesByMonth &&
    Object.keys(detail.candidatesByMonth).length > 0
  ) {
    const rows: DashboardKpiDetailRow[] = [];
    for (const [month, monthRows] of Object.entries(detail.candidatesByMonth).sort(
      ([a], [b]) => a.localeCompare(b),
    )) {
      for (const row of monthRows) {
        rows.push({
          ...row,
          id: `${month}-${row.id}`,
          month,
        });
      }
    }
    return {
      title: detail.title || 'Missing Timesheets',
      columns: MISSING_TS_CANDIDATE_COLUMNS,
      rows,
    };
  }

  return {
    title: detail.title,
    columns: detail.columns,
    rows: detail.rows,
  };
}

export function exportDashboardKpiDetail(
  detail: DashboardKpiDetail,
  filenameBase?: string,
) {
  const payload = resolveKpiExportPayload(detail);
  downloadKpiExcel({
    ...payload,
    filenameBase: filenameBase || `cdt-${detail.kpi}`,
  });
}
