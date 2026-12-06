# AeroSentinel — Local Setup, Testing & Operations Guide

> **Notice on Data Provenance:** All seeded flights, gate schedules, risk scores, disruption cascades, and ML training datasets are **SIMULATED / SYNTHETIC** baseline operational data for evaluation and testing. Live Open-Meteo weather and OpenSky telemetry adapters clearly tag responses with `origin: "real" | "cached" | "simulated"` and never fabricate live telemetry if upstream APIs are unavailable.

---

## 1. Architecture Ports & Components

| Component | Stack | Default Port | Directory |
| :--- | :--- | :---: | :--- |
| **Frontend SPA** | React 19 + Vite + TypeScript + Tailwind CSS v4 | `3000` | `.` (Repository Root) |
| **Core Backend + Socket.IO** | Node.js 20+ + Express + Prisma ORM + Socket.IO v4 | `8000` | `aerosentinel-backend/node-backend` |
| **AI / ML Microservice** | Python 3.11+ + FastAPI + Scikit-learn | `8001` | `aerosentinel-backend/ml-service` |
| **Primary Database** | PostgreSQL 15 / 16 | `5432` | Local PostgreSQL instance |

---

## 2. Prerequisites (Windows & Unix)

1. **Node.js 20 LTS or higher** (`node -v`, `npm -v`)
2. **Python 3.11 or higher** (`python --version`, `pip --version`)
3. **PostgreSQL 15 or 16** (with `psql` CLI available in `PATH`)

---

## 3. Step-by-Step Windows Setup (PowerShell)

### Step 3.1 — Install & Configure PostgreSQL on Windows

1. Install PostgreSQL using **winget** (or the official EDB installer):
   ```powershell
   winget install PostgreSQL.PostgreSQL.16
   ```
   *(If `psql` is not recognized after install, add `C:\Program Files\PostgreSQL\16\bin` to your Windows System `PATH` and open a new PowerShell window.)*

2. Create the `aerosentinel` database using `psql`:
   ```powershell
   psql -U postgres -c "CREATE DATABASE aerosentinel;"
   ```
   *(Enter the `postgres` superuser password you configured during installation.)*

---

### Step 3.2 — Configure, Migrate & Seed Node.js Backend (`:8000`)

Open **Terminal 1 (PowerShell)**:

```powershell
cd aerosentinel-backend\node-backend
npm install
Copy-Item .env.example .env
```

Edit `aerosentinel-backend\node-backend\.env` and set your PostgreSQL credentials & strong JWT secret:
```env
NODE_ENV="development"
PORT="8000"
FRONTEND_URL="http://localhost:3000"
DATABASE_URL="postgresql://postgres:YOUR_POSTGRES_PASSWORD@localhost:5432/aerosentinel?schema=public"
JWT_SECRET="replace-with-a-secure-random-string-at-least-32-chars"
JWT_EXPIRES_IN="8h"
ALLOW_PUBLIC_REGISTER="true"
ML_SERVICE_URL="http://localhost:8001"
ML_TIMEOUT_MS="2500"
```

Generate Prisma client, run SQL migrations, and seed the realistic simulated aviation dataset:
```powershell
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed
```

Start the Node.js + Socket.IO server:
```powershell
npm run dev
```

Verify Node backend health:
```powershell
Invoke-RestMethod http://localhost:8000/api/health
```

---

### Step 3.3 — Configure, Train & Start Python FastAPI ML Service (`:8001`)

Open **Terminal 2 (PowerShell)**:

```powershell
cd aerosentinel-backend\ml-service
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

*(If PowerShell blocks script activation once, run `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass` first.)*

Train the baseline Scikit-learn models on explicitly labeled synthetic operational records (`app/artifacts/*.joblib`):
```powershell
python -m app.train
```

Start the FastAPI ML inference service:
```powershell
uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```

Verify ML service health:
```powershell
Invoke-RestMethod http://localhost:8001/health
```

*(Note: Even if the ML service is stopped, Node.js automatically falls back to deterministic rule-based scoring/delay estimation with `modelMetadata.source: "rule-fallback"`.)*

---

### Step 3.4 — Connect & Start the React + Vite Frontend (`:3000`)

Open **Terminal 3 (PowerShell)** in the repository root:

```powershell
npm install
Copy-Item .env.example .env
```

Edit root `.env` to enable live REST + Socket.IO backend mode:
```env
VITE_API_MODE="api"
VITE_API_BASE_URL="http://localhost:8000/api"
VITE_SOCKET_URL="http://localhost:8000"
```

*(To revert to standalone static JSON mode at any time, set `VITE_API_MODE="mock"`.)*

Start the Vite dev server:
```powershell
npm run dev
```

Open **`http://localhost:3000`** in your browser and sign in via the Operator Sign-In modal using one of the seeded accounts:

| Role | Email | Password |
| :--- | :--- | :--- |
| **Administrator** | `admin@aerosentinel.ops` | `AeroAdmin2026!` |
| **Operator** | `operator@aerosentinel.ops` | `AeroOps2026!` |

---

## 4. Linux / macOS Quick Setup

```bash
# 1. Database
createdb aerosentinel

# 2. Node Backend
cd aerosentinel-backend/node-backend
npm install && cp .env.example .env
npm run prisma:generate && npm run prisma:migrate:deploy && npm run prisma:seed
npm run dev &

# 3. Python FastAPI ML Service
cd ../ml-service
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt && cp .env.example .env
python -m app.train
uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload &

# 4. React Frontend (from repo root)
cd ../..
npm install && cp .env.example .env   # set VITE_API_MODE="api"
npm run dev
```

---

## 5. Running Automated Tests & Type Checks

### Node.js Backend (`aerosentinel-backend/node-backend`)
```bash
npm run lint    # tsc --noEmit
npm run build   # tsc -> dist/
npm test        # Vitest + Supertest + Socket.IO suite (13 test files)
```

### Python FastAPI ML Service (`aerosentinel-backend/ml-service`)
```bash
pytest -v       # Tests /health, /predict-delay, /predict-risk, and synthetic model contracts
```

### React + Vite Frontend (Repository Root)
```bash
npm run lint    # tsc --noEmit
npm run build   # Production Vite bundle
```

---

## 6. Sample `curl` & Socket.IO Verification Requests

### 6.1 Login & Capture JWT
```bash
TOKEN=$(curl -s -X POST http://localhost:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"operator@aerosentinel.ops","password":"AeroOps2026!"}' \
  | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.token);")
```

### 6.2 Inspect Flights, Gate Conflicts & Weather Forecast
```bash
# Flights filtered by hub & status
curl -H "Authorization: Bearer $TOKEN" "http://localhost:8000/api/flights?airport=KJFK&status=delayed"

# Gate conflict detection & advisory recommendations
curl -H "Authorization: Bearer $TOKEN" "http://localhost:8000/api/gates/conflicts?airport=KJFK"

# Weather forecast (Open-Meteo real/cached or honest simulated fallback)
curl -H "Authorization: Bearer $TOKEN" "http://localhost:8000/api/weather/forecast?airport=KJFK&hours=12"
```

### 6.3 Acknowledge a Risk & Compute Disruption Impact Cascade
```bash
# Acknowledge RSK-001 (writes AlertAcknowledgement & broadcasts Socket.IO risk:acknowledged)
curl -X POST http://localhost:8000/api/risks/RSK-001/acknowledge \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"id":"RSK-001","note":"Coordinating Gate A08 advisory swap","resolve":false}'

# Run Disruption Propagation Analysis & persist snapshot
curl -H "Authorization: Bearer $TOKEN" "http://localhost:8000/api/impact-analysis/N-WX-JFK"
```

### 6.4 Call AI / ML Prediction Proxy
```bash
curl -X POST http://localhost:8000/api/ai/predict-delay \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"flightId":"FLT-1001","airport":"KJFK","weatherSeverity":"severe","windSpeedKts":42,"visibilityKm":3.2,"scheduledDepartureHour":10,"gateOverlapMinutes":28}'

curl -X POST http://localhost:8000/api/ai/predict-risk \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"riskAlertId":"RSK-001","airport":"KJFK","category":"weather","weatherScore":86,"gateOverlapMinutes":28,"holdingFlights":3}'
```

### 6.5 Socket.IO Client Test Snippet
```js
import { io } from 'socket.io-client';

const socket = io('http://localhost:8000', {
  auth: { token: process.env.TOKEN },
});

socket.on('connect', () => {
  socket.emit('room:subscribe', { airport: 'KJFK' }, (ack) => console.log(ack));
});

socket.on('risk:acknowledged', (e) => console.log('risk:acknowledged', e));
socket.on('gate:status-updated', (e) => console.log('gate:status-updated', e));
socket.on('disruption:propagated', (e) => console.log('disruption:propagated', e));
```
