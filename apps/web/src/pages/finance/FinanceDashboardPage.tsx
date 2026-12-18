import { Link } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { apiErrorMessage, financeApi, lookupsApi } from '../../lib/api';
import { formatInr } from '../../lib/format';
import { COST_CENTER_OPTIONS } from '../../lib/masterLists';
import { useCostCenter } from '../../context/CostCenterContext';
import PageHeader from '../../components/ui/PageHeader';
import Alert from '../../components/ui/Alert';
import Spinner from '../../components/ui/Spinner';
import FilterBar from '../../components/ui/FilterBar';
import Select from '../../components/ui/Select';
import ChartPanel from '../../components/dashboard/ChartPanel';
import DashboardKpiTile from '../../components/dashboard/DashboardKpiTile';
import FinanceKpiDetailModal, {
  type FinanceKpiKey,
} from '../../components/finance/FinanceKpiDetailModal';
import { btnSecondary, tableWrap, tdClass, thClass } from '../../components/ui/styles';

const CATEGORY_COLORS: Record<string, string> = {
  BILLABLE: 'hsl(215 70% 42%)',
  NON_BILLABLE: 'hsl(262 45% 48%)',
  BENCH: 'hsl(32 90% 48%)',
};

function KpiIcon({ d }: { d: string }) {
  return (
    <svg
      aria-hidden
      className="h-5 w-5"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.75}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}

export default function FinanceDashboardPage() {
  const { costCenter, setCostCenter, costCenterParam } = useCostCenter();
  const [category, setCategory] = useState('ALL');
  const [status, setStatus] = useState('ACTIVE');
  const [activeKpi, setActiveKpi] = useState<FinanceKpiKey | null>(null);

  const costCentersQuery = useQuery({
    queryKey: ['lookups', 'COST_CENTER'],
    queryFn: () => lookupsApi.list('COST_CENTER'),
  });

  const costCenterOptions = useMemo(() => {
    const items = (costCentersQuery.data?.items ?? []).filter(
      (v) => v.isActive !== false,
    );
    if (items.length) {
      return items.map((v) => ({ code: v.code, label: v.label }));
    }
    return COST_CENTER_OPTIONS.map((o) => ({ code: o.code, label: o.label }));
  }, [costCentersQuery.data]);

  const query = useQuery({
    queryKey: [
      'finance',
      'dashboard',
      costCenterParam,
      category,
      status,
    ],
    queryFn: () =>
      financeApi.dashboard({
        costCenter: costCenterParam,
        category: category === 'ALL' ? undefined : category,
        status: status === 'ALL' ? undefined : status,
      }),
  });

  const data = query.data;

  const salaryPieData = useMemo(
    () =>
      (data?.byCategory ?? [])
        .map((row) => ({
          key: row.key,
          label: row.label,
          value: row.operatingCost,
        }))
        .filter((row) => row.value > 0),
    [data?.byCategory],
  );

  const headcountBarData = useMemo(
    () =>
      (data?.byCategory ?? []).map((row) => ({
        name: row.label,
        key: row.key,
        headcount: row.headcount,
        monthlySalary: row.monthlySalary,
      })),
    [data?.byCategory],
  );

  const costCenterBarData = useMemo(
    () =>
      (data?.byCostCenter ?? []).map((row) => ({
        name: row.costCenter,
        headcount: row.headcount,
        operatingCost: row.operatingCost,
      })),
    [data?.byCostCenter],
  );

  const kpiCards = data
    ? [
        {
          id: 'headcount',
          label: 'Headcount',
          value: data.headcount,
          info: 'Number of employees matching the selected cost center, category, and status filters.',
          icon: (
            <KpiIcon d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
          ),
        },
        {
          id: 'total-op-cost',
          label: 'Total operating cost',
          value: data.totalOperatingCost,
          formatValue: formatInr,
          info: 'Sum of employee operating cost (separate from salary) for the current filter scope. Does not include client taxes or other expenses.',
          hint: 'Operating cost total',
          icon: (
            <KpiIcon d="M2.25 18.75a60.07 60.07 0 0 1 15.797 2.101c.727.198 1.453-.342 1.453-1.096V18.75M3.75 4.5v.75A.75.75 0 0 1 3 6h-.75m0 0v-.375c0-.621.504-1.125 1.125-1.125H20.25M2.25 6v9m18-10.5v.75c0 .414.336.75.75.75h.75m-1.5-1.5h.375c.621 0 1.125.504 1.125 1.125v9.75c0 .621-.504 1.125-1.125 1.125h-.375m1.5-1.5H21a.75.75 0 0 0-.75.75v.75m0 0H3.75m0 0h-.375a1.125 1.125 0 0 1-1.125-1.125V15m1.5 1.5v-.75A.75.75 0 0 0 3 15h-.75M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm3 0h.008v.008H18V10.5Zm-12 0h.008v.008H6V10.5Z" />
          ),
        },
        {
          id: 'total-monthly-salary',
          label: 'Total monthly salary',
          value: data.totalMonthlySalary,
          formatValue: formatInr,
          info: 'Sum of monthly salary across Billable, Non-billable, and Bench employees in the current filter scope.',
          hint: `${data.headcount} employees`,
          icon: (
            <KpiIcon d="M12 6v12m-3-2.818.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
          ),
        },
        {
          id: 'billable-salary',
          label: 'Billable salary',
          value: data.billableMonthlySalary,
          formatValue: formatInr,
          info: 'Monthly salary total for Billable employees in scope (placed on a client and billing).',
          hint: `${data.billableHeadcount} employees`,
          icon: (
            <KpiIcon d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
          ),
          accent: 'from-success/40 via-success to-success/40',
        },
        {
          id: 'non-billable-salary',
          label: 'Non-billable salary',
          value: data.nonBillableMonthlySalary,
          formatValue: formatInr,
          info: 'Monthly salary total for Non-billable employees in scope (internal roles not placed on a client).',
          hint: `${data.nonBillableHeadcount} employees`,
          icon: (
            <KpiIcon d="M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z" />
          ),
        },
        {
          id: 'bench-salary',
          label: 'Bench salary',
          value: data.benchMonthlySalary,
          formatValue: formatInr,
          info: 'Monthly salary total for Bench employees in scope (between client placements).',
          hint: `${data.benchHeadcount} employees`,
          icon: (
            <KpiIcon d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
          ),
          accent: 'from-warning/40 via-warning to-warning/40',
        },
        {
          id: 'taxes',
          label: 'Taxes',
          value: data.totalTaxes,
          formatValue: formatInr,
          info: 'Total taxes from Client finance master data for clients in the selected cost center.',
          hint: `${data.clientsWithProfile} / ${data.clientCount} clients`,
          icon: (
            <KpiIcon d="M9 14.25l6-6m4.5-3.493V21.75l-3.75-1.5-3.75 1.5-3.75-1.5-3.75 1.5V4.757c0-1.108.806-2.057 1.907-2.185a48.507 48.507 0 0 1 11.186 0c1.1.128 1.907 1.077 1.907 2.185ZM9.75 9h.008v.008H9.75V9Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Zm4.125 4.5h.008v.008h-.008V13.5Zm.375 0a.375.375 0 1 1-.75 0 .375.375 0 0 1 .75 0Z" />
          ),
        },
        {
          id: 'other-expenses',
          label: 'Other expenses',
          value: data.totalOtherExpenses,
          formatValue: formatInr,
          info: 'Total other expenses from Client finance master data for clients in the selected cost center.',
          hint: `${data.clientsWithProfile} / ${data.clientCount} clients`,
          icon: (
            <KpiIcon d="M2.25 8.25h19.5M2.25 9h19.5m-16.5 5.25h6m-6 2.25h3m-3.75 3h15a2.25 2.25 0 0 0 2.25-2.25V6.75A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25v10.5A2.25 2.25 0 0 0 4.5 19.5Z" />
          ),
        },
      ]
    : [];

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title="Finance dashboard"
        description="Headcount and operating cost by category (operating cost is separate from salary). No client billing or invoice amounts."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/finance/employees" className={btnSecondary}>
              Employee costs
            </Link>
            <Link to="/finance/clients" className={btnSecondary}>
              Client finance
            </Link>
          </div>
        }
      />

      <FilterBar columns={3}>
        <Select
          id="finance-dash-cost-center"
          label="Cost center"
          value={costCenter}
          onChange={(e) => setCostCenter(e.target.value)}
        >
          <option value="ALL">All cost centers</option>
          {costCenterOptions.map((o) => (
            <option key={o.code} value={o.code}>
              {o.label}
            </option>
          ))}
        </Select>
        <Select
          id="finance-dash-category"
          label="Category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="ALL">All categories</option>
          <option value="BILLABLE">Billable</option>
          <option value="NON_BILLABLE">Non-billable</option>
          <option value="BENCH">Bench</option>
        </Select>
        <Select
          id="finance-dash-status"
          label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="ACTIVE">Active</option>
          <option value="INACTIVE">Inactive</option>
          <option value="ALL">All statuses</option>
        </Select>
      </FilterBar>

      {query.isLoading && (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      )}

      {query.isError && (
        <Alert tone="error">{apiErrorMessage(query.error)}</Alert>
      )}

      {data && (
        <>
          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {kpiCards.map((card) => (
              <DashboardKpiTile
                key={card.id}
                label={card.label}
                value={card.value}
                info={card.info}
                hint={card.hint}
                icon={card.icon}
                accent={card.accent}
                formatValue={card.formatValue}
                onClick={() => setActiveKpi(card.id as FinanceKpiKey)}
              />
            ))}
          </div>

          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <ChartPanel title="Operating cost by category">
              <div className="grid gap-3 lg:grid-cols-[1fr_140px] lg:items-center">
                <div className="h-48 w-full">
                  {salaryPieData.length === 0 ? (
                    <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                      No salary data in this scope.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={salaryPieData}
                          dataKey="value"
                          nameKey="label"
                          cx="50%"
                          cy="50%"
                          innerRadius="58%"
                          outerRadius="78%"
                          paddingAngle={2}
                        >
                          {salaryPieData.map((entry) => (
                            <Cell
                              key={entry.key}
                              fill={
                                CATEGORY_COLORS[entry.key] ??
                                'hsl(215 16% 70%)'
                              }
                              stroke="transparent"
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(value) => [
                            formatInr(Number(value ?? 0)),
                            'Operating cost',
                          ]}
                          contentStyle={{
                            borderRadius: '0.5rem',
                            border: '1px solid hsl(214 18% 84%)',
                            fontSize: '0.75rem',
                          }}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  )}
                </div>
                <ul className="space-y-1.5">
                  {(data.byCategory ?? []).map((item) => (
                    <li
                      key={item.key}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor:
                              CATEGORY_COLORS[item.key] ??
                              'hsl(215 16% 70%)',
                          }}
                        />
                        {item.label}
                      </span>
                      <span className="font-medium text-slate-deep">
                        {formatInr(item.operatingCost)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </ChartPanel>

            <ChartPanel title="Headcount & salary by category">
              <div className="h-52 w-full">
                {headcountBarData.every((d) => d.headcount === 0) ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No employees in this scope.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={headcountBarData} barGap={4}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis yAxisId="left" tick={{ fontSize: 11 }} allowDecimals={false} />
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) =>
                          v >= 100000 ? `${Math.round(v / 1000)}k` : String(v)
                        }
                      />
                      <Tooltip
                        formatter={(value, name) =>
                          name === 'monthlySalary'
                            ? [formatInr(Number(value ?? 0)), 'Salary']
                            : [value ?? 0, 'Headcount']
                        }
                        contentStyle={{
                          borderRadius: '0.5rem',
                          border: '1px solid hsl(214 18% 84%)',
                          fontSize: '0.75rem',
                        }}
                      />
                      <Bar
                        yAxisId="left"
                        dataKey="headcount"
                        name="headcount"
                        radius={[4, 4, 0, 0]}
                      >
                        {headcountBarData.map((entry) => (
                          <Cell
                            key={entry.key}
                            fill={
                              CATEGORY_COLORS[entry.key] ??
                              'hsl(215 16% 70%)'
                            }
                          />
                        ))}
                      </Bar>
                      <Bar
                        yAxisId="right"
                        dataKey="monthlySalary"
                        name="monthlySalary"
                        fill="hsl(160 45% 36%)"
                        radius={[4, 4, 0, 0]}
                        opacity={0.55}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartPanel>
          </div>

          <div className="mb-6 grid gap-4 lg:grid-cols-2">
            <ChartPanel title="Operating cost by cost center">
              <div className="h-52 w-full">
                {costCenterBarData.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    No cost-center data in this scope.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={costCenterBarData}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis
                        tick={{ fontSize: 11 }}
                        tickFormatter={(v) =>
                          v >= 100000 ? `${Math.round(v / 1000)}k` : String(v)
                        }
                      />
                      <Tooltip
                        formatter={(value) => [
                          formatInr(Number(value ?? 0)),
                          'Operating cost',
                        ]}
                        contentStyle={{
                          borderRadius: '0.5rem',
                          border: '1px solid hsl(214 18% 84%)',
                          fontSize: '0.75rem',
                        }}
                      />
                      <Bar
                        dataKey="operatingCost"
                        fill="hsl(215 70% 42%)"
                        radius={[4, 4, 0, 0]}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </ChartPanel>

            <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-slate-deep">
                Cost center breakdown
              </h2>
              <div className={tableWrap}>
                <table className="min-w-full text-sm">
                  <thead>
                    <tr>
                      <th className={thClass}>Cost center</th>
                      <th className={thClass}>Headcount</th>
                      <th className={thClass}>Monthly salary</th>
                      <th className={thClass}>Operating cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.byCostCenter ?? []).map((row) => (
                      <tr key={row.costCenter}>
                        <td className={tdClass}>{row.costCenter}</td>
                        <td className={tdClass}>{row.headcount}</td>
                        <td className={tdClass}>
                          {formatInr(row.monthlySalary)}
                        </td>
                        <td className={tdClass}>
                          {formatInr(row.operatingCost)}
                        </td>
                      </tr>
                    ))}
                    {!data.byCostCenter?.length && (
                      <tr>
                        <td className={tdClass} colSpan={4}>
                          No employees in this filter.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Employees with salary profile: {data.withCost} / {data.headcount}
                {data.missingSalary > 0
                  ? ` · ${data.missingSalary} missing salary`
                  : ''}
              </p>
            </div>
          </div>
        </>
      )}
      <FinanceKpiDetailModal
        kpi={activeKpi}
        costCenterParam={costCenterParam}
        categoryFilter={category}
        statusFilter={status}
        onClose={() => setActiveKpi(null)}
      />
    </div>
  );
}
