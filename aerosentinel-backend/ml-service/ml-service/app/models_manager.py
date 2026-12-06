import json
import math
import os
import re
from pathlib import Path
from typing import Any, Dict, Literal, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.pipeline import Pipeline

from .schemas import (
    DelayClassLiteral,
    DelayPredictionRequest,
    DelayPredictionResponse,
    HealthModelInfo,
    ModelMetadata,
    RiskPredictionRequest,
    RiskPredictionResponse,
    RiskSeverityLiteral,
)

DEFAULT_MODEL_DIR = Path(os.getenv("MODEL_DIR", Path(__file__).resolve().parent / "artifacts"))

EXPECTED_FEATURE_NAMES = [
    "origin",
    "destination",
    "airline",
    "weather_desc",
    "distance_km",
    "wind_speed_kmh",
    "precip_mm",
    "humidity_pct",
    "visibility_km",
    "pressure_hpa",
    "cloud_cover_pct",
    "month",
    "day_of_week",
    "is_weekend",
    "dep_hour",
    "arr_hour",
    "scheduled_duration_min",
    "origin_daily_flights",
    "route_frequency",
]

ICAO_TO_IATA: Dict[str, str] = {
    "VIDP": "DEL",
    "VABB": "BOM",
    "VOBL": "BLR",
    "VOHS": "HYD",
    "VECC": "CCU",
    "VOMM": "MAA",
    "VOCI": "COK",
}

AIRLINE_CALLSIGN_MAP: Dict[str, str] = {
    "IGO": "Indigo",
    "AIC": "Air India",
    "VTI": "Vistara",
    "AXB": "Air Asia",
    "SEJ": "SpiceJet",
    "GOW": "Go Air",
}

AIRLINE_NAME_ALIASES: Dict[str, str] = {
    "INDIGO": "Indigo",
    "AIR INDIA": "Air India",
    "AIRINDIA": "Air India",
    "VISTARA": "Vistara",
    "AIR ASIA": "Air Asia",
    "AIRASIA": "Air Asia",
    "AIR ASIA INDIA": "Air Asia",
    "SPICEJET": "SpiceJet",
    "GO AIR": "Go Air",
    "GOAIR": "Go Air",
    "GO FIRST": "Go Air",
    "GOFIRST": "Go Air",
}

AIRPORT_DEFAULTS: Dict[str, Dict[str, int]] = {
    "BLR": {"origin_daily_flights": 68},
    "BOM": {"origin_daily_flights": 52},
    "CCU": {"origin_daily_flights": 28},
    "DEL": {"origin_daily_flights": 28},
}

ROUTE_DEFAULTS: Dict[Tuple[str, str], Dict[str, int]] = {
    ("BLR", "BOM"): {"distance_km": 848, "scheduled_duration_min": 105, "route_frequency": 2507},
    ("BLR", "DEL"): {"distance_km": 1736, "scheduled_duration_min": 165, "route_frequency": 2883},
    ("BOM", "DEL"): {"distance_km": 1138, "scheduled_duration_min": 130, "route_frequency": 1027},
    ("CCU", "DEL"): {"distance_km": 1312, "scheduled_duration_min": 145, "route_frequency": 2181},
    ("DEL", "HYD"): {"distance_km": 1244, "scheduled_duration_min": 130, "route_frequency": 2036},
}

NUMERIC_MEDIANS: Dict[str, float] = {
    "distance_km": 1244.0,
    "wind_speed_kmh": 12.0,
    "precip_mm": 0.0,
    "humidity_pct": 65.0,
    "visibility_km": 10.0,
    "pressure_hpa": 1013.0,
    "cloud_cover_pct": 25.0,
    "month": 11.0,
    "day_of_week": 3.0,
    "is_weekend": 0.0,
    "dep_hour": 13.0,
    "arr_hour": 12.0,
    "scheduled_duration_min": 135.0,
    "origin_daily_flights": 57.0,
    "route_frequency": 2507.0,
}

WEATHER_SEVERITY_DEFAULTS: Dict[str, Dict[str, Any]] = {
    "normal": {"weather_desc": "Clear", "precip_mm": 0.0, "humidity_pct": 55.0, "pressure_hpa": 1014.0, "cloud_cover_pct": 15.0},
    "advisory": {"weather_desc": "Partly cloudy", "precip_mm": 0.5, "humidity_pct": 72.0, "pressure_hpa": 1011.0, "cloud_cover_pct": 55.0},
    "warning": {"weather_desc": "Moderate rain", "precip_mm": 4.0, "humidity_pct": 85.0, "pressure_hpa": 1006.0, "cloud_cover_pct": 85.0},
    "severe": {"weather_desc": "Moderate or heavy rain with thunder", "precip_mm": 12.0, "humidity_pct": 92.0, "pressure_hpa": 998.0, "cloud_cover_pct": 98.0},
}


def classify_delay_minutes(delay_minutes: int) -> DelayClassLiteral:
    if delay_minutes < 10:
        return "on_time"
    if delay_minutes < 25:
        return "minor_delay"
    if delay_minutes < 60:
        return "delayed"
    return "severe_delay"


def _clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def _to_finite_float(value: Any) -> float | None:
    if value is None or isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    return num if math.isfinite(num) else None


def _normalize_airport_to_iata(code: str) -> str:
    upper = code.strip().upper()
    return ICAO_TO_IATA.get(upper, upper)


def normalize_airline_name(raw_airline: str | None) -> str:
    if not raw_airline or not raw_airline.strip():
        return "Indigo"
    cleaned = raw_airline.strip()
    upper = cleaned.upper()
    if upper in AIRLINE_CALLSIGN_MAP:
        return AIRLINE_CALLSIGN_MAP[upper]
    if upper in AIRLINE_NAME_ALIASES:
        return AIRLINE_NAME_ALIASES[upper]

    prefix_match = re.match(r"^([A-Z]{3})[\s\-]?\d+", upper)
    if prefix_match:
        prefix = prefix_match.group(1)
        if prefix in AIRLINE_CALLSIGN_MAP:
            return AIRLINE_CALLSIGN_MAP[prefix]

    return cleaned


def map_wmo_code_to_desc(weather_code: int) -> str:
    if weather_code == 0:
        return "Clear"
    if 1 <= weather_code <= 3:
        return "Partly cloudy"
    if 45 <= weather_code <= 48:
        return "Mist"
    if 51 <= weather_code <= 57:
        return "Light drizzle"
    if 61 <= weather_code <= 67:
        return "Moderate rain"
    if 71 <= weather_code <= 77:
        return "Overcast"
    if 80 <= weather_code <= 86:
        return "Light rain shower"
    if 95 <= weather_code <= 99:
        return "Thundery outbreaks possible"
    return "Partly cloudy"


def _weather_from_score(score: float) -> Dict[str, Any]:
    if score < 30:
        return {
            "weather_desc": "Clear",
            "wind_speed_kmh": 10.0,
            "precip_mm": 0.0,
            "humidity_pct": 50.0,
            "visibility_km": 10.0,
            "pressure_hpa": 1014.0,
            "cloud_cover_pct": 15.0,
        }
    if score < 55:
        return {
            "weather_desc": "Partly cloudy",
            "wind_speed_kmh": 15.0,
            "precip_mm": 1.0,
            "humidity_pct": 70.0,
            "visibility_km": 8.0,
            "pressure_hpa": 1011.0,
            "cloud_cover_pct": 55.0,
        }
    if score < 75:
        return {
            "weather_desc": "Heavy rain",
            "wind_speed_kmh": 24.0,
            "precip_mm": 8.0,
            "humidity_pct": 88.0,
            "visibility_km": 4.0,
            "pressure_hpa": 1004.0,
            "cloud_cover_pct": 85.0,
        }
    return {
        "weather_desc": "Moderate or heavy rain with thunder",
        "wind_speed_kmh": 32.0,
        "precip_mm": 18.0,
        "humidity_pct": 94.0,
        "visibility_km": 2.0,
        "pressure_hpa": 996.0,
        "cloud_cover_pct": 98.0,
    }


def _convert_visibility_km(raw_value: Any, unit: str | None) -> float | None:
    num = _to_finite_float(raw_value)
    if num is None or num < 0:
        return None
    normalized_unit = unit.strip().lower() if isinstance(unit, str) else None
    if normalized_unit == "m":
        km = num / 1000.0
    elif normalized_unit == "sm":
        km = num * 1.60934
    elif normalized_unit == "km":
        km = num
    else:
        km = num / 1000.0 if num > 50.0 else num
    return round(_clamp(km, 0.05, 50.0), 3)


def _convert_wind_speed_kmh(raw_value: Any, unit: str | None) -> float | None:
    num = _to_finite_float(raw_value)
    if num is None or num < 0:
        return None
    normalized_unit = unit.strip().lower() if isinstance(unit, str) else "kmh"
    if normalized_unit == "ms":
        kmh = num * 3.6
    elif normalized_unit in ("kts", "kt"):
        kmh = num * 1.852
    elif normalized_unit == "mph":
        kmh = num * 1.60934
    else:
        kmh = num
    return round(_clamp(kmh, 0.0, 250.0), 2)


def _convert_distance_km(raw_value: Any, unit: str | None) -> float | None:
    num = _to_finite_float(raw_value)
    if num is None or num <= 0:
        return None
    normalized_unit = unit.strip().lower() if isinstance(unit, str) else None
    if normalized_unit == "m":
        km = num / 1000.0
    elif normalized_unit == "nm":
        km = num * 1.852
    elif normalized_unit == "km":
        km = num
    else:
        km = num / 1000.0 if num > 10000.0 else num
    return round(_clamp(km, 50.0, 10000.0), 2)


def _convert_pressure_hpa(raw_value: Any, unit: str | None) -> float | None:
    num = _to_finite_float(raw_value)
    if num is None or num <= 0:
        return None
    normalized_unit = unit.strip().lower() if isinstance(unit, str) else None
    if normalized_unit == "pa":
        hpa = num / 100.0
    elif normalized_unit == "inhg":
        hpa = num * 33.8639
    elif normalized_unit == "hpa":
        hpa = num
    else:
        hpa = num / 100.0 if num > 50000.0 else num
    return round(_clamp(hpa, 850.0, 1100.0), 2)


def _convert_precip_mm(raw_value: Any, unit: str | None) -> float | None:
    num = _to_finite_float(raw_value)
    if num is None or num < 0:
        return None
    normalized_unit = unit.strip().lower() if isinstance(unit, str) else "mm"
    mm = num * 25.4 if normalized_unit == "in" else num
    return round(_clamp(mm, 0.0, 500.0), 2)


def normalize_live_features(
    payload: DelayPredictionRequest | RiskPredictionRequest | Dict[str, Any],
    *,
    mode: Literal["delay", "risk"] = "delay",
) -> Dict[str, Any]:
    """Deterministically normalize live SI/aviation inputs into the 19 canonical model features."""
    data = payload.model_dump() if hasattr(payload, "model_dump") else dict(payload)

    airport = str(data.get("airport") or "DEL")
    orig_code = _normalize_airport_to_iata(str(data.get("origin") or airport))
    if data.get("destination"):
        dest_code = _normalize_airport_to_iata(str(data["destination"]))
    else:
        dest_code = "HYD" if orig_code == "DEL" else "DEL"

    selected_airline = normalize_airline_name(data.get("airline"))
    airport_stats = AIRPORT_DEFAULTS.get(orig_code, {"origin_daily_flights": int(NUMERIC_MEDIANS["origin_daily_flights"])})
    route_stats = ROUTE_DEFAULTS.get(
        (orig_code, dest_code),
        {
            "distance_km": int(NUMERIC_MEDIANS["distance_km"]),
            "scheduled_duration_min": int(NUMERIC_MEDIANS["scheduled_duration_min"]),
            "route_frequency": int(NUMERIC_MEDIANS["route_frequency"]),
        },
    )

    if mode == "delay":
        wx_defaults = WEATHER_SEVERITY_DEFAULTS.get(
            str(data.get("weatherSeverity") or "normal"),
            WEATHER_SEVERITY_DEFAULTS["normal"],
        )
        raw_dep_hour = data.get("scheduledDepartureHour")
        dep_hour_val = _to_finite_float(raw_dep_hour if raw_dep_hour is not None else 12)
    else:
        score_val = _to_finite_float(data.get("weatherScore"))
        wx_defaults = _weather_from_score(score_val if score_val is not None else 25.0)
        raw_dep_hour = data.get("depHour")
        dep_hour_val = _to_finite_float(raw_dep_hour if raw_dep_hour is not None else NUMERIC_MEDIANS["dep_hour"])

    dep_hour = int(_clamp(round(dep_hour_val if dep_hour_val is not None else NUMERIC_MEDIANS["dep_hour"]), 0, 23))

    duration_val = _to_finite_float(data.get("scheduledDurationMin"))
    duration = int(
        _clamp(
            round(duration_val if duration_val is not None else route_stats["scheduled_duration_min"]),
            15,
            1500,
        )
    )

    arr_hour_val = _to_finite_float(data.get("arrHour"))
    if arr_hour_val is not None:
        arr_hour = int(_clamp(round(arr_hour_val), 0, 23))
    else:
        arr_hour = int((dep_hour + round(duration / 60)) % 24)

    month_val = _to_finite_float(data.get("month"))
    month = int(_clamp(round(month_val if month_val is not None else NUMERIC_MEDIANS["month"]), 1, 12))

    dow_val = _to_finite_float(data.get("dayOfWeek"))
    dow = int(_clamp(round(dow_val if dow_val is not None else NUMERIC_MEDIANS["day_of_week"]), 0, 6))

    weekend_val = _to_finite_float(data.get("isWeekend"))
    is_weekend = int(_clamp(round(weekend_val), 0, 1)) if weekend_val is not None else (1 if dow >= 5 else 0)

    gate_overlap = int(_clamp(round(_to_finite_float(data.get("gateOverlapMinutes")) or 0), 0, 240))
    holding_flights = int(_clamp(round(_to_finite_float(data.get("holdingFlights")) or 0), 0, 50))

    origin_flights_val = _to_finite_float(data.get("originDailyFlights"))
    if origin_flights_val is not None:
        origin_daily_flights = int(_clamp(round(origin_flights_val), 1, 1000))
    else:
        origin_daily_flights = int(airport_stats["origin_daily_flights"])
        if mode == "delay" and gate_overlap > 0:
            origin_daily_flights = min(136, origin_daily_flights + int(round(gate_overlap * 0.8)))
        elif mode == "risk":
            congestion_boost = int(holding_flights * 8 + round(gate_overlap * 0.5))
            origin_daily_flights = min(136, origin_daily_flights + congestion_boost)

    route_freq_val = _to_finite_float(data.get("routeFrequency"))
    route_frequency = int(
        _clamp(round(route_freq_val if route_freq_val is not None else route_stats["route_frequency"]), 1, 10000)
    )

    # Distance: unit-suffixed/explicit distance overrides distanceKm, then route default
    distance_km = _convert_distance_km(data.get("distance"), data.get("distanceUnit"))
    if distance_km is None:
        distance_km = _convert_distance_km(data.get("distanceKm"), data.get("distanceUnit"))
    if distance_km is None:
        distance_km = float(route_stats["distance_km"])

    # Visibility: explicit `visibility` (+ unit) overrides `visibilityKm`, then mode default
    visibility_km = _convert_visibility_km(data.get("visibility"), data.get("visibilityUnit"))
    if visibility_km is None:
        visibility_km = _convert_visibility_km(data.get("visibilityKm"), data.get("visibilityUnit"))
    if visibility_km is None:
        visibility_km = float(wx_defaults.get("visibility_km", NUMERIC_MEDIANS["visibility_km"]))

    # Wind speed: explicit `windSpeed` (+ unit) overrides `windSpeedKmh` / `windSpeedKts`, then mode default
    wind_speed_kmh = _convert_wind_speed_kmh(data.get("windSpeed"), data.get("windSpeedUnit"))
    if wind_speed_kmh is None and data.get("windSpeedKmh") is not None:
        wind_speed_kmh = _convert_wind_speed_kmh(data.get("windSpeedKmh"), "kmh")
    if wind_speed_kmh is None and data.get("windSpeedKts") is not None:
        wind_speed_kmh = _convert_wind_speed_kmh(data.get("windSpeedKts"), "kts")
    if wind_speed_kmh is None:
        wind_speed_kmh = float(wx_defaults.get("wind_speed_kmh", NUMERIC_MEDIANS["wind_speed_kmh"]))

    # Pressure: explicit `pressure` (+ unit) overrides `pressureHpa`, then mode default
    pressure_hpa = _convert_pressure_hpa(data.get("pressure"), data.get("pressureUnit"))
    if pressure_hpa is None:
        pressure_hpa = _convert_pressure_hpa(data.get("pressureHpa"), data.get("pressureUnit"))
    if pressure_hpa is None:
        pressure_hpa = float(wx_defaults.get("pressure_hpa", NUMERIC_MEDIANS["pressure_hpa"]))

    # Precipitation: explicit `precipitation` (+ unit) overrides `precipMm`, then mode default
    precip_mm = _convert_precip_mm(data.get("precipitation"), data.get("precipUnit"))
    if precip_mm is None:
        precip_mm = _convert_precip_mm(data.get("precipMm"), data.get("precipUnit"))
    if precip_mm is None:
        precip_mm = float(wx_defaults.get("precip_mm", NUMERIC_MEDIANS["precip_mm"]))

    humidity_val = _to_finite_float(data.get("humidityPct"))
    humidity_pct = round(
        _clamp(humidity_val if humidity_val is not None else float(wx_defaults["humidity_pct"]), 0.0, 100.0),
        2,
    )

    cloud_val = _to_finite_float(data.get("cloudCoverPct"))
    cloud_cover_pct = round(
        _clamp(cloud_val if cloud_val is not None else float(wx_defaults["cloud_cover_pct"]), 0.0, 100.0),
        2,
    )

    raw_desc = data.get("weatherDesc")
    raw_code = _to_finite_float(data.get("weatherCode"))
    if isinstance(raw_desc, str) and raw_desc.strip():
        weather_desc = raw_desc.strip()
    elif raw_code is not None:
        weather_desc = map_wmo_code_to_desc(int(_clamp(round(raw_code), 0, 99)))
    else:
        weather_desc = str(wx_defaults["weather_desc"])

    normalized = {
        "origin": orig_code,
        "destination": dest_code,
        "airline": selected_airline,
        "weather_desc": weather_desc,
        "distance_km": float(distance_km),
        "wind_speed_kmh": float(wind_speed_kmh),
        "precip_mm": float(precip_mm),
        "humidity_pct": float(humidity_pct),
        "visibility_km": float(visibility_km),
        "pressure_hpa": float(pressure_hpa),
        "cloud_cover_pct": float(cloud_cover_pct),
        "month": month,
        "day_of_week": dow,
        "is_weekend": is_weekend,
        "dep_hour": dep_hour,
        "arr_hour": arr_hour,
        "scheduled_duration_min": duration,
        "origin_daily_flights": origin_daily_flights,
        "route_frequency": route_frequency,
    }
    return {col: normalized[col] for col in EXPECTED_FEATURE_NAMES}


class MLModelManager:
    def __init__(self, artifact_dir: Path = DEFAULT_MODEL_DIR) -> None:
        self.artifact_dir = artifact_dir
        self.delay_model: Pipeline | None = None
        self.risk_model: Pipeline | None = None
        self.anomaly_model: Pipeline | None = None
        self.metadata: Dict[str, Any] = {}

    def _artifact_paths(self) -> Dict[str, Path]:
        return {
            "delay": self.artifact_dir / "delay_rf_v1.joblib",
            "risk": self.artifact_dir / "risk_rf_v1.joblib",
            "anomaly": self.artifact_dir / "anomaly_if_v1.joblib",
            "metadata": self.artifact_dir / "model_metadata.json",
        }

    def ensure_loaded(self) -> None:
        if (
            self.delay_model is not None
            and self.risk_model is not None
            and self.anomaly_model is not None
            and self.metadata
        ):
            return

        paths = self._artifact_paths()
        missing = [f"{key} ({path})" for key, path in paths.items() if not path.exists()]
        if missing:
            raise FileNotFoundError(
                "Missing required trained ML artifacts in "
                f"{self.artifact_dir}: {', '.join(missing)}. "
                "Run aerosentinel-ml-training/train.py and copy artifacts to ml-service/app/artifacts/."
            )

        self.delay_model = joblib.load(paths["delay"])
        self.risk_model = joblib.load(paths["risk"])
        self.anomaly_model = joblib.load(paths["anomaly"])
        self.metadata = json.loads(paths["metadata"].read_text(encoding="utf-8"))

    def _model_version(self) -> str:
        return str(self.metadata.get("model_version", "2.1.0-indian-aviation-live19"))

    def _data_source(self) -> str:
        return str(self.metadata.get("data_source", "Indian Domestic Flight & Weather Dataset (Cleaned)"))

    def _training_rows(self) -> int:
        return int(self.metadata.get("training_rows", 10634))

    def _feature_names(self) -> list[str]:
        names = self.metadata.get("feature_names")
        if isinstance(names, list) and len(names) == len(EXPECTED_FEATURE_NAMES):
            return [str(n) for n in names]
        return EXPECTED_FEATURE_NAMES

    def _to_delay_dataframe(self, req: DelayPredictionRequest) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        row = normalize_live_features(req, mode="delay")
        ordered_row = {col: row[col] for col in self._feature_names()}
        return pd.DataFrame([ordered_row]), ordered_row

    def _to_risk_dataframe(self, req: RiskPredictionRequest) -> Tuple[pd.DataFrame, Dict[str, Any]]:
        row = normalize_live_features(req, mode="risk")
        ordered_row = {col: row[col] for col in self._feature_names()}
        return pd.DataFrame([ordered_row]), ordered_row

    def predict_delay(self, req: DelayPredictionRequest) -> DelayPredictionResponse:
        self.ensure_loaded()
        assert self.delay_model is not None

        features_df, mapped_row = self._to_delay_dataframe(req)
        raw_pred = float(self.delay_model.predict(features_df)[0])
        predicted_minutes = max(0, int(round(raw_pred)))
        delay_class = classify_delay_minutes(predicted_minutes)

        # Estimate confidence from inter-tree agreement across RandomForestRegressor estimators
        preprocessor = self.delay_model.named_steps["preprocessor"]
        estimator = self.delay_model.named_steps["model"]
        transformed = preprocessor.transform(features_df)
        tree_preds = np.array([tree.predict(transformed)[0] for tree in estimator.estimators_])
        std_dev = float(np.std(tree_preds))
        probability = round(float(np.clip(0.95 - (std_dev / 60.0), 0.55, 0.97)), 2)

        delay_metrics = self.metadata.get("validation_metrics", {}).get("delay_rf_v1")

        return DelayPredictionResponse(
            flightId=req.flightId,
            predictedDelayMinutes=predicted_minutes,
            delayClass=delay_class,
            probability=probability,
            featuresUsed={
                "airport": req.airport.upper(),
                "weatherSeverity": req.weatherSeverity,
                "windSpeedKts": req.windSpeedKts,
                "visibilityKm": mapped_row["visibility_km"],
                "scheduledDepartureHour": mapped_row["dep_hour"],
                "gateOverlapMinutes": req.gateOverlapMinutes,
                **(
                    {"liveDepartureDelayMinutes": req.liveDepartureDelayMinutes}
                    if req.liveDepartureDelayMinutes is not None
                    else {}
                ),
                "mappedModelFeatures": mapped_row,
            },
            modelMetadata=ModelMetadata(
                name="delay-rf-v1",
                version=self._model_version(),
                syntheticTraining=False,
                trainingProvenance="historical",
                source="ml",
                dataSource=self._data_source(),
                trainingRows=self._training_rows(),
                featureCount=len(mapped_row),
                sklearnVersion=self.metadata.get("sklearn_version"),
                validationMetrics=delay_metrics,
            ),
        )

    def predict_risk(self, req: RiskPredictionRequest) -> RiskPredictionResponse:
        self.ensure_loaded()
        assert self.risk_model is not None and self.anomaly_model is not None

        features_df, mapped_row = self._to_risk_dataframe(req)

        probs = self.risk_model.predict_proba(features_df)[0]
        classes = [str(c) for c in self.risk_model.classes_]
        best_idx = int(np.argmax(probs))
        predicted_severity: RiskSeverityLiteral = classes[best_idx]  # type: ignore[assignment]
        probability = round(float(probs[best_idx]), 2)

        severity_weights = {"low": 25, "medium": 52, "high": 76, "critical": 94}
        composite_score = int(
            np.clip(
                round(sum(probs[i] * severity_weights.get(classes[i], 50) for i in range(len(classes)))),
                5,
                99,
            )
        )

        anomaly_pred = int(self.anomaly_model.predict(features_df)[0])
        anomaly_raw = float(self.anomaly_model.decision_function(features_df)[0])
        anomaly_flag = bool(anomaly_pred == -1 or composite_score >= 82)

        val_metrics = self.metadata.get("validation_metrics", {})
        risk_and_anomaly_metrics = {
            "risk_rf_v1": val_metrics.get("risk_rf_v1"),
            "anomaly_if_v1": val_metrics.get("anomaly_if_v1"),
        }

        return RiskPredictionResponse(
            predictedSeverity=predicted_severity,
            probability=probability,
            compositeScore=composite_score,
            anomalyFlag=anomaly_flag,
            anomalyScore=round(anomaly_raw, 4),
            featuresUsed={
                "airport": req.airport.upper(),
                "category": req.category,
                "weatherScore": req.weatherScore,
                "gateOverlapMinutes": req.gateOverlapMinutes,
                "holdingFlights": req.holdingFlights,
                "mappedModelFeatures": mapped_row,
            },
            modelMetadata=ModelMetadata(
                name="risk-rf-v1",
                version=self._model_version(),
                syntheticTraining=False,
                trainingProvenance="historical",
                source="ml",
                dataSource=self._data_source(),
                trainingRows=self._training_rows(),
                featureCount=len(mapped_row),
                sklearnVersion=self.metadata.get("sklearn_version"),
                validationMetrics=risk_and_anomaly_metrics,
            ),
        )

    def health_models(self) -> Tuple[bool, list[HealthModelInfo]]:
        self.ensure_loaded()
        version = self._model_version()
        data_source = self._data_source()
        training_rows = self._training_rows()
        val_metrics = self.metadata.get("validation_metrics", {})

        models = [
            HealthModelInfo(
                name="delay-rf-v1",
                algorithm="RandomForestRegressor",
                version=version,
                syntheticTraining=False,
                dataSource=data_source,
                trainingRows=training_rows,
                validationMetrics=val_metrics.get("delay_rf_v1"),
                ready=self.delay_model is not None,
            ),
            HealthModelInfo(
                name="risk-rf-v1",
                algorithm="RandomForestClassifier",
                version=version,
                syntheticTraining=False,
                dataSource=data_source,
                trainingRows=training_rows,
                validationMetrics=val_metrics.get("risk_rf_v1"),
                ready=self.risk_model is not None,
            ),
            HealthModelInfo(
                name="anomaly-if-v1",
                algorithm="IsolationForest",
                version=version,
                syntheticTraining=False,
                dataSource=data_source,
                trainingRows=training_rows,
                validationMetrics=val_metrics.get("anomaly_if_v1"),
                ready=self.anomaly_model is not None,
            ),
        ]
        return all(m.ready for m in models), models
