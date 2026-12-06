import type { AlertNotification, AirportCode, RiskSeverity } from '@/src/services/models';

export type AlertFeedStatusFilter = 'all' | 'unacknowledged';
export type AlertFeedSeverityFilter = 'all' | 'critical' | 'warning' | 'info';
export type AlertSeverityBucket = Exclude<AlertFeedSeverityFilter, 'all'>;

export function getAlertSeverityBucket(severity: RiskSeverity): AlertSeverityBucket {
  if (severity === 'critical') return 'critical';
  if (severity === 'high' || severity === 'medium') return 'warning';
  return 'info';
}

export function filterAlertsForFeed(
  alerts: AlertNotification[],
  airport: AirportCode,
  statusFilter: AlertFeedStatusFilter,
  severityFilter: AlertFeedSeverityFilter
): AlertNotification[] {
  return alerts.filter((alert) => {
    if (airport !== 'ALL' && alert.airport !== airport) return false;
    if (statusFilter === 'unacknowledged' && alert.acknowledgedAt) return false;
    if (
      severityFilter !== 'all' &&
      getAlertSeverityBucket(alert.severity) !== severityFilter
    ) {
      return false;
    }
    return true;
  });
}

export function getAlertFeedEmptyState(apiMode: 'mock' | 'api', authRequired: boolean): {
  signInRequired: boolean;
  title: string;
  description: string;
} {
  if (apiMode === 'api' && authRequired) {
    return {
      signInRequired: true,
      title: 'Sign-in required',
      description: 'Sign in to load alerts from the operations API.',
    };
  }

  return {
    signInRequired: false,
    title: 'No Matching Alerts',
    description: 'No alerts match the selected hub and alert filters.',
  };
}
