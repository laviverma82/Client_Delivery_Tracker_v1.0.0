import { FormEvent, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiErrorMessage,
  candidatesApi,
  deliveryReviewsApi,
  leavesApi,
  lookupsApi,
  timesheetsApi,
} from '../lib/api';
import type { BenchFeedback, BenchFeedbackKind, Candidate } from '../lib/types';
import { formatDate, formatPct } from '../lib/format';
import {
  COST_CENTER_OPTIONS,
  EMPLOYEE_TEAM_FALLBACK,
  labelFromOptions,
} from '../lib/masterLists';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/ui/PageHeader';
import PublicId from '../components/ui/PublicId';
import StatusPill from '../components/ui/StatusPill';
import HealthBadge from '../components/ui/HealthBadge';
import EmptyState from '../components/ui/EmptyState';
import Dialog from '../components/ui/Dialog';
import Spinner from '../components/ui/Spinner';
import Card from '../components/ui/Card';
import Tabs from '../components/ui/Tabs';
import Alert from '../components/ui/Alert';
import Input from '../components/ui/Input';
import {
  btnDanger,
  btnPrimary,
  btnSecondary,
  fieldClass,
  labelClass,
  tableWrap,
  tdClass,
  thClass,
} from '../components/ui/styles';

type Tab = 'leave' | 'timesheets' | 'reviews' | 'timeline';

function todayIso() {
  const now = new Date();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  return `${now.getUTCFullYear()}-${month}-${day}`;
}

function agingLabel(candidate: Candidate) {
  const aging = candidate.benchAging;
  if (!aging) return '—';
  const months = aging.months === 1 ? '1 month' : `${aging.months} months`;
  const days = aging.days === 1 ? '1 day' : `${aging.days} days`;
  return `${months}, ${days}`;
}

const TEAM_LABEL: Record<string, string> = Object.fromEntries(
  EMPLOYEE_TEAM_FALLBACK.map((t) => [t.code, t.label]),
);

const SUPPORT_ROLE_LABEL: Record<string, string> = {
  HR: 'HR',
  TA: 'TA',
  ACCOUNTS: 'Accounts',
  ADMIN: 'Admin',
  FINANCE: 'Finance',
};

export default function CandidateDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>('leave');
  const [endPlacementOpen, setEndPlacementOpen] = useState(false);
  const [inactiveOpen, setInactiveOpen] = useState(false);
  const [reactivateOpen, setReactivateOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const isAdmin = user?.role === 'ADMIN';
  const canManage =
    user?.role === 'ADMIN' || user?.role === 'DELIVERY_OWNER';
  const canEdit = canManage || user?.role === 'ACCOUNT_OWNER';

  const detailQuery = useQuery({
    queryKey: ['candidates', id],
    queryFn: () => candidatesApi.get(id),
    enabled: Boolean(id),
  });

  const costCentersQuery = useQuery({
    queryKey: ['lookups', 'COST_CENTER'],
    queryFn: () => lookupsApi.list('COST_CENTER'),
  });
  const teamsQuery = useQuery({
    queryKey: ['lookups', 'EMPLOYEE_TEAM'],
    queryFn: () => lookupsApi.list('EMPLOYEE_TEAM'),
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

  const teamLabelMap = useMemo(() => {
    const items = (teamsQuery.data?.items ?? []).filter(
      (v) => v.isActive !== false,
    );
    if (items.length) {
      return Object.fromEntries(items.map((v) => [v.code, v.label]));
    }
    return TEAM_LABEL;
  }, [teamsQuery.data]);

  const candidate = detailQuery.data;
  const candidateKey = candidate?.id ?? id;

  const leaveQuery = useQuery({
    queryKey: ['leaves', { candidateId: candidateKey }],
    queryFn: () => leavesApi.list({ candidateId: candidateKey, pageSize: 50 }),
    enabled: Boolean(candidateKey) && tab === 'leave',
  });

  const tsQuery = useQuery({
    queryKey: ['timesheets', { candidateId: candidateKey }],
    queryFn: () =>
      timesheetsApi.list({ candidateId: candidateKey, pageSize: 50 }),
    enabled: Boolean(candidateKey) && tab === 'timesheets',
  });

  const reviewQuery = useQuery({
    queryKey: ['delivery-reviews', { candidateId: candidateKey }],
    queryFn: () =>
      deliveryReviewsApi.list({ candidateId: candidateKey, pageSize: 50 }),
    enabled: Boolean(candidateKey) && tab === 'reviews',
  });

  const timelineQuery = useQuery({
    queryKey: ['candidates', candidateKey, 'timeline'],
    queryFn: () => candidatesApi.timeline(candidateKey),
    enabled: Boolean(candidateKey) && tab === 'timeline',
  });

  const endPlacementMut = useMutation({
    mutationFn: () =>
      candidatesApi.endPlacement(candidateKey, {
        reason: reason || undefined,
      }),
    onSuccess: async (updated) => {
      setEndPlacementOpen(false);
      setReason('');
      setError(null);
      const missing = updated.missingTimesheetMonths ?? [];
      if (missing.length) {
        setNotice(
          `Moved to Bench. Missing timesheets for ${missing.join(', ')}. Open Timesheets to fill them for invoicing.`,
        );
      } else {
        setNotice('Placement ended — employee is now on Bench.');
      }
      await qc.invalidateQueries({ queryKey: ['candidates'] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const markInactiveMut = useMutation({
    mutationFn: () =>
      candidatesApi.markInactive(candidateKey, {
        reason: reason || undefined,
      }),
    onSuccess: async () => {
      setInactiveOpen(false);
      setReason('');
      setError(null);
      setNotice('Employee marked inactive (left organization).');
      await qc.invalidateQueries({ queryKey: ['candidates'] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const reactivateMut = useMutation({
    mutationFn: () =>
      candidatesApi.reactivate(candidateKey, {
        reason: reason || undefined,
      }),
    onSuccess: async () => {
      setReactivateOpen(false);
      setReason('');
      setError(null);
      setNotice('Employee reactivated (status reverted to Active).');
      await qc.invalidateQueries({ queryKey: ['candidates'] });
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const deleteMut = useMutation({
    mutationFn: () => candidatesApi.remove(candidateKey),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['candidates'] });
      navigate('/employees');
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const feedbackMut = useMutation({
    mutationFn: (payload: {
      kind: BenchFeedbackKind;
      feedbackDate: string;
      body: string;
    }) => candidatesApi.addBenchFeedback(candidateKey, payload),
    onSuccess: async () => {
      setFeedbackError(null);
      await qc.invalidateQueries({ queryKey: ['candidates'] });
    },
    onError: (err) => setFeedbackError(apiErrorMessage(err)),
  });

  function onEndPlacement(e: FormEvent) {
    e.preventDefault();
    setError(null);
    endPlacementMut.mutate();
  }

  function onMarkInactive(e: FormEvent) {
    e.preventDefault();
    setError(null);
    markInactiveMut.mutate();
  }

  function onReactivate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    reactivateMut.mutate();
  }

  if (detailQuery.isLoading) return <Spinner />;
  if (detailQuery.isError || !candidate) {
    return (
      <EmptyState
        title="Employee not found"
        description={apiErrorMessage(detailQuery.error, 'Unable to load employee.')}
        action={
          <Link to="/employees" className={btnSecondary}>
            Back to list
          </Link>
        }
      />
    );
  }

  const tabs: { id: Tab; label: string }[] = [
    { id: 'leave', label: 'Leave' },
    { id: 'timesheets', label: 'Timesheets' },
    { id: 'reviews', label: 'Reviews' },
    { id: 'timeline', label: 'Timeline' },
  ];

  const missingMonths = candidate.missingTimesheetMonths ?? [];
  const category = candidate.category ?? 'BILLABLE';
  const feedback = candidate.benchFeedback ?? [];

  return (
    <div>
      <div className="mb-4">
        <Link
          to="/employees"
          className="text-sm font-medium text-muted-foreground transition hover:text-primary"
        >
          ← Employees
        </Link>
      </div>

      <PageHeader
        eyebrow="Employee"
        title={candidate.fullName}
        description="Overview, leave, timesheets, and delivery reviews."
        actions={
          <div className="flex flex-wrap gap-2">
            {canEdit && (
              <Link
                to={`/employees?edit=${candidate.id}`}
                className={btnSecondary}
              >
                Edit
              </Link>
            )}
            {canManage && (
              <button
                type="button"
                className={btnDanger}
                disabled={deleteMut.isPending}
                onClick={() => {
                  if (
                    !window.confirm(
                      `Delete employee “${candidate.fullName}”? This cannot be undone from the list.`,
                    )
                  ) {
                    return;
                  }
                  setError(null);
                  deleteMut.mutate();
                }}
              >
                {deleteMut.isPending ? 'Deleting…' : 'Delete'}
              </button>
            )}
            {canEdit &&
            candidate.status === 'ACTIVE' &&
            (candidate.category ?? 'BILLABLE') === 'BILLABLE' ? (
              <button
                type="button"
                className={btnSecondary}
                onClick={() => {
                  setReason('');
                  setError(null);
                  setEndPlacementOpen(true);
                }}
              >
                End placement
              </button>
            ) : null}
            {canEdit && candidate.status === 'ACTIVE' ? (
              <button
                type="button"
                className={btnDanger}
                onClick={() => {
                  setReason('');
                  setError(null);
                  setInactiveOpen(true);
                }}
              >
                Mark inactive
              </button>
            ) : null}
            {isAdmin && candidate.status === 'INACTIVE' ? (
              <button
                type="button"
                className={btnPrimary}
                onClick={() => {
                  setReason('');
                  setError(null);
                  setReactivateOpen(true);
                }}
              >
                Reactivate
              </button>
            ) : null}
          </div>
        }
      />

      {notice && (
        <Alert tone="warning" className="mb-4">
          {notice}
        </Alert>
      )}

      {(category === 'BILLABLE' || category === 'BENCH') &&
        missingMonths.length > 0 && (
        <Alert tone="warning" className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Missing timesheets for: <strong>{missingMonths.join(', ')}</strong>
              . Fill them so invoices can be generated.
            </span>
            <Link to="/timesheets" className={btnSecondary}>
              Open Timesheets
            </Link>
          </div>
        </Alert>
      )}

      <div className="mb-6 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
        <PublicId value={candidate.publicId} />
        <span>·</span>
        <span>
          {category === 'BILLABLE'
            ? (candidate.client?.name ?? candidate.clientName ?? '—')
            : category === 'BENCH'
              ? 'Bench'
              : 'Non-billable'}
        </span>
        <StatusPill
          status={category}
          label={
            category === 'NON_BILLABLE'
              ? 'Non-billable'
              : category === 'BENCH'
                ? 'Bench'
                : 'Billable'
          }
        />
        <StatusPill status={candidate.status} />
        {candidate.health && <HealthBadge health={candidate.health} />}
      </div>

      {category !== 'BILLABLE' ? (
        <Card accent className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Employee ID" value={<PublicId value={candidate.publicId} />} />
          <Field
            label="Cost Center"
            value={labelFromOptions(costCenterOptions, candidate.costCenter)}
          />
          <Field
            label="Team"
            value={
              candidate.team
                ? (teamLabelMap[candidate.team] ?? candidate.team)
                : 'Not Applicable'
            }
          />
          {candidate.team && (
            <Field
              label="Role"
              value={
                candidate.supportFunction
                  ? (SUPPORT_ROLE_LABEL[candidate.supportFunction] ??
                    candidate.supportFunction)
                  : 'Not Applicable'
              }
            />
          )}
          <Field label="Joined on" value={formatDate(candidate.joinedOn)} />
          {candidate.timesheetStartMonth && (
            <Field
              label="Timesheet start month"
              value={candidate.timesheetStartMonth}
            />
          )}
          <Field label="Email" value={candidate.email ?? '—'} />
          <Field label="Mobile" value={candidate.mobile ?? '—'} />
          <Field label="Employment status" value={<StatusPill status={candidate.status} />} />
          {category === 'BENCH' && (
            <>
              <Field label="Bench start" value={formatDate(candidate.benchStartDate)} />
              <Field label="Bench aging" value={agingLabel(candidate)} />
              <Field
                label="Interviews scheduled till date"
                value={String(candidate.interviewsScheduledCount ?? 0)}
              />
              <Field
                label="Interviews cleared till date"
                value={String(candidate.interviewsClearedCount ?? 0)}
              />
              <Field
                label="Interview remark"
                value={
                  candidate.interviewRemark?.trim()
                    ? candidate.interviewRemark
                    : '—'
                }
              />
            </>
          )}
        </Card>
      ) : (
      <Card accent className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Employee ID
          </p>
          <p className="mt-1 text-sm font-medium">
            <PublicId value={candidate.publicId} />
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Client
          </p>
          <p className="mt-1 text-sm font-medium">
            {candidate.client?.name ?? candidate.clientName ?? '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Cost Center
          </p>
          <p className="mt-1 text-sm font-medium">
            {labelFromOptions(costCenterOptions, candidate.costCenter)}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Project / Account
          </p>
          <p className="mt-1 text-sm font-medium">
            {candidate.projectAccount ?? '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Role
          </p>
          <p className="mt-1 text-sm font-medium">{candidate.roleTitle ?? '—'}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Delivery owner
          </p>
          <p className="mt-1 text-sm font-medium">
            {candidate.deliveryOwner?.fullName ?? '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Account owner
          </p>
          <p className="mt-1 text-sm font-medium">
            {candidate.accountManager?.fullName ?? '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Billing type
          </p>
          <p className="mt-1 text-sm font-medium">
            {candidate.billingType ?? 'HOURLY'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Hourly rate
          </p>
          <p className="mt-1 text-sm font-medium">
            {candidate.hourlyRate != null
              ? `${candidate.hourlyRate} ${candidate.currency ?? 'INR'}`
              : '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Monthly fixed amount
          </p>
          <p className="mt-1 text-sm font-medium">
            {candidate.monthlyFixedAmount != null
              ? `${candidate.monthlyFixedAmount} ${candidate.currency ?? 'INR'}`
              : '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Max billable hours
          </p>
          <p className="mt-1 text-sm font-medium">
            {candidate.maxBillableHours ?? '—'}
          </p>
        </div>
        {candidate.billingType !== 'FIXED' && (
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Hours per day
            </p>
            <p className="mt-1 text-sm font-medium">
              {candidate.hoursPerDay ?? '—'}
            </p>
          </div>
        )}
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Client start date
          </p>
          <p className="mt-1 text-sm font-medium">{formatDate(candidate.joinedOn)}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Contract end date
          </p>
          <p className="mt-1 text-sm font-medium">
            {formatDate(candidate.contractEndDate)}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Work location
          </p>
          <p className="mt-1 text-sm font-medium">
            {candidate.workLocation ?? '—'}
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Employment status
          </p>
          <p className="mt-1">
            <StatusPill status={candidate.status} />
          </p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Email
          </p>
          <p className="mt-1 text-sm font-medium">{candidate.email ?? '—'}</p>
        </div>
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Mobile
          </p>
          <p className="mt-1 text-sm font-medium">{candidate.mobile ?? '—'}</p>
        </div>
      </Card>
      )}

      {category === 'BENCH' && (
        <div className="mb-6 space-y-4">
          {feedbackError && <Alert tone="error">{feedbackError}</Alert>}
          <div className="grid gap-4 lg:grid-cols-2">
            <FeedbackTimeline
              title="Delivery Manager Feedback"
              kind="DELIVERY_MANAGER"
              entries={feedback.filter(
                (entry) => entry.kind === 'DELIVERY_MANAGER',
              )}
              canManage={canManage}
              isPending={feedbackMut.isPending}
              onAdd={async (payload) => {
                setFeedbackError(null);
                await feedbackMut.mutateAsync(payload);
              }}
            />
            <FeedbackTimeline
              title="Account Manager Feedback"
              kind="ACCOUNT_OWNER"
              entries={feedback.filter((entry) => entry.kind === 'ACCOUNT_OWNER')}
              canManage={canManage}
              isPending={feedbackMut.isPending}
              onAdd={async (payload) => {
                setFeedbackError(null);
                await feedbackMut.mutateAsync(payload);
              }}
            />
          </div>
        </div>
      )}

      <Tabs tabs={tabs} active={tab} onChange={(id) => setTab(id as Tab)} />

      {tab === 'leave' && (
        <TabTable
          loading={leaveQuery.isLoading}
          empty="No leave records for this employee."
          headers={['ID', 'Type', 'Dates', 'Days', 'Status']}
          rows={(leaveQuery.data?.items ?? []).map((l) => [
            <PublicId key="id" value={l.publicId} />,
            l.leaveTypeCode,
            `${formatDate(l.startDate)} → ${formatDate(l.endDate)}`,
            l.days ?? '—',
            <StatusPill key="st" status={l.status} />,
          ])}
        />
      )}

      {tab === 'timesheets' && (
        <>
          {missingMonths.length > 0 && (
            <div className="mb-4 rounded-xl border border-border/80 bg-card p-4">
              <p className="mb-2 text-sm font-medium text-slate-deep">
                Months without a timesheet
              </p>
              <ul className="flex flex-wrap gap-2">
                {missingMonths.map((ym) => (
                  <li key={ym}>
                    <Link
                      to="/timesheets"
                      className={`${btnSecondary} !px-2.5 !py-1.5 text-xs`}
                    >
                      Fill {ym}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <TabTable
            loading={tsQuery.isLoading}
            empty="No timesheets yet."
            headers={['ID', 'Month', 'Worked', 'Leave', 'Attendance', 'Status']}
            rows={(tsQuery.data?.items ?? []).map((t) => [
              <PublicId key="id" value={t.publicId} />,
              t.yearMonth,
              t.daysWorked ?? '—',
              t.leaveDays ?? t.approvedLeaveDays ?? '—',
              formatPct(t.attendancePct),
              <StatusPill key="st" status={t.status} />,
            ])}
          />
        </>
      )}

      {tab === 'reviews' && (
        <TabTable
          loading={reviewQuery.isLoading}
          empty="No employee callouts on client delivery reviews yet."
          headers={[
            'Review',
            'Month',
            'Client',
            'Client health',
            'Callout',
            'Notes',
            'Util %',
          ]}
          rows={(reviewQuery.data?.items ?? []).flatMap((r) => {
            const notes =
              r.employeeNotes?.filter((n) => n.candidateId === candidateKey) ??
              [];
            if (notes.length === 0) {
              return [
                [
                  <PublicId key="id" value={r.publicId} />,
                  r.yearMonth,
                  r.client?.name ?? '—',
                  <HealthBadge key="h" health={r.engagementHealth} />,
                  '—',
                  '—',
                  formatPct(r.utilizationPct),
                ],
              ];
            }
            return notes.map((n, i) => [
              <PublicId key={`id-${i}`} value={r.publicId} />,
              r.yearMonth,
              r.client?.name ?? '—',
              <HealthBadge key={`h-${i}`} health={r.engagementHealth} />,
              String(n.noteType) === 'APPRECIATION'
                ? 'Appreciation'
                : 'Escalation',
              n.notes,
              formatPct(n.utilizationPct ?? r.utilizationPct),
            ]);
          })}
        />
      )}

      {tab === 'timeline' && (
        <>
          {timelineQuery.isLoading && <Spinner />}
          {(timelineQuery.data?.items ?? []).length === 0 ? (
            <EmptyState
              title="No timeline events"
              description="Leave, timesheets, and reviews will show here when the API exposes a timeline."
            />
          ) : (
            <ul className="space-y-3">
              {(timelineQuery.data?.items ?? []).map((ev, i) => (
                <li key={ev.id ?? i}>
                  <Card className="!p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-medium">
                        {ev.title ?? ev.type ?? 'Event'}
                      </p>
                      <span className="text-xs text-muted-foreground">
                        {formatDate(ev.at ?? ev.date)}
                      </span>
                    </div>
                    {(ev.summary || ev.publicId) && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        {ev.publicId && (
                          <PublicId value={ev.publicId} className="mr-2" />
                        )}
                        {ev.summary}
                      </p>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <Dialog
        open={endPlacementOpen}
        title="End placement"
        onClose={() => {
          setEndPlacementOpen(false);
          setError(null);
        }}
      >
        <form onSubmit={onEndPlacement} className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Move {candidate.fullName} (
            <PublicId value={candidate.publicId} />) to Bench. They stay Active
            in the organization; client assignment is cleared.
          </p>
          <div>
            <label className={labelClass} htmlFor="end-placement-reason">
              Reason (optional)
            </label>
            <textarea
              id="end-placement-reason"
              className={fieldClass}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          {error && <Alert tone="error" className="!mb-0">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setEndPlacementOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={btnPrimary}
              disabled={endPlacementMut.isPending}
            >
              {endPlacementMut.isPending ? 'Moving…' : 'Move to Bench'}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={inactiveOpen}
        title="Mark inactive"
        onClose={() => {
          setInactiveOpen(false);
          setError(null);
        }}
      >
        <form onSubmit={onMarkInactive} className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Mark {candidate.fullName} (
            <PublicId value={candidate.publicId} />) as Inactive — they have
            left the organization and will be excluded from Active headcount.
          </p>
          <div>
            <label className={labelClass} htmlFor="inactive-reason">
              Reason (optional)
            </label>
            <textarea
              id="inactive-reason"
              className={fieldClass}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          {error && <Alert tone="error" className="!mb-0">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setInactiveOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={btnDanger}
              disabled={markInactiveMut.isPending}
            >
              {markInactiveMut.isPending ? 'Saving…' : 'Mark inactive'}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={reactivateOpen}
        title="Reactivate employee"
        onClose={() => {
          setReactivateOpen(false);
          setError(null);
        }}
      >
        <form onSubmit={onReactivate} className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Revert {candidate.fullName} (<PublicId value={candidate.publicId} />)
            back to Active status and clear the inactive/release metadata.
          </p>
          {error && <Alert tone="error">{error}</Alert>}
          <div>
            <label className={labelClass} htmlFor="reactivate-reason">
              Reason (optional)
            </label>
            <textarea
              id="reactivate-reason"
              className={fieldClass}
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                setReactivateOpen(false);
                setError(null);
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={btnPrimary}
              disabled={reactivateMut.isPending}
            >
              {reactivateMut.isPending ? 'Saving…' : 'Reactivate'}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

function Field({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm font-medium">{value}</p>
    </div>
  );
}

function FeedbackTimeline({
  title,
  kind,
  entries,
  canManage,
  isPending,
  onAdd,
}: {
  title: string;
  kind: BenchFeedbackKind;
  entries: BenchFeedback[];
  canManage: boolean;
  isPending: boolean;
  onAdd: (payload: {
    kind: BenchFeedbackKind;
    feedbackDate: string;
    body: string;
  }) => Promise<void>;
}) {
  const [feedbackDate, setFeedbackDate] = useState(todayIso);
  const [body, setBody] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const addLabel =
    kind === 'DELIVERY_MANAGER'
      ? 'Add Delivery Manager feedback'
      : 'Add Account Manager feedback';
  const formId = `bench-feedback-${kind.toLowerCase()}`;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) {
      setLocalError('Feedback is required.');
      return;
    }
    setLocalError(null);
    try {
      await onAdd({ kind, feedbackDate, body: body.trim() });
      setBody('');
    } catch {
      /* parent surfaces API error */
    }
  }

  return (
    <Card>
      <p className="text-sm font-medium">{title}</p>
      {entries.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          No entries yet.
          {canManage ? ' Add the first entry below.' : ''}
        </p>
      ) : (
        <ol className="mt-3 space-y-3">
          {entries.map((entry) => (
            <li key={entry.id} className="border-t border-border/70 pt-3">
              <p className="text-xs text-muted-foreground">
                {formatDate(entry.feedbackDate)}
                {entry.author?.fullName ? ` · ${entry.author.fullName}` : ''}
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{entry.body}</p>
            </li>
          ))}
        </ol>
      )}
      {canManage && (
        <form onSubmit={onSubmit} className="mt-4 space-y-3 border-t border-border/70 pt-4">
          {localError && <Alert tone="error">{localError}</Alert>}
          <Input
            id={`${formId}-date`}
            label="Date"
            type="date"
            required
            value={feedbackDate}
            onChange={(e) => setFeedbackDate(e.target.value)}
          />
          <div>
            <label className={labelClass} htmlFor={`${formId}-body`}>
              Feedback
            </label>
            <textarea
              id={`${formId}-body`}
              className={fieldClass}
              rows={3}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Write feedback for this employee…"
            />
          </div>
          <button
            type="submit"
            className={btnPrimary}
            disabled={isPending}
          >
            {isPending ? 'Saving…' : addLabel}
          </button>
        </form>
      )}
    </Card>
  );
}

function TabTable({
  loading,
  empty,
  headers,
  rows,
}: {
  loading: boolean;
  empty: string;
  headers: string[];
  rows: React.ReactNode[][];
}) {
  if (loading) return <Spinner />;
  if (rows.length === 0) {
    return <EmptyState title={empty} />;
  }
  return (
    <div className={tableWrap}>
      <table className="min-w-full">
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h} className={thClass}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="group">
              {cells.map((cell, j) => (
                <td key={j} className={tdClass}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
