# AeroSentinel — Socket.IO Real-Time Events Specification

## 1. Connection & Authentication

- **Endpoint:** `ws://localhost:8000` (Socket.IO v4)
- **Auth Handshake:** Client provides JWT in `auth.token`:
  ```ts
  const socket = io(import.meta.env.VITE_SOCKET_URL || 'http://localhost:8000', {
    auth: { token: localStorage.getItem('aerosentinel_token') },
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000,
  });
  ```
- **Rooms:** Clients subscribe to `airport:<ICAO>` or `airport:ALL` via `room:subscribe`:
  ```json
  { "airport": "KJFK" }
  ```

---

## 2. Server-to-Client Event Payloads

1. **`risk:new-alert`**
   ```json
   {
     "alert": {
       "id": "NOTIF-09",
       "title": "KJFK Runway Crosswind Threshold",
       "message": "Simulated gust sensor exceeded 38 kts on 04L/22R.",
       "severity": "high",
       "airport": "KJFK",
       "linkedRiskId": "RSK-001",
       "createdAt": "2026-11-30T10:30:00Z",
       "acknowledgedBy": null,
       "acknowledgedAt": null
     }
   }
   ```
2. **`risk:updated`**
   ```json
   { "risk": { "id": "RSK-001", "score": 93, "probability": 90, "severity": "critical", "status": "open" } }
   ```
3. **`risk:acknowledged`**
   ```json
   {
     "id": "RSK-001",
     "status": "acknowledged",
     "acknowledgedBy": "Daniel Vance (Ops Lead)",
     "acknowledgedAt": "2026-11-30T10:32:00Z",
     "auditEntry": { "id": "AUD-901", "timestamp": "2026-11-30T10:32:00Z", "actor": "Daniel Vance (Ops Lead)", "action": "acknowledged", "note": "Coordinating A08 swap" }
   }
   ```
4. **`flight:status-updated`**
   ```json
   { "flight": { "id": "FLT-1001", "flightNumber": "AS-104", "status": "delayed", "delayMinutes": 40, "estimatedArrival": "2026-11-30T10:55:00Z" } }
   ```
5. **`flight:delay-predicted`**
   ```json
   { "flightId": "FLT-1001", "flightNumber": "AS-104", "delayMinutes": 42, "estimatedArrival": "2026-11-30T10:57:00Z", "probability": 0.84, "source": "ml", "simulated": true }
   ```
6. **`gate:conflict-detected`**
   ```json
   { "gate": { "id": "GATE-JFK-A04", "code": "A04", "airport": "KJFK", "status": "conflict", "hasConflict": true }, "conflictReason": "Arrival overrun overlaps AS-208 prep by 28 min." }
   ```
7. **`gate:status-updated`**
   ```json
   { "gate": { "id": "GATE-JFK-A08", "code": "A08", "airport": "KJFK", "status": "occupied", "hasConflict": false } }
   ```
8. **`weather:warning`**
   ```json
   { "observation": { "id": "WX-JFK-01", "airport": "KJFK", "advisoryLevel": "severe", "conditions": "Convective Thunderstorm" }, "source": "simulated" }
   ```
9. **`event:correlated`**
   ```json
   { "airport": "KJFK", "edge": { "id": "E-04", "source": "N-FLT-1001", "target": "N-GATE-A04", "relationType": "conflicts_with", "strength": 0.95 } }
   ```
10. **`disruption:propagated`**
    ```json
    { "triggerId": "N-WX-JFK", "affectedFlightIds": ["FLT-1001", "FLT-1006", "FLT-1029"], "affectedGateIds": ["GATE-JFK-A04"], "totalDelayMinutes": 105, "predicted": true, "simulated": true }
    ```
