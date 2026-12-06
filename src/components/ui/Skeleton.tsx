import React from 'react';

export const SkeletonLine: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div
    className={`skeleton-shimmer rounded bg-slate-200 dark:bg-slate-800/80 ${className}`}
    aria-hidden="true"
  />
);

export const DashboardSkeleton: React.FC = () => (
  <div className="space-y-6" aria-label="Loading operational data">
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className="rounded-xl bg-white dark:bg-[#0c1838] border border-slate-200 dark:border-slate-800 p-5 space-y-3"
        >
          <SkeletonLine className="h-3.5 w-28" />
          <SkeletonLine className="h-8 w-20" />
          <SkeletonLine className="h-3 w-36" />
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      <div className="lg:col-span-2 rounded-xl bg-white dark:bg-[#0c1838] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <SkeletonLine className="h-4 w-48" />
        <SkeletonLine className="h-64 w-full" />
      </div>
      <div className="rounded-xl bg-white dark:bg-[#0c1838] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
        <SkeletonLine className="h-4 w-36" />
        <SkeletonLine className="h-14 w-full" />
        <SkeletonLine className="h-14 w-full" />
        <SkeletonLine className="h-14 w-full" />
      </div>
    </div>
  </div>
);
