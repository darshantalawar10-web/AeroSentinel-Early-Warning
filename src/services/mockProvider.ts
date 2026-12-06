import airportsData from '@/src/data/airports.json';
import analyticsData from '@/src/data/analytics.json';
import correlationData from '@/src/data/correlation.json';
import flightsData from '@/src/data/flights.json';
import gatesData from '@/src/data/gates.json';
import notificationsData from '@/src/data/notifications.json';
import risksData from '@/src/data/risks.json';
import weatherData from '@/src/data/weather.json';
import type {
  AcknowledgePayload,
  AirportCode,
  AirportHub,
  AlertNotification,
  AnalyticsDataset,
  CorrelationDataset,
  Flight,
  Gate,
  GateReassignmentPayload,
  RiskEvent,
  WeatherObservation,
} from './models';

interface MockStore {
  airports: AirportHub[];
  flights: Flight[];
  gates: Gate[];
  risks: RiskEvent[];
  weather: WeatherObservation[];
  notifications: AlertNotification[];
  correlation: CorrelationDataset;
  analytics: AnalyticsDataset;
}

function createInitialStore(): MockStore {
  return {
    airports: structuredClone(airportsData) as AirportHub[],
    flights: structuredClone(flightsData) as Flight[],
    gates: structuredClone(gatesData) as Gate[],
    risks: structuredClone(risksData) as RiskEvent[],
    weather: structuredClone(weatherData) as WeatherObservation[],
    notifications: structuredClone(notificationsData) as unknown as AlertNotification[],
    correlation: structuredClone(correlationData) as unknown as CorrelationDataset,
    analytics: structuredClone(analyticsData) as unknown as AnalyticsDataset,
  };
}

let store: MockStore = createInitialStore();

const simulateLatency = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));

export const mockProvider = {
  resetStore(): void {
    store = createInitialStore();
  },

  async getAirports(): Promise<AirportHub[]> {
    await simulateLatency(50);
    return structuredClone(store.airports);
  },

  async getFlights(airport?: AirportCode): Promise<Flight[]> {
    await simulateLatency(80);
    const list =
      airport && airport !== 'ALL'
        ? store.flights.filter((f) => f.origin === airport || f.destination === airport)
        : store.flights;
    return structuredClone(list);
  },

  async getFlightById(id: string): Promise<Flight | null> {
    await simulateLatency(60);
    const found = store.flights.find((f) => f.id === id || f.flightNumber === id);
    return found ? structuredClone(found) : null;
  },

  async getGates(airport?: AirportCode): Promise<Gate[]> {
    await simulateLatency(80);
    const list =
      airport && airport !== 'ALL'
        ? store.gates.filter((g) => g.airport === airport)
        : store.gates;
    return structuredClone(list);
  },

  async getRisks(airport?: AirportCode): Promise<RiskEvent[]> {
    await simulateLatency(90);
    const list =
      airport && airport !== 'ALL'
        ? store.risks.filter((r) => r.airport === airport)
        : store.risks;
    return structuredClone(list);
  },

  async getRiskById(id: string): Promise<RiskEvent | null> {
    await simulateLatency(60);
    const found = store.risks.find((r) => r.id === id);
    return found ? structuredClone(found) : null;
  },

  async getWeather(airport?: AirportCode): Promise<WeatherObservation[]> {
    await simulateLatency(70);
    const list =
      airport && airport !== 'ALL'
        ? store.weather.filter((w) => w.airport === airport)
        : store.weather;
    return structuredClone(list);
  },

  async getNotifications(airport?: AirportCode): Promise<AlertNotification[]> {
    await simulateLatency(60);
    const list =
      airport && airport !== 'ALL'
        ? store.notifications.filter((n) => n.airport === airport)
        : store.notifications;
    return structuredClone(list);
  },

  async getCorrelationGraph(airport?: AirportCode): Promise<CorrelationDataset> {
    await simulateLatency(80);
    if (!airport || airport === 'ALL') {
      return structuredClone(store.correlation);
    }
    const nodes = store.correlation.nodes.filter((n) => n.airport === airport);
    const nodeIds = new Set(nodes.map((n) => n.id));
    const edges = store.correlation.edges.filter(
      (e) => nodeIds.has(e.source) && nodeIds.has(e.target)
    );
    return structuredClone({ nodes, edges });
  },

  async getAnalytics(): Promise<AnalyticsDataset> {
    await simulateLatency(70);
    return structuredClone(store.analytics);
  },

  async acknowledgeAlert(payload: AcknowledgePayload): Promise<AlertNotification> {
    await simulateLatency(90);
    const target = store.notifications.find((n) => n.id === payload.id);
    if (!target) {
      throw new Error(`Notification ${payload.id} not found`);
    }
    const now = new Date().toISOString();
    target.acknowledgedBy = payload.operator;
    target.acknowledgedAt = now;

    if (target.linkedRiskId) {
      const linkedRisk = store.risks.find((r) => r.id === target.linkedRiskId);
      if (linkedRisk && linkedRisk.status === 'open') {
        linkedRisk.status = payload.resolve ? 'resolved' : 'acknowledged';
        linkedRisk.acknowledgedBy = payload.operator;
        linkedRisk.acknowledgedAt = now;
        linkedRisk.auditTrail.push({
          id: `AUD-${Date.now()}`,
          timestamp: now,
          actor: payload.operator,
          action: payload.resolve ? 'resolved' : 'acknowledged',
          note: payload.note || 'Acknowledged via Operations Alert Center (Simulated).',
        });

        if (target.id === 'NOTIF-02') {
          const parentNotification = store.notifications.find((n) => n.id === 'NOTIF-01');
          if (parentNotification) {
            parentNotification.acknowledgedBy = payload.operator;
            parentNotification.acknowledgedAt = now;
          }
        }
      }
    }

    return structuredClone(target);
  },

  async acknowledgeRisk(payload: AcknowledgePayload): Promise<RiskEvent> {
    await simulateLatency(90);
    const target = store.risks.find((r) => r.id === payload.id);
    if (!target) {
      throw new Error(`Risk ${payload.id} not found`);
    }
    const now = new Date().toISOString();
    target.status = payload.resolve ? 'resolved' : 'acknowledged';
    target.acknowledgedBy = payload.operator;
    target.acknowledgedAt = now;
    target.auditTrail.push({
      id: `AUD-${Date.now()}`,
      timestamp: now,
      actor: payload.operator,
      action: payload.resolve ? 'resolved' : 'acknowledged',
      note:
        payload.note ||
        (payload.resolve
          ? 'Marked resolved in Risk Intelligence workbench (Simulated).'
          : 'Acknowledged by operations desk (Simulated).'),
    });

    store.notifications.forEach((n) => {
      if (n.linkedRiskId === target.id && !n.acknowledgedAt) {
        n.acknowledgedBy = payload.operator;
        n.acknowledgedAt = now;
      }
    });

    return structuredClone(target);
  },

  async proposeGateAssignment(payload: GateReassignmentPayload): Promise<{
    sourceGate: Gate;
    targetGate: Gate;
  }> {
    await simulateLatency(110);
    const sourceGate = store.gates.find((g) => g.id === payload.gateId);
    const targetGate = store.gates.find((g) => g.id === payload.targetGateId);
    if (!sourceGate || !targetGate) {
      throw new Error('Source or target gate does not exist.');
    }

    const slotIdx = sourceGate.schedule.findIndex((s) => s.flightId === payload.flightId);
    if (slotIdx === -1) {
      throw new Error(`Flight ${payload.flightId} is not scheduled on gate ${sourceGate.code}.`);
    }

    const [movedSlot] = sourceGate.schedule.splice(slotIdx, 1);
    movedSlot.isConflict = false;
    targetGate.schedule.push(movedSlot);
    targetGate.schedule.sort((a, b) => a.start.localeCompare(b.start));

    // Recompute conflict status on source gate
    sourceGate.schedule.forEach((s) => {
      s.isConflict = false;
    });
    sourceGate.hasConflict = false;
    sourceGate.conflictReason = undefined;
    if (sourceGate.assignedFlightId === payload.flightId) {
      sourceGate.assignedFlightId = sourceGate.schedule[0]?.flightId ?? null;
    }
    sourceGate.status = sourceGate.assignedFlightId ? 'occupied' : 'free';

    if (!targetGate.assignedFlightId) {
      targetGate.assignedFlightId = movedSlot.flightId;
      targetGate.status = 'occupied';
    }

    const flight = store.flights.find((f) => f.id === payload.flightId);
    if (flight) {
      flight.gateAssigned = targetGate.code;
    }

    const now = new Date().toISOString();
    sourceGate.history.unshift({
      timestamp: now,
      flightNumber: movedSlot.flightNumber,
      action: `Reassigned to Gate ${targetGate.code}: ${payload.reason}`,
      operator: payload.operator,
    });
    targetGate.history.unshift({
      timestamp: now,
      flightNumber: movedSlot.flightNumber,
      action: `Received from Gate ${sourceGate.code}: ${payload.reason}`,
      operator: payload.operator,
    });

    store.notifications.unshift({
      id: `NOTIF-${Date.now()}`,
      title: `Gate Reassignment Proposed (${targetGate.airport})`,
      message: `${movedSlot.flightNumber} moved from Gate ${sourceGate.code} to Gate ${targetGate.code} by ${payload.operator}.`,
      severity: 'low',
      airport: targetGate.airport,
      linkedFlightId: movedSlot.flightId,
      linkedGateId: targetGate.id,
      createdAt: now,
      acknowledgedBy: payload.operator,
      acknowledgedAt: now,
    });

    return {
      sourceGate: structuredClone(sourceGate),
      targetGate: structuredClone(targetGate),
    };
  },
};
