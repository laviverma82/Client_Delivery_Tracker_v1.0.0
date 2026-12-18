import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiErrorMessage,
  candidatesApi,
  clientsApi,
  deliveryReviewsApi,
  timesheetsApi,
} from '../lib/api';
import { scopeClientsForUser } from '../lib/client-scope';
import {
  candidateLabel,
  clientFeedbackLabel,
  currentYearMonth,
  formatDate,
  formatPct,
} from '../lib/format';
import type {
  Candidate,
  DeliveryReview,
  DeliveryReviewEmployeeNote,
  DeliveryReviewNoteType,
} from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useCostCenter } from '../context/CostCenterContext';
import {
  CLIENT_FEEDBACK_OPTIONS,
  ENGAGEMENT_HEALTH_OPTIONS,
} from '../lib/masterLists';
import PageHeader from '../components/ui/PageHeader';
import PublicId from '../components/ui/PublicId';
import HealthBadge from '../components/ui/HealthBadge';
import EmptyState from '../components/ui/EmptyState';
import Spinner from '../components/ui/Spinner';
import Dialog from '../components/ui/Dialog';
import FilterBar from '../components/ui/FilterBar';
import Alert from '../components/ui/Alert';
import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import CandidateCombobox from '../components/ui/CandidateCombobox';
import { DetailField, DetailGrid, clickableRowClass } from '../components/ui/DetailGrid';
import {
  btnPrimary,
  btnSecondary,
  fieldClass,
  labelClass,
  tableWrap,
  tdClass,
  thClass,
} from '../components/ui/styles';

type EmployeeNoteForm = {
  key: string;
  candidateId: string;
  candidate: Candidate | null;
  noteType: DeliveryReviewNoteType;
  notes: string;
  imageFileName: string;
  imageMime: string;
  imageDataUrl: string;
};

type ReviewForm = {
  clientId: string;
  periodStart: string;
  periodEnd: string;
  reviewDate: string;
  clientFeedback: string;
  engagementHealth: string;
  escalationNotes: string;
  newPosition: string;
  areaToExplore: string;
  rampdown: string;
  closure: string;
  employeeNotes: EmployeeNoteForm[];
};

function todayIsoDate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function yearMonthFromIsoDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})/.exec(iso);
  return match ? `${match[1]}-${match[2]}` : '';
}

const emptyForm = (): ReviewForm => {
  const today = todayIsoDate();
  return {
    clientId: '',
    periodStart: today,
    periodEnd: today,
    reviewDate: today,
    clientFeedback: 'GOOD',
    engagementHealth: 'ON_TRACK',
    escalationNotes: '',
    newPosition: '',
    areaToExplore: '',
    rampdown: '',
    closure: '',
    employeeNotes: [],
  };
};

function monthLabel(yearMonth: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth);
  if (!match) return yearMonth;
  const year = Number(match[1]);
  const month = Number(match[2]);
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function noteTypeLabel(t: string) {
  if (t === 'ESCALATION') return 'Escalation';
  if (t === 'APPRECIATION') return 'Appreciation';
  return t;
}

export default function DeliveryReviewsPage() {
  const { user } = useAuth();
  const { costCenterParam } = useCostCenter();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [yearMonthFilter, setYearMonthFilter] = useState(currentYearMonth());
  const [clientId, setClientId] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<DeliveryReview | null>(null);
  const [form, setForm] = useState<ReviewForm>(emptyForm);
  const [error, setError] = useState<string | null>(null);

  const formYearMonth = yearMonthFromIsoDate(form.periodStart);

  const listQuery = useQuery({
    queryKey: [
      'delivery-reviews',
      'list',
      yearMonthFilter,
      clientId,
      costCenterParam,
    ],
    queryFn: () =>
      deliveryReviewsApi.list({
        yearMonth: yearMonthFilter || undefined,
        clientId: clientId || undefined,
        costCenter: costCenterParam,
        pageSize: 200,
      }),
  });

  const clientsQuery = useQuery({
    queryKey: ['clients', 'all', costCenterParam],
    queryFn: () =>
      clientsApi.list({ pageSize: 200, costCenter: costCenterParam }),
  });

  const clients = useMemo(
    () =>
      scopeClientsForUser(
        clientsQuery.data?.items ?? [],
        user?.ownedClientIds,
      ),
    [clientsQuery.data?.items, user?.ownedClientIds],
  );

  const previewEnabled = Boolean(form.clientId && formYearMonth && createOpen);

  const employeesQuery = useQuery({
    queryKey: [
      'candidates',
      'dr-preview',
      form.clientId,
      costCenterParam,
    ],
    queryFn: () =>
      candidatesApi.list({
        clientId: form.clientId,
        status: 'ACTIVE',
        category: 'BILLABLE',
        costCenter: costCenterParam,
        pageSize: 200,
      }),
    enabled: previewEnabled,
  });

  const timesheetsQuery = useQuery({
    queryKey: [
      'timesheets',
      'dr-preview',
      form.clientId,
      formYearMonth,
      costCenterParam,
    ],
    queryFn: () =>
      timesheetsApi.list({
        clientId: form.clientId,
        yearMonth: formYearMonth,
        costCenter: costCenterParam,
        pageSize: 200,
      }),
    enabled: previewEnabled,
  });

  const utilByCandidate = useMemo(() => {
    const map = new Map<string, number | null>();
    for (const t of timesheetsQuery.data?.items ?? []) {
      map.set(t.candidateId, t.attendancePct ?? null);
    }
    return map;
  }, [timesheetsQuery.data?.items]);

  const clientUtilPreview = useMemo(() => {
    const employees = employeesQuery.data?.items ?? [];
    if (!previewEnabled || employeesQuery.isLoading) return null;
    if (employees.length === 0) {
      return { avg: null as number | null, missing: 0, total: 0 };
    }
    const values: number[] = [];
    let missing = 0;
    for (const e of employees) {
      const v = utilByCandidate.get(e.id);
      if (v == null) missing += 1;
      else values.push(v);
    }
    const avg =
      values.length > 0
        ? Math.round(
            (values.reduce((a, b) => a + b, 0) / values.length) * 100,
          ) / 100
        : null;
    return { avg, missing, total: employees.length };
  }, [
    previewEnabled,
    employeesQuery.data?.items,
    employeesQuery.isLoading,
    utilByCandidate,
  ]);

  const needsEscalationNotes =
    form.engagementHealth === 'AT_RISK' || form.engagementHealth === 'ESCALATED';

  const upsertMut = useMutation({
    mutationFn: () =>
      deliveryReviewsApi.upsert({
        clientId: form.clientId,
        periodStart: form.periodStart,
        periodEnd: form.periodEnd,
        reviewDate: form.reviewDate,
        clientFeedback: form.clientFeedback,
        engagementHealth: form.engagementHealth,
        escalationNotes: form.escalationNotes.trim() || undefined,
        newPosition: form.newPosition.trim() || undefined,
        areaToExplore: form.areaToExplore.trim() || undefined,
        rampdown: form.rampdown.trim() || undefined,
        closure: form.closure.trim() || undefined,
        employeeNotes: form.employeeNotes
          .filter((n) => n.candidateId && n.notes.trim())
          .map((n) => ({
            candidateId: n.candidateId,
            noteType: n.noteType,
            notes: n.notes.trim(),
            ...(n.imageDataUrl
              ? {
                  imageBase64: n.imageDataUrl,
                  imageMime: n.imageMime || undefined,
                  imageFileName: n.imageFileName || undefined,
                }
              : {}),
          })),
      }),
    onSuccess: async () => {
      setError(null);
      setCreateOpen(false);
      setForm(emptyForm());
      await qc.invalidateQueries({ queryKey: ['delivery-reviews'] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  useEffect(() => {
    if (createOpen) {
      setForm(emptyForm());
      setError(null);
    }
  }, [createOpen]);

  useEffect(() => {
    const reviewId = searchParams.get('reviewId');
    if (!reviewId) return;
    let cancelled = false;
    deliveryReviewsApi
      .get(reviewId)
      .then((review) => {
        if (cancelled) return;
        if (review.yearMonth) setYearMonthFilter(review.yearMonth);
        setSelected(review);
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete('reviewId');
            return next;
          },
          { replace: true },
        );
      })
      .catch(() => {
        /* ignore invalid reviewId */
      });
    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams]);

  function addEmployeeNote() {
    setForm((prev) => ({
      ...prev,
      employeeNotes: [
        ...prev.employeeNotes,
        {
          key: `${Date.now()}-${prev.employeeNotes.length}`,
          candidateId: '',
          candidate: null,
          noteType: 'ESCALATION',
          notes: '',
          imageFileName: '',
          imageMime: '',
          imageDataUrl: '',
        },
      ],
    }));
  }

  function onCalloutImageChange(key: string, file: File | null) {
    if (!file) {
      updateEmployeeNote(key, {
        imageFileName: '',
        imageMime: '',
        imageDataUrl: '',
      });
      return;
    }
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      setError('Callout image must be JPEG, PNG, WebP, or GIF.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Callout image must be 2MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      updateEmployeeNote(key, {
        imageFileName: file.name,
        imageMime: file.type,
        imageDataUrl: result,
      });
      setError(null);
    };
    reader.onerror = () => setError('Could not read the selected image.');
    reader.readAsDataURL(file);
  }

  function updateEmployeeNote(
    key: string,
    patch: Partial<EmployeeNoteForm>,
  ) {
    setForm((prev) => ({
      ...prev,
      employeeNotes: prev.employeeNotes.map((n) =>
        n.key === key ? { ...n, ...patch } : n,
      ),
    }));
  }

  function removeEmployeeNote(key: string) {
    setForm((prev) => ({
      ...prev,
      employeeNotes: prev.employeeNotes.filter((n) => n.key !== key),
    }));
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.clientId) {
      setError('Select a client.');
      return;
    }
    if (!form.periodStart || !form.periodEnd) {
      setError('Select the review period From and To dates.');
      return;
    }
    if (form.periodEnd < form.periodStart) {
      setError('Period To must be on or after Period From.');
      return;
    }
    if (needsEscalationNotes && !form.escalationNotes.trim()) {
      setError('Escalation notes are required when health is At Risk or Escalated.');
      return;
    }
    for (const n of form.employeeNotes) {
      if (!n.candidateId) {
        setError('Each employee callout needs an employee.');
        return;
      }
      if (!n.notes.trim()) {
        setError('Each employee callout needs notes.');
        return;
      }
    }
    const ids = form.employeeNotes.map((n) => n.candidateId);
    if (new Set(ids).size !== ids.length) {
      setError('An employee can only appear once in callouts.');
      return;
    }
    setError(null);
    upsertMut.mutate();
  }

  const rows = listQuery.data?.items ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Engagement"
        title="Delivery reviews"
        description="Client engagement health for free From–To periods, with utilization from timesheets. Multiple reviews per client are allowed."
        actions={
          <Button type="button" onClick={() => setCreateOpen(true)}>
            Record review
          </Button>
        }
      />

      <FilterBar>
        <Input
          id="dr-month"
          label="Month (starts in)"
          type="month"
          value={yearMonthFilter}
          onChange={(e) => setYearMonthFilter(e.target.value)}
        />
        <Select
          id="dr-client"
          label="Client"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        >
          <option value="">All clients</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </FilterBar>

      {listQuery.isLoading && <Spinner />}
      {!listQuery.isLoading && rows.length === 0 ? (
        <EmptyState
          title="No delivery reviews"
          description="Record engagement health for a client over any From–To date range."
        />
      ) : (
        <div className={tableWrap}>
          <table className="min-w-full">
            <thead>
              <tr>
                <th className={thClass}>Delivery ID</th>
                <th className={thClass}>Client</th>
                <th className={thClass}>From</th>
                <th className={thClass}>To</th>
                <th className={thClass}>Health</th>
                <th className={thClass}>Employee Utilisation %</th>
                <th className={thClass}>Callouts</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.id}
                  className={clickableRowClass}
                  onClick={() => setSelected(r)}
                >
                  <td className={tdClass}>
                    <PublicId value={r.publicId} />
                  </td>
                  <td className={tdClass}>{r.client?.name ?? '—'}</td>
                  <td className={tdClass}>{formatDate(r.periodStart)}</td>
                  <td className={tdClass}>{formatDate(r.periodEnd)}</td>
                  <td className={tdClass}>
                    <HealthBadge health={r.engagementHealth} />
                  </td>
                  <td className={tdClass}>
                    {r.timesheetMissing ? (
                      <span className="text-xs text-warning">
                        {formatPct(r.utilizationPct)}
                        {r.utilizationPct != null ? ' · gaps' : 'Missing TS'}
                      </span>
                    ) : (
                      formatPct(r.utilizationPct)
                    )}
                  </td>
                  <td className={tdClass}>
                    {r.employeeNotesCount ?? r.employeeNotes?.length ?? 0}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={!!selected}
        onClose={() => setSelected(null)}
        title="Delivery review"
        wide
      >
        {selected && (
          <>
            <DetailGrid>
              <DetailField
                label="Delivery ID"
                value={<PublicId value={selected.publicId} />}
              />
              <DetailField
                label="Client"
                value={selected.client?.name ?? '—'}
              />
              <DetailField
                label="Period From"
                value={formatDate(selected.periodStart)}
              />
              <DetailField
                label="Period To"
                value={formatDate(selected.periodEnd)}
              />
              <DetailField
                label="Month bucket"
                value={monthLabel(selected.yearMonth)}
              />
              <DetailField
                label="Employee Utilisation %"
                value={
                  selected.timesheetMissing
                    ? `${formatPct(selected.utilizationPct)} (some timesheets missing)`
                    : formatPct(selected.utilizationPct)
                }
              />
              <DetailField
                label="Client feedback"
                value={clientFeedbackLabel(selected.clientFeedback)}
              />
              <DetailField
                label="Engagement health"
                value={<HealthBadge health={selected.engagementHealth} />}
              />
              <DetailField
                label="Escalation notes"
                value={selected.escalationNotes ?? '—'}
                className="sm:col-span-2"
              />
              <DetailField
                label="New Position"
                value={selected.newPosition ?? '—'}
              />
              <DetailField
                label="Area to Explore"
                value={selected.areaToExplore ?? '—'}
              />
              <DetailField
                label="Rampdown"
                value={selected.rampdown ?? '—'}
              />
              <DetailField
                label="Closure"
                value={selected.closure ?? '—'}
              />
              <DetailField
                label="Reviewed by"
                value={selected.reviewer?.fullName ?? '—'}
              />
              <DetailField
                label="Review date"
                value={formatDate(selected.reviewDate)}
              />
            </DetailGrid>

            <div className="mt-6">
              <h3 className="mb-2 text-sm font-semibold text-slate-deep">
                Employee callouts
              </h3>
              {(selected.employeeNotes?.length ?? 0) === 0 ? (
                <p className="text-sm text-muted-foreground">None</p>
              ) : (
                <div className={tableWrap}>
                  <table className="min-w-full">
                    <thead>
                      <tr>
                        <th className={thClass}>Employee</th>
                        <th className={thClass}>Type</th>
                        <th className={thClass}>Util %</th>
                        <th className={thClass}>Notes</th>
                        <th className={thClass}>Image</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(selected.employeeNotes as DeliveryReviewEmployeeNote[]).map(
                        (n) => (
                          <tr key={n.id ?? n.candidateId}>
                            <td className={tdClass}>
                              {n.candidate
                                ? candidateLabel(n.candidate)
                                : n.candidateId}
                            </td>
                            <td className={tdClass}>
                              {noteTypeLabel(String(n.noteType))}
                            </td>
                            <td className={tdClass}>
                              {formatPct(n.utilizationPct)}
                            </td>
                            <td className={tdClass}>{n.notes}</td>
                            <td className={tdClass}>
                              {n.imageDataUrl || n.hasImage ? (
                                <a
                                  href={n.imageDataUrl ?? undefined}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-block"
                                  title={n.imageFileName ?? 'Attachment'}
                                >
                                  <img
                                    src={n.imageDataUrl ?? undefined}
                                    alt={n.imageFileName ?? 'Callout attachment'}
                                    className="h-12 w-12 rounded-md border border-border object-cover"
                                  />
                                </a>
                              ) : (
                                '—'
                              )}
                            </td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </Dialog>

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Record delivery review"
        wide
      >
        <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2">
          <Select
            id="dr-form-client"
            label="Client"
            required
            value={form.clientId}
            onChange={(e) =>
              setForm({
                ...form,
                clientId: e.target.value,
                employeeNotes: [],
              })
            }
          >
            <option value="">Select client…</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>

          <Input
            id="dr-form-from"
            label="Period From"
            type="date"
            required
            value={form.periodStart}
            onChange={(e) =>
              setForm({
                ...form,
                periodStart: e.target.value,
                periodEnd:
                  form.periodEnd && form.periodEnd < e.target.value
                    ? e.target.value
                    : form.periodEnd,
              })
            }
          />

          <Input
            id="dr-form-to"
            label="Period To"
            type="date"
            required
            value={form.periodEnd}
            onChange={(e) => setForm({ ...form, periodEnd: e.target.value })}
          />

          <Input
            id="dr-form-date"
            label="Review date"
            type="date"
            required
            value={form.reviewDate}
            onChange={(e) => setForm({ ...form, reviewDate: e.target.value })}
          />

          <div>
            <p className={labelClass}>Employee Utilisation %</p>
            <p className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-slate-deep">
              {!form.clientId || !formYearMonth
                ? 'Select client and period From'
                : employeesQuery.isLoading || timesheetsQuery.isLoading
                  ? 'Calculating…'
                  : clientUtilPreview?.total === 0
                    ? 'No active billable employees'
                    : clientUtilPreview?.avg == null
                      ? 'No timesheets yet'
                      : `${formatPct(clientUtilPreview.avg)}${
                          clientUtilPreview.missing > 0
                            ? ` · ${clientUtilPreview.missing} missing TS`
                            : ''
                        }`}
            </p>
          </div>

          <Select
            id="dr-form-feedback"
            label="Client feedback"
            required
            value={form.clientFeedback}
            onChange={(e) =>
              setForm({ ...form, clientFeedback: e.target.value })
            }
          >
            {CLIENT_FEEDBACK_OPTIONS.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </Select>

          <Select
            id="dr-form-health"
            label="Engagement health"
            required
            value={form.engagementHealth}
            onChange={(e) =>
              setForm({ ...form, engagementHealth: e.target.value })
            }
          >
            {ENGAGEMENT_HEALTH_OPTIONS.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </Select>

          <div className="sm:col-span-2">
            <label className={labelClass}>
              Escalation notes{' '}
              {needsEscalationNotes && (
                <span className="text-destructive">*</span>
              )}
            </label>
            <textarea
              className={`${fieldClass} ${needsEscalationNotes ? 'border-warning/50 focus:border-warning focus:ring-warning/30' : ''}`}
              rows={3}
              required={needsEscalationNotes}
              value={form.escalationNotes}
              onChange={(e) =>
                setForm({ ...form, escalationNotes: e.target.value })
              }
              placeholder={
                needsEscalationNotes
                  ? 'Required for At Risk / Escalated'
                  : 'Optional overall notes'
              }
            />
          </div>

          <Input
            id="dr-form-new-position"
            label="New Position"
            type="text"
            value={form.newPosition}
            onChange={(e) => setForm({ ...form, newPosition: e.target.value })}
          />

          <Input
            id="dr-form-area-to-explore"
            label="Area to Explore"
            type="text"
            value={form.areaToExplore}
            onChange={(e) =>
              setForm({ ...form, areaToExplore: e.target.value })
            }
          />

          <Input
            id="dr-form-rampdown"
            label="Rampdown"
            type="text"
            value={form.rampdown}
            onChange={(e) => setForm({ ...form, rampdown: e.target.value })}
          />

          <Input
            id="dr-form-closure"
            label="Closure"
            type="text"
            value={form.closure}
            onChange={(e) => setForm({ ...form, closure: e.target.value })}
          />

          <div className="sm:col-span-2 space-y-3 border-t border-border pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-deep">
                  Employee callouts (optional)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Escalation or appreciation for specific employees on this client.
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                disabled={!form.clientId}
                onClick={addEmployeeNote}
              >
                Add employee note
              </Button>
            </div>

            {form.employeeNotes.map((n) => (
              <div
                key={n.key}
                className="grid gap-3 rounded-lg border border-border p-3 sm:grid-cols-2"
              >
                <div className="sm:col-span-2">
                  <CandidateCombobox
                    required
                    clientId={form.clientId}
                    value={n.candidateId}
                    selected={n.candidate}
                    onChange={(c) =>
                      updateEmployeeNote(n.key, {
                        candidateId: c?.id ?? '',
                        candidate: c,
                      })
                    }
                    status="ACTIVE"
                    category="BILLABLE"
                    disabled={!form.clientId}
                  />
                  {n.candidateId && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Utilization:{' '}
                      {utilByCandidate.has(n.candidateId)
                        ? formatPct(utilByCandidate.get(n.candidateId) ?? null)
                        : 'No timesheet'}
                    </p>
                  )}
                </div>
                <Select
                  id={`dr-note-type-${n.key}`}
                  label="Type"
                  required
                  value={n.noteType}
                  onChange={(e) =>
                    updateEmployeeNote(n.key, {
                      noteType: e.target.value as DeliveryReviewNoteType,
                    })
                  }
                >
                  <option value="ESCALATION">Escalation</option>
                  <option value="APPRECIATION">Appreciation</option>
                </Select>
                <div className="flex items-end">
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={() => removeEmployeeNote(n.key)}
                  >
                    Remove
                  </button>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Notes *</label>
                  <textarea
                    className={fieldClass}
                    rows={2}
                    required
                    value={n.notes}
                    onChange={(e) =>
                      updateEmployeeNote(n.key, { notes: e.target.value })
                    }
                    placeholder="Required for this callout"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>
                    Image (optional)
                  </label>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className={fieldClass}
                    onChange={(e) =>
                      onCalloutImageChange(
                        n.key,
                        e.target.files?.[0] ?? null,
                      )
                    }
                  />
                  <p className="mt-1 text-xs text-muted-foreground">
                    JPEG, PNG, WebP, or GIF up to 2MB.
                  </p>
                  {n.imageDataUrl && (
                    <div className="mt-2 flex flex-wrap items-center gap-3">
                      <img
                        src={n.imageDataUrl}
                        alt={n.imageFileName || 'Callout preview'}
                        className="h-16 w-16 rounded-md border border-border object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs text-muted-foreground">
                          {n.imageFileName || 'Selected image'}
                        </p>
                        <button
                          type="button"
                          className={`${btnSecondary} mt-1`}
                          onClick={() => onCalloutImageChange(n.key, null)}
                        >
                          Remove image
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {error && (
            <div className="sm:col-span-2">
              <Alert tone="error" className="!mb-0">
                {error}
              </Alert>
            </div>
          )}

          <div className="flex flex-wrap gap-3 sm:col-span-2">
            <button
              type="submit"
              className={btnPrimary}
              disabled={upsertMut.isPending}
            >
              {upsertMut.isPending ? 'Saving…' : 'Save review'}
            </button>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setCreateOpen(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
