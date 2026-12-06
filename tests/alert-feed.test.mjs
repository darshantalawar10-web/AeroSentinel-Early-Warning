import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  createUtcTimeRange,
  filterAlertsInUtcRange,
  filterFlightsInUtcRange,
} from '../src/utils/dashboardDateFilters.ts';
import {
  filterAlertsForFeed,
  getAlertFeedEmptyState,
} from '../src/utils/alertFeed.ts';

const alerts = JSON.parse(
  readFileSync(new URL('../src/data/notifications.json', import.meta.url), 'utf8')
);

describe('active alerts feed', () => {
  it('shows alerts after the dashboard reference date without changing dashboard date filtering', () => {
    const range = createUtcTimeRange('2026-11-30', '24h');
    assert.ok(range);

    const laterAlert = { ...alerts[0], createdAt: '2026-12-03T10:00:00Z' };
    assert.equal(filterAlertsInUtcRange([laterAlert], range).length, 0);
    assert.deepEqual(
      filterAlertsForFeed([laterAlert], 'ALL', 'all', 'all').map((alert) => alert.id),
      [laterAlert.id]
    );

    const flights = JSON.parse(
      readFileSync(new URL('../src/data/flights.json', import.meta.url), 'utf8')
    );
    assert.equal(filterFlightsInUtcRange(flights, range).length, 34);
  });

  it('respects hub, acknowledgement, and severity filters', () => {
    assert.deepEqual(
      filterAlertsForFeed(alerts, 'VOBL', 'unacknowledged', 'critical').map(
        (alert) => alert.id
      ),
      ['NOTIF-01', 'NOTIF-02']
    );
    assert.deepEqual(
      filterAlertsForFeed(alerts, 'VOMM', 'all', 'all').map((alert) => alert.id),
      ['NOTIF-03']
    );
    assert.deepEqual(
      filterAlertsForFeed(alerts, 'VOMM', 'unacknowledged', 'all'),
      []
    );
  });

  it('keeps the existing mock alerts and acknowledged records intact', () => {
    assert.deepEqual(
      alerts.map((alert) => alert.id),
      [
        'NOTIF-01',
        'NOTIF-02',
        'NOTIF-03',
        'NOTIF-04',
        'NOTIF-05',
        'NOTIF-06',
        'NOTIF-07',
        'NOTIF-08',
      ]
    );
    assert.equal(filterAlertsForFeed(alerts, 'ALL', 'all', 'all').length, 8);
    assert.equal(filterAlertsForFeed(alerts, 'ALL', 'unacknowledged', 'all').length, 5);
    assert.equal(
      filterAlertsForFeed(alerts, 'ALL', 'all', 'all').filter((alert) => alert.acknowledgedAt)
        .length,
      3
    );
  });

  it('returns a sign-in-specific empty state for unauthenticated API mode', () => {
    assert.deepEqual(getAlertFeedEmptyState('api', true), {
      signInRequired: true,
      title: 'Sign-in required',
      description: 'Sign in to load alerts from the operations API.',
    });
    assert.deepEqual(getAlertFeedEmptyState('mock', true), {
      signInRequired: false,
      title: 'No Matching Alerts',
      description: 'No alerts match the selected hub and alert filters.',
    });
  });
});
