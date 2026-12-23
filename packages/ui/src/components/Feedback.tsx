import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { cn } from '../utils';

export type SemanticTone = 'neutral' | 'info' | 'success' | 'warning' | 'critical';

const badgeStyles: Record<SemanticTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  info: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
  success: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/60 dark:text-green-300 dark:border-green-800',
  warning: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  critical: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
};

const toneIcons: Record<SemanticTone, React.ComponentType<{ className?: string }>> = {
  neutral: Info,
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  critical: ShieldAlert,
};

/**
 * Accessible status indicator: pairs text label + distinct icon (never color alone).
 */
export const StatusBadge: React.FC<{
  label: string;
  tone?: SemanticTone;
  className?: string;
}> = ({ label, tone = 'neutral', className }) => {
  const Icon = toneIcons[tone];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium',
        badgeStyles[tone],
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

export const AlertBanner: React.FC<{
  title: string;
  message?: string;
  tone?: SemanticTone;
  action?: React.ReactNode;
  className?: string;
}> = ({ title, message, tone = 'info', action, className }) => {
  const Icon = tone === 'critical' ? XCircle : toneIcons[tone];
  return (
    <div
      role={tone === 'critical' || tone === 'warning' ? 'alert' : 'status'}
      className={cn(
        'flex items-start justify-between gap-3 rounded-xl border p-4',
        badgeStyles[tone],
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="text-sm font-semibold">{title}</p>
          {message && <p className="text-sm opacity-90">{message}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};

export const Card: React.FC<
  React.HTMLAttributes<HTMLDivElement> & { padded?: boolean }
> = ({ className, padded = true, children, ...props }) => (
  <div
    className={cn(
      'min-w-0 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04),0_6px_16px_rgba(15,23,42,0.02)] dark:border-slate-800 dark:bg-slate-900',
      padded && 'p-6',
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div
    aria-hidden="true"
    className={cn('animate-pulse rounded-md bg-slate-200 dark:bg-slate-800', className)}
  />
);

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/50 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
    {icon && <div className="mb-3 text-slate-400">{icon}</div>}
    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
    <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
}> = ({ title = 'Unable to load data', message, onRetry }) => (
  <AlertBanner
    tone="critical"
    title={title}
    message={message}
    action={
      onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
        >
          Retry
        </button>
      ) : undefined
    }
  />
);
