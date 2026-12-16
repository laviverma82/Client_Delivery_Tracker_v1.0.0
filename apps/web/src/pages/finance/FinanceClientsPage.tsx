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

export default function FinanceClientsPage() {
  const { costCenterParam } = useCostCenter();
  const [q, setQ] = useState('');
  const [submittedQ, setSubmittedQ] = useState('');

  const listQuery = useQuery({
    queryKey: ['finance', 'clients', costCenterParam, submittedQ],
    queryFn: () =>
      financeApi.listClients({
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
        title="Client finance"
        description="Org-side client master data (legal billing name, taxes, other expenses). No invoices or receivables amounts."
      />

      <form
        onSubmit={onSearch}
        className="mb-4 flex flex-wrap items-end gap-2"
      >
        <div className="min-w-[16rem] flex-1">
          <input
            className={fieldClass}
            placeholder="Search name, code, or legal name"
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
          title="No clients found"
          description="Try another search or cost-center filter."
        />
      )}

      {items.length > 0 && (
        <div className={tableWrap}>
          <table className="min-w-full text-sm">
            <thead>
              <tr>
                <th className={thClass}>Client</th>
                <th className={thClass}>Cost center</th>
                <th className={thClass}>Active</th>
                <th className={thClass}>Taxes</th>
                <th className={thClass}>Other expenses</th>
                <th className={thClass}>Profile</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => (
                <tr key={row.id}>
                  <td className={tdClass}>
                    <Link
                      to={`/finance/clients/${row.id}`}
                      className="font-medium text-slate-deep hover:underline"
                    >
                      {row.name}
                    </Link>
                    {row.code && (
                      <div className="text-xs text-muted-foreground">
                        {row.code}
                      </div>
                    )}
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
                  <td className={tdClass}>
                    {!row.hasFinanceProfile ? (
                      <span className="text-xs font-medium text-amber-700">
                        Missing
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-emerald-700">
                        Set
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
