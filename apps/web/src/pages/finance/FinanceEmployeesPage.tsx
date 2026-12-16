import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiErrorMessage, financeApi } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import { useCostCenter } from '../../context/CostCenterContext';
import PageHeader from '../../components/ui/PageHeader';
import EmptyState from '../../components/ui/EmptyState';
import Alert from '../../components/ui/Alert';
import Spinner from '../../components/ui/Spinner';
import StatusPill from '../../components/ui/StatusPill';
import {
  btnSecondary,
  fieldClass,
  tableWrap,
  tdClass,
  thClass,
} from '../../components/ui/styles';

export default function FinanceEmployeesPage() {
  const { costCenterParam } = useCostCenter();
  const [q, setQ] = useState('');
  const [submittedQ, setSubmittedQ] = useState('');

  const listQuery = useQuery({
    queryKey: ['finance', 'employees', costCenterParam, submittedQ],
    queryFn: () =>
      financeApi.listEmployees({
        pageSize: 200,
        costCenter: costCenterParam,
        q: submittedQ || undefined,
      }),
  });

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    setSubmittedQ(q.trim());
  };

  const items = listQuery.data?.items ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title="Employee costs"
        description="Maintain monthly salary and operating cost separately (operating cost defaults to 0). Client name is for deployment context only."
      />

      <form
        onSubmit={onSearch}
        className="mb-4 flex flex-wrap items-end gap-2"
      >
        <div className="min-w-[16rem] flex-1">
          <input
            className={fieldClass}
            placeholder="Search name, public ID, or client"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <button type="submit" className={btnSecondary}>
          Search
        </button>
      </form>

      {listQuery.isLoading && (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      )}
      {listQuery.isError && (
        <Alert tone="error">{apiErrorMessage(listQuery.error)}</Alert>
      )}

      {!listQuery.isLoading && !items.length && (
        <EmptyState
          title="No employees found"
          description="Try another search or cost-center filter."
        />
      )}

      {items.length > 0 && (
        <div className={tableWrap}>
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                <th className={thClass}>Employee</th>
                <th className={thClass}>Client</th>
                <th className={thClass}>Cost center</th>
                <th className={thClass}>Status</th>
                <th className={thClass}>Monthly salary</th>
                <th className={thClass}>Operating cost</th>
                <th className={thClass}>Profile</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id}>
                  <td className={tdClass}>
                    <Link
                      to={`/finance/employees/${row.id}`}
                      className="font-medium text-slate-deep hover:underline"
                    >
                      {row.fullName}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {row.publicId}
                    </div>
                  </td>
                  <td className={tdClass}>{row.clientName ?? '—'}</td>
                  <td className={tdClass}>{row.costCenter}</td>
                  <td className={tdClass}>
                    <StatusPill status={String(row.status)} />
                  </td>
                  <td className={tdClass}>
                    {formatMoney(
                      row.costProfile?.monthlySalary ?? 0,
                      row.costProfile?.currency,
                    )}
                  </td>
                  <td className={tdClass}>
                    {formatMoney(
                      row.costProfile?.operatingCost ?? 0,
                      row.costProfile?.currency,
                    )}
                  </td>
                  <td className={tdClass}>
                    {row.hasCost ? (
                      <span className="text-xs font-medium text-emerald-700">
                        Set
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-amber-700">
                        Missing
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
