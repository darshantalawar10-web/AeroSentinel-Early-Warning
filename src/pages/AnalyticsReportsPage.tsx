import React, { useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Printer } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import { exportRowsToCsv } from '@/src/utils/formatters';
import { Button } from '@/src/components/ui/Button';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { DashboardSkeleton } from '@/src/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/src/components/ui/StateDisplay';
import { RiskChip, SimulatedBadge } from '@/src/components/ui/StatusIndicators';

export const AnalyticsReportsPage: React.FC = () => {
  const { analytics, risks, selectedAirport, loading, error, refreshAll, dataMode } = useAeroStore();
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');

  const filteredRisks = risks.filter((r) =>
    categoryFilter === 'ALL' ? true : r.category === categoryFilter
  );

  const handleExportCsv = () => {
    exportRowsToCsv(
      `aerosentinel-risk-report-${selectedAirport.toLowerCase()}.csv`,
      ['ID', 'Title', 'Category', 'Airport', 'Severity', 'Probability (%)', 'Composite Score', 'Status'],
      filteredRisks.map((r) => [
        r.id,
        r.title,
        r.category,
        r.airport,
        r.severity,
        r.probability,
        r.score,
        r.status,
      ])
    );
  };

  const handlePrintPdf = () => {
    window.print();
  };

  if (dataMode === 'live') {
    return (
      <EmptyState
        title="No Live Analytics"
        description="Historical trends and prediction benchmark charts are simulated Demo Scenario data and are omitted in Live Data mode."
      />
    );
  }
  if (loading && !analytics) return <DashboardSkeleton />;
  if (error || !analytics) return <ErrorState message={error || 'Analytics unavailable'} onRetry={refreshAll} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="flex items-center gap-3">
          <label htmlFor="analytics-cat" className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Report Scope:
          </label>
          <select
            id="analytics-cat"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-2.5 text-xs rounded-lg bg-white dark:bg-[#0c1838] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="ALL">All Categories ({risks.length})</option>
            <option value="weather">Weather</option>
            <option value="technical">Technical</option>
            <option value="crew">Crew</option>
            <option value="airspace">Airspace</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SimulatedBadge compact />
          <Button size="sm" variant="secondary" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </Button>
          <Button size="sm" variant="primary" onClick={handlePrintPdf}>
            <Printer className="w-3.5 h-3.5" />
            Export PDF / Print
          </Button>
        </div>
      </div>

      {/* Historical Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PanelCard
          title="Risk Trend Lines by Category (7-Day Simulated)"
          subtitle="Daily incident counts across operational domains"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics.riskTrendSeries} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="date" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1838',
                    borderColor: 'rgba(148,163,184,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line type="monotone" dataKey="weather" name="Weather" stroke="#38BDF8" strokeWidth={2} />
                <Line type="monotone" dataKey="technical" name="Technical" stroke="#F2994A" strokeWidth={2} />
                <Line type="monotone" dataKey="crew" name="Crew" stroke="#27AE60" strokeWidth={2} />
                <Line type="monotone" dataKey="airspace" name="Airspace" stroke="#EB5757" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </PanelCard>

        <PanelCard
          title="Delay Trend & On-Time Performance (Simulated)"
          subtitle="Average departure delay minutes vs OTP %"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics.delayTrendSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="date" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis yAxisId="left" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis yAxisId="right" orientation="right" domain={[60, 100]} tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1838',
                    borderColor: 'rgba(148,163,184,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Line yAxisId="left" type="monotone" dataKey="avgDelayMin" name="Avg Delay (m)" stroke="#F2994A" strokeWidth={2} />
                <Line yAxisId="right" type="monotone" dataKey="onTimePct" name="On-Time (%)" stroke="#27AE60" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </PanelCard>

        <PanelCard
          title="Gate Conflict Frequency Histogram"
          subtitle="Flagged vs resolved stand overlaps per concourse"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.gateConflictHistogram} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="terminal" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1838',
                    borderColor: 'rgba(148,163,184,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="conflicts" name="Flagged Overlaps" fill="#EB5757" radius={[4, 4, 0, 0]} />
                <Bar dataKey="resolved" name="Resolved" fill="#27AE60" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </PanelCard>

        <PanelCard
          title="Simulated Prediction Outcome Accuracy"
          subtitle="SIMULATED / DEMO DATA — Benchmark comparison only"
        >
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.outcomeAccuracySeries} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="week" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1838',
                    borderColor: 'rgba(148,163,184,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area type="monotone" dataKey="predictedDisruptions" name="Predicted (Sim)" stroke="#38BDF8" fill="#38BDF8" fillOpacity={0.2} />
                <Area type="monotone" dataKey="simulatedObserved" name="Observed (Sim)" stroke="#27AE60" fill="#27AE60" fillOpacity={0.25} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </PanelCard>
      </div>

      {/* Exportable Report Summary Table */}
      <PanelCard
        title={`Operational Risk Summary Report (${filteredRisks.length} items)`}
        subtitle="Filtered view included in CSV and PDF exports"
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Title</th>
                <th className="py-3 px-4">Hub</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4 text-right">Prob (%)</th>
                <th className="py-3 px-4 text-right">Score</th>
                <th className="py-3 px-4">Severity</th>
                <th className="py-3 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredRisks.map((r) => (
                <tr key={r.id}>
                  <td className="py-2.5 px-4 font-mono-tabular font-semibold">{r.id}</td>
                  <td className="py-2.5 px-4">{r.title}</td>
                  <td className="py-2.5 px-4 font-mono-tabular">{r.airport}</td>
                  <td className="py-2.5 px-4 capitalize">{r.category}</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular">{r.probability}%</td>
                  <td className="py-2.5 px-4 text-right font-mono-tabular font-bold">{r.score}</td>
                  <td className="py-2.5 px-4">
                    <RiskChip severity={r.severity} />
                  </td>
                  <td className="py-2.5 px-4 capitalize">{r.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </PanelCard>
    </div>
  );
};
