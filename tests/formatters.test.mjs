import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatIstDateTime, formatIstTime } from '../src/utils/formatters.ts';
import { getWeatherTimestampLabel } from '../src/utils/weatherTimestamp.ts';
import {
  getOpenSkyStatusLabel,
  getTelemetryAgeLabel,
  preserveLastSuccessfulFetchTimestamp,
} from '../src/utils/telemetryStatus.ts';

describe('IST timestamp formatting', () => {
  it('converts UTC timestamps to Asia/Kolkata time and labels them IST', () => {
    assert.equal(formatIstTime('2026-11-30T10:00:00Z'), '15:30 IST');
    assert.equal(formatIstDateTime('2026-11-30T10:00:00Z'), 'Nov 30 · 15:30 IST');
  });

  describe('OpenSky response status display', () => {
    it('distinguishes live and cached responses', () => {
      assert.equal(getOpenSkyStatusLabel('live'), 'Live response');
      assert.equal(getOpenSkyStatusLabel('cached'), 'Cached response');
    });

    it('shows cache age from the last successful provider fetch time', () => {
      assert.equal(
        getTelemetryAgeLabel('2026-12-06T08:00:00.000Z', Date.parse('2026-12-06T08:02:00.000Z')),
        'Updated 2 minutes ago'
      );
    });

    it('preserves the previous successful fetch time when a refresh has no timestamp', () => {
      const lastSuccess = '2026-12-06T08:00:00.000Z';
      assert.equal(preserveLastSuccessfulFetchTimestamp(lastSuccess, null), lastSuccess);
      assert.equal(
        preserveLastSuccessfulFetchTimestamp(lastSuccess, 'invalid'),
        lastSuccess
      );
    });
  });

  it('converts across the UTC date boundary', () => {
    assert.equal(formatIstDateTime('2026-11-30T23:45:00Z'), 'Dec 01 · 05:15 IST');
  });

  it('returns a safe fallback for missing and invalid timestamps', () => {
    assert.equal(formatIstDateTime(null), 'Time unavailable');
    assert.equal(formatIstTime('not-a-timestamp'), 'Time unavailable');
    assert.equal(formatIstTime(Number.NaN), 'Time unavailable');
  });

  it('labels Open-Meteo hourly timestamps as forecast times', () => {
    const label = getWeatherTimestampLabel({
      type: 'forecast',
      provenance: 'open-meteo',
    });

    assert.equal(label, 'Forecast for');
    assert.equal(
      `${label}: ${formatIstDateTime('2026-12-06T00:00:00Z')}`,
      'Forecast for: Dec 06 · 05:30 IST'
    );
    assert.equal(
      getWeatherTimestampLabel({ type: 'METAR', provenance: 'stored-observation' }),
      'Observation time'
    );
    assert.equal(
      getWeatherTimestampLabel({ provenance: 'stored-observation' }),
      'Timestamp'
    );
  });
});
