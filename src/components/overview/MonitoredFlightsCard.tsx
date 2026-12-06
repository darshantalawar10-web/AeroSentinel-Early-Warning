import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plane } from 'lucide-react';
import type { Flight } from '@/src/services/models';
import { formatIstTime, formatMinutesDelta } from '@/src/utils/formatters';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { EmptyState } from '@/src/components/ui/StateDisplay';
import { FlightStatusBadge } from '@/src/components/ui/StatusIndicators';

export interface MonitoredFlightsCardProps {
  flights: Flight[];
  onSelectFlight: (flight: Flight) => void;
  maxItems?: number;
}

type QuickFilter = 'all' | 'delayed' | 'enroute' | 'scheduled';

export const MonitoredFlightsCard: React.FC<MonitoredFlightsCardProps> = ({
  flights,
  onSelectFlight,
  maxItems = 8,
}) => {
  const [filter, setFilter] = useState<QuickFilter>('all');

  const filtered = useMemo(() => {
    const list = flights.filter((f) => {
      if (filter === 'delayed') return f.status === 'delayed' || f.status === 'diverted';
      if (filter === 'enroute') return f.status === 'enroute';
      if (filter === 'scheduled') return f.status === 'scheduled';
      return true;
    });
    return list.slice(0, maxItems);
  }, [flights, filter, maxItems]);

  return (
    <PanelCard
      title="Monitored Priority Flights"
      subtitle="Click a flight for telemetry & linked risks"
      action={
        <Link
          to="/flights"
          className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
        >
          Network Map
        </Link>
      }
      noPadding
    >
      <div
        className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800/80 flex items-center gap-1.5 overflow-x-auto"
        role="tablist"
        aria-label="Filter monitored flights"
      >
        {(
          [
            { key: 'all', label: `All (${flights.length})` },
            {
              key: 'delayed',
              label: `Delayed (${flights.filter((f) => f.status === 'delayed' || f.status === 'diverted').length})`,
            },
            {
              key: 'enroute',
              label: `Enroute (${flights.filter((f) => f.status === 'enroute').length})`,
            },
            {
              key: 'scheduled',
              label: `Scheduled (${flights.filter((f) => f.status === 'scheduled').length})`,
            },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={filter === tab.key}
            onClick={() => setFilter(tab.key)}
            className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              filter === tab.key
                ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border border-transparent'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title="No Flights in View"
            description="Adjust the status filter or hub selection to view monitored flights."
            actionLabel="Show All Flights"
            onAction={() => setFilter('all')}
          />
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800/80 max-h-96 overflow-y-auto">
          {filtered.map((flight) => (
            <button
              key={flight.id}
              type="button"
              onClick={() => onSelectFlight(flight)}
              className="w-full text-left px-5 py-3 hover:bg-slate-50 dark:hover:bg-[#112046]/70 transition-colors flex items-center justify-between gap-3 cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Plane className="w-3.5 h-3.5 text-sky-500 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-bold font-mono-tabular text-slate-900 dark:text-white">
                    {flight.flightNumber}
                  </span>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                    {flight.origin} → {flight.destination}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono-tabular">
                  Gate {flight.gateAssigned} · ETA {formatIstTime(flight.estimatedArrival)} ·{' '}
                  <span
                    className={
                      flight.delayMinutes >= 30
                        ? 'text-[#EB5757]'
                        : flight.delayMinutes > 0
                          ? 'text-[#F2994A]'
                          : 'text-[#27AE60]'
                    }
                  >
                    {formatMinutesDelta(flight.delayMinutes)}
                  </span>
                </p>
              </div>
              <FlightStatusBadge status={flight.status} />
            </button>
          ))}
        </div>
      )}
    </PanelCard>
  );
};
