import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  buildFlightActivitySeries,
  createUtcTimeRange,
  DEFAULT_DASHBOARD_DATE,
  DEFAULT_DASHBOARD_WINDOW,
  filterAlertsInUtcRange,
  filterFlightsInUtcRange,
  filterGatesInUtcRange,
  filterRisksInUtcRange,
  filterWeatherInUtcRange,
  getDashboardWindowStatus,
  getLatestTimestamp,
  isTimestampInUtcRange,
  overlapsUtcRange,
} from '../src/utils/dashboardDateFilters.ts';
import { selectOperationalDataset } from '../src/services/dataMode.ts';

describe('dashboard reference date and time filters', () => {
  it('defaults to the fixture window that contains all 34 demo flights', () => {
    assert.equal(DEFAULT_DASHBOARD_DATE, '2026-11-30');
    assert.equal(DEFAULT_DASHBOARD_WINDOW, '24h');

    const range = createUtcTimeRange(DEFAULT_DASHBOARD_DATE, DEFAULT_DASHBOARD_WINDOW);
    assert.ok(range);
    const flights = JSON.parse(
      readFileSync(new URL('../src/data/flights.json', import.meta.url), 'utf8')
    );
    assert.equal(filterFlightsInUtcRange(flights, range).length, 34);
  });

  describe('Live Data and Demo Scenario mode separation', () => {
    it('switches between simulated demo data and an empty live operational dataset', () => {
      const demoDataset = {
        flights: [{ id: 'DEMO-FLIGHT' }],
        gates: [{ id: 'DEMO-GATE' }],
        risks: [{ id: 'DEMO-RISK' }],
        weather: [{ id: 'DEMO-WEATHER' }],
        notifications: [{ id: 'DEMO-ALERT' }],
        analytics: { flightActivitySeries: [{ hour: '09:00' }] },
      };

      assert.deepEqual(selectOperationalDataset('demo', demoDataset), demoDataset);
      assert.deepEqual(selectOperationalDataset('live', demoDataset), {
        flights: [],
        gates: [],
        risks: [],
        weather: [],
        notifications: [],
        analytics: null,
      });
      assert.deepEqual(selectOperationalDataset('demo', demoDataset), demoDataset);
    });
  });

  it('changes the selected date range and filters timestamps at the range boundaries', () => {
    const nov30 = createUtcTimeRange('2026-11-30', '24h');
    const dec1 = createUtcTimeRange('2026-12-01', '24h');
    assert.ok(nov30);
    assert.ok(dec1);

    const fixtureTimestamp = '2026-11-30T10:00:00Z';
    assert.equal(isTimestampInUtcRange(fixtureTimestamp, nov30), true);
    assert.equal(isTimestampInUtcRange(fixtureTimestamp, dec1), false);
    assert.equal(isTimestampInUtcRange('2026-12-02T00:00:00Z', dec1), false);
    assert.equal(overlapsUtcRange('2026-11-29T23:00:00Z', '2026-12-01T01:00:00Z', nov30), true);
  });

  it('filters each dashboard record type by its own timestamp fields', () => {
    const range = createUtcTimeRange('2026-11-30', '24h');
    assert.ok(range);

    assert.equal(
      filterFlightsInUtcRange(
        [
          { scheduledDeparture: '2026-11-30T23:00:00Z', scheduledArrival: '2026-12-01T01:00:00Z' },
          { scheduledDeparture: '2026-12-01T01:00:00Z', scheduledArrival: '2026-12-01T03:00:00Z' },
        ],
        range
      ).length,
      1
    );
    assert.equal(
      filterRisksInUtcRange(
        [{ predictedOccurrence: '2026-11-30T10:00:00Z' }, { predictedOccurrence: '2026-12-01T10:00:00Z' }],
        range
      ).length,
      1
    );
    assert.equal(
      filterAlertsInUtcRange(
        [{ createdAt: '2026-11-30T10:00:00Z' }, { createdAt: '2026-12-01T10:00:00Z' }],
        range
      ).length,
      1
    );
    assert.equal(
      filterWeatherInUtcRange(
        [{ start: '2026-11-30T23:00:00Z', end: '2026-12-01T01:00:00Z' }],
        range
      ).length,
      1
    );
    assert.equal(
      filterGatesInUtcRange(
        [
          { schedule: [{ start: '2026-11-30T09:00:00Z', end: '2026-11-30T12:00:00Z' }], history: [] },
          { schedule: [], history: [{ timestamp: '2026-12-01T10:00:00Z' }] },
        ],
        range
      ).length,
      1
    );
  });

  it('builds the activity chart from matching flight timestamps', () => {
    const range = createUtcTimeRange('2026-11-30', '6h');
    assert.ok(range);

    const flight = {
      scheduledDeparture: '2026-11-30T03:00:00Z',
      scheduledArrival: '2026-11-30T05:30:00Z',
      status: 'delayed',
      delayMinutes: 30,
    };
    const series = buildFlightActivitySeries([flight], range, '6h');

    assert.equal(series.length, 6);
    assert.deepEqual(series[3], {
      hour: '08:30 IST',
      departures: 1,
      arrivals: 0,
      delayed: 1,
    });
    assert.deepEqual(series[5], {
      hour: '10:30 IST',
      departures: 0,
      arrivals: 1,
      delayed: 1,
    });
    assert.equal(createUtcTimeRange('2026-02-30', '24h'), null);
  });

  it('distinguishes missing data from data older than the selected window', () => {
    const range = createUtcTimeRange('2026-12-05', '24h');
    assert.ok(range);

    assert.equal(getDashboardWindowStatus(0, 0, null, range), 'missing');
    assert.equal(
      getDashboardWindowStatus(
        0,
        34,
        getLatestTimestamp(['2026-11-30T10:00:00Z', 'invalid']),
        range
      ),
      'stale'
    );
    assert.equal(getDashboardWindowStatus(1, 34, '2026-11-30T10:00:00Z', range), 'available');
    assert.equal(
      getDashboardWindowStatus(0, 1, '2026-12-06T10:00:00Z', range),
      'outside-window'
    );
  });
});
