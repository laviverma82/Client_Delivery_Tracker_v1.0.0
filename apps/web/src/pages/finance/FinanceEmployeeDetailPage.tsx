import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, financeApi } from '../../lib/api';
import { formatMoney } from '../../lib/format';
import PageHeader from '../../components/ui/PageHeader';
import Alert from '../../components/ui/Alert';
import Spinner from '../../components/ui/Spinner';
import StatusPill from '../../components/ui/StatusPill';
import {
  btnPrimary,
  btnSecondary,
  fieldClass,
  labelClass,
} from '../../components/ui/styles';

function parseNonNegAmount(raw: string): number {
  if (raw.trim() === '' || Number.isNaN(Number(raw))) return 0;
  return Math.max(0, Number(raw));
}

export default function FinanceEmployeeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    monthlySalary: '0',
    operatingCost: '0',
    currency: 'INR',
    effectiveFrom: new Date().toISOString().slice(0, 10),
    notes: '',
  });

  const detailQuery = useQuery({
    queryKey: ['finance', 'employee', id],
    queryFn: () => financeApi.getEmployee(id!),
    enabled: Boolean(id),
  });

  useEffect(() => {
    const profile = detailQuery.data?.costProfile;
    if (!profile) {
      setForm((f) => ({
        ...f,
        monthlySalary: '0',
        operatingCost: '0',
      }));
      return;
    }
    setForm({
      monthlySalary: String(profile.monthlySalary ?? 0),
      operatingCost: String(profile.operatingCost ?? 0),
      currency: profile.currency || 'INR',
      effectiveFrom: profile.effectiveFrom,
      notes: profile.notes ?? '',
    });
  }, [detailQuery.data]);

  const saveMut = useMutation({
    mutationFn: () =>
      financeApi.upsertEmployeeCost(id!, {
        monthlySalary: parseNonNegAmount(form.monthlySalary),
        operatingCost: parseNonNegAmount(form.operatingCost),
        currency: form.currency || 'INR',
        effectiveFrom: form.effectiveFrom,
        notes: form.notes.trim() ? form.notes.trim() : null,
      }),
    onSuccess: async () => {
      setError(null);
      await qc.invalidateQueries({ queryKey: ['finance'] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (
      form.monthlySalary.trim() !== '' &&
      Number.isNaN(Number(form.monthlySalary))
    ) {
      setError('Monthly salary must be a number');
      return;
    }
    if (
      form.operatingCost.trim() !== '' &&
      Number.isNaN(Number(form.operatingCost))
    ) {
      setError('Operating cost must be a number');
      return;
    }
    if (!form.effectiveFrom) {
      setError('Effective from date is required');
      return;
    }
    saveMut.mutate();
  };

  if (detailQuery.isLoading) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <Alert tone="error">
        {apiErrorMessage(detailQuery.error, 'Employee not found')}
      </Alert>
    );
  }

  const row = detailQuery.data;

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title={row.fullName}
        description={`${row.publicId} · salary and operating cost are separate fields (operating cost defaults to 0).`}
        actions={
          <Link to="/finance/employees" className={btnSecondary}>
            Back to list
          </Link>
        }
      />

      <div className="mb-6 grid gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <p className="text-xs text-muted-foreground">Status</p>
          <div className="mt-1">
            <StatusPill status={String(row.status)} />
          </div>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Category</p>
          <p className="mt-1 text-sm font-medium">{row.category}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Cost center</p>
          <p className="mt-1 text-sm font-medium">{row.costCenter}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Client (deployment)</p>
          <p className="mt-1 text-sm font-medium">{row.clientName ?? '—'}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Monthly salary</p>
          <p className="mt-1 text-sm font-medium">
            {formatMoney(
              row.costProfile?.monthlySalary ?? 0,
              row.costProfile?.currency,
            )}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Operating cost</p>
          <p className="mt-1 text-sm font-medium">
            {formatMoney(
              row.costProfile?.operatingCost ?? 0,
              row.costProfile?.currency,
            )}
          </p>
        </div>
      </div>

      {(error || saveMut.isSuccess) && (
        <div className="mb-4">
          {error && <Alert tone="error">{error}</Alert>}
          {saveMut.isSuccess && !error && (
            <Alert tone="info">Cost profile saved.</Alert>
          )}
        </div>
      )}

      <form
        onSubmit={onSubmit}
        className="max-w-xl space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm"
      >
        <h2 className="text-sm font-semibold text-slate-deep">Cost profile</h2>
        <div>
          <label className={labelClass} htmlFor="monthlySalary">
            Monthly salary
          </label>
          <input
            id="monthlySalary"
            className={fieldClass}
            type="number"
            min={0}
            step="0.01"
            value={form.monthlySalary}
            onChange={(e) =>
              setForm((f) => ({ ...f, monthlySalary: e.target.value }))
            }
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="operatingCost">
            Operating cost
          </label>
          <input
            id="operatingCost"
            className={fieldClass}
            type="number"
            min={0}
            step="0.01"
            value={form.operatingCost}
            onChange={(e) =>
              setForm((f) => ({ ...f, operatingCost: e.target.value }))
            }
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Separate from salary. Defaults to 0 when empty or not set.
          </p>
        </div>
        <div>
          <label className={labelClass} htmlFor="currency">
            Currency
          </label>
          <input
            id="currency"
            className={fieldClass}
            value={form.currency}
            onChange={(e) =>
              setForm((f) => ({ ...f, currency: e.target.value }))
            }
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="effectiveFrom">
            Effective from
          </label>
          <input
            id="effectiveFrom"
            className={fieldClass}
            type="date"
            value={form.effectiveFrom}
            onChange={(e) =>
              setForm((f) => ({ ...f, effectiveFrom: e.target.value }))
            }
            required
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="notes">
            Notes
          </label>
          <textarea
            id="notes"
            className={fieldClass}
            rows={3}
            value={form.notes}
            onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          />
        </div>
        <button
          type="submit"
          className={btnPrimary}
          disabled={saveMut.isPending}
        >
          {saveMut.isPending ? 'Saving…' : 'Save cost profile'}
        </button>
      </form>
    </div>
  );
}
