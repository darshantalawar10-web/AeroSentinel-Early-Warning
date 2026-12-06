# AeroSentinel — System Architecture

> **Operational & Simulation Notice:** All seeded datasets, fallback weather/flight feeds, and baseline ML outputs are explicitly tagged with `origin: "simulated"` or `source: "simulated"` and must never be presented as live ATC instructions or certified safety predictions.

---

## 1. High-Level Topology

```text
+-----------------------------------+       HTTPS / REST + WSS (Socket.IO)
|  React + Vite Frontend (Port 3000)| <-----------------------------------+
|  src/services/apiProvider.ts      |                                     |
|  src/hooks/useAeroStore.tsx       |                                     v
+-----------------------------------+                       +---------------------------------+
                                                            |  Node.js + Express (Port 8000)  |
                                                            |  - Auth (JWT + bcrypt)          |
                                                            |  - REST Controllers & RBAC      |
                                                            |  - Socket.IO Rooms & Broadcasts |
                                                            |  - Risk Scoring & Correlation   |
                                                            |  - Impact Propagation Engine    |
                                                            |  - External API Adapters        |
                                                            +--------+---------------+--------+
                                                                     |               |
                                              Prisma ORM (SQL/TCP)   |               | HTTP REST (JSON)
                                                                     v               v
                                                      +------------------+   +---------------------------+
                                                      | PostgreSQL 15+   |   | Python FastAPI ML Service |
                                                      | Source of Truth  |   | (Port 8001)               |
                                                      | 12 Core Tables   |   | - Delay Regressor         |
                                                      +------------------+   | - Risk Classifier         |
                                                                             | - Anomaly Detector        |
                                                                             | (Stateless / No DB Write) |
                                                                             +---------------------------+
```

---

## 2. Service Responsibilities & Boundaries

### 2.1 Node.js + Express Backend (`aerosentinel-backend/node-backend`, Port `8000`)
- **Sole Database Owner**: All PostgreSQL reads and writes go exclusively through Prisma repositories in Node.js.
- **API & Frontend Compatibility**: Serves the normalized `/api/*` endpoints plus alias routes (`/api/alerts`, `/api/correlation`, `/api/analytics`) matching the existing frontend `src/services/apiProvider.ts`.
- **Security & Validation**:
  - `helmet`, restricted `cors({ origin: process.env.FRONTEND_URL })`, `express-rate-limit`, `zod` request validation, `bcrypt` password hashing, and stateless `JWT` verification with role guards (`administrator`, `operator`).
- **Deterministic Fallbacks**:
  - If the FastAPI ML service times out (`> 2500ms`) or is unreachable, Node.js executes deterministic rule-based scoring and tags responses with `modelSource: "rule-fallback"`.
  - If Open-Meteo or OpenSky fails/rate-limits, adapters return cached database records (`origin: "cached"`) or clearly labeled simulated baseline records (`origin: "simulated"`) — never inventing live weather observations.
- **Real-Time Socket.IO Server**:
  - Authenticates connections via JWT handshake (`socket.handshake.auth.token`), joins airport rooms (`airport:KJFK`, `airport:ALL`), and broadcasts state transitions after DB commits.

### 2.2 Python FastAPI ML Service (`aerosentinel-backend/ml-service`, Port `8001`)
- **Stateless Inference Only**: Receives feature payloads from Node.js over internal HTTP, never connects directly to PostgreSQL, and never writes persistent state.
- **Models**: Baseline Scikit-learn pipelines (e.g., `RandomForestRegressor` for delay minutes, `RandomForestClassifier` for risk severity, `IsolationForest` for operational anomaly detection) trained on clearly labeled synthetic aviation data.
- **Explainability**: Every prediction returns `probability`, `predictedLabel`, `featuresUsed`, and `modelMetadata` (version, synthetic training flag, disclaimer).

### 2.3 PostgreSQL Database (Port `5432`)
- **Normalized Source of Truth**: Stores Airports, Users, Flights, Gates, GateAssignments, WeatherObservations, OperationalEvents, RiskAlerts, EventCorrelations, DisruptionImpacts, AlertAcknowledgements, and PredictionRecords.

---

## 3. Ethical & Operational Guardrails

1. **Human-in-the-Loop Gate Policy**: Gate conflict detection generates advisory recommendations (`GateAssignment` with `status: PROPOSED`); the backend never issues automated ATC clearances or forces live aircraft/gate moves.
2. **Data Provenance Tagging**: Every weather, flight, and ML response carries provenance metadata (`origin: "real" | "cached" | "simulated"`).
3. **Auditability**: Every alert acknowledgement and risk resolution creates an immutable `AlertAcknowledgement` row with operator ID, timestamp, and dispatch note.
