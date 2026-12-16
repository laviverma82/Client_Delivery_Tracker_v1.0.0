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

export default function FinanceClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    legalBillingName: '',
    taxes: '0',
    otherExpenses: '0',
    notes: '',
  });

  const detailQuery = useQuery({
    queryKey: ['finance', 'client', id],
    queryFn: () => financeApi.getClient(id!),
    enabled: Boolean(id),
  });

  useEffect(() => {
    const profile = detailQuery.data?.financeProfile;
    setForm({
      legalBillingName: profile?.legalBillingName ?? '',
      taxes: String(profile?.taxes ?? 0),
      otherExpenses: String(profile?.otherExpenses ?? 0),
      notes: profile?.notes ?? '',
    });
  }, [detailQuery.data]);

  const saveMut = useMutation({
    mutationFn: () =>
      financeApi.upsertClientFinance(id!, {
        legalBillingName: form.legalBillingName.trim() || null,
        taxes:
          form.taxes.trim() === '' || Number.isNaN(Number(form.taxes))
            ? 0
            : Number(form.taxes),
        otherExpenses:
          form.otherExpenses.trim() === '' ||
          Number.isNaN(Number(form.otherExpenses))
            ? 0
            : Number(form.otherExpenses),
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
    if (form.taxes.trim() !== '' && Number.isNaN(Number(form.taxes))) {
      setError('Taxes must be a number');
      return;
    }
    if (
      form.otherExpenses.trim() !== '' &&
      Number.isNaN(Number(form.otherExpenses))
    ) {
      setError('Other expenses must be a number');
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
        {apiErrorMessage(detailQuery.error, 'Client not found')}
      </Alert>
    );
  }

  const row = detailQuery.data;

  return (
    <div>
      <PageHeader
        eyebrow="Finance"
        title={row.name}
        description="Client org-finance master data (taxes and other expenses). Delivery invoices stay with Account Owner."
        actions={
          <Link to="/finance/clients" className={btnSecondary}>
            Back to list
          </Link>
        }
      />

      <div className="mb-6 grid gap-3 rounded-2xl border border-border/80 bg-card p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <p className="text-xs text-muted-foreground">Code</p>
          <p className="mt-1 text-sm font-medium">{row.code ?? '—'}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Cost center</p>
          <p className="mt-1 text-sm font-medium">{row.costCenter}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Active</p>
          <div className="mt-1">
            <StatusPill status={row.isActive ? 'ACTIVE' : 'INACTIVE'} />
          </div>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Taxes</p>
          <p className="mt-1 text-sm font-medium">
            {formatMoney(row.financeProfile?.taxes ?? 0)}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Other expenses</p>
          <p className="mt-1 text-sm font-medium">
            {formatMoney(row.financeProfile?.otherExpenses ?? 0)}
          </p>
        </div>
      </div>

      {(error || saveMut.isSuccess) && (
        <div className="mb-4">
          {error && <Alert tone="error">{error}</Alert>}
          {saveMut.isSuccess && !error && (
            <Alert tone="info">Client finance profile saved.</Alert>
          )}
        </div>
      )}

      <form
        onSubmit={onSubmit}
        className="max-w-xl space-y-4 rounded-2xl border border-border/80 bg-card p-4 shadow-sm"
      >
        <h2 className="text-sm font-semibold text-slate-deep">
          Finance master data
        </h2>
        <div>
          <label className={labelClass} htmlFor="legalBillingName">
            Legal billing name
          </label>
          <input
            id="legalBillingName"
            className={fieldClass}
            value={form.legalBillingName}
            onChange={(e) =>
              setForm((f) => ({ ...f, legalBillingName: e.target.value }))
            }
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="taxes">
            Taxes
          </label>
          <input
            id="taxes"
            className={fieldClass}
            type="number"
            min={0}
            step="0.01"
            value={form.taxes}
            onChange={(e) => setForm((f) => ({ ...f, taxes: e.target.value }))}
          />
          <p className="mt-1 text-xs text-muted-foreground">Defaults to 0.</p>
        </div>
        <div>
          <label className={labelClass} htmlFor="otherExpenses">
            Other expenses
          </label>
          <input
            id="otherExpenses"
            className={fieldClass}
            type="number"
            min={0}
            step="0.01"
            value={form.otherExpenses}
            onChange={(e) =>
              setForm((f) => ({ ...f, otherExpenses: e.target.value }))
            }
          />
          <p className="mt-1 text-xs text-muted-foreground">Defaults to 0.</p>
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
          {saveMut.isPending ? 'Saving…' : 'Save finance profile'}
        </button>
      </form>
    </div>
  );
}
