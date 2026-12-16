import { FormEvent, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, clientsApi, lookupsApi, usersApi } from '../lib/api';
import { COST_CENTER_OPTIONS, labelFromOptions } from '../lib/masterLists';
import type { Client } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useCostCenter } from '../context/CostCenterContext';
import PageHeader from '../components/ui/PageHeader';
import EmptyState from '../components/ui/EmptyState';
import Dialog from '../components/ui/Dialog';
import Spinner from '../components/ui/Spinner';
import StatusPill from '../components/ui/StatusPill';
import Alert from '../components/ui/Alert';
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

const emptyForm = {
  name: '',
  code: '',
  costCenter: 'BRICKRED',
  isActive: true,
  deliveryOwnerUserIds: [] as string[],
  accountOwnerUserIds: [] as string[],
};

function ownerNames(
  owners?: Array<{ fullName: string }> | null,
): string {
  if (!owners?.length) return '—';
  return owners.map((o) => o.fullName).join(', ');
}

export default function ClientsPage() {
  const { user } = useAuth();
  const { costCenter, costCenterParam } = useCostCenter();
  const qc = useQueryClient();
  const isAdmin = user?.role === 'ADMIN';
  const canMutateClients =
    user?.role === 'ADMIN' ||
    user?.role === 'DELIVERY_OWNER' ||
    user?.role === 'ACCOUNT_OWNER';
  const canDeleteClients = user?.role === 'ADMIN';
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Client | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);

  const defaultFormCostCenter =
    costCenter === 'ALL' ? 'BRICKRED' : costCenter;

  const blankForm = (): typeof emptyForm => ({
    ...emptyForm,
    costCenter: defaultFormCostCenter,
  });

  const listQuery = useQuery({
    queryKey: ['clients', 'list', costCenterParam],
    queryFn: () =>
      clientsApi.list({ pageSize: 200, costCenter: costCenterParam }),
  });

  const usersQuery = useQuery({
    queryKey: ['users', 'for-client-owners'],
    queryFn: () => usersApi.list({ pageSize: 200 }),
    enabled: open && isAdmin,
  });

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

  const deliveryOwners = useMemo(
    () =>
      (usersQuery.data?.items ?? []).filter((u) => u.role === 'DELIVERY_OWNER'),
    [usersQuery.data],
  );
  const accountOwners = useMemo(
    () =>
      (usersQuery.data?.items ?? []).filter((u) => u.role === 'ACCOUNT_OWNER'),
    [usersQuery.data],
  );

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: Record<string, unknown> = {
        name: form.name,
        code: form.code || undefined,
        costCenter: form.costCenter,
        isActive: form.isActive,
      };
      if (isAdmin) {
        payload.deliveryOwnerUserIds = form.deliveryOwnerUserIds;
        payload.accountOwnerUserIds = form.accountOwnerUserIds;
      }
      if (editing) {
        return clientsApi.update(editing.id, payload);
      }
      return clientsApi.create(payload);
    },
    onSuccess: async () => {
      setOpen(false);
      setEditing(null);
      setForm(blankForm());
      setError(null);
      await qc.invalidateQueries({ queryKey: ['clients'] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => clientsApi.remove(id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['clients'] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  function openCreate() {
    setEditing(null);
    setForm(blankForm());
    setError(null);
    setOpen(true);
  }

  function openEdit(c: Client) {
    setEditing(c);
    setForm({
      name: c.name,
      code: c.code ?? '',
      costCenter: c.costCenter || defaultFormCostCenter,
      isActive: c.isActive !== false,
      deliveryOwnerUserIds: (c.deliveryOwners ?? []).map((o) => o.id),
      accountOwnerUserIds: (c.accountOwners ?? []).map((o) => o.id),
    });
    setError(null);
    setOpen(true);
  }

  function toggleId(
    key: 'deliveryOwnerUserIds' | 'accountOwnerUserIds',
    id: string,
  ) {
    setForm((prev) => {
      const set = new Set(prev[key]);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      return { ...prev, [key]: [...set] };
    });
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    saveMut.mutate();
  }

  const rows = listQuery.data?.items ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Master data"
        title="Clients"
        description="Normalized client master used across employees and dashboards."
        actions={
          canMutateClients ? (
            <button type="button" className={btnPrimary} onClick={openCreate}>
              New client
            </button>
          ) : undefined
        }
      />

      {error && !open && <Alert tone="error">{error}</Alert>}

      {listQuery.isLoading && <Spinner />}
      {!listQuery.isLoading && rows.length === 0 ? (
        <EmptyState
          title="No clients"
          description="Add a client before creating employees."
          action={
            canMutateClients ? (
              <button type="button" className={btnPrimary} onClick={openCreate}>
                New client
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className={tableWrap}>
          <table className="min-w-full">
            <thead>
              <tr>
                <th className={thClass}>Name</th>
                <th className={thClass}>Code</th>
                <th className={thClass}>Cost Center</th>
                <th className={thClass}>Delivery owners</th>
                <th className={thClass}>Account owners</th>
                <th className={thClass}>Active</th>
                <th className={thClass}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="group">
                  <td className={`${tdClass} font-medium`}>{c.name}</td>
                  <td className={`${tdClass} font-mono text-xs`}>
                    {c.code ?? '—'}
                  </td>
                  <td className={tdClass}>
                    {labelFromOptions(costCenterOptions, c.costCenter)}
                  </td>
                  <td className={tdClass}>{ownerNames(c.deliveryOwners)}</td>
                  <td className={tdClass}>{ownerNames(c.accountOwners)}</td>
                  <td className={tdClass}>
                    <StatusPill
                      status={c.isActive === false ? 'INACTIVE' : 'ACTIVE'}
                    />
                  </td>
                  <td className={tdClass}>
                    <div className="flex gap-2">
                      {canMutateClients && (
                        <button
                          type="button"
                          className={btnSecondary}
                          onClick={() => openEdit(c)}
                        >
                          Edit
                        </button>
                      )}
                      {canDeleteClients && (
                        <button
                          type="button"
                          className={btnDanger}
                          onClick={() => {
                            if (
                              window.confirm(`Soft-delete client “${c.name}”?`)
                            ) {
                              deleteMut.mutate(c.id);
                            }
                          }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog
        open={open}
        title={editing ? 'Edit client' : 'Create client'}
        onClose={() => setOpen(false)}
        size="wide"
      >
        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <label className={labelClass}>Name</label>
            <input
              className={fieldClass}
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>Code</label>
            <input
              className={fieldClass}
              value={form.code}
              onChange={(e) => setForm({ ...form, code: e.target.value })}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="client-cost-center">
              Cost Center *
            </label>
            <select
              id="client-cost-center"
              className={fieldClass}
              required
              value={form.costCenter}
              onChange={(e) =>
                setForm({ ...form, costCenter: e.target.value })
              }
            >
              {costCenterOptions.map((o) => (
                <option key={o.code} value={o.code}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) =>
                setForm({ ...form, isActive: e.target.checked })
              }
            />
            Active
          </label>

          {isAdmin && (
            <>
              <div>
                <p className={labelClass}>Delivery owners</p>
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
                  {deliveryOwners.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No delivery owners found.
                    </p>
                  ) : (
                    deliveryOwners.map((u) => (
                      <label
                        key={u.id}
                        className="flex items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={form.deliveryOwnerUserIds.includes(u.id)}
                          onChange={() =>
                            toggleId('deliveryOwnerUserIds', u.id)
                          }
                        />
                        {u.fullName}
                      </label>
                    ))
                  )}
                </div>
              </div>
              <div>
                <p className={labelClass}>Account owners</p>
                <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-border p-2">
                  {accountOwners.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No account owners found.
                    </p>
                  ) : (
                    accountOwners.map((u) => (
                      <label
                        key={u.id}
                        className="flex items-center gap-2 text-sm"
                      >
                        <input
                          type="checkbox"
                          checked={form.accountOwnerUserIds.includes(u.id)}
                          onChange={() =>
                            toggleId('accountOwnerUserIds', u.id)
                          }
                        />
                        {u.fullName}
                      </label>
                    ))
                  )}
                </div>
              </div>
            </>
          )}

          {error && <Alert tone="error" className="!mb-0">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={btnSecondary}
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={btnPrimary}
              disabled={saveMut.isPending}
            >
              {saveMut.isPending ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}
