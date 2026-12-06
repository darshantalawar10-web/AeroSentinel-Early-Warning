import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  Clock,
  FastForward,
  GitCompare,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SkipForward,
  Wrench,
} from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import { apiProvider } from '@/src/services/apiProvider';
import type {
  EarlyWarningCycleSummary,
  EarlyWarningEvaluationResult,
  EarlyWarningStatusResponse,
  OperationalResponseMetricsDto,
  ScenarioPresetId,
  WarningResponseRecord,
} from '@/src/services/models';
import { formatIstDateTime } from '@/src/utils/formatters';
import { Button } from '@/src/components/ui/Button';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { RiskChip, SimulatedBadge } from '@/src/components/ui/StatusIndicators';

export interface EarlyWarningPanelProps {
  mode: 'demo' | 'live';
}

const PROVENANCE_BADGE_CLASS: Record<string, string> = {
  simulated: 'text-amber-700 dark:text-amber-300 bg-amber-500/15 border-amber-500/30',
  live: 'text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border-emerald-500/30',
  cached: 'text-sky-700 dark:text-sky-300 bg-sky-500/15 border-sky-500/30',
  unavailable: 'text-rose-700 dark:text-rose-300 bg-rose-500/15 border-rose-500/30',
};

const STATE_LABELS: Record<string, string> = {
  new_warning: 'New Warning',
  acknowledged: 'Acknowledged',
  under_review: 'Under Review',
  mitigation_proposed: 'Mitigation Proposed',
  proposal_accepted: 'Proposal Accepted',
  proposal_rejected: 'Proposal Rejected',
  monitoring: 'Monitoring',
  resolved: 'Resolved',
};

function formatSecondsOrUnavailable(val: number | null | undefined, suffix = 's'): string {
  if (val === null || val === undefined) return 'Unavailable';
  return `${val}${suffix}`;
}

export const EarlyWarningPanel: React.FC<EarlyWarningPanelProps> = ({ mode }) => {
  const { apiMode, authUser, selectedAirport, acknowledgeAlert } = useAeroStore();
  const [statusData, setStatusData] = useState<EarlyWarningStatusResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(2);
  const [ackedCodes, setAckedCodes] = useState<Record<string, boolean>>({});
  const [ackBusyId, setAckBusyId] = useState<string | null>(null);
  const [selectedAlertKey, setSelectedAlertKey] = useState<string | null>(null);
  const [responseBusy, setResponseBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    if (apiMode !== 'api' || !authUser) return;
    try {
      const next = await apiProvider.getEarlyWarningStatus();
      setStatusData(next);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load early-warning status');
    }
  }, [apiMode, authUser]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (apiMode !== 'api' || !authUser) return;
    const isRunning = mode === 'demo' && statusData?.simulation.status === 'running';
    const intervalMs = isRunning ? 2000 : 12000;
    const timer = setInterval(() => {
      void loadStatus();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [apiMode, authUser, mode, statusData?.simulation.status, loadStatus]);

  const handleSimulationControl = async (
    action: 'start' | 'pause' | 'resume' | 'reset' | 'replay' | 'select' | 'step',
    scenarioId?: ScenarioPresetId
  ) => {
    setLoading(true);
    setError(null);
    try {
      await apiProvider.controlEarlyWarningSimulation({
        action,
        ...(scenarioId ? { scenarioId } : {}),
        speedMultiplier,
      });
      await loadStatus();
      if (action === 'reset') {
        setAckedCodes({});
        setSelectedAlertKey(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation control failed');
    } finally {
      setLoading(false);
    }
  };

  const handleRunEvaluation = async () => {
    setLoading(true);
    setError(null);
    try {
      await apiProvider.evaluateEarlyWarning({
        mode,
        ...(selectedAirport !== 'ALL' ? { airport: selectedAirport } : {}),
      });
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Early-warning evaluation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleAcknowledge = async (item: EarlyWarningEvaluationResult) => {
    if (!item.alertId) return;
    setAckBusyId(item.alertId);
    try {
      await acknowledgeAlert(
        item.alertId,
        `Early warning reviewed for ${item.flightNumber} (${item.origin}→${item.destination}).`
      );
      setAckedCodes((prev) => ({ ...prev, [item.alertId!]: true }));
      const alertKey = item.alertCode ?? `EW-${mode.toUpperCase()}-${item.flightId}`;
      await apiProvider
        .performEarlyWarningResponseAction({ alertKey, action: 'acknowledge' })
        .catch(() => null);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to acknowledge alert');
    } finally {
      setAckBusyId(null);
    }
  };

  const handleResponseAction = async (params: {
    alertKey: string;
    action:
      | 'acknowledge'
      | 'review'
      | 'propose_mitigation'
      | 'accept_proposal'
      | 'reject_proposal'
      | 'revise_proposal'
      | 'monitor'
      | 'resolve';
    recommendationId?: string;
    proposalId?: string;
    note?: string;
  }) => {
    setResponseBusy(true);
    setError(null);
    try {
      await apiProvider.performEarlyWarningResponseAction(params);
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Response action failed');
    } finally {
      setResponseBusy(false);
    }
  };

  const activeCycle: EarlyWarningCycleSummary | null =
    mode === 'demo' ? (statusData?.demo ?? null) : (statusData?.live ?? null);
  const sim = statusData?.simulation;

  const modeResponses: WarningResponseRecord[] = useMemo(
    () => (mode === 'demo' ? (statusData?.responses?.demo ?? []) : (statusData?.responses?.live ?? [])),
    [mode, statusData?.responses]
  );

  const modeMetrics: OperationalResponseMetricsDto | null =
    mode === 'demo' ? (statusData?.metrics?.demo ?? null) : (statusData?.metrics?.live ?? null);

  const activeResponseRecord = useMemo(() => {
    if (modeResponses.length === 0) return null;
    if (selectedAlertKey) {
      return modeResponses.find((r) => r.alertKey === selectedAlertKey) ?? modeResponses[0];
    }
    return modeResponses[0];
  }, [modeResponses, selectedAlertKey]);

  if (apiMode !== 'api' || !authUser) {
    return (
      <PanelCard
        title={
          mode === 'demo'
            ? 'Proactive Early-Warning Engine · DEMO SIMULATION'
            : 'Proactive Early-Warning Engine · LIVE DATA'
        }
        subtitle="Runs upcoming-flight delay, risk, and anomaly inference through FastAPI ML models."
      >
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {apiMode !== 'api'
            ? 'Switch VITE_API_MODE="api" and sign in to run the Node.js + FastAPI ML early-warning pipeline.'
            : 'Sign in with an operator or administrator account to run ML early-warning evaluations.'}
        </p>
      </PanelCard>
    );
  }

  return (
    <PanelCard
      title={
        mode === 'demo'
          ? 'Proactive Early-Warning & Response Engine · DEMO SIMULATION'
          : 'Proactive Early-Warning & Response Engine · LIVE DATA'
      }
      subtitle={
        mode === 'demo'
          ? 'Deterministic synthetic schedules & weather processed through the real FastAPI ML models with counterfactual mitigation comparison.'
          : 'Verified upcoming schedules enriched with OpenSky & Open-Meteo through the shared ML pipeline.'
      }
      action={
        <div className="flex items-center gap-2">
          {mode === 'demo' ? (
            <SimulatedBadge />
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
              <Activity className="w-3 h-3" />
              LIVE DATA
            </span>
          )}
        </div>
      }
    >
      <div className="space-y-5">
        {mode === 'demo' && sim && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#071028] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Scenario:
                  <select
                    aria-label="Select synthetic scenario"
                    value={sim.scenarioId}
                    disabled={loading}
                    onChange={(e) =>
                      void handleSimulationControl('select', e.target.value as ScenarioPresetId)
                    }
                    className="ml-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1838] px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                  >
                    {sim.scenarios.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {preset.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Speed:
                  <select
                    aria-label="Simulation speed"
                    value={speedMultiplier}
                    onChange={(e) => setSpeedMultiplier(Number(e.target.value))}
                    className="ml-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0c1838] px-2 py-1 text-xs text-slate-900 dark:text-white"
                  >
                    <option value={1}>1x</option>
                    <option value={2}>2x</option>
                    <option value={4}>4x</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {sim.status === 'running' ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={loading}
                    onClick={() => void handleSimulationControl('pause')}
                  >
                    <Pause className="w-3.5 h-3.5 mr-1" /> Pause
                  </Button>
                ) : sim.status === 'paused' ? (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={loading}
                    onClick={() => void handleSimulationControl('resume')}
                  >
                    <Play className="w-3.5 h-3.5 mr-1" /> Resume
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={loading}
                    onClick={() => void handleSimulationControl('start', sim.scenarioId)}
                  >
                    <Play className="w-3.5 h-3.5 mr-1" /> Start Simulation
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={loading || sim.currentStageIndex >= sim.totalStages - 1}
                  onClick={() => void handleSimulationControl('step')}
                >
                  <SkipForward className="w-3.5 h-3.5 mr-1" /> Step
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={loading}
                  onClick={() => void handleSimulationControl('replay')}
                >
                  <FastForward className="w-3.5 h-3.5 mr-1" /> Replay
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={loading}
                  onClick={() => void handleSimulationControl('reset')}
                >
                  <RotateCcw className="w-3.5 h-3.5 mr-1" /> Reset
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs pt-1">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Timeline Stage</span>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {sim.stageLabel} ({sim.currentStageIndex + 1}/{sim.totalStages})
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Simulated Clock</span>
                <p className="font-mono-tabular text-slate-900 dark:text-white mt-0.5 flex items-center gap-1">
                  <Clock className="w-3 h-3 text-sky-500" />
                  {formatIstDateTime(sim.simulatedClockIso)}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Evaluator Status</span>
                <p className="font-semibold text-slate-900 dark:text-white mt-0.5 capitalize">
                  {sim.isEvaluating ? 'Evaluating…' : sim.status} ({sim.evaluationsCount} runs)
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Last Evaluated</span>
                <p className="font-mono-tabular text-slate-900 dark:text-white mt-0.5">
                  {sim.lastEvaluatedAt ? formatIstDateTime(sim.lastEvaluatedAt) : 'Not run yet'}
                </p>
              </div>
            </div>

            <div className="w-full bg-slate-200 dark:bg-slate-800 h-1.5 rounded-full overflow-hidden">
              <div
                className="bg-sky-500 h-full transition-all duration-300"
                style={{
                  width: `${Math.round(((sim.currentStageIndex + 1) / sim.totalStages) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {mode === 'live' && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#071028] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600 dark:text-slate-300">
                {activeCycle ? (
                  <span>{activeCycle.statusMessage}</span>
                ) : (
                  <span>Click Run Live Evaluation to assess verified upcoming flights.</span>
                )}
              </div>
              <Button
                size="sm"
                variant="primary"
                disabled={loading}
                onClick={() => void handleRunEvaluation()}
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
                Run Live Evaluation
              </Button>
            </div>

            {activeCycle && (
              <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Schedules</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {activeCycle.providerSources.schedules}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">Weather Feed</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {activeCycle.providerSources.weather}
                    {activeCycle.providerSources.weatherFetchedAt && (
                      <span className="block font-normal font-mono-tabular text-slate-500 dark:text-slate-400">
                        {formatIstDateTime(activeCycle.providerSources.weatherFetchedAt)}
                      </span>
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500 dark:text-slate-400">OpenSky Telemetry</dt>
                  <dd className="font-semibold text-slate-900 dark:text-white mt-0.5">
                    {activeCycle.providerSources.telemetry}
                    {activeCycle.providerSources.telemetryFetchedAt && (
                      <span className="block font-normal font-mono-tabular text-slate-500 dark:text-slate-400">
                        {formatIstDateTime(activeCycle.providerSources.telemetryFetchedAt)}
                      </span>
                    )}
                  </dd>
                </div>
              </dl>
            )}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
          >
            {error}
          </div>
        )}

        {/* A. Active Warnings & ML Predictions */}
        {activeCycle && activeCycle.evaluations.length > 0 ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>
                Evaluated {activeCycle.eligibleFlightsCount} upcoming flight(s) ·{' '}
                <strong className="text-slate-900 dark:text-white">
                  {activeCycle.warningsCount} qualifying early warning(s)
                </strong>
              </span>
              <span className="font-mono-tabular">
                Evaluated {formatIstDateTime(activeCycle.evaluatedAt)}
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {activeCycle.evaluations.map((item) => {
                const isAcked = Boolean(item.alertId && ackedCodes[item.alertId]);
                const respKey = item.alertCode ?? `EW-${mode.toUpperCase()}-${item.flightId}`;
                const respRecord = modeResponses.find((r) => r.alertKey === respKey);
                const isSelected = activeResponseRecord?.alertKey === respKey;

                return (
                  <div
                    key={`${item.mode}-${item.flightId}`}
                    className={`rounded-xl border p-4 space-y-2.5 ${
                      isSelected
                        ? 'border-sky-500/60 bg-sky-500/5 dark:bg-[#0c1838]'
                        : item.qualifiesForWarning
                          ? 'border-amber-500/40 bg-amber-500/5 dark:bg-[#0c1838]'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#071028]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            {item.flightNumber}
                          </span>
                          <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                            {item.origin} → {item.destination}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              PROVENANCE_BADGE_CLASS[item.inputProvenance] ??
                              PROVENANCE_BADGE_CLASS.unavailable
                            }`}
                          >
                            Input: {item.inputProvenance}
                          </span>
                          {respRecord && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                              {STATE_LABELS[respRecord.state] ?? respRecord.state}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 mt-0.5">
                          Dep: {formatIstDateTime(item.scheduledDeparture)} · Predicted:{' '}
                          {formatIstDateTime(item.predictedAt)}
                        </p>
                      </div>
                      <RiskChip severity={item.warningSeverity} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 dark:bg-[#071028] rounded-lg p-2.5 border border-slate-200/70 dark:border-slate-800">
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Predicted Delay
                        </span>
                        <p className="font-bold font-mono-tabular text-slate-900 dark:text-white">
                          {item.predictedDelayMinutes} min
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Risk / Score
                        </span>
                        <p className="font-bold font-mono-tabular text-slate-900 dark:text-white capitalize">
                          {item.predictedRiskSeverity} ({item.compositeScore})
                        </p>
                      </div>
                      <div>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          Anomaly
                        </span>
                        <p className="font-bold text-slate-900 dark:text-white">
                          {item.anomalyFlag ? (
                            <span className="text-[#EB5757]">Flagged ({item.anomalyScore})</span>
                          ) : (
                            <span className="text-emerald-600 dark:text-emerald-400">Normal</span>
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-1">
                      <p>
                        <strong>Engine:</strong>{' '}
                        {item.predictionSource === 'ml'
                          ? `${item.modelName} (${item.modelVersion})`
                          : 'Deterministic Rule Fallback'}{' '}
                        · <strong>Training Provenance:</strong> {item.modelTrainingProvenance}
                      </p>
                      <p>
                        <strong>Signals:</strong> {item.contributingSignals.slice(0, 4).join(' · ')}
                      </p>
                      {item.downstreamImpact && (
                        <p className="text-amber-700 dark:text-amber-300">
                          <AlertTriangle className="w-3 h-3 inline mr-1" />
                          Modeled Downstream Impact (
                          {item.downstreamImpact.simulated ? 'Simulated' : 'Advisory'}):{' '}
                          {item.downstreamImpact.affectedFlightIds.length} flight(s),{' '}
                          {item.downstreamImpact.affectedGateIds.length} gate(s),{' '}
                          {item.downstreamImpact.totalDelayMinutes} min cascade
                        </p>
                      )}
                    </div>

                    {item.qualifiesForWarning && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          <ShieldAlert className="w-3 h-3 inline mr-1 text-amber-500" />
                          {item.alertCode ?? respKey} ({item.alertAction})
                        </span>
                        <div className="flex items-center gap-1.5">
                          {respRecord && (
                            <Button
                              size="sm"
                              variant={isSelected ? 'primary' : 'secondary'}
                              onClick={() => setSelectedAlertKey(respKey)}
                            >
                              <Wrench className="w-3 h-3 mr-1" />
                              {isSelected ? 'Reviewing' : 'Mitigate'}
                            </Button>
                          )}
                          {item.alertId && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isAcked || ackBusyId === item.alertId}
                              onClick={() => void handleAcknowledge(item)}
                            >
                              <Check className="w-3 h-3 mr-1" />
                              {isAcked ? 'Acknowledged' : 'Acknowledge'}
                            </Button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {mode === 'demo'
              ? 'Press Start Simulation or select a scenario preset to evaluate upcoming synthetic flights with the trained ML models.'
              : activeCycle?.statusMessage ??
                'No live early-warning evaluation has run yet. Verified upcoming schedules are required.'}
          </p>
        )}

        {/* B, C, D: Operational Response & Mitigation Workspace */}
        {activeResponseRecord && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#071028] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                  Operational Response & Mitigation Workspace · {activeResponseRecord.flightNumber} (
                  {activeResponseRecord.airport})
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Lifecycle State:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {STATE_LABELS[activeResponseRecord.state] ?? activeResponseRecord.state}
                  </strong>{' '}
                  · Advisory only; human authorization required.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={responseBusy}
                  onClick={() =>
                    void handleResponseAction({
                      alertKey: activeResponseRecord.alertKey,
                      action: 'review',
                    })
                  }
                >
                  Mark Reviewed
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={responseBusy}
                  onClick={() =>
                    void handleResponseAction({
                      alertKey: activeResponseRecord.alertKey,
                      action: 'monitor',
                    })
                  }
                >
                  Monitor
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={responseBusy || activeResponseRecord.state === 'resolved'}
                  onClick={() =>
                    void handleResponseAction({
                      alertKey: activeResponseRecord.alertKey,
                      action: 'resolve',
                    })
                  }
                >
                  Resolve
                </Button>
              </div>
            </div>

            {/* Structured Context-Aware Recommendations */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Context-Aware Mitigation Recommendations ({activeResponseRecord.recommendations.length})
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {activeResponseRecord.recommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1838] p-3 space-y-1.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {rec.title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                          rec.feasible
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {rec.feasible ? 'Feasible' : 'Infeasible'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">{rec.rationale}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      <strong>Benefit:</strong> {rec.expectedBenefit}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      <strong>Limitations:</strong> {rec.limitations}
                    </p>
                    <div className="pt-1">
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={responseBusy || !rec.feasible}
                        onClick={() =>
                          void handleResponseAction({
                            alertKey: activeResponseRecord.alertKey,
                            action: 'propose_mitigation',
                            recommendationId: rec.id,
                          })
                        }
                      >
                        Create Advisory Proposal
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Proposals & Operator Decision Controls */}
            {activeResponseRecord.proposals.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Mitigation Proposals ({activeResponseRecord.proposals.length})
                </p>
                {activeResponseRecord.proposals.map((prop) => (
                  <div
                    key={prop.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0c1838] p-3 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {prop.title}{' '}
                        <span className="ml-1.5 text-[10px] uppercase px-2 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800">
                          {prop.status}
                        </span>
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Proposed by {prop.proposedBy} · {formatIstDateTime(prop.proposedAt)} ·{' '}
                        {prop.feasibilityReason}
                      </p>
                    </div>
                    {prop.status === 'pending' && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={responseBusy || !prop.feasible}
                          onClick={() =>
                            void handleResponseAction({
                              alertKey: activeResponseRecord.alertKey,
                              action: 'accept_proposal',
                              proposalId: prop.id,
                            })
                          }
                        >
                          Accept & Reassess
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={responseBusy}
                          onClick={() =>
                            void handleResponseAction({
                              alertKey: activeResponseRecord.alertKey,
                              action: 'reject_proposal',
                              proposalId: prop.id,
                            })
                          }
                        >
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Baseline vs Proactive Intervention Comparison (Demo Scenario) */}
            {activeResponseRecord.comparison && (
              <div className="rounded-lg border border-sky-500/40 bg-sky-500/5 p-3.5 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <GitCompare className="w-4 h-4 text-sky-500" />
                    Simulated Counterfactual Impact Comparison (Baseline vs Intervention)
                  </span>
                  <span className="text-[10px] uppercase font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    Outcome: {activeResponseRecord.comparison.outcome}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  {activeResponseRecord.comparison.outcomeSummary}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="bg-white dark:bg-[#0c1838] p-2 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">Affected Flights</span>
                    <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      {activeResponseRecord.comparison.baseline.affectedFlightsCount} →{' '}
                      {activeResponseRecord.comparison.intervention.affectedFlightsCount} (
                      {activeResponseRecord.comparison.deltas.affectedFlightsDelta >= 0 ? '+' : ''}
                      {activeResponseRecord.comparison.deltas.affectedFlightsDelta})
                    </p>
                  </div>
                  <div className="bg-white dark:bg-[#0c1838] p-2 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">Affected Gates</span>
                    <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      {activeResponseRecord.comparison.baseline.affectedGatesCount} →{' '}
                      {activeResponseRecord.comparison.intervention.affectedGatesCount} (
                      {activeResponseRecord.comparison.deltas.affectedGatesDelta >= 0 ? '+' : ''}
                      {activeResponseRecord.comparison.deltas.affectedGatesDelta})
                    </p>
                  </div>
                  <div className="bg-white dark:bg-[#0c1838] p-2 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">Modeled Delay</span>
                    <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      {activeResponseRecord.comparison.baseline.estimatedDownstreamDelayMinutes}m →{' '}
                      {activeResponseRecord.comparison.intervention.estimatedDownstreamDelayMinutes}m
                      ({activeResponseRecord.comparison.deltas.estimatedDelayDeltaMinutes >= 0
                        ? '+'
                        : ''}
                      {activeResponseRecord.comparison.deltas.estimatedDelayDeltaMinutes}m)
                    </p>
                  </div>
                  <div className="bg-white dark:bg-[#0c1838] p-2 rounded border border-slate-200 dark:border-slate-800">
                    <span className="text-slate-500">Gate Conflicts</span>
                    <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      {activeResponseRecord.comparison.baseline.gateConflictsCount} →{' '}
                      {activeResponseRecord.comparison.intervention.gateConflictsCount} (
                      {activeResponseRecord.comparison.deltas.gateConflictsDelta >= 0 ? '+' : ''}
                      {activeResponseRecord.comparison.deltas.gateConflictsDelta})
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Response Timeline */}
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Response Audit Timeline
              </p>
              <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
                {activeResponseRecord.timeline.map((ev) => (
                  <li key={ev.id} className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {formatIstDateTime(ev.timestamp)}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">{ev.label}</span>
                    <span className="text-slate-500 dark:text-slate-400">({ev.actor})</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* E. Operational Response Analytics */}
        {modeMetrics && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#071028] p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Operational Response Metrics (
                {modeMetrics.isSimulatedMetrics ? 'Simulated Demo Timestamps' : 'Live Operator Timestamps'}
                )
              </p>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {modeMetrics.availabilityNote}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Avg Lead Time
                </span>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                  {formatSecondsOrUnavailable(modeMetrics.averageAlertLeadTimeMinutes, 'm')}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Avg Time to Ack
                </span>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                  {formatSecondsOrUnavailable(modeMetrics.averageTimeToAcknowledgeSeconds)}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Avg Time to Review
                </span>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                  {formatSecondsOrUnavailable(modeMetrics.averageTimeToFirstReviewSeconds)}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Avg Time to Proposal
                </span>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                  {formatSecondsOrUnavailable(modeMetrics.averageTimeToProposalSeconds)}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Proposals (Acc/Rej)
                </span>
                <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                  {modeMetrics.acceptedProposalsCount} / {modeMetrics.rejectedProposalsCount}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </PanelCard>
  );
};
