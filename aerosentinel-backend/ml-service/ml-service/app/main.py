from contextlib import asynccontextmanager
from fastapi import FastAPI

from .models_manager import MLModelManager
from .schemas import (
    DelayPredictionRequest,
    DelayPredictionResponse,
    HealthResponse,
    RiskPredictionRequest,
    RiskPredictionResponse,
)

model_manager = MLModelManager()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    model_manager.ensure_loaded()
    yield


app = FastAPI(
    title="AeroSentinel ML Inference Service",
    description=(
        "Stateless FastAPI + Scikit-learn microservice for delay regression, "
        "risk classification, and operational anomaly detection trained on cleaned Indian aviation & weather data."
    ),
    version="2.0.0",
    lifespan=lifespan,
)


@app.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    _ready, models = model_manager.health_models()
    return HealthResponse(
        syntheticTrainingOnly=False,
        modelMetadata=model_manager.metadata,
        models=models,
    )


@app.post("/predict-delay", response_model=DelayPredictionResponse)
def predict_delay(payload: DelayPredictionRequest) -> DelayPredictionResponse:
    return model_manager.predict_delay(payload)


@app.post("/predict-risk", response_model=RiskPredictionResponse)
def predict_risk(payload: RiskPredictionRequest) -> RiskPredictionResponse:
    return model_manager.predict_risk(payload)
