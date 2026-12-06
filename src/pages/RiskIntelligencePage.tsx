import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Filter, RotateCcw, Search } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import type { RiskCategory, RiskEvent, RiskSeverity } from '@/src/services/models';
import { formatIstDateTime } from '@/src/utils/formatters';
import { RiskDetailContent } from '@/src/components/domain/RiskDetailContent';
import { Button } from '@/src/components/ui/Button';
import { ColumnDef, DataTable } from '@/src/components/ui/DataTable';
import { ModalDrawer } from '@/src/components/ui/ModalDrawer';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { DashboardSkeleton } from '@/src/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/src/components/ui/StateDisplay';
import { RiskChip, SimulatedBadge } from '@/src/components/ui/StatusIndicators';

const CATEGORIES: RiskCategory[] = ['weather', 'technical', 'crew', 'airspace'];
const SEVERITIES: RiskSeverity[] = ['critical', 'high', 'medium', 'low'];
const PAGE_SIZE = 7;

export const RiskIntelligencePage: React.FC = () => {
  const { risks, loading, error, refreshAll, selectedAirport, dataMode } = useAeroStore();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<RiskCategory[]>([]);
  const [selectedSeverities, setSelectedSeverities] = useState<RiskSeverity[]>([]);
  const [minProb, setMinProb] = useState<number>(0);
  const [sortKey, setSortKey] = useState<string>('score');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [drawerRiskId, setDrawerRiskId] = useState<string | null>(null);

  const toggleCategory = (cat: RiskCategory) => {
    setPage(1);
    setSelectedCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const toggleSeverity = (sev: RiskSeverity) => {
    setPage(1);
    setSelectedSeverities((prev) =>
      prev.includes(sev) ? prev.filter((s) => s !== sev) : [...prev, sev]
    );
  };

  const resetFilters = () => {
    setSearch('');
    setSelectedCategories([]);
    setSelectedSeverities([]);
    setMinProb(0);
    setPage(1);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return risks
      .filter((r) => {
        if (q) {
          const hay = `${r.id} ${r.title} ${r.airport} ${r.category} ${r.relatedFlightIds.join(' ')}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        if (selectedCategories.length > 0 && !selectedCategories.includes(r.category)) {
          return false;
        }
        if (selectedSeverities.length > 0 && !selectedSeverities.includes(r.severity)) {
          return false;
        }
        if (r.probability < minProb) return false;
        return true;
      })
      .sort((a, b) => {
        const dir = sortDir === 'asc' ? 1 : -1;
        switch (sortKey) {
          case 'id':
            return a.id.localeCompare(b.id) * dir;
          case 'probability':
            return (a.probability - b.probability) * dir;
          case 'predictedOccurrence':
            return a.predictedOccurrence.localeCompare(b.predictedOccurrence) * dir;
          case 'severity': {
            const rank: Record<RiskSeverity, number> = { low: 1, medium: 2, high: 3, critical: 4 };
            return (rank[a.severity] - rank[b.severity]) * dir;
          }
          case 'score':
          default:
            return (a.score - b.score) * dir;
        }
      });
  }, [risks, search, selectedCategories, selectedSeverities, minProb, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const activeDrawerRisk = risks.find((r) => r.id === drawerRiskId) ?? null;

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const columns: ColumnDef<RiskEvent>[] = [
    {
      key: 'id',
      header: 'ID',
      sortValue: (r) => r.id,
      render: (r) => (
        <span className="font-mono-tabular font-semibold text-sky-600 dark:text-sky-400">
          {r.id}
        </span>
      ),
    },
    {
      key: 'title',
      header: 'Operational Risk',
      render: (r) => (
        <div className="max-w-xs">
          <p className="font-medium text-slate-900 dark:text-white truncate">{r.title}</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
            {r.category} · Status: {r.status}
          </p>
        </div>
      ),
    },
    {
      key: 'airport',
      header: 'Airport',
      render: (r) => <span className="font-mono-tabular font-medium">{r.airport}</span>,
    },
    {
      key: 'flights',
      header: 'Related Flights',
      render: (r) => (
        <span className="font-mono-tabular text-slate-600 dark:text-slate-300">
          {r.relatedFlightIds.length} flights
        </span>
      ),
    },
    {
      key: 'probability',
      header: 'Prob (%)',
      align: 'right',
      sortValue: (r) => r.probability,
      render: (r) => <span className="font-mono-tabular">{r.probability}%</span>,
    },
    {
      key: 'impact',
      header: 'Impact',
      render: (r) => <span className="capitalize text-slate-700 dark:text-slate-200">{r.impact}</span>,
    },
    {
      key: 'score',
      header: 'Score',
      align: 'right',
      sortValue: (r) => r.score,
      render: (r) => (
        <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
          {r.score}
        </span>
      ),
    },
    {
      key: 'predictedOccurrence',
      header: 'Predicted Window',
      sortValue: (r) => r.predictedOccurrence,
      render: (r) => (
        <span className="font-mono-tabular text-slate-600 dark:text-slate-300 whitespace-nowrap">
          {formatIstDateTime(r.predictedOccurrence)}
        </span>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      sortValue: (r) => r.severity,
      render: (r) => <RiskChip severity={r.severity} />,
    },
  ];

  if (loading && risks.length === 0) return <DashboardSkeleton />;
  if (error) return <ErrorState message={error} onRetry={refreshAll} />;
  if (dataMode === 'live') {
    return (
      <EmptyState
        title="No Live Risk Assessments"
        description="Risk scores and alerts are simulated scenario data. OpenSky telemetry does not establish operational risk."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Showing {filtered.length} operational risks for{' '}
            <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
              {selectedAirport}
            </span>
          </p>
        </div>
        <SimulatedBadge />
      </div>

      {/* Filters Panel */}
      <PanelCard>
        <div className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <label htmlFor="risk-search" className="sr-only">
                Search risks by ID, title, airport, or flight
              </label>
              <input
                id="risk-search"
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search risk ID, title, hub, or flight..."
                className="w-full h-9 pl-9 pr-3 text-xs rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-white placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-sky-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="prob-slider" className="text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  Min Prob: <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">{minProb}%</span>
                </label>
                <input
                  id="prob-slider"
                  type="range"
                  min={0}
                  max={90}
                  step={5}
                  value={minProb}
                  onChange={(e) => {
                    setMinProb(Number(e.target.value));
                    setPage(1);
                  }}
                  className="w-28 accent-sky-500 cursor-pointer"
                />
              </div>
              <Button size="sm" variant="ghost" onClick={resetFilters}>
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1 border-t border-slate-200/80 dark:border-slate-800/80">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                <Filter className="w-3 h-3" /> Category:
              </span>
              {CATEGORIES.map((cat) => {
                const active = selectedCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleCategory(cat)}
                    className={`px-2.5 py-1 rounded text-xs font-medium capitalize transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300 border border-sky-500/40'
                        : 'bg-slate-100 dark:bg-[#071028] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
                Severity:
              </span>
              {SEVERITIES.map((sev) => {
                const active = selectedSeverities.includes(sev);
                return (
                  <button
                    key={sev}
                    type="button"
                    onClick={() => toggleSeverity(sev)}
                    className={`px-2.5 py-1 rounded text-xs font-medium capitalize transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300 border border-sky-500/40'
                        : 'bg-slate-100 dark:bg-[#071028] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:border-slate-400'
                    }`}
                  >
                    {sev}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </PanelCard>

      {/* Risk Table */}
      <PanelCard noPadding>
        <DataTable
          data={paginated}
          columns={columns}
          rowKey={(r) => r.id}
          sortKey={sortKey}
          sortDir={sortDir}
          onSort={handleSort}
          onRowClick={(r) => setDrawerRiskId(r.id)}
        />

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-200 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono-tabular">
            Page {page} of {totalPages} · {filtered.length} records
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      </PanelCard>

      {/* Detail Slide-over Drawer */}
      <ModalDrawer
        open={Boolean(activeDrawerRisk)}
        onClose={() => setDrawerRiskId(null)}
        title={activeDrawerRisk ? `Risk Assessment · ${activeDrawerRisk.id}` : 'Risk Details'}
        subtitle="Simulated signal correlation and audit trail"
      >
        {activeDrawerRisk && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => navigate(`/risks/${activeDrawerRisk.id}`)}
              >
                Open Full Detail Page
              </Button>
            </div>
            <RiskDetailContent
              risk={activeDrawerRisk}
              onNavigate={() => setDrawerRiskId(null)}
            />
          </div>
        )}
      </ModalDrawer>
    </div>
  );
};
