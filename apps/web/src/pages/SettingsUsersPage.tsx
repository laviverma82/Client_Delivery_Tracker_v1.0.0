import { FormEvent, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, usersApi } from '../lib/api';
import type { UserRow } from '../lib/types';
import { useAuth } from '../context/AuthContext';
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

const ROLES = [
  { value: 'ADMIN', label: 'Admin' },
  { value: 'DELIVERY_OWNER', label: 'Delivery Owner' },
  { value: 'ACCOUNT_OWNER', label: 'Account Owner' },
  { value: 'FINANCE_OWNER', label: 'Finance Owner' },
] as const;

const emptyForm = {
  email: '',
  fullName: '',
  role: 'DELIVERY_OWNER',
  password: '',
};

function EyeIcon({ open }: { open: boolean }) {
  if (open) {
    return (
      <svg
        aria-hidden
        className="h-4 w-4"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={1.75}
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88"
        />
      </svg>
    );
  }

  return (
    <svg
      aria-hidden
      className="h-4 w-4"
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      strokeWidth={1.75}
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z"
      />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
      />
    </svg>
  );
}

export default function SettingsUsersPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);
  const [editRole, setEditRole] = useState('DELIVERY_OWNER');
  const [editEmail, setEditEmail] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [resetUser, setResetUser] = useState<UserRow | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetConfirm, setResetConfirm] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const isAdmin = user?.role === 'ADMIN';

  const listQuery = useQuery({
    queryKey: ['users'],
    queryFn: () => usersApi.list({ pageSize: 200 }),
    enabled: isAdmin,
  });

  const createMut = useMutation({
    mutationFn: () => usersApi.create(form),
    onSuccess: async () => {
      setOpen(false);
      setForm(emptyForm);
      setShowPassword(false);
      setError(null);
      await qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => setError(apiErrorMessage(err)),
  });

  const updateMut = useMutation({
    mutationFn: () => {
      if (!editingUser) throw new Error('No user selected');
      return usersApi.update(editingUser.id, {
        role: editRole,
        email: editEmail.trim(),
      });
    },
    onSuccess: async () => {
      setEditingUser(null);
      setEditError(null);
      await qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => setEditError(apiErrorMessage(err)),
  });

  const resetMut = useMutation({
    mutationFn: () => {
      if (!resetUser) throw new Error('No user selected');
      return usersApi.resetPassword(resetUser.id, resetPassword);
    },
    onSuccess: () => {
      const targetEmail = resetUser?.email ?? '';
      setResetUser(null);
      setResetPassword('');
      setResetConfirm('');
      setShowResetPassword(false);
      setResetError(null);
      setNotice(
        `Password reset for ${targetEmail}. Existing sessions have been signed out.`,
      );
    },
    onError: (err) => setResetError(apiErrorMessage(err)),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => usersApi.remove(id),
    onSuccess: async () => {
      setDeleteError(null);
      await qc.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => setDeleteError(apiErrorMessage(err)),
  });

  if (!isAdmin) {
    return <Navigate to="/dashboard" replace />;
  }

  function closeCreateDialog() {
    setOpen(false);
    setShowPassword(false);
    setError(null);
  }

  function openEdit(u: UserRow) {
    setEditError(null);
    setEditingUser(u);
    setEditRole(u.role);
    setEditEmail(u.email);
  }

  function closeEditDialog() {
    setEditingUser(null);
    setEditError(null);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    createMut.mutate();
  }

  function onEditSubmit(e: FormEvent) {
    e.preventDefault();
    updateMut.mutate();
  }

  const rows = listQuery.data?.items ?? [];

  return (
    <div>
      <PageHeader
        eyebrow="Settings"
        title="Users"
        description="ADMIN-only account provisioning."
        actions={
          <button
            type="button"
            className={btnPrimary}
            onClick={() => {
              setError(null);
              setOpen(true);
            }}
          >
            New user
          </button>
        }
      />

      {notice && (
        <Alert tone="info" className="mb-4">
          {notice}
        </Alert>
      )}

      {deleteError && (
        <Alert tone="error" className="mb-4">
          {deleteError}
        </Alert>
      )}

      {listQuery.isLoading && <Spinner />}
      {!listQuery.isLoading && rows.length === 0 ? (
        <EmptyState title="No users returned" />
      ) : (
        <div className={tableWrap}>
          <table className="min-w-full">
            <thead>
              <tr>
                <th className={thClass}>Name</th>
                <th className={thClass}>Email</th>
                <th className={thClass}>Role</th>
                <th className={thClass}>Active</th>
                <th className={thClass}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((u) => {
                const isSelf = u.id === user?.id;
                return (
                  <tr key={u.id} className="group">
                    <td className={`${tdClass} font-medium`}>{u.fullName}</td>
                    <td className={tdClass}>{u.email}</td>
                    <td className={tdClass}>
                      {ROLES.find((r) => r.value === u.role)?.label ?? u.role}
                    </td>
                    <td className={tdClass}>
                      <StatusPill
                        status={u.isActive === false ? 'INACTIVE' : 'ACTIVE'}
                      />
                    </td>
                    <td className={tdClass}>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className={btnSecondary}
                          onClick={() => openEdit(u)}
                        >
                          Edit role
                        </button>
                        <button
                          type="button"
                          className={btnSecondary}
                          onClick={() => {
                            setResetUser(u);
                            setResetPassword('');
                            setResetConfirm('');
                            setShowResetPassword(false);
                            setResetError(null);
                            setNotice(null);
                          }}
                        >
                          Reset password
                        </button>
                        <button
                          type="button"
                          className={btnDanger}
                          disabled={isSelf || deleteMut.isPending}
                          title={
                            isSelf
                              ? 'You cannot remove your own account'
                              : undefined
                          }
                          onClick={() => {
                            if (
                              window.confirm(
                                `Remove user “${u.fullName}” (${u.email})?`,
                              )
                            ) {
                              deleteMut.mutate(u.id);
                            }
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={open} title="Create user" onClose={closeCreateDialog}>
        <form onSubmit={onSubmit} className="space-y-3">
          <div>
            <label className={labelClass}>Full name</label>
            <input
              className={fieldClass}
              required
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>Email</label>
            <input
              type="email"
              className={fieldClass}
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div>
            <label className={labelClass}>Role</label>
            <select
              className={fieldClass}
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              {ROLES.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="create-user-password">
              Temporary password
            </label>
            <div className="relative">
              <input
                id="create-user-password"
                type={showPassword ? 'text' : 'password'}
                className={`${fieldClass} pr-10`}
                required
                autoComplete="new-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <EyeIcon open={showPassword} />
              </button>
            </div>
          </div>
          {error && <Alert tone="error" className="!mb-0">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              className={btnSecondary}
              onClick={closeCreateDialog}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={btnPrimary}
              disabled={createMut.isPending}
            >
              {createMut.isPending ? 'Creating…' : 'Create'}
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editingUser != null}
        title="Edit user"
        onClose={closeEditDialog}
      >
        {editingUser && (
          <form onSubmit={onEditSubmit} className="space-y-3">
            <div>
              <label className={labelClass}>Name</label>
              <input
                className={fieldClass}
                value={editingUser.fullName}
                disabled
                readOnly
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="edit-user-email">
                Email
              </label>
              <input
                id="edit-user-email"
                type="email"
                className={fieldClass}
                required
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="edit-user-role">
                Role
              </label>
              <select
                id="edit-user-role"
                className={fieldClass}
                value={editRole}
                onChange={(e) => setEditRole(e.target.value)}
              >
                {ROLES.map((role) => (
                  <option key={role.value} value={role.value}>
                    {role.label}
                  </option>
                ))}
              </select>
            </div>
            {editError && (
              <Alert tone="error" className="!mb-0">
                {editError}
              </Alert>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={btnSecondary}
                onClick={closeEditDialog}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={btnPrimary}
                disabled={
                  updateMut.isPending ||
                  (editRole === editingUser.role &&
                    editEmail.trim().toLowerCase() ===
                      editingUser.email.toLowerCase())
                }
              >
                {updateMut.isPending ? 'Saving…' : 'Save'}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        open={Boolean(resetUser)}
        title="Reset password"
        onClose={() => {
          setResetUser(null);
          setResetPassword('');
          setResetConfirm('');
          setShowResetPassword(false);
          setResetError(null);
        }}
      >
        {resetUser && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setResetError(null);
              if (resetPassword.length < 8) {
                setResetError('Password must be at least 8 characters');
                return;
              }
              if (resetPassword !== resetConfirm) {
                setResetError('Passwords do not match');
                return;
              }
              resetMut.mutate();
            }}
            className="space-y-3"
          >
            <p className="text-sm text-muted-foreground">
              Set a new password for <strong>{resetUser.fullName}</strong> (
              {resetUser.email}). Their existing sessions will be signed out.
            </p>
            <div>
              <label className={labelClass} htmlFor="reset-new-password">
                New password
              </label>
              <div className="relative">
                <input
                  id="reset-new-password"
                  type={showResetPassword ? 'text' : 'password'}
                  className={`${fieldClass} pr-10`}
                  required
                  minLength={8}
                  placeholder="At least 8 characters"
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                />
                <button
                  type="button"
                  aria-label={
                    showResetPassword ? 'Hide password' : 'Show password'
                  }
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  onClick={() => setShowResetPassword((s) => !s)}
                >
                  <EyeIcon open={showResetPassword} />
                </button>
              </div>
            </div>
            <div>
              <label className={labelClass} htmlFor="reset-confirm-password">
                Confirm new password
              </label>
              <input
                id="reset-confirm-password"
                type={showResetPassword ? 'text' : 'password'}
                className={fieldClass}
                required
                minLength={8}
                placeholder="Re-enter new password"
                value={resetConfirm}
                onChange={(e) => setResetConfirm(e.target.value)}
              />
            </div>
            {resetError && (
              <Alert tone="error" className="!mb-0">
                {resetError}
              </Alert>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                className={btnSecondary}
                disabled={resetMut.isPending}
                onClick={() => {
                  setResetUser(null);
                  setResetPassword('');
                  setResetConfirm('');
                  setShowResetPassword(false);
                  setResetError(null);
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                className={btnPrimary}
                disabled={resetMut.isPending}
              >
                {resetMut.isPending ? 'Resetting…' : 'Reset password'}
              </button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}
