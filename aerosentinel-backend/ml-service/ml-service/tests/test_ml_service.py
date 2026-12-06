from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models_manager import EXPECTED_FEATURE_NAMES, MLModelManager, normalize_live_features


def test_ml_health():
    with TestClient(app) as client:
        res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["stateless"] is True
    assert body["syntheticTrainingOnly"] is False
    assert body["modelMetadata"]["data_source"] == "Indian Domestic Flight & Weather Dataset (Cleaned)"
    assert body["modelMetadata"]["training_rows"] == 10634
    assert body["modelMetadata"]["feature_count"] == 19
    assert len(body["models"]) == 3
    for model in body["models"]:
        assert model["ready"] is True
        assert model["syntheticTraining"] is False
        assert model["trainingRows"] == 10634


def test_predict_delay_indian_flight_weather():
    with TestClient(app) as client:
        res = client.post(
            "/predict-delay",
            json={
                "flightId": "AI-865",
                "airport": "VIDP",
                "weatherSeverity": "severe",
                "windSpeedKts": 22,
                "visibilityKm": 2.0,
                "scheduledDepartureHour": 19,
                "gateOverlapMinutes": 25,
                "destination": "HYD",
                "airline": "Air India",
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["flightId"] == "AI-865"
    assert isinstance(body["predictedDelayMinutes"], int)
    assert body["predictedDelayMinutes"] >= 0
    assert body["delayClass"] in ("on_time", "minor_delay", "delayed", "severe_delay")
    assert 0.55 <= body["probability"] <= 0.97
    assert body["featuresUsed"]["mappedModelFeatures"]["origin"] == "DEL"
    assert body["featuresUsed"]["mappedModelFeatures"]["destination"] == "HYD"
    assert len(body["featuresUsed"]["mappedModelFeatures"]) == 19
    assert set(body["featuresUsed"]["mappedModelFeatures"].keys()) == set(EXPECTED_FEATURE_NAMES)
    assert body["modelMetadata"]["syntheticTraining"] is False
    assert body["modelMetadata"]["trainingProvenance"] == "historical"
    assert body["modelMetadata"]["featureCount"] == 19
    assert body["modelMetadata"]["source"] == "ml"
    assert body["modelMetadata"]["trainingRows"] == 10634


def test_predict_delay_si_unit_normalization_and_wmo_code():
    with TestClient(app) as client:
        res = client.post(
            "/predict-delay",
            json={
                "flightId": "IGO642",
                "airport": "VOBL",
                "destination": "VIDP",
                "airline": "IGO642",
                "visibility": 10000,
                "visibilityUnit": "m",
                "windSpeed": 15,
                "windSpeedUnit": "ms",
                "pressure": 101200,
                "pressureUnit": "pa",
                "distance": 1736000,
                "distanceUnit": "m",
                "precipitation": 0.5,
                "precipUnit": "in",
                "weatherCode": 80,
                "scheduledDepartureHour": 14,
            },
        )
    assert res.status_code == 200
    body = res.json()
    mapped = body["featuresUsed"]["mappedModelFeatures"]
    assert len(mapped) == 19
    assert mapped["origin"] == "BLR"
    assert mapped["destination"] == "DEL"
    assert mapped["airline"] == "Indigo"
    assert mapped["visibility_km"] == 10.0
    assert mapped["wind_speed_kmh"] == 54.0
    assert mapped["pressure_hpa"] == 1012.0
    assert mapped["distance_km"] == 1736.0
    assert mapped["precip_mm"] == 12.7
    assert mapped["weather_desc"] == "Light rain shower"
    assert body["modelMetadata"]["syntheticTraining"] is False
    assert body["modelMetadata"]["featureCount"] == 19


def test_normalize_live_features_auto_units_callsigns_and_clamping():
    features = normalize_live_features(
        {
            "airport": "VABB",
            "destination": "VOMM",
            "airline": "AIC865",
            "visibilityKm": 10000,  # auto-detect meters > 50
            "pressureHpa": 101500,  # auto-detect Pa > 50000
            "distanceKm": 1030000,  # auto-detect meters > 10000
            "windSpeed": 30,
            "windSpeedUnit": "mph",
            "weatherCode": 95,
            "humidityPct": 140,  # clamp to 100
        },
        mode="delay",
    )
    assert len(features) == 19
    assert features["origin"] == "BOM"
    assert features["destination"] == "MAA"
    assert features["airline"] == "Air India"
    assert features["visibility_km"] == 10.0
    assert features["pressure_hpa"] == 1015.0
    assert features["distance_km"] == 1030.0
    assert features["wind_speed_kmh"] == 48.28
    assert features["weather_desc"] == "Thundery outbreaks possible"
    assert features["humidity_pct"] == 100.0

    # Other unit conversions and callsign prefixes
    sm_nm_inhg = normalize_live_features(
        {
            "airport": "VECC",
            "airline": "VTI301",
            "visibility": 5,
            "visibilityUnit": "sm",
            "distance": 500,
            "distanceUnit": "nm",
            "pressure": 29.92,
            "pressureUnit": "inhg",
            "weatherCode": 45,
        },
        mode="risk",
    )
    assert sm_nm_inhg["origin"] == "CCU"
    assert sm_nm_inhg["airline"] == "Vistara"
    assert sm_nm_inhg["visibility_km"] == 8.047
    assert sm_nm_inhg["distance_km"] == 926.0
    assert sm_nm_inhg["pressure_hpa"] == 1013.21
    assert sm_nm_inhg["weather_desc"] == "Mist"


def test_predict_risk_indian_hub_and_anomaly():
    with TestClient(app) as client:
        res = client.post(
            "/predict-risk",
            json={
                "airport": "VABB",
                "category": "weather",
                "weatherScore": 90,
                "gateOverlapMinutes": 28,
                "holdingFlights": 4,
                "destination": "DEL",
                "airline": "Air India",
            },
        )
    assert res.status_code == 200
    body = res.json()
    assert body["predictedSeverity"] in ("low", "medium", "high", "critical")
    assert 0.0 <= body["probability"] <= 1.0
    assert 5 <= body["compositeScore"] <= 99
    assert isinstance(body["anomalyFlag"], bool)
    assert isinstance(body["anomalyScore"], float)
    assert body["featuresUsed"]["mappedModelFeatures"]["origin"] == "BOM"
    assert len(body["featuresUsed"]["mappedModelFeatures"]) == 19
    assert body["modelMetadata"]["syntheticTraining"] is False
    assert body["modelMetadata"]["trainingProvenance"] == "historical"
    assert body["modelMetadata"]["source"] == "ml"


def test_missing_artifacts_fails_fast(tmp_path: Path):
    manager = MLModelManager(artifact_dir=tmp_path)
    with pytest.raises(FileNotFoundError, match="Missing required trained ML artifacts"):
        manager.ensure_loaded()


def test_predict_validation_rejects_missing_and_invalid_inputs():
    with TestClient(app) as client:
        missing_delay = client.post("/predict-delay", json={})
        assert missing_delay.status_code == 422

        invalid_delay = client.post(
            "/predict-delay",
            json={
                "airport": "X",
                "weatherSeverity": "hurricane",
                "windSpeedKts": -5,
            },
        )
        assert invalid_delay.status_code == 422

        missing_risk = client.post("/predict-risk", json={})
        assert missing_risk.status_code == 422

        invalid_risk = client.post(
            "/predict-risk",
            json={
                "airport": "VOBL",
                "weatherScore": 150,
                "holdingFlights": -1,
            },
        )
        assert invalid_risk.status_code == 422
