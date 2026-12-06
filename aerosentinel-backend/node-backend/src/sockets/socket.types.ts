import type { AuthenticatedUser } from '../types/express.js';
import type { PredictionModelMetadata } from '../modules/ai/ai.types.js';

export interface ServerToClientEvents {
  'risk:new-alert': (payload: {
    alert: {
      id: string;
      title: string;
      message: string;
      severity: string;
      airport: string;
      linkedRiskId?: string;
      linkedFlightId?: string;
      linkedGateId?: string;
      createdAt: string;
      acknowledgedBy: string | null;
      acknowledgedAt: string | null;
    };
  }) => void;
  'risk:updated': (payload: {
    risk: {
      id: string;
      score: number;
      probability: number;
      severity: string;
      status: string;
      airport?: string;
    };
    modelMetadata?: PredictionModelMetadata;
  }) => void;
  'risk:acknowledged': (payload: {
    id: string;
    status: string;
    acknowledgedBy: string;
    acknowledgedAt: string;
    auditEntry?: {
      id: string;
      timestamp: string;
      actor: string;
      action: string;
      note: string;
    };
  }) => void;
  'flight:status-updated': (payload: {
    flight: {
      id: string;
      flightNumber: string;
      status: string;
      delayMinutes: number;
      estimatedArrival: string;
    };
  }) => void;
  'flight:delay-predicted': (payload: {
    flightId: string;
    flightNumber?: string;
    delayMinutes: number;
    estimatedArrival?: string;
    probability: number;
    modelMetadata: PredictionModelMetadata;
  }) => void;
  'gate:conflict-detected': (payload: {
    gate: {
      id: string;
      code: string;
      airport: string;
      status: string;
      hasConflict: boolean;
    };
    conflictReason: string;
  }) => void;
  'gate:status-updated': (payload: {
    gate: {
      id: string;
      code: string;
      airport: string;
      status: string;
      hasConflict: boolean;
      assignedFlightId: string | null;
    };
  }) => void;
  'weather:warning': (payload: {
    observation: {
      id: string;
      airport: string;
      advisoryLevel: string;
      conditions: string;
    };
    source: 'real' | 'cached' | 'simulated';
  }) => void;
  'event:correlated': (payload: {
    airport: string;
    edge: {
      id: string;
      source: string;
      target: string;
      relationType: string;
      strength: number;
    };
  }) => void;
  'disruption:propagated': (payload: {
    triggerId: string;
    affectedFlightIds: string[];
    affectedGateIds: string[];
    totalDelayMinutes: number;
    predicted: true;
    simulated: true;
  }) => void;
}

export interface ClientToServerEvents {
  'room:subscribe': (
    payload: { airport: string },
    ack?: (response: { ok: boolean; room: string }) => void
  ) => void;
  'room:unsubscribe': (
    payload: { airport: string },
    ack?: (response: { ok: boolean; room: string }) => void
  ) => void;
}

export interface InterServerEvents {}

export interface SocketData {
  user: AuthenticatedUser;
  subscribedAirport: string;
}
