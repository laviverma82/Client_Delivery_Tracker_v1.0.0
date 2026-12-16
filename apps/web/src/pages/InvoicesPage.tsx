import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, invoicesApi } from '../lib/api';
import { candidateLabel, toIsoCurrency } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useCostCenter } from '../context/CostCenterContext';
import type { Invoice } from '../lib/types';
import PageHeader from '../components/ui/PageHeader';
import PublicId from '../components/ui/PublicId';
import EmptyState from '../components/ui/EmptyState';
import Spinner from '../components/ui/Spinner';
import Tabs from '../components/ui/Tabs';
import Alert from '../components/ui/Alert';
import StatusPill from '../components/ui/StatusPill';
import {
  btnDanger,
  btnPrimary,
  btnSecondary,
  tableWrap,
  tdClass,
  thClass,
} from '../components/ui/styles';

type Tab =
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'SENT'
  | 'PAID'
  | 'REJECTED';

function formatAmount(amount: number, currency: string) {
  const iso = toIsoCurrency(currency);
  return new Intl.NumberFormat(iso === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency: iso,
    maximumFractionDigits: 2,
  }).format(amount);
}

function invoiceBreakdown(inv: Invoice) {
  const type = inv.billingType ?? 'HOURLY';
  const lop = inv.lopDays ?? 0;
  const billableDays = inv.billableDays ?? Math.max(0, inv.workingDays - lop);
  const hours = inv.billableHours ?? inv.daysWorked * inv.hoursPerDay;
  if (type === 'FIXED') {
    const fixed = inv.monthlyFixedAmount ?? inv.amount;
    return `Fixed ${fixed} × ${billableDays}/${inv.workingDays}d (LOP ${lop})`;
  }
  const cap =
    inv.maxBillableHours != null ? ` · cap ${inv.maxBillableHours}h` : '';
  return `Hourly ${inv.hourlyRate} × ${hours}h (LOP ${lop}${cap})`;
}

export default function InvoicesPage() {
  const { user } = useAuth();
  const { costCenterParam } = useCostCenter();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('PENDING_REVIEW');
  const [error, setError] = useState<string | null>(null);
  const role = user?.role;
  const canApproveDraft =
    role === 'ADMIN' ||
    role === 'ACCOUNT_OWNER' ||
    role === 'DELIVERY_OWNER';
  const canFinanceLifecycle =
    role === 'ADMIN' ||
    role === 'ACCOUNT_OWNER' ||
    role === 'FINANCE_OWNER';

  const listQuery = useQuery({
    queryKey: ['invoices', tab, costCenterParam],
    queryFn: () =>
      invoicesApi.list({
        status: tab,
        pageSize: 100,
        costCenter: costCenterParam,
      }),
  });

  const reviewMut = useMutation({
    mutationFn: async ({
      id,
      action,
    }: {
      id: string;
      action: 'approve' | 'reject' | 'send' | 'markPaid';
    }) => {
      if (action === 'approve') return invoicesApi.approve(id);
      if (action === 'send') return invoicesApi.send(id);
      if (action === 'markPaid') return invoicesApi.markPaid(id);
      const reason = window.prompt('Rejection reason (optional)') ?? undefined;
      return invoicesApi.reject(id, reason);
    },
    onSuccess: async () => {
      setError(null);
      await qc.invalidateQueries({ queryKey: ['invoices'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const rows = listQuery.data?.items ?? [];
  const showDraftActions = canApproveDraft && tab === 'PENDING_REVIEW';
  const showFinanceActions =
    canFinanceLifecycle && (tab === 'APPROVED' || tab === 'SENT');
  const showActions = showDraftActions || showFinanceActions;

  return (
    <div>
      <PageHeader
        eyebrow="Billing"
        title="Invoices"
        description="Delivery/Account approve drafts; Finance/Account manage sent and paid stages."
      />

      {role === 'DELIVERY_OWNER' && (
        <Alert tone="info">
          You can approve or reject draft invoices. Later stages (Sent / Paid)
          are managed by Finance Owner or Account Owner — you can still view
          them here.
        </Alert>
      )}
      {role === 'FINANCE_OWNER' && (
        <Alert tone="info">
          After an invoice is approved, you can mark it Sent, Paid, or Rejected.
          Draft approval is handled by Delivery Owner or Account Owner.
        </Alert>
      )}

      <Tabs
        tabs={[
          { id: 'PENDING_REVIEW', label: 'Draft' },
          { id: 'APPROVED', label: 'Approved' },
          { id: 'SENT', label: 'Sent' },
          { id: 'PAID', label: 'Paid' },
          { id: 'REJECTED', label: 'Rejected' },
        ]}
        active={tab}
        onChange={(id) => setTab(id as Tab)}
      />

      {error && <Alert tone="error">{error}</Alert>}

      {listQuery.isLoading && <Spinner />}
      {!listQuery.isLoading && rows.length === 0 ? (
        <EmptyState
          title="No invoices in this queue"
          description="Draft invoices are created automatically when a timesheet is approved. Legacy approved timesheets without an invoice can still use Generate on the Timesheets page."
        />
      ) : (
        !listQuery.isLoading && (
          <div className={tableWrap}>
            <table className="min-w-full">
              <thead>
                <tr>
                  <th className={thClass}>Invoice ID</th>
                  <th className={thClass}>Employee</th>
                  <th className={thClass}>Month</th>
                  <th className={thClass}>Calculation</th>
                  <th className={thClass}>Amount</th>
                  <th className={thClass}>Status</th>
                  {showActions && <th className={thClass}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((inv: Invoice) => (
                  <tr key={inv.id} className="group">
                    <td className={tdClass}>
                      <PublicId value={inv.publicId} />
                    </td>
                    <td className={tdClass}>
                      {inv.candidate
                        ? candidateLabel(inv.candidate)
                        : inv.candidateId}
                    </td>
                    <td className={tdClass}>{inv.yearMonth}</td>
                    <td className={`${tdClass} text-xs text-muted-foreground`}>
                      {invoiceBreakdown(inv)}
                    </td>
                    <td className={tdClass}>
                      {formatAmount(inv.amount, inv.currency)}
                    </td>
                    <td className={tdClass}>
                      <StatusPill status={inv.status} />
                    </td>
                    {showActions && (
                      <td className={tdClass}>
                        <div className="flex flex-wrap gap-2">
                          {showDraftActions && (
                            <>
                              <button
                                type="button"
                                className={btnPrimary}
                                disabled={reviewMut.isPending}
                                onClick={() =>
                                  reviewMut.mutate({
                                    id: inv.id,
                                    action: 'approve',
                                  })
                                }
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                className={btnDanger}
                                disabled={reviewMut.isPending}
                                onClick={() =>
                                  reviewMut.mutate({
                                    id: inv.id,
                                    action: 'reject',
                                  })
                                }
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {showFinanceActions && tab === 'APPROVED' && (
                            <>
                              <button
                                type="button"
                                className={btnSecondary}
                                disabled={reviewMut.isPending}
                                onClick={() =>
                                  reviewMut.mutate({
                                    id: inv.id,
                                    action: 'send',
                                  })
                                }
                              >
                                Send
                              </button>
                              <button
                                type="button"
                                className={btnDanger}
                                disabled={reviewMut.isPending}
                                onClick={() =>
                                  reviewMut.mutate({
                                    id: inv.id,
                                    action: 'reject',
                                  })
                                }
                              >
                                Reject
                              </button>
                            </>
                          )}
                          {showFinanceActions && tab === 'SENT' && (
                            <>
                              <button
                                type="button"
                                className={btnPrimary}
                                disabled={reviewMut.isPending}
                                onClick={() =>
                                  reviewMut.mutate({
                                    id: inv.id,
                                    action: 'markPaid',
                                  })
                                }
                              >
                                Mark paid
                              </button>
                              <button
                                type="button"
                                className={btnDanger}
                                disabled={reviewMut.isPending}
                                onClick={() =>
                                  reviewMut.mutate({
                                    id: inv.id,
                                    action: 'reject',
                                  })
                                }
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  );
}
