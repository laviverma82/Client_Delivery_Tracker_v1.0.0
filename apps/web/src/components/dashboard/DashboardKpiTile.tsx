import { ReactNode, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion, useSpring, useTransform } from 'framer-motion';
import { cardAccentBar, cardClass } from '../ui/styles';

function AnimatedValue({
  value,
  format,
}: {
  value: number | string;
  format?: (n: number) => string;
}) {
  const prefersReducedMotion = useReducedMotion();
  const isNumber = typeof value === 'number';
  const spring = useSpring(isNumber ? value : 0, {
    stiffness: 90,
    damping: 18,
  });
  const display = useTransform(spring, (v) =>
    format ? format(Math.round(v)) : String(Math.round(v)),
  );
  const [text, setText] = useState(
    isNumber ? (format ? format(value) : String(value)) : String(value),
  );

  useEffect(() => {
    if (!isNumber || prefersReducedMotion) {
      setText(format && typeof value === 'number' ? format(value) : String(value));
      return;
    }
    spring.set(value);
    return display.on('change', (v) => setText(v));
  }, [value, isNumber, spring, display, format, prefersReducedMotion]);

  return (
    <span className="font-display text-3xl font-semibold tracking-tight text-slate-deep">
      {text}
    </span>
  );
}

export type DashboardKpiTileProps = {
  label: string;
  value: number | string;
  /** Short explanation shown on the info icon tooltip. */
  info?: string;
  hint?: string;
  icon: ReactNode;
  accent?: string;
  formatValue?: (n: number) => string;
  onClick?: () => void;
};

export default function DashboardKpiTile({
  label,
  value,
  info,
  hint,
  icon,
  accent = 'from-primary/40 via-primary to-primary/40',
  formatValue,
  onClick,
}: DashboardKpiTileProps) {
  const prefersReducedMotion = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });

  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    if (prefersReducedMotion || !ref.current || !onClick) return;
    const rect = ref.current.getBoundingClientRect();
    const x = (e.clientY - rect.top - rect.height / 2) / 12;
    const y = (e.clientX - rect.left - rect.width / 2) / -12;
    setTilt({ x, y });
  }

  function onLeave() {
    setTilt({ x: 0, y: 0 });
  }

  const inner = (
    <motion.div
      ref={ref}
      onMouseMove={onMove}
      onMouseLeave={onLeave}
      animate={
        prefersReducedMotion
          ? {}
          : { rotateX: tilt.x, rotateY: tilt.y, scale: 1 }
      }
      transition={{ type: 'spring', stiffness: 260, damping: 22 }}
      className={`${cardClass} relative h-full !p-4 sm:!p-5`}
      style={{
        transformStyle: 'preserve-3d',
        perspective: 800,
      }}
    >
      <div aria-hidden className={`${cardAccentBar} bg-gradient-to-r ${accent}`} />
      <div className="flex items-start justify-between gap-3 pt-1">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10 text-primary">
          {icon}
        </div>
        {/* Reserve space so the absolute info control does not cover the label. */}
        {info ? <span className="h-7 w-7 shrink-0" aria-hidden /> : null}
      </div>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div className="mt-2">
        <AnimatedValue value={value} format={formatValue} />
      </div>
      {hint && (
        <p className="mt-2 text-[0.6875rem] leading-relaxed text-muted-foreground">
          {hint}
        </p>
      )}
      {onClick && (
        <p className="mt-3 text-[0.6875rem] font-medium text-primary/80">
          Click to view details
        </p>
      )}
    </motion.div>
  );

  const infoControl = info ? (
    <span className="group absolute right-3 top-3 z-20">
      <button
        type="button"
        aria-label={`About ${label}`}
        title={info}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-border/80 bg-card/95 text-xs font-bold text-muted-foreground shadow-sm transition hover:border-primary/40 hover:bg-primary/5 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        i
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-30 mt-1.5 hidden w-56 rounded-lg border border-border bg-card px-2.5 py-2 text-left text-[0.6875rem] font-normal normal-case leading-snug tracking-normal text-foreground shadow-md group-hover:block group-focus-within:block"
      >
        {info}
      </span>
    </span>
  ) : null;

  if (onClick) {
    return (
      <div className="relative h-full">
        <motion.button
          type="button"
          onClick={onClick}
          whileHover={prefersReducedMotion ? undefined : { y: -2 }}
          whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
          transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          className="block h-full w-full cursor-pointer rounded-2xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-offset-2"
        >
          {inner}
        </motion.button>
        {infoControl}
      </div>
    );
  }

  return (
    <div className="relative h-full">
      {inner}
      {infoControl}
    </div>
  );
}
