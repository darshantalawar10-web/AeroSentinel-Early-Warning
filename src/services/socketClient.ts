import { io, type Socket } from 'socket.io-client';
import type {
  AirportCode,
  AlertNotification,
  FlightStatus,
  GateStatus,
  PredictionModelMetadata,
  RiskSeverity,
} from './models';

export interface SocketServerEvents {
  'risk:new-alert': (payload: { alert: AlertNotification }) => void;
  'risk:updated': (payload: {
    risk: {
      id: string;
      score: number;
      probability: number;
      severity: RiskSeverity;
      status: 'open' | 'acknowledged' | 'resolved';
      airport?: string;
    };
    modelMetadata?: PredictionModelMetadata;
  }) => void;
  'risk:acknowledged': (payload: {
    id: string;
    status: 'acknowledged' | 'resolved';
    acknowledgedBy: string;
    acknowledgedAt: string;
    auditEntry?: {
      id: string;
      timestamp: string;
      actor: string;
      action: 'detected' | 'acknowledged' | 'mitigation_proposed' | 'resolved';
      note: string;
    };
  }) => void;
  'flight:status-updated': (payload: {
    flight: {
      id: string;
      flightNumber: string;
      status: FlightStatus;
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
      status: GateStatus;
      hasConflict: boolean;
    };
    conflictReason: string;
  }) => void;
  'gate:status-updated': (payload: {
    gate: {
      id: string;
      code: string;
      airport: string;
      status: GateStatus;
      hasConflict: boolean;
      assignedFlightId: string | null;
    };
  }) => void;
  'weather:warning': (payload: {
    observation: {
      id: string;
      airport: string;
      advisoryLevel: 'normal' | 'advisory' | 'warning' | 'severe';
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

export interface SocketClientEvents {
  'room:subscribe': (
    payload: { airport: AirportCode | string },
    ack?: (response: { ok: boolean; room: string }) => void
  ) => void;
  'room:unsubscribe': (
    payload: { airport: AirportCode | string },
    ack?: (response: { ok: boolean; room: string }) => void
  ) => void;
}

export type AeroClientSocket = Socket<SocketServerEvents, SocketClientEvents>;

function resolveSocketUrl(): string {
  const explicit = import.meta.env.VITE_SOCKET_URL as string | undefined;
  if (explicit && explicit.trim()) {
    return explicit.trim();
  }
  const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000/api';
  try {
    return new URL(apiBase).origin;
  } catch {
    return 'http://localhost:8000';
  }
}

export function createAeroSocket(token: string): AeroClientSocket {
  return io(resolveSocketUrl(), {
    auth: { token },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });
}
