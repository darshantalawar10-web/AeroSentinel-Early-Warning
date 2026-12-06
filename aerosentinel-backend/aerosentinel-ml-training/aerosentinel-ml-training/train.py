"""Training script for AeroSentinel ML models on the cleaned Indian aviation & weather dataset."""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import IsolationForest, RandomForestClassifier, RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    f1_score,
    mean_absolute_error,
    r2_score,
    root_mean_squared_error,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "Dataset_cleaned.csv"
ARTIFACTS_DIR = BASE_DIR / "artifacts"

CATEGORICAL_FEATURES = [
    "origin",
    "destination",
    "airline",
    "weather_desc",
]

NUMERIC_FEATURES = [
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

FEATURE_NAMES = CATEGORICAL_FEATURES + NUMERIC_FEATURES
assert len(FEATURE_NAMES) == 19, f"Expected 19 live-available features, got {len(FEATURE_NAMES)}"
TARGET_DELAY = "delay_min"
TARGET_RISK = "risk_level"


def build_preprocessor() -> ColumnTransformer:
    """Create a fresh preprocessing ColumnTransformer for the 19 live-available pre-flight features."""
    numeric_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
        ]
    )
    categorical_transformer = Pipeline(
        steps=[
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]
    )
    return ColumnTransformer(
        transformers=[
            ("num", numeric_transformer, NUMERIC_FEATURES),
            ("cat", categorical_transformer, CATEGORICAL_FEATURES),
        ],
        remainder="drop",
    )


def main() -> None:
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"Training dataset not found at {DATA_PATH}")

    df = pd.read_csv(DATA_PATH)
    expected_cols = set(FEATURE_NAMES + [TARGET_DELAY, TARGET_RISK])
    missing_cols = expected_cols - set(df.columns)
    if missing_cols:
        raise ValueError(f"Dataset is missing expected columns: {sorted(missing_cols)}")

    print(f"Loaded dataset: {DATA_PATH} ({len(df)} rows, {len(df.columns)} columns, {int(df.isna().sum().sum())} nulls)")

    X = df[FEATURE_NAMES].copy()
    y_delay = df[TARGET_DELAY].astype(float)
    y_risk = df[TARGET_RISK].astype(str)

    (
        X_train,
        X_test,
        y_delay_train,
        y_delay_test,
        y_risk_train,
        y_risk_test,
    ) = train_test_split(
        X,
        y_delay,
        y_risk,
        test_size=0.2,
        stratify=y_risk,
        random_state=42,
    )
    print(f"Train/test split: {len(X_train)} train rows / {len(X_test)} validation rows")

    # 1. Delay Regression Pipeline
    delay_pipeline = Pipeline(
        steps=[
            ("preprocessor", build_preprocessor()),
            (
                "model",
                RandomForestRegressor(
                    n_estimators=150,
                    max_depth=16,
                    min_samples_leaf=4,
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    delay_pipeline.fit(X_train, y_delay_train)
    delay_preds = delay_pipeline.predict(X_test)
    delay_mae = float(mean_absolute_error(y_delay_test, delay_preds))
    delay_rmse = float(root_mean_squared_error(y_delay_test, delay_preds))
    delay_r2 = float(r2_score(y_delay_test, delay_preds))
    print("\n--- delay_rf_v1 Validation Metrics ---")
    print(f"MAE:  {delay_mae:.4f} min")
    print(f"RMSE: {delay_rmse:.4f} min")
    print(f"R2:   {delay_r2:.4f}")

    # 2. Risk Classification Pipeline
    risk_pipeline = Pipeline(
        steps=[
            ("preprocessor", build_preprocessor()),
            (
                "model",
                RandomForestClassifier(
                    n_estimators=150,
                    max_depth=14,
                    class_weight="balanced",
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    risk_pipeline.fit(X_train, y_risk_train)
    risk_preds = risk_pipeline.predict(X_test)
    risk_acc = float(accuracy_score(y_risk_test, risk_preds))
    risk_macro_f1 = float(f1_score(y_risk_test, risk_preds, average="macro"))
    risk_report_text = classification_report(y_risk_test, risk_preds, digits=4)
    risk_report_dict = classification_report(y_risk_test, risk_preds, output_dict=True)
    print("\n--- risk_rf_v1 Validation Metrics ---")
    print(f"Accuracy: {risk_acc:.4f}")
    print(f"Macro F1: {risk_macro_f1:.4f}")
    print("Classification Report:\n" + risk_report_text)

    # 3. Anomaly Detection Pipeline
    anomaly_pipeline = Pipeline(
        steps=[
            ("preprocessor", build_preprocessor()),
            (
                "model",
                IsolationForest(
                    n_estimators=150,
                    contamination=0.05,
                    random_state=42,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    anomaly_pipeline.fit(X_train)
    anomaly_preds = anomaly_pipeline.predict(X_test)
    is_outlier = anomaly_preds == -1

    normal_mask = y_delay_test <= 15
    severe_mask = y_delay_test > 45
    normal_outlier_rate = float(np.mean(is_outlier[normal_mask])) if normal_mask.any() else 0.0
    severe_outlier_rate = float(np.mean(is_outlier[severe_mask])) if severe_mask.any() else 0.0
    overall_outlier_rate = float(np.mean(is_outlier))

    print("\n--- anomaly_if_v1 Validation Metrics ---")
    print(
        f"Normal rows (delay_min <= 15, n={int(normal_mask.sum())}) outlier rate: "
        f"{normal_outlier_rate * 100:.2f}%"
    )
    print(
        f"Severely delayed rows (delay_min > 45, n={int(severe_mask.sum())}) outlier rate: "
        f"{severe_outlier_rate * 100:.2f}%"
    )
    print(f"Overall validation outlier rate: {overall_outlier_rate * 100:.2f}%")

    # 4. Export Artifacts & Metadata
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(delay_pipeline, ARTIFACTS_DIR / "delay_rf_v1.joblib")
    joblib.dump(risk_pipeline, ARTIFACTS_DIR / "risk_rf_v1.joblib")
    joblib.dump(anomaly_pipeline, ARTIFACTS_DIR / "anomaly_if_v1.joblib")

    metadata = {
        "model_version": "2.1.0-indian-aviation-live19",
        "data_source": "Indian Domestic Flight & Weather Dataset (Cleaned)",
        "synthetic_training": False,
        "training_rows": int(len(df)),
        "train_split_rows": int(len(X_train)),
        "validation_split_rows": int(len(X_test)),
        "feature_count": len(FEATURE_NAMES),
        "feature_names": FEATURE_NAMES,
        "categorical_features": CATEGORICAL_FEATURES,
        "numeric_features": NUMERIC_FEATURES,
        "dropped_static_commercial_features": [
            "passenger_load_factor",
            "airline_rating",
            "airport_rating",
            "market_share",
            "otp_index",
        ],
        "risk_classes": [str(c) for c in risk_pipeline.named_steps["model"].classes_],
        "sklearn_version": sklearn.__version__,
        "validation_metrics": {
            "delay_rf_v1": {
                "mae": round(delay_mae, 4),
                "rmse": round(delay_rmse, 4),
                "r2": round(delay_r2, 4),
            },
            "risk_rf_v1": {
                "accuracy": round(risk_acc, 4),
                "macro_f1": round(risk_macro_f1, 4),
                "classification_report": risk_report_dict,
            },
            "anomaly_if_v1": {
                "normal_delay_le_15_count": int(normal_mask.sum()),
                "normal_delay_le_15_outlier_rate": round(normal_outlier_rate, 4),
                "severe_delay_gt_45_count": int(severe_mask.sum()),
                "severe_delay_gt_45_outlier_rate": round(severe_outlier_rate, 4),
                "overall_validation_outlier_rate": round(overall_outlier_rate, 4),
            },
        },
    }

    metadata_path = ARTIFACTS_DIR / "model_metadata.json"
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(f"\nSaved 3 model pipelines and metadata to {ARTIFACTS_DIR}")


if __name__ == "__main__":
    main()
