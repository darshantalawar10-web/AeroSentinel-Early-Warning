-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('administrator', 'operator');

-- CreateEnum
CREATE TYPE "FlightStatus" AS ENUM ('scheduled', 'enroute', 'landed', 'delayed', 'diverted');

-- CreateEnum
CREATE TYPE "GateStatus" AS ENUM ('occupied', 'free', 'turnaround', 'conflict');

-- CreateEnum
CREATE TYPE "GateCapacity" AS ENUM ('Narrowbody', 'Widebody', 'Heavy_A380');

-- CreateEnum
CREATE TYPE "ProposalStatus" AS ENUM ('CONFIRMED', 'PROPOSED_ADVISORY', 'REJECTED');

-- CreateEnum
CREATE TYPE "RiskCategory" AS ENUM ('weather', 'technical', 'crew', 'airspace');

-- CreateEnum
CREATE TYPE "RiskSeverity" AS ENUM ('low', 'medium', 'high', 'critical');

-- CreateEnum
CREATE TYPE "ImpactLevel" AS ENUM ('low', 'medium', 'high');

-- CreateEnum
CREATE TYPE "RiskStatus" AS ENUM ('open', 'acknowledged', 'resolved');

-- CreateEnum
CREATE TYPE "WeatherObservationType" AS ENUM ('METAR', 'forecast', 'alert');

-- CreateEnum
CREATE TYPE "WeatherAdvisoryLevel" AS ENUM ('normal', 'advisory', 'warning', 'severe');

-- CreateEnum
CREATE TYPE "CorrelationNodeType" AS ENUM ('weather', 'flight', 'gate', 'risk', 'disruption');

-- CreateEnum
CREATE TYPE "CorrelationRelationType" AS ENUM ('triggers', 'delays', 'conflicts_with', 'cascades_to', 'mitigates');

-- CreateEnum
CREATE TYPE "AuditAction" AS ENUM ('detected', 'acknowledged', 'mitigation_proposed', 'resolved');

-- CreateEnum
CREATE TYPE "DataOrigin" AS ENUM ('real', 'cached', 'simulated');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'operator',
    "desk" TEXT NOT NULL DEFAULT 'Global Dispatch Center',
    "avatarUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "airports" (
    "code" TEXT NOT NULL,
    "iata" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "country" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "timezone" TEXT NOT NULL,
    "activeRunways" TEXT[],

    CONSTRAINT "airports_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "flights" (
    "id" TEXT NOT NULL,
    "flightNumber" TEXT NOT NULL,
    "airline" TEXT NOT NULL,
    "originCode" TEXT NOT NULL,
    "destinationCode" TEXT NOT NULL,
    "scheduledDeparture" TIMESTAMP(3) NOT NULL,
    "scheduledArrival" TIMESTAMP(3) NOT NULL,
    "estimatedDeparture" TIMESTAMP(3) NOT NULL,
    "estimatedArrival" TIMESTAMP(3) NOT NULL,
    "status" "FlightStatus" NOT NULL,
    "delayMinutes" INTEGER NOT NULL DEFAULT 0,
    "aircraftType" TEXT NOT NULL,
    "gateAssigned" TEXT NOT NULL,
    "tailNumber" TEXT NOT NULL,
    "route" JSONB NOT NULL,
    "altitudeFt" INTEGER,
    "speedKts" INTEGER,
    "passengers" INTEGER,
    "dataOrigin" "DataOrigin" NOT NULL DEFAULT 'simulated',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "flights_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gates" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "airportCode" TEXT NOT NULL,
    "terminal" TEXT NOT NULL,
    "status" "GateStatus" NOT NULL,
    "assignedFlightId" TEXT,
    "capacity" "GateCapacity" NOT NULL,
    "hasConflict" BOOLEAN NOT NULL DEFAULT false,
    "conflictReason" TEXT,
    "history" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gate_assignments" (
    "id" TEXT NOT NULL,
    "gateId" TEXT NOT NULL,
    "flightId" TEXT NOT NULL,
    "flightNumber" TEXT NOT NULL,
    "scheduledStart" TIMESTAMP(3) NOT NULL,
    "scheduledEnd" TIMESTAMP(3) NOT NULL,
    "estimatedStart" TIMESTAMP(3) NOT NULL,
    "estimatedEnd" TIMESTAMP(3) NOT NULL,
    "isConflict" BOOLEAN NOT NULL DEFAULT false,
    "proposalStatus" "ProposalStatus" NOT NULL DEFAULT 'CONFIRMED',
    "proposedBy" TEXT,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gate_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "weather_observations" (
    "id" TEXT NOT NULL,
    "type" "WeatherObservationType" NOT NULL,
    "airportCode" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "cellRadiusKm" DOUBLE PRECISION NOT NULL,
    "conditions" TEXT NOT NULL,
    "temperature" DOUBLE PRECISION NOT NULL,
    "windSpeedKts" INTEGER NOT NULL,
    "windGustKts" INTEGER,
    "windDirectionDeg" INTEGER NOT NULL,
    "windCardinal" TEXT NOT NULL,
    "visibilityKm" DOUBLE PRECISION NOT NULL,
    "precipitationMmHr" DOUBLE PRECISION NOT NULL,
    "ceilingFt" INTEGER NOT NULL,
    "advisoryLevel" "WeatherAdvisoryLevel" NOT NULL,
    "startTime" TIMESTAMP(3) NOT NULL,
    "endTime" TIMESTAMP(3) NOT NULL,
    "affectedFlightIds" TEXT[],
    "linkedRiskIds" TEXT[],
    "summary" TEXT NOT NULL,
    "dataOrigin" "DataOrigin" NOT NULL DEFAULT 'simulated',
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "weather_observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operational_events" (
    "id" TEXT NOT NULL,
    "nodeType" "CorrelationNodeType" NOT NULL,
    "label" TEXT NOT NULL,
    "subtitle" TEXT NOT NULL,
    "airportCode" TEXT NOT NULL,
    "severity" "RiskSeverity" NOT NULL,
    "linkedEntityId" TEXT NOT NULL,
    "posX" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "posY" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operational_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "risk_alerts" (
    "id" TEXT NOT NULL,
    "alertCode" TEXT,
    "recordType" TEXT NOT NULL DEFAULT 'risk',
    "title" TEXT NOT NULL,
    "category" "RiskCategory" NOT NULL,
    "airportCode" TEXT NOT NULL,
    "severity" "RiskSeverity" NOT NULL,
    "impact" "ImpactLevel" NOT NULL,
    "probability" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "detectedSignals" JSONB NOT NULL DEFAULT '[]',
    "relatedFlightIds" TEXT[],
    "relatedGateIds" TEXT[],
    "predictedOccurrence" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "consequences" TEXT[],
    "suggestedActions" TEXT[],
    "status" "RiskStatus" NOT NULL DEFAULT 'open',
    "acknowledgedBy" TEXT,
    "acknowledgedAt" TIMESTAMP(3),
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "risk_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "event_correlations" (
    "id" TEXT NOT NULL,
    "sourceEventId" TEXT NOT NULL,
    "targetEventId" TEXT NOT NULL,
    "relationType" "CorrelationRelationType" NOT NULL,
    "strength" DOUBLE PRECISION NOT NULL,
    "label" TEXT NOT NULL,
    "windowMinutes" INTEGER NOT NULL DEFAULT 240,

    CONSTRAINT "event_correlations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disruption_impacts" (
    "id" TEXT NOT NULL,
    "triggerEventId" TEXT NOT NULL,
    "affectedFlightIds" TEXT[],
    "affectedGateIds" TEXT[],
    "estimatedDelayMinutes" INTEGER NOT NULL,
    "impactSeverity" "RiskSeverity" NOT NULL,
    "isPredicted" BOOLEAN NOT NULL DEFAULT true,
    "isSimulated" BOOLEAN NOT NULL DEFAULT true,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "disruption_impacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "alert_acknowledgements" (
    "id" TEXT NOT NULL,
    "riskAlertId" TEXT NOT NULL,
    "userId" TEXT,
    "actorName" TEXT NOT NULL,
    "action" "AuditAction" NOT NULL,
    "note" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "alert_acknowledgements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prediction_records" (
    "id" TEXT NOT NULL,
    "flightId" TEXT,
    "riskAlertId" TEXT,
    "predictionType" TEXT NOT NULL,
    "predictedLabel" TEXT NOT NULL,
    "probability" DOUBLE PRECISION NOT NULL,
    "predictedValue" DOUBLE PRECISION,
    "featuresUsed" JSONB NOT NULL,
    "modelName" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'rule-fallback',
    "syntheticTraining" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prediction_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "airports_iata_key" ON "airports"("iata");

-- CreateIndex
CREATE INDEX "flights_flightNumber_idx" ON "flights"("flightNumber");

-- CreateIndex
CREATE INDEX "flights_originCode_status_idx" ON "flights"("originCode", "status");

-- CreateIndex
CREATE INDEX "flights_destinationCode_status_idx" ON "flights"("destinationCode", "status");

-- CreateIndex
CREATE INDEX "flights_scheduledDeparture_idx" ON "flights"("scheduledDeparture");

-- CreateIndex
CREATE INDEX "gates_airportCode_hasConflict_idx" ON "gates"("airportCode", "hasConflict");

-- CreateIndex
CREATE UNIQUE INDEX "gates_airportCode_code_key" ON "gates"("airportCode", "code");

-- CreateIndex
CREATE INDEX "gate_assignments_gateId_estimatedStart_estimatedEnd_idx" ON "gate_assignments"("gateId", "estimatedStart", "estimatedEnd");

-- CreateIndex
CREATE INDEX "weather_observations_airportCode_fetchedAt_idx" ON "weather_observations"("airportCode", "fetchedAt");

-- CreateIndex
CREATE INDEX "operational_events_airportCode_nodeType_idx" ON "operational_events"("airportCode", "nodeType");

-- CreateIndex
CREATE UNIQUE INDEX "risk_alerts_alertCode_key" ON "risk_alerts"("alertCode");

-- CreateIndex
CREATE INDEX "risk_alerts_airportCode_status_severity_idx" ON "risk_alerts"("airportCode", "status", "severity");

-- CreateIndex
CREATE INDEX "risk_alerts_score_idx" ON "risk_alerts"("score");

-- CreateIndex
CREATE INDEX "event_correlations_sourceEventId_idx" ON "event_correlations"("sourceEventId");

-- CreateIndex
CREATE INDEX "event_correlations_targetEventId_idx" ON "event_correlations"("targetEventId");

-- CreateIndex
CREATE INDEX "disruption_impacts_triggerEventId_idx" ON "disruption_impacts"("triggerEventId");

-- CreateIndex
CREATE INDEX "alert_acknowledgements_riskAlertId_createdAt_idx" ON "alert_acknowledgements"("riskAlertId", "createdAt");

-- CreateIndex
CREATE INDEX "prediction_records_flightId_idx" ON "prediction_records"("flightId");

-- CreateIndex
CREATE INDEX "prediction_records_riskAlertId_idx" ON "prediction_records"("riskAlertId");

-- AddForeignKey
ALTER TABLE "flights" ADD CONSTRAINT "flights_originCode_fkey" FOREIGN KEY ("originCode") REFERENCES "airports"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "flights" ADD CONSTRAINT "flights_destinationCode_fkey" FOREIGN KEY ("destinationCode") REFERENCES "airports"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gates" ADD CONSTRAINT "gates_airportCode_fkey" FOREIGN KEY ("airportCode") REFERENCES "airports"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_assignments" ADD CONSTRAINT "gate_assignments_gateId_fkey" FOREIGN KEY ("gateId") REFERENCES "gates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gate_assignments" ADD CONSTRAINT "gate_assignments_flightId_fkey" FOREIGN KEY ("flightId") REFERENCES "flights"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "weather_observations" ADD CONSTRAINT "weather_observations_airportCode_fkey" FOREIGN KEY ("airportCode") REFERENCES "airports"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operational_events" ADD CONSTRAINT "operational_events_airportCode_fkey" FOREIGN KEY ("airportCode") REFERENCES "airports"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "risk_alerts" ADD CONSTRAINT "risk_alerts_airportCode_fkey" FOREIGN KEY ("airportCode") REFERENCES "airports"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_correlations" ADD CONSTRAINT "event_correlations_sourceEventId_fkey" FOREIGN KEY ("sourceEventId") REFERENCES "operational_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "event_correlations" ADD CONSTRAINT "event_correlations_targetEventId_fkey" FOREIGN KEY ("targetEventId") REFERENCES "operational_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disruption_impacts" ADD CONSTRAINT "disruption_impacts_triggerEventId_fkey" FOREIGN KEY ("triggerEventId") REFERENCES "operational_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_acknowledgements" ADD CONSTRAINT "alert_acknowledgements_riskAlertId_fkey" FOREIGN KEY ("riskAlertId") REFERENCES "risk_alerts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "alert_acknowledgements" ADD CONSTRAINT "alert_acknowledgements_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prediction_records" ADD CONSTRAINT "prediction_records_flightId_fkey" FOREIGN KEY ("flightId") REFERENCES "flights"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prediction_records" ADD CONSTRAINT "prediction_records_riskAlertId_fkey" FOREIGN KEY ("riskAlertId") REFERENCES "risk_alerts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

