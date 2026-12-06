# AeroSentinel — REST API Contract

- **Base URL:** `http://localhost:8000/api`
- **Authentication:** `Authorization: Bearer <jwt>` (Required on protected operational endpoints; `401 Unauthorized` when missing/invalid, `403 Forbidden` when role lacks permission).
- **Roles:** `administrator`, `operator`
- **Standard Error Shape:**
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Invalid airport code provided.",
      "details": [{ "path": ["airport"], "message": "Must be a valid ICAO hub code" }]
    }
  }
  ```

---

## 1. Authentication (`/api/auth`)

### `POST /api/auth/register`
- **Auth:** Public (or Admin-only when `ALLOW_PUBLIC_REGISTER=false`)
- **Request Body:**
  ```json
  { "name": "Daniel Vance", "email": "d.vance@aerosentinel.ops", "password": "StrongPassword123!", "role": "operator", "desk": "Global Dispatch Desk 04" }
  ```
- **Validation:** `email` valid format; `password` min 8 chars; `role` in `["administrator", "operator"]`.
- **Responses:** `201 Created` `{ "user": { "id", "name", "email", "role", "desk" }, "token": "<jwt>" }`; `409 Conflict` if email exists; `400 Bad Request` on validation failure.

### `POST /api/auth/login`
- **Auth:** Public
- **Request Body:** `{ "email": "d.vance@aerosentinel.ops", "password": "StrongPassword123!" }`
- **Responses:** `200 OK` `{ "user": {...}, "token": "<jwt>", "expiresIn": "8h" }`; `401 Unauthorized` on bad credentials.

### `GET /api/auth/me`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Responses:** `200 OK` `{ "user": { "id", "name", "email", "role", "desk", "avatarUrl" } }`; `401 Unauthorized`.

### `POST /api/auth/logout`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Responses:** `200 OK` `{ "message": "Session terminated. Discard client JWT." }`.

---

## 2. Dashboard & Analytics (`/api/dashboard`, `/api/analytics`)

### `GET /api/dashboard/overview`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport` (`ALL | KJFK | KORD | KATL | EGLL | EDDF`), `date` (`YYYY-MM-DD`), `window` (`6h | 24h | 7d`)
- **Responses:** `200 OK` `{ "kpis": { "monitoredFlights", "delayedFlights", "openAlerts", "predictedDisruptions", "gateConflicts" }, "highPriorityRisks": RiskEvent[], "simulated": true }`.

### `GET /api/dashboard/analytics` *(Alias: `GET /api/analytics`)*
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`, `window?`
- **Responses:** `200 OK` matching frontend `AnalyticsDataset`:
  `{ "flightActivitySeries": [...], "riskTrendSeries": [...], "delayTrendSeries": [...], "gateConflictHistogram": [...], "outcomeAccuracySeries": [...] }`.
  This seeded/simulated dataset is shown only in the frontend's Demo Scenario mode.

---

## 3. Airports & Flights (`/api/airports`, `/api/flights`)

### `GET /api/airports`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Responses:** `200 OK` `AirportHub[]`.

### `GET /api/flights`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`, `status?` (`scheduled|enroute|landed|delayed|diverted`), `airline?`, `minDelay?` (int >= 0), `search?`, `page?` (default 1), `limit?` (default 100)
- **Responses:** `200 OK` `Flight[]` (returns flat array to preserve `apiProvider.ts` contract; pagination metadata returned in `X-Total-Count` header).

### `GET /api/flights/live`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Responses:** `200 OK` `{ "status": "live | cached | empty | unavailable", "source": "OpenSky Network", "fetchedAt": "<ISO-8601> | null", "records": LiveTelemetryRecord[] }`. `fetchedAt` is `null` when the provider is unavailable and no retrieval succeeded; unavailable responses include a `message` and an empty `records` array. No demo flight data is substituted.
- `X-Data-Origin` and `X-Data-Source` report the source status and provider. `X-Data-Fetched-At` is present only when a provider response was retrieved; cached responses retain the original retrieval time.
- OpenSky state vectors are telemetry only; they do not establish gate conflicts, flight delays, passenger impact, or disruption propagation.

### `GET /api/flights/:id`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Path Params:** `id` (`FLT-1001` or `AS-104`)
- **Responses:** `200 OK` `Flight`; `404 Not Found` if unknown.

### `GET /api/flights/:id/risks`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Responses:** `200 OK` `RiskEvent[]` linked to flight `id`; `404 Not Found` if flight missing.

---

## 4. Gates & Conflict Detection (`/api/gates`)

### `GET /api/gates`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`, `status?` (`occupied|free|turnaround|conflict`)
- **Responses:** `200 OK` `Gate[]`.

### `GET /api/gates/conflicts`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`
- **Responses:** `200 OK` `{ "conflicts": Gate[], "recommendations": [{ "gateId", "conflictingFlightIds", "suggestedTargetGateId", "reason", "advisoryOnly": true }] }`.

### `GET /api/gates/:id`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Responses:** `200 OK` `Gate`; `404 Not Found`.

### `POST /api/gates/:id/reassign` *(Advisory Proposal — No Automatic ATC Execution)*
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Request Body:**
  ```json
  {
    "gateId": "GATE-JFK-A04",
    "flightId": "FLT-1006",
    "targetGateId": "GATE-JFK-A08",
    "operator": "Daniel Vance (Ops Lead)",
    "reason": "Resolve turnaround overlap conflict"
  }
  ```
- **Validation:** `gateId !== targetGateId`; both gates exist at same airport; `flightId` exists in source gate schedule; `reason` min 3 chars.
- **Responses:** `200 OK` `{ "sourceGate": Gate, "targetGate": Gate, "advisoryStatus": "PROPOSED_BY_OPERATOR" }`; `400 Bad Request` / `404 Not Found` / `409 Conflict`.

---

## 5. Weather Monitoring (`/api/weather`)

### `GET /api/weather/current` *(Alias: `GET /api/weather`)*
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`, `live?` (`true|false`)
- **Responses:** `200 OK` `WeatherObservation[]` (each item includes `origin?: "real" | "cached" | "simulated"` metadata).
- With `live=true`, only live or cached Open-Meteo observations are returned; stored or simulated fallback data is not substituted. Provider failure is `503 Service Unavailable` with `X-Data-Origin: unavailable`, `X-Data-Source: Open-Meteo`, and `X-Data-Fetched-At` headers.

### `GET /api/weather/forecast`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport` (required ICAO), `hours?` (default 24, max 72)
- **Responses:** `200 OK` `{ "airport": "KJFK", "origin": "real | cached | simulated", "hourly": [...] }`; `400 Bad Request` if invalid ICAO.

### `GET /api/weather/risks`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`
- **Responses:** `200 OK` `RiskEvent[]` filtered to weather category with linked `WeatherObservation` summaries.

---

## 6. Risks & Alerts (`/api/risks`, `/api/alerts`)

### `GET /api/risks`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`, `category?`, `severity?`, `status?`, `minProbability?` (0–100)
- **Responses:** `200 OK` `RiskEvent[]`.

### `GET /api/risks/:id`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Responses:** `200 OK` `RiskEvent`; `404 Not Found`.

### `POST /api/risks/:id/acknowledge`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Request Body:** `{ "id": "RSK-001", "operator": "Daniel Vance (Ops Lead)", "note": "Coordinating swap", "resolve": false }`
- **Responses:** `200 OK` updated `RiskEvent`; `404 Not Found`.

### `GET /api/alerts`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`, `unacknowledgedOnly?` (`true|false`)
- **Responses:** `200 OK` `AlertNotification[]`.

### `POST /api/alerts/:id/acknowledge`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Request Body:** `{ "id": "NOTIF-01", "operator": "Daniel Vance (Ops Lead)", "note": "Ack", "resolve": false }`
- **Responses:** `200 OK` updated `AlertNotification`; `404 Not Found`.

---

## 7. Events, Correlation & Impact Analysis (`/api/events`, `/api/correlation`, `/api/impact-analysis`)

### `GET /api/events`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`, `eventType?`
- **Responses:** `200 OK` `OperationalEvent[]`.

### `GET /api/events/correlations` *(Alias: `GET /api/correlation`)*
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`, `windowMinutes?` (default 240)
- **Responses:** `200 OK` `{ "nodes": CorrelationNodeData[], "edges": CorrelationEdgeData[] }`.

### `GET /api/impact-analysis`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Query Params:** `airport?`
- **Responses:** `200 OK` list of available trigger nodes and precomputed cascade summaries.

### `GET /api/impact-analysis/:id`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Path Params:** `id` (Trigger node/event ID, e.g., `N-WX-JFK` or `WX-JFK-01`)
- **Responses:** `200 OK` `{ "triggerId", "impactedNodes", "visitedEdges", "affectedFlights": Flight[], "affectedGates": Gate[], "totalDelayMinutes": number, "predicted": true, "simulated": true }`; `404 Not Found`.

---

## 8. AI / ML Proxy & System Health (`/api/ai`, `/api/health`)

### `POST /api/ai/predict-delay`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Request Body:** `{ "flightId": "FLT-1001", "airport": "KJFK", "weatherSeverity": "severe", "windSpeedKts": 28, "visibilityKm": 3.2, "scheduledDepartureHour": 10 }`
- **Responses:** `200 OK` `{ "flightId": "FLT-1001", "predictedDelayMinutes": 38, "delayClass": "delayed", "probability": 0.84, "featuresUsed": {...}, "modelMetadata": { "name": "delay-rf-v1", "syntheticTraining": true, "source": "ml | rule-fallback", "disclaimer": "EXPERIMENTAL: ..." } }`. Synthetic-trained model outputs and rule fallbacks are experimental and not operationally validated.

### `POST /api/ai/predict-risk`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Request Body:** `{ "airport": "KJFK", "category": "weather", "weatherScore": 85, "gateOverlapMinutes": 28, "holdingFlights": 3 }`
- **Responses:** `200 OK` `{ "predictedSeverity": "critical", "probability": 0.88, "compositeScore": 91, "anomalyFlag": true, "featuresUsed": {...}, "modelMetadata": { "name": "risk-rf-v1", "syntheticTraining": true, "source": "ml | rule-fallback", "disclaimer": "EXPERIMENTAL: ..." } }`. Synthetic-trained model outputs and rule fallbacks are experimental and not operationally validated.

### `GET /api/ai/health`
- **Auth:** Bearer JWT (`administrator`, `operator`)
- **Responses:** `200 OK` `{ "mlService": "reachable | degraded", "fallbackMode": "rule-based", "models": [...] }`.

### `GET /api/health`
- **Auth:** Public
- **Responses:** `200 OK` `{ "status": "ok", "database": "connected", "uptimeSec": 124, "timestamp": "..." }`; `503 Service Unavailable` if DB unreachable.
