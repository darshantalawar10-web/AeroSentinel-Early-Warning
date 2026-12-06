# AeroSentinel — Aviation Operational Risk Intelligence & Early Warning Platform

> **SIMULATED / DEMO DATA — NOT REAL PREDICTIONS.**
> All flight telemetry, gate schedules, meteorological advisories, risk scores, and impact cascades included in this repository are simulated JSON datasets for operational UI/UX demonstration and backend integration readiness.

---

## 1. Tech Stack

- **Framework**: React 19 + TypeScript + Vite 8
- **Styling**: Tailwind CSS v4 (dark navy `#071028` control center theme + optional light mode toggle)
- **Routing**: React Router v7 (code-split routes via `React.lazy` & `Suspense`)
- **Data Visualization**: Recharts v3
- **Geospatial Maps**: Leaflet + React Leaflet v5
- **Causal Graphs**: React Flow (`@xyflow/react` v13) + `html-to-image` (PNG/SVG snapshot export)
- **Icons**: Lucide React

---

## 2. Quickstart & Local Development

### Install Dependencies
```bash
npm install
```

### Run Development Server
```bash
npm run dev
```
Opens at `http://localhost:3000`.

### Type Check & Lint
```bash
npm run lint
```

### Production Build & Preview
```bash
npm run build
npm run preview
```

---

## 3. Environment Variables & Switching Mock vs. Real API Mode

Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Available variables:
- `VITE_API_MODE`: `"mock"` (default, reads canonical local JSON datasets with session persistence) or `"api"` (calls REST endpoints via `src/services/apiProvider.ts`).
- `VITE_API_BASE_URL`: Base URL of your Node.js/Express or Python FastAPI backend (e.g. `http://localhost:8000/api`).

To switch to a real backend without modifying UI components:
1. Set `VITE_API_MODE=api` and `VITE_API_BASE_URL=http://localhost:8000/api` in `.env`.
2. Restart Vite (`npm run dev`). `src/services/apiClient.ts` automatically routes all data calls through `apiProvider.ts`.

The dashboard's Reference Operations Date defaults to 2026-11-30 UTC with a 24-hour window, which
shows the 34 demo flights whose scheduled intervals overlap that day. Its date and window selectors
remain functional and filter loaded records by their timestamps; they do not generate or fetch live
data. Selecting a later date can correctly show that the demo fixtures are stale or outside the
selected window.

The optional OpenSky adapter is configured in the Node backend's `.env`. Its `OPENSKY_LAMIN`,
`OPENSKY_LOMIN`, `OPENSKY_LAMAX`, and `OPENSKY_LOMAX` settings define a WGS-84 bounding box
(south latitude, west longitude, north latitude, east longitude). Defaults focus on India; they
do not guarantee complete geographic coverage or that OpenSky has a live state vector for every
aircraft in that region. In authenticated API mode, Flight Network requests the separate
`GET /flights/live` feed on page load and on manual refresh. It returns OpenSky telemetry only;
the existing `GET /flights` response and simulated demo flights remain separate.

---

## 4. Backend API Contract (Node.js / FastAPI Reference)

Implement the following REST endpoints under `VITE_API_BASE_URL`:

| Function | Method & Path | Query / Body | Response Shape |
| --- | --- | --- | --- |
| `getAirports` | `GET /airports` | — | `AirportHub[]` |
| `getFlights` | `GET /flights` | `?airport=KJFK` (optional) | `Flight[]` |
| `getLiveTelemetry` | `GET /flights/live` | — | `{ status: "live" \| "cached" \| "empty", fetchedAt, records: LiveTelemetryRecord[] }` |
| `getFlightById` | `GET /flights/:id` | — | `Flight \| null` |
| `getGates` | `GET /gates` | `?airport=KJFK` (optional) | `Gate[]` |
| `getRisks` | `GET /risks` | `?airport=KJFK` (optional) | `RiskEvent[]` |
| `getWeather` | `GET /weather` | `?airport=VOBL` (optional), `&live=true` only when explicitly requested | `WeatherObservation[]` |
| Weather forecast | `GET /weather/forecast` | `?airport=VOBL&hours=24` | Forecast with `origin`, `provenance`, `fetchedAt`, and hourly points |
| Evaluate hub risk | `POST /risks/evaluate` | `{ "airport": "VOBL", "useLiveWeather": true }` to opt into Open-Meteo | Explainable rule-based score and weather source/timestamps |
| `getNotifications` | `GET /alerts` | `?airport=KJFK` (optional) | `AlertNotification[]` |
| `getCorrelationGraph` | `GET /correlation` | `?airport=KJFK` (optional) | `{ nodes: CorrelationNodeData[], edges: CorrelationEdgeData[] }` |
| `getAnalytics` | `GET /analytics` | — | `AnalyticsDataset` |
| `acknowledgeAlert` | `POST /alerts/:id/acknowledge` | `{ id, operator, note?, resolve? }` | `AlertNotification` |
| `acknowledgeRisk` | `POST /risks/:id/acknowledge` | `{ id, operator, note?, resolve? }` | `RiskEvent` |
| `proposeGateAssignment` | `POST /gates/:id/reassign` | `{ gateId, flightId, targetGateId, operator, reason }` | `{ sourceGate: Gate, targetGate: Gate }` |

Weather remains simulated/mock by default. In authenticated API mode, the Weather Monitoring
page only requests Open-Meteo when an operator selects **Refresh from Open-Meteo**; the
weather-risk control similarly sends `useLiveWeather: true` only when explicitly selected.
The ordinary `GET /weather` request reads stored observations. Provider-derived cards carry
`provenance: "open-meteo"` (or `"open-meteo-cache"`); stored observations and simulated
fallbacks are separately labeled. The backend uses its existing cache and timeout, and falls
back to stored/simulated values with their provenance if a provider response fails or is unusable.
Provider coverage is not guaranteed for every configured airport. Risk scoring remains an
explainable rule-based simulated assessment, not a trained or validated ML prediction.

---

## 5. Deployment Notes (Vercel / Netlify / Static Hosting)

1. Run `npm run build` to output static assets to `dist/`.
2. Configure SPA fallback rewrites (`/* -> /index.html`) in Vercel (`vercel.json`) or Netlify (`_redirects`) so parameterized routes like `/flights/FLT-1001` and `/risks/RSK-001` load directly.
3. Keep external API keys (map tile tokens, aviation weather API keys) on your Node.js/FastAPI backend proxy rather than embedding secrets in `VITE_*` client variables.
