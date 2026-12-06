import React from 'react';
import { formatIstDateTime } from '@/src/utils/formatters';

export interface TimelineItem {
  id: string;
  timestamp: string;
  title: string;
  detail: string;
  actor?: string;
}

export const TimelineList: React.FC<{ items: TimelineItem[] }> = ({ items }) => {
  if (items.length === 0) {
    return (
      <p className="text-xs text-slate-500 dark:text-slate-400">
        No recorded timeline events.
      </p>
    );
  }

  return (
    <ol className="relative border-l border-slate-200 dark:border-slate-700/80 ml-2 space-y-4">
      {items.map((item) => (
        <li key={item.id} className="pl-5 relative">
          <span
            className="absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full bg-sky-500 ring-4 ring-white dark:ring-[#0c1838]"
            aria-hidden="true"
          />
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
            <span>{formatIstDateTime(item.timestamp)}</span>
            {item.actor && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-sans text-slate-600 dark:text-slate-300">{item.actor}</span>
              </>
            )}
          </div>
          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 mt-0.5">
            {item.title}
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
            {item.detail}
          </p>
        </li>
      ))}
    </ol>
  );
};
