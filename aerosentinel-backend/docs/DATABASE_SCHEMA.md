# AeroSentinel — PostgreSQL Database Schema & Migration Plan

## 1. Entity Relationship Overview

PostgreSQL is the single source of truth managed by Prisma ORM inside `node-backend`.

```text
Airport (code PK)
  ├──< Flight (originCode, destinationCode FK -> Airport.code)
  ├──< Gate (airportCode FK -> Airport.code)
  │      └──< GateAssignment (gateId FK -> Gate.id, flightId FK -> Flight.id)
  ├──< WeatherObservation (airportCode FK -> Airport.code)
  ├──< OperationalEvent (airportCode FK -> Airport.code)
  │      ├──< EventCorrelation (sourceEventId, targetEventId FK -> OperationalEvent.id)
  │      └──< DisruptionImpact (triggerEventId FK -> OperationalEvent.id)
  └──< RiskAlert (airportCode FK -> Airport.code)
         ├──< AlertAcknowledgement (riskAlertId FK -> RiskAlert.id, userId FK -> User.id)
         └──< PredictionRecord (riskAlertId / flightId optional FKs)
```

---

## 2. Normalized Tables (12 Core Models)

1. **`User`** (`users`): `id` (UUID PK), `name`, `email` (unique), `passwordHash`, `role` (`administrator | operator`), `desk`, `avatarUrl`, `createdAt`, `updatedAt`.
2. **`Airport`** (`airports`): `code` (ICAO PK, e.g., `KJFK`), `iata` (unique), `name`, `city`, `country`, `lat`, `lng`, `timezone`, `activeRunways` (`String[]`).
3. **`Flight`** (`flights`): `id` (PK e.g. `FLT-1001`), `flightNumber` (indexed), `airline`, `originCode` (FK), `destinationCode` (FK), `scheduledDeparture`, `scheduledArrival`, `estimatedDeparture`, `estimatedArrival`, `status` (`FlightStatus`), `delayMinutes`, `aircraftType`, `gateAssigned`, `tailNumber`, `route` (JSONB `[lat,lng][]`), `altitudeFt`, `speedKts`, `passengers`, `dataOrigin` (`real | cached | simulated`).
4. **`Gate`** (`gates`): `id` (PK e.g. `GATE-JFK-A04`), `code`, `airportCode` (FK), `terminal`, `status` (`GateStatus`), `assignedFlightId`, `capacity`, `hasConflict`, `conflictReason`, `history` (JSONB), unique `(airportCode, code)`.
5. **`GateAssignment`** (`gate_assignments`): `id` (UUID PK), `gateId` (FK), `flightId` (FK), `flightNumber`, `scheduledStart`, `scheduledEnd`, `estimatedStart`, `estimatedEnd`, `isConflict`, `proposalStatus` (`CONFIRMED | PROPOSED_ADVISORY | REJECTED`), `proposedBy`, `reason`, `createdAt`.
6. **`WeatherObservation`** (`weather_observations`): `id` (PK), `type` (`METAR | forecast | alert`), `airportCode` (FK), `location`, `lat`, `lng`, `cellRadiusKm`, `conditions`, `temperature`, `windSpeedKts`, `windGustKts`, `windDirectionDeg`, `windCardinal`, `visibilityKm`, `precipitationMmHr`, `ceilingFt`, `advisoryLevel`, `startTime`, `endTime`, `affectedFlightIds` (`String[]`), `linkedRiskIds` (`String[]`), `summary`, `dataOrigin` (`real | cached | simulated`), `fetchedAt`.
7. **`OperationalEvent`** (`operational_events`): `id` (PK e.g. `N-WX-JFK`), `nodeType` (`weather | flight | gate | risk | disruption`), `label`, `subtitle`, `airportCode` (FK), `severity`, `linkedEntityId`, `posX`, `posY`, `metrics` (JSONB), `occurredAt`.
8. **`RiskAlert`** (`risk_alerts`): `id` (PK e.g. `RSK-001`), `alertCode` (nullable e.g. `NOTIF-01`), `recordType` (`risk | event`), `title`, `category`, `airportCode` (FK), `severity`, `impact`, `probability`, `score`, `detectedSignals` (JSONB), `relatedFlightIds` (`String[]`), `relatedGateIds` (`String[]`), `predictedOccurrence`, `description`, `consequences` (`String[]`), `suggestedActions` (`String[]`), `status` (`open | acknowledged | resolved`), `acknowledgedBy`, `acknowledgedAt`, `isSimulated`, `createdAt`.
9. **`EventCorrelation`** (`event_correlations`): `id` (PK e.g. `E-01`), `sourceEventId` (FK), `targetEventId` (FK), `relationType` (`triggers | delays | conflicts_with | cascades_to | mitigates`), `strength` (Float 0.0–1.0), `label`, `windowMinutes`.
10. **`DisruptionImpact`** (`disruption_impacts`): `id` (UUID PK), `triggerEventId` (FK), `affectedFlightIds` (`String[]`), `affectedGateIds` (`String[]`), `estimatedDelayMinutes`, `impactSeverity`, `isPredicted`, `isSimulated`, `computedAt`.
11. **`AlertAcknowledgement`** (`alert_acknowledgements`): `id` (UUID PK), `riskAlertId` (FK), `userId` (FK nullable), `actorName`, `action` (`detected | acknowledged | mitigation_proposed | resolved`), `note`, `createdAt`.
12. **`PredictionRecord`** (`prediction_records`): `id` (UUID PK), `flightId` (FK nullable), `riskAlertId` (FK nullable), `predictionType` (`delay | risk | anomaly`), `predictedLabel`, `probability`, `predictedValue`, `featuresUsed` (JSONB), `modelName`, `modelVersion`, `source` (`ml | rule-fallback`), `syntheticTraining`, `createdAt`.

---

## 3. Indexing Strategy

- `flights`: composite index `(originCode, status)`, `(destinationCode, status)`, and `scheduledDeparture`.
- `gates`: unique `(airportCode, code)` and index on `(airportCode, hasConflict)`.
- `gate_assignments`: index on `(gateId, estimatedStart, estimatedEnd)` for fast overlap window queries.
- `weather_observations`: index on `(airportCode, fetchedAt DESC)`.
- `risk_alerts`: composite index `(airportCode, status, severity)` and `score DESC`.
- `event_correlations`: indexes on `sourceEventId` and `targetEventId` for BFS cascade traversal.

---

## 4. Migration & Seeding Plan (Stage 4 Execution)

1. Run `npx prisma validate` to verify schema syntax.
2. Run `npx prisma migrate dev --name init_aerosentinel` against PostgreSQL.
3. Execute `npx prisma db seed` (`prisma/seed.ts`) to ingest the canonical simulated JSON datasets (`airports`, `flights`, `gates`, `weather`, `risks`, `notifications`, `correlation`), plus two demo accounts (`admin@aerosentinel.ops`, `operator@aerosentinel.ops`) hashed with `bcrypt` and labeled `dataOrigin = "simulated"`.
