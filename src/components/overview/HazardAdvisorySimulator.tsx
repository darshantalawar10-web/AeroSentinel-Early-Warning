import React, { useReducer } from 'react';
import { Button } from '@/src/components/ui/Button';
import { PanelCard } from '@/src/components/ui/PanelCard';

export const HAZARD_IDS = [
  'NORMAL',
  'WILDLIFE_BIRD',
  'DENSE_FOG',
  'RUNWAY_FLOOD',
  'DRONE_ALERT',
  'ENGINE_TURNBACK',
  'FUEL_SHORTAGE',
  'TYRE_BURST',
  'RAMP_VEHICLE',
] as const;

export type HazardId = (typeof HAZARD_IDS)[number];

interface HazardScenario {
  summary: string;
  scoreBoost: number;
  bottleneck: string;
  actions: readonly string[];
  readinessChecks?: readonly string[];
}

export const HAZARD_SCENARIOS: Record<HazardId, HazardScenario> = {
  NORMAL: {
    summary: 'NORMAL selected. No additional simulated hazard is applied.',
    scoreBoost: 0,
    bottleneck: 'No simulated bottleneck.',
    actions: [],
  },
  WILDLIFE_BIRD: {
    summary: 'A wildlife or bird activity scenario is selected.',
    scoreBoost: 24,
    bottleneck: 'Runway inspection or wildlife dispersal may temporarily constrain movements.',
    actions: [
      'Have an authorized operator confirm the reported location and request a wildlife assessment.',
      'Coordinate any runway inspection or movement hold with air traffic control.',
    ],
  },
  DENSE_FOG: {
    summary: 'A reduced-visibility scenario is selected.',
    scoreBoost: 32,
    bottleneck: 'Low-visibility procedures and runway occupancy may constrain arrival and departure flow.',
    actions: [
      'Have authorized personnel review current visibility, runway status, and applicable low-visibility procedures.',
      'Coordinate any operational decision with the appropriate tower and airport operations personnel.',
    ],
    readinessChecks: [
      'Windshield heating system status and any applicable MEL relief — an authorized operator must verify approved aircraft maintenance records.',
      'Aircraft and crew CAT-III B capability, authorization, and applicable minima — an authorized operator must verify approved records; this simulator does not verify compatibility.',
    ],
  },
  RUNWAY_FLOOD: {
    summary: 'A runway water accumulation scenario is selected.',
    scoreBoost: 36,
    bottleneck: 'Runway inspection or reduced usable runway capacity may affect movement sequencing.',
    actions: [
      'Request an authorized runway condition and water accumulation assessment.',
      'Coordinate any runway restriction or closure through established airport procedures.',
    ],
  },
  DRONE_ALERT: {
    summary: 'An unauthorized drone activity scenario is selected.',
    scoreBoost: 40,
    bottleneck: 'Airspace coordination or a movement hold may be needed while the report is assessed.',
    actions: [
      'Route the report to authorized air traffic control and airport security personnel.',
      'Follow established procedures for assessing the report and coordinating any movement restrictions.',
    ],
  },
  ENGINE_TURNBACK: {
    summary: 'An engine-related turnback scenario is selected.',
    scoreBoost: 42,
    bottleneck: 'Return-flight handling, runway occupancy, and stand availability may constrain operations.',
    actions: [
      'Have authorized operations personnel coordinate the return flight and emergency response readiness.',
      'Confirm stand availability and ground handling requirements with the responsible teams.',
    ],
  },
  FUEL_SHORTAGE: {
    summary: 'A fuel availability constraint scenario is selected.',
    scoreBoost: 22,
    bottleneck: 'Fuel service readiness may constrain departure sequencing and turnaround plans.',
    actions: [
      'Have the operator and fuel provider confirm actual aircraft fuel status and service availability.',
      'Review turnaround and contingency plans with the airline and airport operations teams.',
    ],
  },
  TYRE_BURST: {
    summary: 'A tyre damage scenario is selected.',
    scoreBoost: 35,
    bottleneck: 'Aircraft inspection or runway clearance may constrain movements.',
    actions: [
      'Coordinate aircraft inspection and response with authorized maintenance and airport personnel.',
      'Request runway condition confirmation before an authorized return to service.',
    ],
  },
  RAMP_VEHICLE: {
    summary: 'A ramp vehicle conflict scenario is selected.',
    scoreBoost: 18,
    bottleneck: 'Ramp-lane access and ground movement sequencing may be constrained.',
    actions: [
      'Have ramp control verify vehicle position and clear the affected movement area.',
      'Coordinate any revised ground movement sequence with the responsible handlers.',
    ],
  },
};

export type HazardSelectionAction =
  | { type: 'select'; value: string }
  | { type: 'reset' };

function isHazardId(value: string): value is HazardId {
  return HAZARD_IDS.some((hazardId) => hazardId === value);
}

export function hazardSelectionReducer(
  _selectedHazard: HazardId,
  action: HazardSelectionAction
): HazardId {
  if (action.type === 'reset') {
    return 'NORMAL';
  }

  return isHazardId(action.value) ? action.value : 'NORMAL';
}

export const HazardAdvisoryDetails: React.FC<{ hazard: HazardId }> = ({ hazard }) => {
  const scenario = HAZARD_SCENARIOS[hazard];

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="space-y-4"
    >
      <p className="text-xs text-slate-600 dark:text-slate-300">{scenario.summary}</p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#071028] p-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Simulated risk-score boost
          </p>
          <p className="mt-1 text-lg font-semibold font-mono-tabular text-amber-600 dark:text-amber-400">
            +{scenario.scoreBoost} points
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#071028] p-3">
          <p className="text-[11px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Operational bottleneck
          </p>
          <p className="mt-1 text-xs leading-relaxed text-slate-700 dark:text-slate-200">
            {scenario.bottleneck}
          </p>
        </div>
      </div>

      {scenario.actions.length > 0 && (
        <section aria-labelledby="hazard-actions-heading">
          <h3
            id="hazard-actions-heading"
            className="text-xs font-semibold text-slate-800 dark:text-slate-100"
          >
            Recommended human-reviewed actions
          </h3>
          <ul className="mt-2 space-y-1.5">
            {scenario.actions.map((action) => (
              <li
                key={action}
                className="flex gap-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300"
              >
                <span className="text-sky-500" aria-hidden="true">
                  •
                </span>
                <span>{action}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {scenario.readinessChecks && (
        <section
          aria-labelledby="hazard-readiness-heading"
          className="rounded-lg border border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/5 p-3"
        >
          <h3
            id="hazard-readiness-heading"
            className="text-xs font-semibold text-amber-800 dark:text-amber-300"
          >
            Readiness checks — authorized operator to verify
          </h3>
          <ul className="mt-2 space-y-2">
            {scenario.readinessChecks.map((check) => (
              <li
                key={check}
                className="flex gap-2 text-xs leading-relaxed text-slate-700 dark:text-slate-200"
              >
                <span className="text-amber-600 dark:text-amber-400" aria-hidden="true">
                  •
                </span>
                <span>{check}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export const HazardAdvisorySimulator: React.FC = () => {
  const [selectedHazard, dispatch] = useReducer(hazardSelectionReducer, 'NORMAL');

  return (
    <PanelCard
      title="Airfield & Tactical Hazard Advisory Simulator"
      subtitle="Local deterministic preview; no provider data or dashboard calculations are used"
      action={
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline-flex rounded-full border border-amber-500/30 bg-amber-50 px-2 py-1 text-[10px] font-semibold tracking-wide text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            SIMULATION ONLY
          </span>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => dispatch({ type: 'reset' })}
            disabled={selectedHazard === 'NORMAL'}
          >
            Reset to NORMAL
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          <label
            htmlFor="hazard-simulator-select"
            className="text-xs font-medium text-slate-700 dark:text-slate-300"
          >
            Select scenario
          </label>
          <select
            id="hazard-simulator-select"
            aria-label="Select simulated airfield hazard"
            value={selectedHazard}
            onChange={(event) =>
              dispatch({ type: 'select', value: event.currentTarget.value })
            }
            className="min-h-[36px] w-full sm:w-auto sm:min-w-56 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#071028] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500"
          >
            {HAZARD_IDS.map((hazardId) => (
              <option key={hazardId} value={hazardId}>
                {hazardId}
              </option>
            ))}
          </select>
        </div>

        <div className="rounded-lg border border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/5 px-3 py-2 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
          Simulation-only preview — not live airport data and not operational clearance.
          Selecting a hazard does not create or update dashboard alerts. No dispatch or
          landing clearance is issued. All actions require human review.
        </div>

        <HazardAdvisoryDetails hazard={selectedHazard} />
      </div>
    </PanelCard>
  );
};
