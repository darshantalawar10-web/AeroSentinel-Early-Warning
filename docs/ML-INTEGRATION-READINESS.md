# Bengaluru Historical-Data ML Integration Readiness

Status: preparation only. The Bengaluru historical-data model is being trained outside
this workspace and is not integrated, evaluated, or represented by the existing synthetic
models. No model outputs or input features are inferred here.

## Current data modes

`dataMode` (`demo` or `live`) is separate from `VITE_API_MODE` (`mock` or `api`).

| Selection | Current behavior |
| --- | --- |
| Demo Scenario + mock API mode (the default) | Loads the local mock-provider datasets and presents them as simulated demo data. |
| Demo Scenario + API mode | Loads the ordinary Node API datasets through `apiClient`; the mode selector does not itself establish that those records are historical training data. Confirm their provenance before using them as model inputs. |
| Live Data | Clears the demo operational collections and loads provider-specific data. OpenSky telemetry is fetched separately from `GET /api/flights/live`. Weather can be explicitly requested from Open-Meteo. Demo flights, risks, gates, alerts, and analytics are not substituted for missing live data. |

The Overview Dashboard and Flight Network have dedicated Live Data views. Other pages
omit unsupported simulated content or display provider-only results. `selectOperationalDataset`
returns empty operational collections in `live` mode; in `demo` mode it returns the selected
dataset unchanged.

## Existing ML service and frontend path

The current Python service is a synthetic baseline, not the Bengaluru model:

- FastAPI runs as a separate service; the Node backend defaults `ML_SERVICE_URL` to
  `http://localhost:8001` and `ML_TIMEOUT_MS` to 2500.
- The service advertises `GET /health`, `POST /predict-delay`, and `POST /predict-risk`.
- Its artifacts are `delay_rf_v1.joblib`, `risk_rf_v1.joblib`, and `anomaly_if_v1.joblib`.
  The manager loads these artifacts, or trains synthetic baselines when they are absent.
  No training command or model regeneration was run for this review.
- Health and prediction metadata identify the existing models as synthetic. The current
  delay model's feature columns are `weather_code`, `wind_kts`, `visibility_km`, `dep_hour`,
  and `gate_overlap`. The risk classifier and anomaly detector use `category_code`,
  `weather_score`, `gate_overlap`, and `holding_flights`. These are current baseline
  implementation details, not assumptions about the Bengaluru model.

### Current FastAPI request/response contract

`GET /health` returns `status`, `service`, `stateless`, `syntheticTrainingOnly`, and a
`models` array containing each model's `name`, `algorithm`, `version`,
`syntheticTraining`, and `ready` state.

`POST /predict-delay` request:

| Field | Current validation/default |
| --- | --- |
| `flightId` | Optional string |
| `airport` | Required string, 3-4 characters |
| `weatherSeverity` | `normal`, `advisory`, `warning`, or `severe`; default `normal` |
| `windSpeedKts` | 0-150; default 12 |
| `visibilityKm` | 0-50; default 10 |
| `scheduledDepartureHour` | Integer 0-23; default 12 |
| `gateOverlapMinutes` | Integer 0-240; default 0 |

Response: optional `flightId`, `predictedDelayMinutes`, `delayClass` (`on_time`,
`minor_delay`, `delayed`, `severe_delay`), `probability`, `featuresUsed`, and
`modelMetadata` (`name`, `version`, `syntheticTraining`, `source`, `disclaimer`).

`POST /predict-risk` request:

| Field | Current validation/default |
| --- | --- |
| `airport` | Required string, 3-4 characters |
| `category` | `weather`, `technical`, `crew`, or `airspace`; default `weather` |
| `weatherScore` | 0-100; default 25 |
| `gateOverlapMinutes` | Integer 0-240; default 0 |
| `holdingFlights` | Integer 0-50; default 0 |

Response: `predictedSeverity`, `probability`, `compositeScore`, `anomalyFlag`,
`anomalyScore`, `featuresUsed`, and `modelMetadata` as above.

The frontend already has typed `apiProvider.predictDelay()`, `predictRisk()`, and
`getAiHealth()` methods. They call the authenticated Node routes
`POST /api/ai/predict-delay`, `POST /api/ai/predict-risk`, and `GET /api/ai/health`
using `VITE_API_BASE_URL`; those routes proxy to FastAPI. No frontend page currently calls
these methods. No `VITE_ML_API_BASE_URL` or direct browser-to-FastAPI integration is present.

Important proxy behavior: when FastAPI is unavailable, the Node delay/risk routes return
deterministic rule-based fallback results with `modelMetadata.source = "rule-fallback"`.
The Node service also persists prediction audit records and currently hard-codes
`syntheticTraining: true`. Therefore a successful HTTP response alone does not prove that
the requested trained model produced it. The frontend response types likewise currently
declare `syntheticTraining: true`.

## Bengaluru model contract: not yet supplied

The following is a placeholder checklist, **not an implemented request schema**. The
field names in this illustrative envelope are not agreed:

```json
{
  "airport": "TBD",
  "asOfUtc": "TBD",
  "historyWindow": "TBD",
  "features": {
    "TBD": "TBD"
  }
}
```

Required request details:

- Prediction task and target/label: **TBD**
- Bengaluru identifier convention (the application currently identifies its hub as
  `VOBL`; whether the model expects `VOBL`, `BLR`, coordinates, or another key): **TBD**
- Required feature names, types, units, category encodings, and allowed ranges: **TBD**
- Historical granularity, lookback window, prediction horizon, and cutoff/as-of semantics:
  **TBD**
- Timezone convention and daylight/time-boundary handling: **TBD**; application timestamps
  are exchanged in UTC.
- Preprocessing, imputation, normalization, categorical encoding, and whether those
  transforms are bundled with the artifact: **TBD**
- Required/optional fields and behavior for missing, partial, invalid, or stale inputs:
  **TBD**
- Output target, units/class labels, horizon, probability meaning/calibration, and
  thresholds: **TBD**
- Artifact format, model name/version, inference route, runtime dependencies, and expected
  latency: **TBD**
- Training-data source/provenance, date range, validation metrics, leakage checks, known
  limitations, and refresh/version policy: **TBD**

Illustrative response envelope (all model-specific values remain **TBD**):

```json
{
  "prediction": "TBD",
  "targetUnit": "TBD",
  "horizon": "TBD",
  "probability": "TBD",
  "modelMetadata": {
    "name": "TBD",
    "version": "TBD",
    "trainingDataVersion": "TBD"
  },
  "inputStatus": "TBD"
}
```

Do not map the Bengaluru model onto the existing delay/risk schemas until the training
contract confirms that its target and features match. In particular, the existing
`syntheticTraining: true` response typing, persistence value, fallback behavior, and
disclaimers need an explicit design decision before a non-synthetic model is presented.

## Future Overview Dashboard placement and source separation

`OverviewDashboard` has a provider-only early-return branch for Live Data and a separate
Demo Scenario dashboard. A future experimental panel can sit after the mode/context
heading and before the operational KPI strip, visually separated from operational counts,
alerts, and charts. To show it in both modes, render the panel as a separate section in each
mode (or extract a shared wrapper); do not merge predictions into the live telemetry or
demo risk/flight collections.

The panel should carry its own explicit experimental label and model/source metadata.
Its state should be independent of `flights`, `risks`, `analytics`, and live provider
state. The existing app structure supports this separation, but no Bengaluru prediction
panel, request, or output currently exists.

## Integration tests to add when the model contract is available

- Contract tests for required fields, types, ranges, units, categorical values, and response
  metadata against the actual artifact/service.
- Bengaluru airport-code mapping and feature-construction tests from approved source
  records; verify missing columns are not silently defaulted.
- Missing, partial, invalid, stale, and out-of-window input tests, including the agreed
  behavior (reject, mark unavailable, or explicitly documented fallback).
- Timestamp/window boundary and UTC serialization tests.
- Model-health, timeout, malformed-response, and unavailable-service tests that distinguish
  model output from rule fallback.
- Prediction panel tests for loading/error/stale states and correct model/version/source
  labeling; verify predictions do not alter demo metrics or live provider status.
- End-to-end test that compares the constructed request and returned output to the
  training laptop's approved contract and a known validation fixture.

## Information needed from the training laptop

Provide the target/task, feature dictionary and units, Bengaluru code mapping, input
window/horizon, missing/stale policy, preprocessing bundle, serialized artifact and
dependency versions, request/response examples, model/version and training-data metadata,
validation results, and intended inference URL/availability expectations. Until these are
available, every Bengaluru-specific feature, target, threshold, freshness rule, and model
output remains **TBD**.
