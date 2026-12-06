import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken } from '../src/middleware/auth.js';

const mockFlightFindUnique = vi.fn();
const mockFlightCount = vi.fn();
const mockAirportFindUnique = vi.fn();
const mockWeatherFindFirst = vi.fn();
const mockRiskFindUnique = vi.fn();
const mockPredictionCreate = vi.fn();
const mockEmitToAirportRooms = vi.fn();

vi.mock('../src/config/prisma.js', () => ({
  prisma: {
    flight: { findUnique: mockFlightFindUnique, count: mockFlightCount },
    airport: { findUnique: mockAirportFindUnique },
    weatherObservation: { findFirst: mockWeatherFindFirst },
    riskAlert: { findUnique: mockRiskFindUnique },
    predictionRecord: { create: mockPredictionCreate },
    $queryRaw: vi.fn(),
    $disconnect: vi.fn(),
  },
  checkDatabaseConnection: vi.fn().mockResolvedValue({ connected: true, latencyMs: 1 }),
  disconnectPrisma: vi.fn(),
}));

vi.mock('../src/sockets/socket.server.js', () => ({
  emitToAirportRooms: mockEmitToAirportRooms,
}));

const { createApp } = await import('../src/app.js');
const { predictDelayService } = await import('../src/modules/ai/ai.service.js');

describe('Stage 8 FastAPI ML Proxy & Rule-Based Fallback', () => {
  const app = createApp();
  const token = signAccessToken({
    id: 'usr-admin',
    email: 'admin@aerosentinel.ops',
    name: 'D. Vance',
    role: 'administrator',
    desk: 'Global Dispatch Center',
  });

  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockFlightFindUnique.mockReset();
    mockRiskFindUnique.mockReset();
    mockPredictionCreate.mockReset();
    mockEmitToAirportRooms.mockReset();
    mockPredictionCreate.mockResolvedValue({ id: 'pred-001' });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('POST /api/ai/predict-delay forwards FastAPI ML response and persists PredictionRecord', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        flightId: 'FLT-1001',
        predictedDelayMinutes: 38,
        delayClass: 'delayed',
        probability: 0.84,
        featuresUsed: { airport: 'KJFK' },
        modelMetadata: {
          name: 'delay-rf-v1',
          version: '1.0.0-synthetic',
          syntheticTraining: true,
          trainingProvenance: 'synthetic',
          source: 'ml',
          disclaimer: 'Synthetic training baseline.',
        },
      }),
    }) as unknown as typeof fetch;

    mockFlightFindUnique.mockResolvedValueOnce({ id: 'FLT-1001' });

    const res = await request(app)
      .post('/api/ai/predict-delay')
      .set('Authorization', `Bearer ${token}`)
      .send({
        flightId: 'FLT-1001',
        airport: 'KJFK',
        weatherSeverity: 'severe',
        windSpeedKts: 28,
        visibilityKm: 3.2,
        scheduledDepartureHour: 10,
      });

    expect(res.status).toBe(200);
    expect(res.body.predictedDelayMinutes).toBe(38);
    expect(res.body.modelMetadata.source).toBe('ml');
    expect(res.body.modelMetadata.syntheticTraining).toBe(true);
    expect(res.body.modelMetadata.trainingProvenance).toBe('synthetic');
    expect(mockPredictionCreate).toHaveBeenCalledTimes(1);
    expect(mockPredictionCreate.mock.calls[0][0].data).toMatchObject({
      source: 'ml',
      syntheticTraining: true,
      trainingProvenance: 'synthetic',
    });
    expect(mockEmitToAirportRooms).toHaveBeenCalledWith(
      'KJFK',
      'flight:delay-predicted',
      expect.objectContaining({
        modelMetadata: res.body.modelMetadata,
      })
    );
  });

  it('POST /api/ai/predict-delay uses deterministic rule-fallback when FastAPI is unreachable', async () => {
    globalThis.fetch = vi.fn().mockRejectedValueOnce(new Error('ECONNREFUSED 127.0.0.1:8001')) as unknown as typeof fetch;
    mockFlightFindUnique.mockResolvedValueOnce({ id: 'FLT-1001' });

    const res = await request(app)
      .post('/api/ai/predict-delay')
      .set('Authorization', `Bearer ${token}`)
      .send({
        flightId: 'FLT-1001',
        airport: 'KJFK',
        weatherSeverity: 'severe',
        windSpeedKts: 34,
        visibilityKm: 2.5,
        scheduledDepartureHour: 11,
        gateOverlapMinutes: 20,
      });

    expect(res.status).toBe(200);
    expect(res.body.predictedDelayMinutes).toBeGreaterThanOrEqual(40);
    expect(res.body.modelMetadata.source).toBe('rule-fallback');
    expect(res.body.modelMetadata.syntheticTraining).toBe(false);
    expect(res.body.modelMetadata.trainingProvenance).toBe('not-applicable');
    expect(mockPredictionCreate).toHaveBeenCalledTimes(1);
    expect(mockPredictionCreate.mock.calls[0][0].data).toMatchObject({
      source: 'rule-fallback',
      syntheticTraining: false,
      trainingProvenance: 'not-applicable',
    });
    expect(mockEmitToAirportRooms).toHaveBeenCalledWith(
      'KJFK',
      'flight:delay-predicted',
      expect.objectContaining({
        modelMetadata: res.body.modelMetadata,
      })
    );
  });

  it.each([
    ['missing metadata', undefined],
    [
      'unknown source',
      {
        name: 'delay-rf-v1',
        version: '1.0.0-synthetic',
        syntheticTraining: true,
        trainingProvenance: 'synthetic',
        source: 'unknown',
        disclaimer: 'Synthetic training baseline.',
      },
    ],
    [
      'inconsistent training provenance',
      {
        name: 'delay-rf-v1',
        version: '1.0.0-synthetic',
        syntheticTraining: false,
        trainingProvenance: 'synthetic',
        source: 'ml',
        disclaimer: 'Synthetic training baseline.',
      },
    ],
    [
      'unknown provenance',
      {
        name: 'delay-rf-v1',
        version: '1.0.0-synthetic',
        syntheticTraining: false,
        trainingProvenance: 'historical-model',
        source: 'ml',
        disclaimer: 'Synthetic training baseline.',
      },
    ],
  ])('uses the rule fallback for %s from FastAPI', async (_label, modelMetadata) => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        predictedDelayMinutes: 38,
        delayClass: 'delayed',
        probability: 0.84,
        featuresUsed: { airport: 'KJFK' },
        ...(modelMetadata === undefined ? {} : { modelMetadata }),
      }),
    }) as unknown as typeof fetch;

    const res = await request(app)
      .post('/api/ai/predict-delay')
      .set('Authorization', `Bearer ${token}`)
      .send({
        airport: 'KJFK',
        weatherSeverity: 'severe',
        windSpeedKts: 28,
        visibilityKm: 3.2,
        scheduledDepartureHour: 10,
      });

    expect(res.status).toBe(200);
    expect(res.body.modelMetadata.source).toBe('rule-fallback');
    expect(res.body.modelMetadata.syntheticTraining).toBe(false);
    expect(res.body.modelMetadata.trainingProvenance).toBe('not-applicable');
    expect(mockPredictionCreate.mock.calls[0][0].data).toMatchObject({
      source: 'rule-fallback',
      syntheticTraining: false,
      trainingProvenance: 'not-applicable',
    });
  });

  it('POST /api/ai/predict-risk forwards and persists FastAPI provenance', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        predictedSeverity: 'high',
        probability: 0.77,
        compositeScore: 73,
        anomalyFlag: true,
        anomalyScore: -0.18,
        featuresUsed: { airport: 'KJFK' },
        modelMetadata: {
          name: 'risk-rf-v1',
          version: '1.0.0-synthetic',
          syntheticTraining: true,
          trainingProvenance: 'synthetic',
          source: 'ml',
          disclaimer: 'Synthetic training baseline.',
        },
      }),
    }) as unknown as typeof fetch;
    mockRiskFindUnique.mockResolvedValueOnce({ id: 'RSK-100' });

    const res = await request(app)
      .post('/api/ai/predict-risk')
      .set('Authorization', `Bearer ${token}`)
      .send({
        riskAlertId: 'RSK-100',
        airport: 'KJFK',
        category: 'weather',
        weatherScore: 73,
        gateOverlapMinutes: 20,
        holdingFlights: 2,
      });

    expect(res.status).toBe(200);
    expect(res.body.modelMetadata).toMatchObject({
      source: 'ml',
      syntheticTraining: true,
      trainingProvenance: 'synthetic',
    });
    expect(mockPredictionCreate.mock.calls[0][0].data).toMatchObject({
      source: 'ml',
      syntheticTraining: true,
      trainingProvenance: 'synthetic',
    });
    expect(mockEmitToAirportRooms).toHaveBeenCalledWith(
      'KJFK',
      'risk:updated',
      expect.objectContaining({
        modelMetadata: res.body.modelMetadata,
      })
    );
  });

  it('POST /api/ai/predict-risk validates inputs and falls back cleanly when ML service fails', async () => {
    const badRes = await request(app)
      .post('/api/ai/predict-risk')
      .set('Authorization', `Bearer ${token}`)
      .send({ airport: 'X', weatherScore: 999 });
    expect(badRes.status).toBe(400);

    globalThis.fetch = vi.fn().mockRejectedValueOnce(new Error('Timeout')) as unknown as typeof fetch;

    const okRes = await request(app)
      .post('/api/ai/predict-risk')
      .set('Authorization', `Bearer ${token}`)
      .send({
        airport: 'KJFK',
        category: 'weather',
        weatherScore: 88,
        gateOverlapMinutes: 28,
        holdingFlights: 3,
      });

    expect(okRes.status).toBe(200);
    expect(okRes.body.predictedSeverity).toBe('critical');
    expect(okRes.body.anomalyFlag).toBe(true);
    expect(okRes.body.modelMetadata.source).toBe('rule-fallback');
    expect(okRes.body.modelMetadata.syntheticTraining).toBe(false);
    expect(okRes.body.modelMetadata.trainingProvenance).toBe('not-applicable');
    expect(mockPredictionCreate).toHaveBeenCalledTimes(1);
    expect(mockPredictionCreate.mock.calls[0][0].data).toMatchObject({
      source: 'rule-fallback',
      syntheticTraining: false,
      trainingProvenance: 'not-applicable',
    });
    expect(mockEmitToAirportRooms).toHaveBeenCalledWith(
      'KJFK',
      'risk:updated',
      expect.objectContaining({
        modelMetadata: okRes.body.modelMetadata,
      })
    );
  });

  it('GET /api/ai/health reports reachable vs degraded ML service status', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        status: 'ok',
        models: [{ name: 'delay-rf-v1', ready: true }],
      }),
    }) as unknown as typeof fetch;

    const upRes = await request(app)
      .get('/api/ai/health')
      .set('Authorization', `Bearer ${token}`);
    expect(upRes.status).toBe(200);
    expect(upRes.body.mlService).toBe('reachable');
    expect(upRes.body.models).toHaveLength(1);

    globalThis.fetch = vi.fn().mockRejectedValueOnce(new Error('Offline')) as unknown as typeof fetch;
    const downRes = await request(app)
      .get('/api/ai/health')
      .set('Authorization', `Bearer ${token}`);
    expect(downRes.status).toBe(200);
    expect(downRes.body.mlService).toBe('degraded');
    expect(downRes.body.fallbackMode).toBe('rule-based');
  });

  it('adapts ml-service v2.0.0 delay metadata without trainingProvenance to historical provenance', async () => {
    const mockFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        flightId: 'AI-865',
        predictedDelayMinutes: 24,
        delayClass: 'minor_delay',
        probability: 0.72,
        featuresUsed: {
          airport: 'VIDP',
          mappedModelFeatures: { origin: 'DEL', destination: 'HYD', airline: 'Air India' },
        },
        modelMetadata: {
          name: 'delay-rf-v1',
          version: '2.0.0-indian-aviation',
          syntheticTraining: false,
          source: 'ml',
          dataSource: 'Indian Domestic Flight & Weather Dataset (Cleaned)',
          trainingRows: 10634,
          sklearnVersion: '1.9.1',
          validationMetrics: { mae: 21.3619, rmse: 34.5523, r2: 0.2326 },
          disclaimer:
            'Trained on cleaned Indian domestic flight and weather records for operational decision support only.',
        },
      }),
    }) as unknown as typeof fetch;
    globalThis.fetch = mockFetch;

    const res = await request(app)
      .post('/api/ai/predict-delay')
      .set('Authorization', `Bearer ${token}`)
      .send({
        flightId: 'AI-865',
        airport: 'VIDP',
        weatherSeverity: 'warning',
        windSpeedKts: 18,
        visibilityKm: 4.5,
        scheduledDepartureHour: 19,
        gateOverlapMinutes: 15,
        destination: 'HYD',
        airline: 'Air India',
      });

    expect(res.status).toBe(200);
    expect(res.body.predictedDelayMinutes).toBe(24);
    expect(res.body.modelMetadata).toMatchObject({
      name: 'delay-rf-v1',
      version: '2.0.0-indian-aviation',
      source: 'ml',
      syntheticTraining: false,
      trainingProvenance: 'historical',
      dataSource: 'Indian Domestic Flight & Weather Dataset (Cleaned)',
      trainingRows: 10634,
      sklearnVersion: '1.9.1',
    });
    expect(mockPredictionCreate).toHaveBeenCalledTimes(1);
    expect(mockPredictionCreate.mock.calls[0][0].data).toMatchObject({
      source: 'ml',
      syntheticTraining: false,
      trainingProvenance: 'historical',
      modelName: 'delay-rf-v1',
      modelVersion: '2.0.0-indian-aviation',
    });

    const forwardedBody = JSON.parse((mockFetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body as string);
    expect(forwardedBody.destination).toBe('HYD');
    expect(forwardedBody.airline).toBe('Air India');
  });

  it('adapts ml-service v2.0.0 risk metadata to historical provenance and emits risk:updated on anomaly', async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        predictedSeverity: 'high',
        probability: 0.68,
        compositeScore: 84,
        anomalyFlag: true,
        anomalyScore: -0.0412,
        featuresUsed: { airport: 'VABB', category: 'weather' },
        modelMetadata: {
          name: 'risk-rf-v1',
          version: '2.0.0-indian-aviation',
          syntheticTraining: false,
          trainingProvenance: 'historical',
          source: 'ml',
          dataSource: 'Indian Domestic Flight & Weather Dataset (Cleaned)',
          trainingRows: 10634,
          sklearnVersion: '1.9.1',
          validationMetrics: { risk_rf_v1: { accuracy: 0.6643 } },
          disclaimer:
            'Trained on cleaned Indian domestic flight and weather records for operational decision support only.',
        },
      }),
    }) as unknown as typeof fetch;

    const res = await request(app)
      .post('/api/ai/predict-risk')
      .set('Authorization', `Bearer ${token}`)
      .send({
        airport: 'VABB',
        category: 'weather',
        weatherScore: 88,
        gateOverlapMinutes: 25,
        holdingFlights: 4,
      });

    expect(res.status).toBe(200);
    expect(res.body.modelMetadata).toMatchObject({
      source: 'ml',
      syntheticTraining: false,
      trainingProvenance: 'historical',
      trainingRows: 10634,
    });
    expect(mockPredictionCreate.mock.calls[0][0].data).toMatchObject({
      source: 'ml',
      syntheticTraining: false,
      trainingProvenance: 'historical',
    });
    expect(mockEmitToAirportRooms).toHaveBeenCalledWith(
      'VABB',
      'risk:updated',
      expect.objectContaining({
        modelMetadata: res.body.modelMetadata,
      })
    );
  });

  it('falls back to rule-fallback on AbortError timeout, HTTP 503, or unexpected metadata fields', async () => {
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    globalThis.fetch = vi.fn().mockRejectedValueOnce(abortErr) as unknown as typeof fetch;

    const timeoutRes = await request(app)
      .post('/api/ai/predict-delay')
      .set('Authorization', `Bearer ${token}`)
      .send({ airport: 'VOBL', weatherSeverity: 'severe' });
    expect(timeoutRes.status).toBe(200);
    expect(timeoutRes.body.modelMetadata.source).toBe('rule-fallback');
    expect(timeoutRes.body.modelMetadata.trainingProvenance).toBe('not-applicable');

    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ detail: 'Service unavailable' }),
    }) as unknown as typeof fetch;

    const unavailableRes = await request(app)
      .post('/api/ai/predict-risk')
      .set('Authorization', `Bearer ${token}`)
      .send({ airport: 'VOBL', category: 'weather', weatherScore: 70 });
    expect(unavailableRes.status).toBe(200);
    expect(unavailableRes.body.modelMetadata.source).toBe('rule-fallback');

    globalThis.fetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        predictedDelayMinutes: 15,
        delayClass: 'minor_delay',
        probability: 0.7,
        featuresUsed: { airport: 'VOBL' },
        modelMetadata: {
          name: 'delay-rf-v1',
          version: '2.0.0',
          syntheticTraining: false,
          source: 'ml',
          unexpectedField: 'should-reject',
          disclaimer: 'Test',
        },
      }),
    }) as unknown as typeof fetch;

    const strictRejectRes = await request(app)
      .post('/api/ai/predict-delay')
      .set('Authorization', `Bearer ${token}`)
      .send({ airport: 'VOBL' });
    expect(strictRejectRes.status).toBe(200);
    expect(strictRejectRes.body.modelMetadata.source).toBe('rule-fallback');
  });

  it('fuses Postgres Flight, Open-Meteo SI weather, and OpenSky state when live enrichment is enabled', async () => {
    const pastDeparture = new Date(Date.now() - 25 * 60 * 1000);
    const futureArrival = new Date(pastDeparture.getTime() + 165 * 60 * 1000);

    mockFlightFindUnique.mockResolvedValue({
      id: 'FLT-1001',
      flightNumber: 'IGO642',
      airline: 'AeroSentinel Air',
      originCode: 'VOBL',
      destinationCode: 'VIDP',
      scheduledDeparture: pastDeparture,
      scheduledArrival: futureArrival,
      route: [
        [13.1986, 77.7066],
        [28.5562, 77.1],
      ],
    });
    mockFlightCount.mockResolvedValueOnce(14).mockResolvedValueOnce(6);
    mockAirportFindUnique
      .mockResolvedValueOnce({ code: 'VOBL', lat: 13.1986, lng: 77.7066 })
      .mockResolvedValueOnce({ code: 'VOBL', lat: 13.1986, lng: 77.7066 })
      .mockResolvedValueOnce({ code: 'VIDP', lat: 28.5562, lng: 77.1 });
    mockWeatherFindFirst.mockResolvedValueOnce(null);

    const externalFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('open-meteo')) {
        return {
          ok: true,
          json: async () => ({
            current: {
              weather_code: 80,
              relative_humidity_2m: 84,
              surface_pressure: 1009,
              cloud_cover: 75,
              visibility: 10000,
              wind_speed_10m: 22,
              precipitation: 1.4,
            },
          }),
        } as Response;
      }
      return {
        ok: true,
        json: async () => ({
          time: Math.floor(Date.now() / 1000),
          states: [
            ['800123', 'IGO642  ', 'India', null, null, 77.7066, 13.1986, 900, true, 0],
          ],
        }),
      } as Response;
    }) as unknown as typeof fetch;

    const mlFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        flightId: 'FLT-1001',
        predictedDelayMinutes: 18,
        delayClass: 'minor_delay',
        probability: 0.74,
        featuresUsed: { airport: 'VOBL' },
        modelMetadata: {
          name: 'delay-rf-v1',
          version: '2.1.0-indian-aviation-live19',
          syntheticTraining: false,
          trainingProvenance: 'historical',
          source: 'ml',
          dataSource: 'Indian Domestic Flight & Weather Dataset (Cleaned)',
          trainingRows: 10634,
          featureCount: 19,
          disclaimer: 'Trained on cleaned Indian domestic flight and weather records.',
        },
      }),
    }) as unknown as typeof fetch;

    const result = await predictDelayService(
      {
        flightId: 'FLT-1001',
        airport: 'VOBL',
        weatherSeverity: 'normal',
        windSpeedKts: 12,
        visibilityKm: 10,
        scheduledDepartureHour: 12,
        gateOverlapMinutes: 0,
      },
      {
        fetchImpl: mlFetch,
        externalFetchImpl: externalFetch,
        enableLiveEnrichment: true,
      }
    );

    expect(result.modelMetadata.source).toBe('ml');
    expect(result.modelMetadata.featureCount).toBe(19);
    const sentPayload = JSON.parse((mlFetch as ReturnType<typeof vi.fn>).mock.calls[0][1].body as string);
    expect(sentPayload.origin).toBe('VOBL');
    expect(sentPayload.destination).toBe('VIDP');
    expect(sentPayload.airline).toBe('IGO642');
    expect(sentPayload.visibility).toBe(10000);
    expect(sentPayload.visibilityUnit).toBe('m');
    expect(sentPayload.windSpeed).toBe(22);
    expect(sentPayload.windSpeedUnit).toBe('kmh');
    expect(sentPayload.weatherCode).toBe(80);
    expect(sentPayload.distanceKm).toBeGreaterThan(1600);
    expect(sentPayload.originDailyFlights).toBe(14);
    expect(sentPayload.routeFrequency).toBe(6);
    expect(sentPayload.liveDepartureDelayMinutes).toBeGreaterThanOrEqual(24);
  });
});
