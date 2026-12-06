import type {
  CandidateWeatherInputs,
  EarlyWarningCandidateFlight,
  ScenarioPresetId,
  ScenarioPresetInfo,
  SimulationStateDto,
  SimulationStatus,
} from './earlyWarning.types.js';

interface ScenarioStageSpec {
  stageLabel: string;
  offsetMinutes: number;
  hubOverrides: Record<
    string,
    {
      weather: CandidateWeatherInputs;
      gateOverlapMinutes: number;
      holdingFlights: number;
    }
  >;
  defaultWeather: CandidateWeatherInputs;
  defaultGateOverlapMinutes: number;
  defaultHoldingFlights: number;
}

interface ScenarioDefinition extends ScenarioPresetInfo {
  stages: ScenarioStageSpec[];
}

const BASE_SIM_CLOCK_MS = Date.parse('2026-12-06T03:00:00Z');

interface DemoFlightTemplate {
  flightId: string;
  flightNumber: string;
  airline: string;
  origin: string;
  destination: string;
  departureOffsetMin: number;
  durationMin: number;
  distanceKm: number;
  originDailyFlights: number;
  routeFrequency: number;
}

// Deterministic synthetic upcoming schedule aligned with Indian aviation training schema
const DEMO_FLIGHT_TEMPLATES: DemoFlightTemplate[] = [
  {
    flightId: 'DEMO-IGO642',
    flightNumber: 'IGO642',
    airline: 'Indigo',
    origin: 'VOBL',
    destination: 'VIDP',
    departureOffsetMin: 75,
    durationMin: 165,
    distanceKm: 1736,
    originDailyFlights: 68,
    routeFrequency: 2883,
  },
  {
    flightId: 'DEMO-AIC865',
    flightNumber: 'AIC865',
    airline: 'Air India',
    origin: 'VIDP',
    destination: 'VOHS',
    departureOffsetMin: 90,
    durationMin: 130,
    distanceKm: 1244,
    originDailyFlights: 54,
    routeFrequency: 2036,
  },
  {
    flightId: 'DEMO-VTI301',
    flightNumber: 'VTI301',
    airline: 'Vistara',
    origin: 'VABB',
    destination: 'VIDP',
    departureOffsetMin: 105,
    durationMin: 130,
    distanceKm: 1138,
    originDailyFlights: 62,
    routeFrequency: 1027,
  },
  {
    flightId: 'DEMO-SEJ412',
    flightNumber: 'SEJ412',
    airline: 'SpiceJet',
    origin: 'VOHS',
    destination: 'VIDP',
    departureOffsetMin: 120,
    durationMin: 130,
    distanceKm: 1244,
    originDailyFlights: 42,
    routeFrequency: 2036,
  },
  {
    flightId: 'DEMO-AXB208',
    flightNumber: 'AXB208',
    airline: 'Air Asia',
    origin: 'VOBL',
    destination: 'VABB',
    departureOffsetMin: 140,
    durationMin: 105,
    distanceKm: 848,
    originDailyFlights: 68,
    routeFrequency: 2507,
  },
];

const CLEAR_BASELINE: CandidateWeatherInputs = {
  weatherSeverity: 'normal',
  weatherCode: 0,
  weatherDesc: 'Clear',
  visibilityMeters: 10000,
  windSpeedKmh: 10,
  precipMm: 0,
  humidityPct: 52,
  pressureHpa: 1014,
  cloudCoverPct: 12,
};

export const SCENARIO_DEFINITIONS: Record<ScenarioPresetId, ScenarioDefinition> = {
  normal_operations: {
    id: 'normal_operations',
    name: 'NORMAL OPERATIONS',
    description: 'Clear VFR baseline across Indian hubs with nominal turnaround buffers.',
    targetHub: 'ALL',
    totalStages: 4,
    stages: [
      {
        stageLabel: 'Stage 1 · Nominal Baseline',
        offsetMinutes: 0,
        hubOverrides: {},
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 2 · Steady Morning Traffic',
        offsetMinutes: 20,
        hubOverrides: {},
        defaultWeather: { ...CLEAR_BASELINE, weatherCode: 1, weatherDesc: 'Partly cloudy', cloudCoverPct: 22 },
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 3 · Mid-Window Operations',
        offsetMinutes: 40,
        hubOverrides: {},
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 4 · Clear Departure Window',
        offsetMinutes: 60,
        hubOverrides: {},
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
    ],
  },

  developing_fog: {
    id: 'developing_fog',
    name: 'DEVELOPING FOG CONDITIONS',
    description: 'Synthetic morning radiation fog developing at Bengaluru (VOBL) & Delhi (VIDP).',
    targetHub: 'VOBL',
    totalStages: 4,
    stages: [
      {
        stageLabel: 'Stage 1 · Clear Pre-Dawn Baseline',
        offsetMinutes: 0,
        hubOverrides: {},
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 2 · Early Mist & Humidity Rise',
        offsetMinutes: 20,
        hubOverrides: {
          VOBL: {
            weather: {
              weatherSeverity: 'advisory',
              weatherCode: 45,
              weatherDesc: 'Mist',
              visibilityMeters: 3200,
              windSpeedKmh: 6,
              precipMm: 0,
              humidityPct: 91,
              pressureHpa: 1013,
              cloudCoverPct: 68,
            },
            gateOverlapMinutes: 10,
            holdingFlights: 1,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 3 · Dense Fog & LVP Threshold',
        offsetMinutes: 40,
        hubOverrides: {
          VOBL: {
            weather: {
              weatherSeverity: 'warning',
              weatherCode: 48,
              weatherDesc: 'Mist',
              visibilityMeters: 800,
              windSpeedKmh: 5,
              precipMm: 0,
              humidityPct: 96,
              pressureHpa: 1011,
              cloudCoverPct: 90,
            },
            gateOverlapMinutes: 20,
            holdingFlights: 3,
          },
          VIDP: {
            weather: {
              weatherSeverity: 'advisory',
              weatherCode: 45,
              weatherDesc: 'Mist',
              visibilityMeters: 2200,
              windSpeedKmh: 7,
              precipMm: 0,
              humidityPct: 93,
              pressureHpa: 1012,
              cloudCoverPct: 75,
            },
            gateOverlapMinutes: 12,
            holdingFlights: 1,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 4 · Severe Visibility Reduction',
        offsetMinutes: 60,
        hubOverrides: {
          VOBL: {
            weather: {
              weatherSeverity: 'severe',
              weatherCode: 48,
              weatherDesc: 'Mist',
              visibilityMeters: 400,
              windSpeedKmh: 4,
              precipMm: 0,
              humidityPct: 98,
              pressureHpa: 1010,
              cloudCoverPct: 95,
            },
            gateOverlapMinutes: 28,
            holdingFlights: 4,
          },
          VIDP: {
            weather: {
              weatherSeverity: 'warning',
              weatherCode: 48,
              weatherDesc: 'Mist',
              visibilityMeters: 900,
              windSpeedKmh: 6,
              precipMm: 0,
              humidityPct: 96,
              pressureHpa: 1011,
              cloudCoverPct: 88,
            },
            gateOverlapMinutes: 22,
            holdingFlights: 3,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
    ],
  },

  heavy_rain_low_vis: {
    id: 'heavy_rain_low_vis',
    name: 'HEAVY RAIN / REDUCED VISIBILITY',
    description: 'Synthetic convective rainband impacting Mumbai (VABB) and Bengaluru (VOBL).',
    targetHub: 'VABB',
    totalStages: 4,
    stages: [
      {
        stageLabel: 'Stage 1 · Nominal Coastal Baseline',
        offsetMinutes: 0,
        hubOverrides: {},
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 2 · Developing Rain Showers',
        offsetMinutes: 20,
        hubOverrides: {
          VABB: {
            weather: {
              weatherSeverity: 'advisory',
              weatherCode: 80,
              weatherDesc: 'Light rain shower',
              visibilityMeters: 4500,
              windSpeedKmh: 24,
              precipMm: 6.5,
              humidityPct: 86,
              pressureHpa: 1007,
              cloudCoverPct: 82,
            },
            gateOverlapMinutes: 12,
            holdingFlights: 1,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 3 · Heavy Rain & Reduced Visibility',
        offsetMinutes: 40,
        hubOverrides: {
          VABB: {
            weather: {
              weatherSeverity: 'warning',
              weatherCode: 65,
              weatherDesc: 'Moderate rain',
              visibilityMeters: 1800,
              windSpeedKmh: 38,
              precipMm: 22.0,
              humidityPct: 93,
              pressureHpa: 1002,
              cloudCoverPct: 94,
            },
            gateOverlapMinutes: 22,
            holdingFlights: 3,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 4 · Intense Squall Downpour',
        offsetMinutes: 60,
        hubOverrides: {
          VABB: {
            weather: {
              weatherSeverity: 'severe',
              weatherCode: 95,
              weatherDesc: 'Moderate or heavy rain with thunder',
              visibilityMeters: 1100,
              windSpeedKmh: 48,
              precipMm: 34.0,
              humidityPct: 96,
              pressureHpa: 998,
              cloudCoverPct: 98,
            },
            gateOverlapMinutes: 30,
            holdingFlights: 4,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
    ],
  },

  strong_winds: {
    id: 'strong_winds',
    name: 'STRONG WIND CONDITIONS',
    description: 'Synthetic crosswind & gust front across Delhi (VIDP) and Hyderabad (VOHS).',
    targetHub: 'VIDP',
    totalStages: 4,
    stages: [
      {
        stageLabel: 'Stage 1 · Calm Winds Baseline',
        offsetMinutes: 0,
        hubOverrides: {},
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 2 · Strengthening Surface Gusts',
        offsetMinutes: 20,
        hubOverrides: {
          VIDP: {
            weather: {
              weatherSeverity: 'advisory',
              weatherCode: 2,
              weatherDesc: 'Partly cloudy',
              visibilityMeters: 7000,
              windSpeedKmh: 34,
              precipMm: 0,
              humidityPct: 58,
              pressureHpa: 1006,
              cloudCoverPct: 48,
            },
            gateOverlapMinutes: 10,
            holdingFlights: 1,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 3 · High Crosswind Advisory',
        offsetMinutes: 40,
        hubOverrides: {
          VIDP: {
            weather: {
              weatherSeverity: 'warning',
              weatherCode: 3,
              weatherDesc: 'Overcast',
              visibilityMeters: 4200,
              windSpeedKmh: 54,
              precipMm: 1.5,
              humidityPct: 68,
              pressureHpa: 1001,
              cloudCoverPct: 78,
            },
            gateOverlapMinutes: 20,
            holdingFlights: 3,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 4 · Severe Gale Gusts',
        offsetMinutes: 60,
        hubOverrides: {
          VIDP: {
            weather: {
              weatherSeverity: 'severe',
              weatherCode: 95,
              weatherDesc: 'Thundery outbreaks possible',
              visibilityMeters: 3000,
              windSpeedKmh: 68,
              precipMm: 4.0,
              humidityPct: 74,
              pressureHpa: 997,
              cloudCoverPct: 86,
            },
            gateOverlapMinutes: 26,
            holdingFlights: 4,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
    ],
  },

  combined_weather_disruption: {
    id: 'combined_weather_disruption',
    name: 'COMBINED WEATHER DISRUPTION',
    description: 'Synthetic multi-hub thunderstorm, low visibility, and gate congestion cascade.',
    targetHub: 'ALL',
    totalStages: 4,
    stages: [
      {
        stageLabel: 'Stage 1 · Normal Network Baseline',
        offsetMinutes: 0,
        hubOverrides: {},
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 0,
        defaultHoldingFlights: 0,
      },
      {
        stageLabel: 'Stage 2 · Convective Build-Up',
        offsetMinutes: 20,
        hubOverrides: {
          VOBL: {
            weather: {
              weatherSeverity: 'advisory',
              weatherCode: 80,
              weatherDesc: 'Light rain shower',
              visibilityMeters: 4800,
              windSpeedKmh: 28,
              precipMm: 5.0,
              humidityPct: 85,
              pressureHpa: 1007,
              cloudCoverPct: 76,
            },
            gateOverlapMinutes: 14,
            holdingFlights: 2,
          },
          VABB: {
            weather: {
              weatherSeverity: 'advisory',
              weatherCode: 80,
              weatherDesc: 'Light rain shower',
              visibilityMeters: 4200,
              windSpeedKmh: 30,
              precipMm: 7.0,
              humidityPct: 88,
              pressureHpa: 1006,
              cloudCoverPct: 82,
            },
            gateOverlapMinutes: 15,
            holdingFlights: 2,
          },
        },
        defaultWeather: CLEAR_BASELINE,
        defaultGateOverlapMinutes: 6,
        defaultHoldingFlights: 1,
      },
      {
        stageLabel: 'Stage 3 · Multi-Hub Storm & Low Vis',
        offsetMinutes: 40,
        hubOverrides: {
          VOBL: {
            weather: {
              weatherSeverity: 'severe',
              weatherCode: 95,
              weatherDesc: 'Moderate or heavy rain with thunder',
              visibilityMeters: 1500,
              windSpeedKmh: 52,
              precipMm: 24.0,
              humidityPct: 94,
              pressureHpa: 998,
              cloudCoverPct: 96,
            },
            gateOverlapMinutes: 26,
            holdingFlights: 4,
          },
          VABB: {
            weather: {
              weatherSeverity: 'severe',
              weatherCode: 95,
              weatherDesc: 'Moderate or heavy rain with thunder',
              visibilityMeters: 1200,
              windSpeedKmh: 58,
              precipMm: 28.0,
              humidityPct: 95,
              pressureHpa: 996,
              cloudCoverPct: 98,
            },
            gateOverlapMinutes: 28,
            holdingFlights: 4,
          },
          VIDP: {
            weather: {
              weatherSeverity: 'warning',
              weatherCode: 65,
              weatherDesc: 'Moderate rain',
              visibilityMeters: 2000,
              windSpeedKmh: 46,
              precipMm: 16.0,
              humidityPct: 90,
              pressureHpa: 1000,
              cloudCoverPct: 92,
            },
            gateOverlapMinutes: 22,
            holdingFlights: 3,
          },
        },
        defaultWeather: {
          weatherSeverity: 'warning',
          weatherCode: 63,
          weatherDesc: 'Moderate rain',
          visibilityMeters: 2800,
          windSpeedKmh: 36,
          precipMm: 12.0,
          humidityPct: 88,
          pressureHpa: 1003,
          cloudCoverPct: 88,
        },
        defaultGateOverlapMinutes: 18,
        defaultHoldingFlights: 2,
      },
      {
        stageLabel: 'Stage 4 · Peak Network Weather Disruption',
        offsetMinutes: 60,
        hubOverrides: {},
        defaultWeather: {
          weatherSeverity: 'severe',
          weatherCode: 95,
          weatherDesc: 'Moderate or heavy rain with thunder',
          visibilityMeters: 1000,
          windSpeedKmh: 60,
          precipMm: 30.0,
          humidityPct: 96,
          pressureHpa: 995,
          cloudCoverPct: 99,
        },
        defaultGateOverlapMinutes: 30,
        defaultHoldingFlights: 5,
      },
    ],
  },
};

export class DemoScenarioController {
  private scenarioId: ScenarioPresetId = 'developing_fog';
  private status: SimulationStatus = 'idle';
  private currentStageIndex = 0;
  private speedMultiplier = 1;
  private predictionWindowMin = 180;
  private evaluationIntervalSec = 15;
  private lastEvaluatedAt: string | null = null;
  private evaluationsCount = 0;
  private isEvaluating = false;

  getState(): SimulationStateDto {
    const def = SCENARIO_DEFINITIONS[this.scenarioId];
    const stage = def.stages[this.currentStageIndex] ?? def.stages[0];
    const simulatedClockIso = new Date(
      BASE_SIM_CLOCK_MS + stage.offsetMinutes * 60 * 1000
    ).toISOString();

    return {
      scenarioId: this.scenarioId,
      scenarioName: def.name,
      status: this.status,
      currentStageIndex: this.currentStageIndex,
      totalStages: def.stages.length,
      stageLabel: stage.stageLabel,
      simulatedClockIso,
      speedMultiplier: this.speedMultiplier,
      predictionWindowMin: this.predictionWindowMin,
      evaluationIntervalSec: this.evaluationIntervalSec,
      lastEvaluatedAt: this.lastEvaluatedAt,
      evaluationsCount: this.evaluationsCount,
      isEvaluating: this.isEvaluating,
      scenarios: Object.values(SCENARIO_DEFINITIONS).map((s) => ({
        id: s.id,
        name: s.name,
        description: s.description,
        targetHub: s.targetHub,
        totalStages: s.totalStages,
      })),
    };
  }

  selectScenario(scenarioId: ScenarioPresetId): SimulationStateDto {
    this.scenarioId = scenarioId;
    this.currentStageIndex = 0;
    if (this.status === 'completed') {
      this.status = 'idle';
    }
    return this.getState();
  }

  start(opts?: {
    scenarioId?: ScenarioPresetId;
    speedMultiplier?: number;
    predictionWindowMin?: number;
    evaluationIntervalSec?: number;
  }): SimulationStateDto {
    if (opts?.scenarioId) this.scenarioId = opts.scenarioId;
    if (opts?.speedMultiplier !== undefined) {
      this.speedMultiplier = Math.max(1, Math.min(10, opts.speedMultiplier));
    }
    if (opts?.predictionWindowMin !== undefined) {
      this.predictionWindowMin = Math.max(30, Math.min(720, opts.predictionWindowMin));
    }
    if (opts?.evaluationIntervalSec !== undefined) {
      this.evaluationIntervalSec = Math.max(3, Math.min(300, opts.evaluationIntervalSec));
    }
    this.status = 'running';
    return this.getState();
  }

  pause(): SimulationStateDto {
    if (this.status === 'running') {
      this.status = 'paused';
    }
    return this.getState();
  }

  resume(): SimulationStateDto {
    if (this.status === 'paused' || this.status === 'idle') {
      this.status = 'running';
    }
    return this.getState();
  }

  reset(): SimulationStateDto {
    this.status = 'idle';
    this.currentStageIndex = 0;
    this.lastEvaluatedAt = null;
    this.evaluationsCount = 0;
    return this.getState();
  }

  replay(): SimulationStateDto {
    this.currentStageIndex = 0;
    this.status = 'running';
    return this.getState();
  }

  advanceStage(): boolean {
    const def = SCENARIO_DEFINITIONS[this.scenarioId];
    if (this.currentStageIndex < def.stages.length - 1) {
      this.currentStageIndex += 1;
      return true;
    }
    this.status = 'completed';
    return false;
  }

  setEvaluating(flag: boolean): void {
    this.isEvaluating = flag;
  }

  recordEvaluation(timestampIso: string): void {
    this.lastEvaluatedAt = timestampIso;
    this.evaluationsCount += 1;
  }

  getSyntheticUpcomingFlights(airportFilter?: string): {
    simulatedClockIso: string;
    flights: EarlyWarningCandidateFlight[];
  } {
    const def = SCENARIO_DEFINITIONS[this.scenarioId];
    const stage = def.stages[this.currentStageIndex] ?? def.stages[0];
    const clockMs = BASE_SIM_CLOCK_MS + stage.offsetMinutes * 60 * 1000;
    const windowEndMs = clockMs + this.predictionWindowMin * 60 * 1000;
    const simulatedClockIso = new Date(clockMs).toISOString();

    const filterCode =
      airportFilter && airportFilter !== 'ALL' ? airportFilter.trim().toUpperCase() : null;

    const flights: EarlyWarningCandidateFlight[] = [];
    for (const tpl of DEMO_FLIGHT_TEMPLATES) {
      if (filterCode && tpl.origin !== filterCode && tpl.destination !== filterCode) {
        continue;
      }
      const depMs = BASE_SIM_CLOCK_MS + tpl.departureOffsetMin * 60 * 1000;
      // Skip flights that have already departed or fall outside the prediction window
      if (depMs <= clockMs || depMs > windowEndMs) {
        continue;
      }
      const arrMs = depMs + tpl.durationMin * 60 * 1000;
      const hubSpec = stage.hubOverrides[tpl.origin];
      const weather = hubSpec?.weather ?? stage.defaultWeather;

      flights.push({
        flightId: tpl.flightId,
        flightNumber: tpl.flightNumber,
        airline: tpl.airline,
        origin: tpl.origin,
        destination: tpl.destination,
        scheduledDeparture: new Date(depMs).toISOString(),
        scheduledArrival: new Date(arrMs).toISOString(),
        status: 'scheduled',
        inputProvenance: 'simulated',
        providerStatus: `synthetic:${def.id}:stage-${this.currentStageIndex + 1}`,
        providerFetchedAt: simulatedClockIso,
        weather,
        gateOverlapMinutes: hubSpec?.gateOverlapMinutes ?? stage.defaultGateOverlapMinutes,
        holdingFlights: hubSpec?.holdingFlights ?? stage.defaultHoldingFlights,
        distanceKm: tpl.distanceKm,
        originDailyFlights: tpl.originDailyFlights,
        routeFrequency: tpl.routeFrequency,
      });
    }

    return { simulatedClockIso, flights };
  }
}
