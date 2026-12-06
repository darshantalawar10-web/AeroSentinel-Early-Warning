from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


WeatherSeverityLiteral = Literal["normal", "advisory", "warning", "severe"]
RiskCategoryLiteral = Literal["weather", "technical", "crew", "airspace"]
RiskSeverityLiteral = Literal["low", "medium", "high", "critical"]
DelayClassLiteral = Literal["on_time", "minor_delay", "delayed", "severe_delay"]

VisibilityUnitLiteral = Literal["km", "m", "sm"]
WindSpeedUnitLiteral = Literal["kmh", "ms", "kts", "kt", "mph"]
DistanceUnitLiteral = Literal["km", "m", "nm"]
PressureUnitLiteral = Literal["hpa", "pa", "inhg"]
PrecipUnitLiteral = Literal["mm", "in"]


class ModelMetadata(BaseModel):
    name: str
    version: str
    syntheticTraining: bool = False
    trainingProvenance: Literal["synthetic", "historical"] = "historical"
    source: Literal["ml"] = "ml"
    dataSource: str = "Indian Domestic Flight & Weather Dataset (Cleaned)"
    trainingRows: int = 10634
    featureCount: Optional[int] = 19
    sklearnVersion: Optional[str] = None
    validationMetrics: Optional[Dict[str, Any]] = None
    disclaimer: str = (
        "Trained on cleaned Indian domestic flight and weather records for operational decision support only."
    )


class DelayPredictionRequest(BaseModel):
    flightId: Optional[str] = None
    airport: str = Field(..., min_length=3, max_length=4)
    weatherSeverity: WeatherSeverityLiteral = "normal"
    windSpeedKts: float = Field(default=12.0, ge=0)
    visibilityKm: float = Field(default=10.0, ge=0)
    scheduledDepartureHour: int = Field(default=12, ge=0, le=23)
    gateOverlapMinutes: int = Field(default=0, ge=0, le=240)

    # Unit-aware live SI / aviation inputs (optional)
    visibility: Optional[float] = Field(default=None, ge=0)
    visibilityUnit: Optional[VisibilityUnitLiteral] = None
    windSpeed: Optional[float] = Field(default=None, ge=0)
    windSpeedUnit: Optional[WindSpeedUnitLiteral] = None
    distance: Optional[float] = Field(default=None, ge=0)
    distanceUnit: Optional[DistanceUnitLiteral] = None
    pressure: Optional[float] = Field(default=None, ge=0)
    pressureUnit: Optional[PressureUnitLiteral] = None
    precipitation: Optional[float] = Field(default=None, ge=0)
    precipUnit: Optional[PrecipUnitLiteral] = None
    weatherCode: Optional[int] = Field(default=None, ge=0, le=99)
    liveDepartureDelayMinutes: Optional[int] = Field(default=None, ge=0, le=1440)

    # Optional Indian aviation & weather fields (19 live-available features)
    origin: Optional[str] = Field(default=None, min_length=3, max_length=4)
    destination: Optional[str] = Field(default=None, min_length=3, max_length=4)
    airline: Optional[str] = None
    weatherDesc: Optional[str] = None
    distanceKm: Optional[float] = Field(default=None, ge=0)
    precipMm: Optional[float] = Field(default=None, ge=0)
    humidityPct: Optional[float] = Field(default=None, ge=0, le=100)
    pressureHpa: Optional[float] = Field(default=None, ge=0)
    cloudCoverPct: Optional[float] = Field(default=None, ge=0, le=100)
    month: Optional[int] = Field(default=None, ge=1, le=12)
    dayOfWeek: Optional[int] = Field(default=None, ge=0, le=6)
    isWeekend: Optional[int] = Field(default=None, ge=0, le=1)
    arrHour: Optional[int] = Field(default=None, ge=0, le=23)
    scheduledDurationMin: Optional[int] = Field(default=None, ge=15, le=1500)
    originDailyFlights: Optional[int] = Field(default=None, ge=1, le=1000)
    routeFrequency: Optional[int] = Field(default=None, ge=1, le=10000)


class DelayPredictionResponse(BaseModel):
    flightId: Optional[str] = None
    predictedDelayMinutes: int
    delayClass: DelayClassLiteral
    probability: float
    featuresUsed: Dict[str, Any]
    modelMetadata: ModelMetadata


class RiskPredictionRequest(BaseModel):
    riskAlertId: Optional[str] = None
    airport: str = Field(..., min_length=3, max_length=4)
    category: RiskCategoryLiteral = "weather"
    weatherScore: float = Field(default=25.0, ge=0, le=100)
    gateOverlapMinutes: int = Field(default=0, ge=0, le=240)
    holdingFlights: int = Field(default=0, ge=0, le=50)

    # Unit-aware live SI / aviation inputs (optional)
    visibility: Optional[float] = Field(default=None, ge=0)
    visibilityUnit: Optional[VisibilityUnitLiteral] = None
    windSpeed: Optional[float] = Field(default=None, ge=0)
    windSpeedUnit: Optional[WindSpeedUnitLiteral] = None
    distance: Optional[float] = Field(default=None, ge=0)
    distanceUnit: Optional[DistanceUnitLiteral] = None
    pressure: Optional[float] = Field(default=None, ge=0)
    pressureUnit: Optional[PressureUnitLiteral] = None
    precipitation: Optional[float] = Field(default=None, ge=0)
    precipUnit: Optional[PrecipUnitLiteral] = None
    weatherCode: Optional[int] = Field(default=None, ge=0, le=99)
    liveDepartureDelayMinutes: Optional[int] = Field(default=None, ge=0, le=1440)

    # Optional Indian aviation & weather fields (19 live-available features)
    origin: Optional[str] = Field(default=None, min_length=3, max_length=4)
    destination: Optional[str] = Field(default=None, min_length=3, max_length=4)
    airline: Optional[str] = None
    weatherDesc: Optional[str] = None
    distanceKm: Optional[float] = Field(default=None, ge=0)
    windSpeedKmh: Optional[float] = Field(default=None, ge=0)
    precipMm: Optional[float] = Field(default=None, ge=0)
    humidityPct: Optional[float] = Field(default=None, ge=0, le=100)
    visibilityKm: Optional[float] = Field(default=None, ge=0)
    pressureHpa: Optional[float] = Field(default=None, ge=0)
    cloudCoverPct: Optional[float] = Field(default=None, ge=0, le=100)
    month: Optional[int] = Field(default=None, ge=1, le=12)
    dayOfWeek: Optional[int] = Field(default=None, ge=0, le=6)
    isWeekend: Optional[int] = Field(default=None, ge=0, le=1)
    depHour: Optional[int] = Field(default=None, ge=0, le=23)
    arrHour: Optional[int] = Field(default=None, ge=0, le=23)
    scheduledDurationMin: Optional[int] = Field(default=None, ge=15, le=1500)
    originDailyFlights: Optional[int] = Field(default=None, ge=1, le=1000)
    routeFrequency: Optional[int] = Field(default=None, ge=1, le=10000)


class RiskPredictionResponse(BaseModel):
    predictedSeverity: RiskSeverityLiteral
    probability: float
    compositeScore: int
    anomalyFlag: bool
    anomalyScore: float
    featuresUsed: Dict[str, Any]
    modelMetadata: ModelMetadata


class HealthModelInfo(BaseModel):
    name: str
    algorithm: str
    version: str
    syntheticTraining: bool = False
    dataSource: str
    trainingRows: int
    validationMetrics: Optional[Dict[str, Any]] = None
    ready: bool


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str = "aerosentinel-ml-service"
    stateless: bool = True
    syntheticTrainingOnly: bool = False
    modelMetadata: Dict[str, Any]
    models: List[HealthModelInfo]
