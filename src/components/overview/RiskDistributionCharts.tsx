import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { RiskEvent } from '@/src/services/models';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { EmptyState } from '@/src/components/ui/StateDisplay';

export interface RiskDistributionChartsProps {
  risks: RiskEvent[];
}

type ChartTab = 'overview' | 'stacked';

export const RiskDistributionCharts: React.FC<RiskDistributionChartsProps> = ({ risks }) => {
  const [chartView, setChartView] = useState<ChartTab>('overview');

  const severityPieData = useMemo(() => {
    return [
      {
        name: 'Critical',
        value: risks.filter((r) => r.severity === 'critical').length,
        color: '#EB5757',
      },
      {
        name: 'High',
        value: risks.filter((r) => r.severity === 'high').length,
        color: '#F2994A',
      },
      {
        name: 'Medium',
        value: risks.filter((r) => r.severity === 'medium').length,
        color: '#38BDF8',
      },
      {
        name: 'Low',
        value: risks.filter((r) => r.severity === 'low').length,
        color: '#27AE60',
      },
    ].filter((d) => d.value > 0);
  }, [risks]);

  const riskCategoryData = useMemo(() => {
    const categories = [
      { key: 'weather', label: 'Weather' },
      { key: 'technical', label: 'Technical' },
      { key: 'crew', label: 'Crew' },
      { key: 'airspace', label: 'Airspace' },
    ] as const;

    return categories.map(({ key, label }) => {
      const items = risks.filter((r) => r.category === key);
      return {
        category: label,
        count: items.length,
        open: items.filter((r) => r.status === 'open').length,
        acknowledged: items.filter((r) => r.status === 'acknowledged').length,
        resolved: items.filter((r) => r.status === 'resolved').length,
      };
    });
  }, [risks]);

  return (
    <PanelCard
      title="Risk Distribution (Simulated)"
      subtitle="Severity breakdown & category status"
      action={
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setChartView('overview')}
            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              chartView === 'overview'
                ? 'bg-white dark:bg-[#112046] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Severity
          </button>
          <button
            type="button"
            onClick={() => setChartView('stacked')}
            className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              chartView === 'stacked'
                ? 'bg-white dark:bg-[#112046] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            Stacked
          </button>
        </div>
      }
    >
      {risks.length === 0 ? (
        <EmptyState
          title="No Risk Data"
          description="No simulated risk events exist for the selected airport hub."
        />
      ) : chartView === 'overview' ? (
        <div className="space-y-3">
          <div className="h-40 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={severityPieData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={38}
                  outerRadius={64}
                  paddingAngle={3}
                >
                  {severityPieData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1838',
                    borderColor: 'rgba(148,163,184,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] font-mono-tabular">
            {severityPieData.map((entry) => (
              <span key={entry.name} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-sm"
                  style={{ backgroundColor: entry.color }}
                  aria-hidden="true"
                />
                <span className="text-slate-600 dark:text-slate-300">
                  {entry.name}: <strong className="text-slate-900 dark:text-white">{entry.value}</strong>
                </span>
              </span>
            ))}
          </div>

          <div className="h-28 w-full pt-1">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={riskCategoryData}
                margin={{ top: 4, right: 8, left: -20, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" vertical={false} />
                <XAxis dataKey="category" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1838',
                    borderColor: 'rgba(148,163,184,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="count" name="Total Risks" fill="#38BDF8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={riskCategoryData}
                margin={{ top: 10, right: 8, left: -18, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="category" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1838',
                    borderColor: 'rgba(148,163,184,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Bar dataKey="open" stackId="status" name="Open" fill="#EB5757" />
                <Bar dataKey="acknowledged" stackId="status" name="Acknowledged" fill="#F2994A" />
                <Bar
                  dataKey="resolved"
                  stackId="status"
                  name="Resolved"
                  fill="#27AE60"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex items-center justify-center gap-4 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#EB5757]" /> Open
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#F2994A]" /> Acknowledged
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#27AE60]" /> Resolved
            </span>
          </div>
        </div>
      )}
    </PanelCard>
  );
};
