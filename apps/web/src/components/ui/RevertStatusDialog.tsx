import { FormEvent, useEffect, useState } from 'react';
import Dialog from './Dialog';
import StatusPill from './StatusPill';
import Alert from './Alert';
import { btnPrimary, btnSecondary, fieldClass, labelClass } from './styles';

export type StatusOption = {
  value: string;
  label: string;
};

type Props = {
  open: boolean;
  title: string;
  entityLabel: string;
  currentStatus: string;
  options: StatusOption[];
  defaultTarget?: string;
  warning?: string;
  pending?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (targetStatus: string, reason?: string) => void;
};

export default function RevertStatusDialog({
  open,
  title,
  entityLabel,
  currentStatus,
  options,
  defaultTarget,
  warning,
  pending = false,
  error,
  onClose,
  onSubmit,
}: Props) {
  const available = options.filter((o) => o.value !== currentStatus);
  const initialTarget =
    (defaultTarget && available.some((o) => o.value === defaultTarget)
      ? defaultTarget
      : available[0]?.value) ?? '';

  const [target, setTarget] = useState(initialTarget);
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (open) {
      setTarget(initialTarget);
      setReason('');
    }
  }, [open, initialTarget]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    onSubmit(target, reason.trim() || undefined);
  }

  return (
    <Dialog open={open} title={title} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/70 bg-muted/30 px-3 py-2 text-sm">
          <span className="font-medium">{entityLabel}</span>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            Current: <StatusPill status={currentStatus} />
          </span>
        </div>

        {warning && <Alert tone="warning">{warning}</Alert>}
        {error && <Alert tone="error">{error}</Alert>}

        <div>
          <label className={labelClass} htmlFor="revert-target-status">
            New status
          </label>
          <select
            id="revert-target-status"
            className={fieldClass}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            required
          >
            {available.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelClass} htmlFor="revert-reason">
            Reason (optional)
          </label>
          <textarea
            id="revert-reason"
            className={fieldClass}
            rows={3}
            placeholder="Why is this status being changed?"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            className={btnSecondary}
            disabled={pending}
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={btnPrimary}
            disabled={pending || !target}
          >
            {pending ? 'Updating…' : 'Confirm change'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
