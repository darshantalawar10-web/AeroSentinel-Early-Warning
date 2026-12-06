import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, Check, Info, ShieldAlert } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import type { AlertNotification } from '@/src/services/models';
import { formatIstDateTime } from '@/src/utils/formatters';
import {
  filterAlertsForFeed,
  getAlertFeedEmptyState,
  getAlertSeverityBucket,
} from '@/src/utils/alertFeed';
import { Button } from '@/src/components/ui/Button';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { EmptyState } from '@/src/components/ui/StateDisplay';

export interface ActiveAlertsListProps {
  alerts?: AlertNotification[];
  onAcknowledge?: (alertId: string) => Promise<void>;
  onSelectRiskById?: (riskId: string) => void;
}

const SEVERITY_MARKERS: Record<
  'critical' | 'warning' | 'info',
  { label: string; badgeClass: string; dotColor: string; Icon: React.ElementType }
> = {
  critical: {
    label: 'Critical',
    badgeClass: 'text-[#EB5757] bg-[#EB5757]/12 border-[#EB5757]/35',
    dotColor: 'bg-[#EB5757]',
    Icon: ShieldAlert,
  },
  warning: {
    label: 'Warning',
    badgeClass: 'text-[#F2994A] bg-[#F2994A]/12 border-[#F2994A]/35',
    dotColor: 'bg-[#F2994A]',
    Icon: AlertTriangle,
  },
  info: {
    label: 'Info',
    badgeClass: 'text-sky-600 dark:text-sky-400 bg-sky-500/12 border-sky-500/30',
    dotColor: 'bg-sky-500',
    Icon: Info,
  },
};

export const ActiveAlertsList: React.FC<ActiveAlertsListProps> = ({
  alerts: alertsProp,
  onAcknowledge: onAcknowledgeProp,
  onSelectRiskById,
}) => {
  const store = useAeroStore();
  const alerts = alertsProp ?? store.notifications;
  const acknowledge = onAcknowledgeProp ?? ((id: string) => store.acknowledgeAlert(id));
  const emptyState = getAlertFeedEmptyState(store.apiMode, store.authRequired);
  const requiresSignIn = emptyState.signInRequired;

  const [showAll, setShowAll] = useState(true);
  const [severityFilter, setSeverityFilter] = useState<
    'all' | 'critical' | 'warning' | 'info'
  >('all');
  const [ackLoadingId, setAckLoadingId] = useState<string | null>(null);
  const [ackError, setAckError] = useState<string | null>(null);

  const hubAlerts = useMemo(
    () => filterAlertsForFeed(alerts, store.selectedAirport, 'all', 'all'),
    [alerts, store.selectedAirport]
  );
  const unackCount = useMemo(
    () => hubAlerts.filter((alert) => !alert.acknowledgedAt).length,
    [hubAlerts]
  );

  const visibleAlerts = useMemo(() => {
    return filterAlertsForFeed(
      hubAlerts,
      'ALL',
      showAll ? 'all' : 'unacknowledged',
      severityFilter
    );
  }, [hubAlerts, showAll, severityFilter]);

  const handleAck = async (id: string) => {
    setAckLoadingId(id);
    setAckError(null);
    try {
      await acknowledge(id);
    } catch (err) {
      setAckError(err instanceof Error ? err.message : 'Unable to acknowledge alert.');
    } finally {
      setAckLoadingId(null);
    }
  };

  return (
    <PanelCard
      title="Active Alerts Feed"
      subtitle="Operational advisories synced with store · SIMULATED / DEMO DATA"
      action={
        <Link
          to="/risks"
          className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap"
        >
          All Risks
        </Link>
      }
      noPadding
    >
      {!requiresSignIn && (
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                showAll
                  ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30'
                  : 'text-slate-600 dark:text-slate-400 border border-transparent hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              All ({hubAlerts.length})
            </button>
            <button
              type="button"
              onClick={() => setShowAll(false)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                !showAll
                  ? 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border border-sky-500/30'
                  : 'text-slate-600 dark:text-slate-400 border border-transparent hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Unacknowledged ({unackCount})
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(['all', 'critical', 'warning', 'info'] as const).map((level) => (
              <button
                key={level}
                type="button"
                onClick={() => setSeverityFilter(level)}
                className={`px-2 py-0.5 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer whitespace-nowrap ${
                  severityFilter === level
                    ? 'bg-slate-200 dark:bg-[#112046] text-slate-900 dark:text-white'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {level}
              </button>
            ))}
          </div>
        </div>
      )}

      {ackError && (
        <div
          role="alert"
          className="px-5 py-2 text-xs text-[#EB5757] bg-[#EB5757]/10 border-b border-[#EB5757]/25"
        >
          {ackError}
        </div>
      )}

      {requiresSignIn ? (
        <div className="p-4">
          <EmptyState title={emptyState.title} description={emptyState.description} />
        </div>
      ) : visibleAlerts.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title={emptyState.title}
            description={emptyState.description}
            actionLabel="Reset Alert Filters"
            onAction={() => {
              setShowAll(true);
              setSeverityFilter('all');
            }}
          />
        </div>
      ) : (
        <div
          className="divide-y divide-slate-200 dark:divide-slate-800/80 max-h-96 overflow-y-auto"
          aria-label="Operational alerts feed"
        >
          {visibleAlerts.map((alert) => {
            const bucket = getAlertSeverityBucket(alert.severity);
            const marker = SEVERITY_MARKERS[bucket];
            const MarkerIcon = marker.Icon;

            return (
              <div key={alert.id} className="px-5 py-3.5 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <span
                      className={`mt-1.5 w-2 h-2 rounded-sm shrink-0 ${marker.dotColor}`}
                      aria-hidden="true"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (alert.linkedRiskId && onSelectRiskById) {
                          onSelectRiskById(alert.linkedRiskId);
                        }
                      }}
                      className={`text-left text-xs font-semibold text-slate-900 dark:text-white ${
                        alert.linkedRiskId && onSelectRiskById
                          ? 'hover:text-sky-500 cursor-pointer'
                          : 'cursor-default'
                      }`}
                    >
                      {alert.title}
                    </button>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded border whitespace-nowrap shrink-0 ${marker.badgeClass}`}
                  >
                    <MarkerIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span>{marker.label}</span>
                  </span>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed pl-4">
                  {alert.message}
                </p>

                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 pl-4">
                  <span className="font-mono-tabular">
                    {alert.airport} · {formatIstDateTime(alert.createdAt)}
                  </span>
                  {alert.acknowledgedAt ? (
                    <span className="inline-flex items-center gap-1 text-[#27AE60] font-medium">
                      <Check className="w-3 h-3" aria-hidden="true" />
                      Ack · {alert.acknowledgedBy?.split(' ')[0]}
                    </span>
                  ) : (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={ackLoadingId === alert.id}
                      onClick={() => handleAck(alert.id)}
                    >
                      {ackLoadingId === alert.id ? 'Saving...' : 'Acknowledge'}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PanelCard>
  );
};
