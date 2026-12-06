import { describe, expect, it, vi } from 'vitest';
import {
  RISK_TO_PRIMARY_ALERT_CODE,
  fromPrismaGateCapacity,
  toPrismaGateCapacity,
} from '../src/utils/domainMappers.js';
import { loadFrontendSeedDatasets, seedDatabase } from '../prisma/seed.js';

describe('Stage 4 Seed Datasets & Mappers', () => {
  it('maps Heavy / A380 <-> Heavy_A380 cleanly', () => {
    expect(toPrismaGateCapacity('Heavy / A380')).toBe('Heavy_A380');
    expect(toPrismaGateCapacity('Widebody')).toBe('Widebody');
    expect(toPrismaGateCapacity('Narrowbody')).toBe('Narrowbody');
    expect(fromPrismaGateCapacity('Heavy_A380')).toBe('Heavy / A380');
  });

  it('loads all simulated frontend JSON datasets with referential consistency', () => {
    const datasets = loadFrontendSeedDatasets();
    expect(datasets.airports).toHaveLength(6);
    expect(datasets.flights).toHaveLength(34);
    expect(datasets.gates).toHaveLength(12);
    expect(datasets.weather).toHaveLength(5);
    expect(datasets.risks).toHaveLength(12);
    expect(datasets.notifications).toHaveLength(8);
    expect(datasets.correlation.nodes).toHaveLength(15);
    expect(datasets.correlation.edges).toHaveLength(13);

    const flightIds = new Set(datasets.flights.map((f) => f.id));
    for (const gate of datasets.gates) {
      for (const slot of gate.schedule) {
        expect(flightIds.has(slot.flightId)).toBe(true);
      }
    }

    const mappedAlertCodes = new Set(Object.values(RISK_TO_PRIMARY_ALERT_CODE));
    expect(mappedAlertCodes.size).toBe(7);
  });

  it('executes seedDatabase idempotently against a mocked PrismaClient', async () => {
    const upsertMock = vi.fn().mockResolvedValue({ id: 'mock-id', name: 'D. Vance (Duty Ops Lead)' });
    const mockClient = {
      user: { upsert: upsertMock },
      airport: { upsert: upsertMock },
      flight: { upsert: upsertMock },
      gate: { upsert: upsertMock },
      gateAssignment: { upsert: upsertMock },
      weatherObservation: { upsert: upsertMock },
      operationalEvent: { upsert: upsertMock },
      eventCorrelation: { upsert: upsertMock },
      riskAlert: { upsert: upsertMock },
      alertAcknowledgement: { upsert: upsertMock },
      disruptionImpact: { upsert: upsertMock },
      predictionRecord: { upsert: upsertMock },
    };

    const summary = await seedDatabase(mockClient as never);
    expect(summary).toEqual({
      users: 2,
      airports: 6,
      flights: 34,
      gates: 12,
      gateAssignments: 17,
      weatherObservations: 5,
      operationalEvents: 15,
      eventCorrelations: 13,
      riskAlerts: 13,
      acknowledgements: 13,
      disruptionImpacts: 1,
      predictionRecords: 3,
    });
  });
});
