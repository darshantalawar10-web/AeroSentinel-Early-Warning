import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRightLeft, CheckCircle2, Clock } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import type { Gate } from '@/src/services/models';
import { formatIstDateTime, formatIstTime } from '@/src/utils/formatters';
import { Button } from '@/src/components/ui/Button';
import { ModalDrawer } from '@/src/components/ui/ModalDrawer';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { DashboardSkeleton } from '@/src/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/src/components/ui/StateDisplay';
import { GateStatusBadge, SimulatedBadge } from '@/src/components/ui/StatusIndicators';

// Timeline window: 08:00Z to 18:00Z (600 minutes)
const WINDOW_START_MIN = 8 * 60;
const WINDOW_SPAN_MIN = 10 * 60;

function toTimelinePct(iso: string): number {
  const d = new Date(iso);
  const mins = d.getUTCHours() * 60 + d.getUTCMinutes();
  const clamped = Math.max(WINDOW_START_MIN, Math.min(WINDOW_START_MIN + WINDOW_SPAN_MIN, mins));
  return ((clamped - WINDOW_START_MIN) / WINDOW_SPAN_MIN) * 100;
}

function isCompatibleAvailableTarget(candidate: Gate, source: Gate): boolean {
  return (
    candidate.airport === source.airport &&
    candidate.id !== source.id &&
    candidate.status === 'free' &&
    !candidate.hasConflict
  );
}

export const GateManagementPage: React.FC = () => {
  const { gates, flights, loading, error, refreshAll, proposeGateAssignment, selectedAirport, dataMode } =
    useAeroStore();

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedGateId, setSelectedGateId] = useState<string | null>(null);
  const [reassignFlightId, setReassignFlightId] = useState<string>('');
  const [targetGateId, setTargetGateId] = useState<string>('');
  const [reason, setReason] = useState<string>('Resolve turnaround overlap conflict');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const filteredGates = useMemo(() => {
    return gates.filter((g) => {
      if (statusFilter === 'conflict') return g.hasConflict;
      if (statusFilter !== 'ALL' && g.status !== statusFilter) return false;
      return true;
    });
  }, [gates, statusFilter]);

  const activeGate: Gate | null = gates.find((g) => g.id === selectedGateId) ?? null;

  const compatibleTargetGates = useMemo(() => {
    if (!activeGate) return [];
    return gates.filter((g) => isCompatibleAvailableTarget(g, activeGate));
  }, [activeGate, gates]);

  const openGateDrawer = (gate: Gate) => {
    setSelectedGateId(gate.id);
    setFeedback(null);
    const conflictSlot = gate.schedule.find((s) => s.isConflict) ?? gate.schedule[0];
    setReassignFlightId(conflictSlot?.flightId ?? '');
    const candidate = gates.find((g) => isCompatibleAvailableTarget(g, gate));
    setTargetGateId(candidate?.id ?? '');
  };

  const handleProposeReassignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGate || !reassignFlightId || !targetGateId) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await proposeGateAssignment({
        gateId: activeGate.id,
        flightId: reassignFlightId,
        targetGateId,
        reason: reason.trim() || 'Operational stand balancing',
      });
      setFeedback('Simulated gate reassignment applied across flights, gates, and alerts.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && gates.length === 0) return <DashboardSkeleton />;
  if (error) return <ErrorState message={error} onRetry={refreshAll} />;
  if (dataMode === 'live') {
    return (
      <EmptyState
        title="No Live Gate Data"
        description="Gate assignments and conflict scenarios are not provided by OpenSky and are omitted in Live Data mode."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'ALL', label: `All Gates (${gates.length})` },
            {
              key: 'conflict',
              label: `Conflicts (${gates.filter((g) => g.hasConflict).length})`,
            },
            { key: 'occupied', label: 'Occupied' },
            { key: 'turnaround', label: 'Turnaround' },
            { key: 'free', label: 'Available' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                statusFilter === tab.key
                  ? 'bg-sky-500/20 text-sky-600 dark:text-sky-300 border border-sky-500/40'
                  : 'bg-white dark:bg-[#0c1838] text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <SimulatedBadge />
      </div>

      {filteredGates.length === 0 ? (
        <EmptyState
          title="No Gates Match Filter"
          description={`No stands matched "${statusFilter}" at ${selectedAirport}.`}
          actionLabel="Show All Gates"
          onAction={() => setStatusFilter('ALL')}
        />
      ) : (
        <>
          {/* Timeline Ruler Legend */}
          <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 px-1">
            <span>Gate Occupancy Timeline (13:30–23:30 IST)</span>
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-500/40 border border-sky-500" />
                Scheduled
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#F2994A]/50 border border-[#F2994A]" />
                Estimated
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#EB5757]/60 border border-[#EB5757]" />
                Conflict Overlap
              </span>
            </div>
          </div>

          {/* Visual Gate Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredGates.map((gate) => {
              const assignedFlight = flights.find((f) => f.id === gate.assignedFlightId);
              return (
                <PanelCard key={gate.id} className="hover:border-sky-500/50 transition-colors">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => openGateDrawer(gate)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openGateDrawer(gate);
                      }
                    }}
                    className="space-y-4 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base font-bold font-mono-tabular text-slate-900 dark:text-white">
                            {gate.airport} · {gate.code}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {gate.terminal}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          Capacity: {gate.capacity}
                        </p>
                      </div>
                      <GateStatusBadge status={gate.status} />
                    </div>

                    {/* Assigned Flight Summary */}
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800 text-xs">
                      {assignedFlight ? (
                        <div className="flex items-center justify-between">
                          <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                            {assignedFlight.flightNumber} ({assignedFlight.aircraftType})
                          </span>
                          <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                            {assignedFlight.origin} → {assignedFlight.destination}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">
                          Stand currently clear · Ready for reassignment
                        </span>
                      )}
                    </div>

                    {/* Horizontal Schedule vs Estimated Bar */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[10px] font-mono-tabular text-slate-400">
                        <span>13:30</span>
                        <span>15:30</span>
                        <span>17:30</span>
                        <span>19:30</span>
                        <span>21:30</span>
                        <span>23:30</span>
                      </div>
                      <div className="relative h-8 rounded bg-slate-100 dark:bg-[#071028] border border-slate-200 dark:border-slate-800 overflow-hidden">
                        {gate.schedule.map((slot) => {
                          const schedLeft = toTimelinePct(slot.start);
                          const schedWidth = Math.max(4, toTimelinePct(slot.end) - schedLeft);
                          const estLeft = toTimelinePct(slot.estimatedStart);
                          const estWidth = Math.max(4, toTimelinePct(slot.estimatedEnd) - estLeft);

                          return (
                            <React.Fragment key={slot.flightId}>
                              <div
                                title={`${slot.flightNumber} Scheduled: ${formatIstTime(slot.start)} - ${formatIstTime(slot.end)}`}
                                style={{ left: `${schedLeft}%`, width: `${schedWidth}%` }}
                                className="absolute top-1 h-2.5 rounded-sm bg-sky-500/40 border border-sky-500/70"
                              />
                              <div
                                title={`${slot.flightNumber} Estimated: ${formatIstTime(slot.estimatedStart)} - ${formatIstTime(slot.estimatedEnd)}`}
                                style={{ left: `${estLeft}%`, width: `${estWidth}%` }}
                                className={`absolute bottom-1 h-3 rounded-sm flex items-center px-1 text-[9px] font-mono-tabular text-white truncate ${
                                  slot.isConflict
                                    ? 'bg-[#EB5757]/85 border border-[#EB5757]'
                                    : 'bg-[#F2994A]/75 border border-[#F2994A]'
                                }`}
                              >
                                {slot.flightNumber}
                              </div>
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>

                    {gate.hasConflict && gate.conflictReason && (
                      <div className="flex items-start gap-2 text-xs text-[#EB5757]">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{gate.conflictReason}</span>
                      </div>
                    )}
                  </div>
                </PanelCard>
              );
            })}
          </div>
        </>
      )}

      {/* Gate Detail & Reassignment Drawer */}
      <ModalDrawer
        open={Boolean(activeGate)}
        onClose={() => setSelectedGateId(null)}
        title={activeGate ? `${activeGate.airport} · Gate ${activeGate.code}` : 'Gate Details'}
        subtitle={activeGate ? `${activeGate.terminal} · ${activeGate.capacity}` : undefined}
      >
        {activeGate && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <GateStatusBadge status={activeGate.status} />
              <SimulatedBadge compact />
            </div>

            {activeGate.hasConflict && activeGate.conflictReason && (
              <div className="p-3.5 rounded-lg border border-[#EB5757]/40 bg-[#EB5757]/10 text-xs text-[#EB5757] flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeGate.conflictReason}</span>
              </div>
            )}

            {/* Schedule Slots */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                Scheduled & Estimated Windows
              </h3>
              <div className="space-y-2">
                {activeGate.schedule.map((slot) => (
                  <div
                    key={slot.flightId}
                    className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                      slot.isConflict
                        ? 'border-[#EB5757]/40 bg-[#EB5757]/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#071028]'
                    }`}
                  >
                    <div>
                      <p className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                        {slot.flightNumber}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 mt-0.5">
                        Sched: {formatIstTime(slot.start)} – {formatIstTime(slot.end)}
                      </p>
                    </div>
                    <div className="text-right font-mono-tabular">
                      <p className="text-[11px] text-sky-600 dark:text-sky-400">
                        Est: {formatIstTime(slot.estimatedStart)} – {formatIstTime(slot.estimatedEnd)}
                      </p>
                      {slot.isConflict && (
                        <span className="text-[10px] font-semibold text-[#EB5757]">
                          Overlap Flagged
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Propose Reassignment Form */}
            {activeGate.schedule.length > 0 && compatibleTargetGates.length > 0 && (
              <form
                onSubmit={handleProposeReassignment}
                className="p-4 rounded-xl bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
                  <ArrowRightLeft className="w-4 h-4 text-sky-500" />
                  <span>Propose Gate Reassignment (Simulated)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="reassign-flight"
                      className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Flight to Move
                    </label>
                    <select
                      id="reassign-flight"
                      value={reassignFlightId}
                      onChange={(e) => setReassignFlightId(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs rounded-lg bg-white dark:bg-[#0c1838] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    >
                      {activeGate.schedule.map((s) => (
                        <option key={s.flightId} value={s.flightId}>
                          {s.flightNumber} ({formatIstTime(s.estimatedStart)})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="reassign-target"
                      className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Target Available Stand
                    </label>
                    <select
                      id="reassign-target"
                      value={targetGateId}
                      onChange={(e) => setTargetGateId(e.target.value)}
                      className="w-full h-9 px-2.5 text-xs rounded-lg bg-white dark:bg-[#0c1838] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                    >
                      {compatibleTargetGates.map((g) => (
                        <option key={g.id} value={g.id}>
                          Gate {g.code} ({g.terminal} · {g.status})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="reassign-reason"
                    className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Dispatch Rationale
                  </label>
                  <input
                    id="reassign-reason"
                    type="text"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full h-9 px-3 text-xs rounded-lg bg-white dark:bg-[#0c1838] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>

                <Button type="submit" variant="primary" size="sm" disabled={submitting}>
                  {submitting ? 'Applying...' : 'Confirm Simulated Reassignment'}
                </Button>

                {feedback && (
                  <p className="text-xs text-[#27AE60] flex items-center gap-1.5 pt-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {feedback}
                  </p>
                )}
              </form>
            )}

            {/* Assignment History */}
            <div>
              <h3 className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
                Assignment History
              </h3>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {activeGate.history.map((h, i) => (
                  <div key={i} className="p-3 text-xs flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                        {h.flightNumber}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300 mt-0.5">{h.action}</p>
                    </div>
                    <div className="text-right font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      <p>{h.operator}</p>
                      <p className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" /> {formatIstDateTime(h.timestamp)}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </ModalDrawer>
    </div>
  );
};
