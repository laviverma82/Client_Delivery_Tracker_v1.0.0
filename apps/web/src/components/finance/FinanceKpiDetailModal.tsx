import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiErrorMessage, financeApi } from '../../lib/api';
import { formatInr, formatMoney } from '../../lib/format';
import type { FinanceClientRow, FinanceEmployeeRow } from '../../lib/types';
import Dialog from '../ui/Dialog';
import Spinner from '../ui/Spinner';
import Alert from '../ui/Alert';
import EmptyState from '../ui/EmptyState';
import PublicId from '../ui/PublicId';
import StatusPill from '../ui/StatusPill';
import { tableWrap, tdClass, thClass } from '../ui/styles';

export type FinanceKpiKey =
  | 'headcount'
  | 'total-op-cost'
  | 'total-monthly-salary'
  | 'billable-salary'
  | 'non-billable-salary'
  | 'bench-salary'
  | 'taxes'
  | 'other-expenses';

const KPI_META: Record<
  FinanceKpiKey,
  { title: string; kind: 'employee' | 'client'; category?: string }
> = {
  headcount: { title: 'Headcount', kind: 'employee' },
  'total-op-cost': { title: 'Total operating cost', kind: 'employee' },
  'total-monthly-salary': { title: 'Total monthly salary', kind: 'employee' },
  'billable-salary': {
    title: 'Billable salary',
    kind: 'employee',
    category: 'BILLABLE',
  },
  'non-billable-salary': {
    title: 'Non-billable salary',
    kind: 'employee',
    category: 'NON_BILLABLE',
  },
  'bench-salary': {
    title: 'Bench salary',
    kind: 'employee',
    category: 'BENCH',
  },
  taxes: { title: 'Taxes (Client finance)', kind: 'client' },
  'other-expenses': { title: 'Other expenses (Client finance)', kind: 'client' },
};

type Props = {
  kpi: FinanceKpiKey | null;
  costCenterParam?: string;
  categoryFilter: string;
  statusFilter: string;
  onClose: () => void;
};

export default function FinanceKpiDetailModal({
  kpi,
  costCenterParam,
  categoryFilter,
  statusFilter,
  onClose,
}: Props) {
  const meta = kpi ? KPI_META[kpi] : null;
  const isEmployee = meta?.kind === 'employee';
  const isClient = meta?.kind === 'client';

  const employeesQuery = useQuery({
    queryKey: ['finance', 'kpi-employees', costCenterParam],
    queryFn: () =>
      financeApi.listEmployees({
        pageSize: 500,
        costCenter: costCenterParam,
      }),
    enabled: Boolean(kpi && isEmployee),
  });

  const clientsQuery = useQuery({
    queryKey: ['finance', 'kpi-clients', costCenterParam],
    queryFn: () =>
      financeApi.listClients({
        pageSize: 500,
        costCenter: costCenterParam,
      }),
    enabled: Boolean(kpi && isClient),
  });

  const employeeRows = useMemo<FinanceEmployeeRow[]>(() => {
    const items = employeesQuery.data?.items ?? [];
    return items.filter((emp) => {
      if (statusFilter !== 'ALL' && emp.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && emp.category !== categoryFilter) {
        return false;
      }
      if (meta?.category && emp.category !== meta.category) return false;
      return true;
    });
  }, [employeesQuery.data, statusFilter, categoryFilter, meta?.category]);

  const clientRows = useMemo<FinanceClientRow[]>(
    () => clientsQuery.data?.items ?? [],
    [clientsQuery.data],
  );

  const employeeTotals = useMemo(
    () =>
      employeeRows.reduce(
        (acc, row) => ({
          monthlySalary:
            acc.monthlySalary + (row.costProfile?.monthlySalary ?? 0),
          operatingCost:
            acc.operatingCost + (row.costProfile?.operatingCost ?? 0),
        }),
        { monthlySalary: 0, operatingCost: 0 },
      ),
    [employeeRows],
  );

  const clientTotals = useMemo(
    () =>
      clientRows.reduce(
        (acc, row) => ({
          taxes: acc.taxes + (row.financeProfile?.taxes ?? 0),
          otherExpenses:
            acc.otherExpenses + (row.financeProfile?.otherExpenses ?? 0),
        }),
        { taxes: 0, otherExpenses: 0 },
      ),
    [clientRows],
  );

  const isLoading = isEmployee
    ? employeesQuery.isLoading
    : clientsQuery.isLoading;
  const error = isEmployee ? employeesQuery.error : clientsQuery.error;

  return (
    <Dialog
      open={Boolean(kpi)}
      title={meta?.title ?? 'KPI breakdown'}
      size="xl"
      onClose={onClose}
    >
      {isLoading && (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      )}

      {error && <Alert tone="error">{apiErrorMessage(error)}</Alert>}

      {!isLoading && !error && isEmployee && (
        <>
          {employeeRows.length === 0 ? (
            <EmptyState
              title="No matching employees"
              description="No employees match this KPI under the current filters."
            />
          ) : (
            <div className={tableWrap}>
              <table className="min-w-full text-sm">
                <thead>
                  <tr>
                    <th className={thClass}>Employee ID</th>
                    <th className={thClass}>Employee</th>
                    <th className={thClass}>Category</th>
                    <th className={thClass}>Cost center</th>
                    <th className={thClass}>Status</th>
                    <th className={thClass}>Monthly salary</th>
                    <th className={thClass}>Operating cost</th>
                  </tr>
                </thead>
                <tbody>
                  {employeeRows.map((row) => (
                    <tr key={row.id}>
                      <td className={tdClass}>
                        <PublicId value={row.publicId} />
                      </td>
                      <td className={tdClass}>
                        <Link
                          to={`/finance/employees/${row.id}`}
                          className="font-medium text-slate-deep hover:underline"
                          onClick={onClose}
                        >
                          {row.fullName}
                        </Link>
                      </td>
                      <td className={tdClass}>{row.category}</td>
                      <td className={tdClass}>{row.costCenter}</td>
                      <td className={tdClass}>
                        <StatusPill status={row.status} />
                      </td>
                      <td className={tdClass}>
                        {row.costProfile
                          ? formatMoney(
                              row.costProfile.monthlySalary,
                              row.costProfile.currency,
                            )
                          : '—'}
                      </td>
                      <td className={tdClass}>
                        {row.costProfile
                          ? formatMoney(
                              row.costProfile.operatingCost,
                              row.costProfile.currency,
                            )
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border font-semibold">
                    <td className={tdClass} colSpan={5}>
                      Total ({employeeRows.length}{' '}
                      {employeeRows.length === 1 ? 'employee' : 'employees'})
                    </td>
                    <td className={tdClass}>
                      {formatInr(employeeTotals.monthlySalary)}
                    </td>
                    <td className={tdClass}>
                      {formatInr(employeeTotals.operatingCost)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}

      {!isLoading && !error && isClient && (
        <>
          {clientRows.length === 0 ? (
            <EmptyState
              title="No matching clients"
              description="No clients match the selected cost center."
            />
          ) : (
            <div className={tableWrap}>
              <table className="min-w-full text-sm">
                <thead>
                  <tr>
                    <th className={thClass}>Code</th>
                    <th className={thClass}>Client</th>
                    <th className={thClass}>Cost center</th>
                    <th className={thClass}>Status</th>
                    <th className={thClass}>Taxes</th>
                    <th className={thClass}>Other expenses</th>
                  </tr>
                </thead>
                <tbody>
                  {clientRows.map((row) => (
                    <tr key={row.id}>
                      <td className={`${tdClass} font-mono text-xs`}>
                        {row.code ?? '—'}
                      </td>
                      <td className={tdClass}>
                        <Link
                          to={`/finance/clients/${row.id}`}
                          className="font-medium text-slate-deep hover:underline"
                          onClick={onClose}
                        >
                          {row.name}
                        </Link>
                      </td>
                      <td className={tdClass}>{row.costCenter}</td>
                      <td className={tdClass}>
                        <StatusPill
                          status={row.isActive ? 'ACTIVE' : 'INACTIVE'}
                        />
                      </td>
                      <td className={tdClass}>
                        {row.financeProfile
                          ? formatMoney(row.financeProfile.taxes ?? 0)
                          : '—'}
                      </td>
                      <td className={tdClass}>
                        {row.financeProfile
                          ? formatMoney(row.financeProfile.otherExpenses ?? 0)
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-border font-semibold">
                    <td className={tdClass} colSpan={4}>
                      Total ({clientRows.length}{' '}
                      {clientRows.length === 1 ? 'client' : 'clients'})
                    </td>
                    <td className={tdClass}>{formatInr(clientTotals.taxes)}</td>
                    <td className={tdClass}>
                      {formatInr(clientTotals.otherExpenses)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
