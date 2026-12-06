import React from 'react';
import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import { Button } from './Button';

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-xl border border-dashed border-slate-300 dark:border-slate-700/70 bg-slate-50/50 dark:bg-[#071028]/50">
    <div className="w-11 h-11 rounded-xl bg-slate-200/80 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400 mb-3">
      <Inbox className="w-5 h-5" aria-hidden="true" />
    </div>
    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
    <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mt-1 leading-relaxed">
      {description}
    </p>
    {actionLabel && onAction && (
      <div className="mt-4">
        <Button size="sm" variant="secondary" onClick={onAction}>
          {actionLabel}
        </Button>
      </div>
    )}
  </div>
);

export const ErrorState: React.FC<{
  message: string;
  onRetry?: () => void;
}> = ({ message, onRetry }) => (
  <div
    role="alert"
    className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-xl border border-[#EB5757]/40 bg-[#EB5757]/10"
  >
    <div className="flex items-start gap-3">
      <AlertCircle className="w-5 h-5 text-[#EB5757] shrink-0 mt-0.5" aria-hidden="true" />
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
          Data Feed Unavailable
        </h3>
        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{message}</p>
      </div>
    </div>
    {onRetry && (
      <Button size="sm" variant="secondary" onClick={onRetry}>
        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
        Retry
      </Button>
    )}
  </div>
);
