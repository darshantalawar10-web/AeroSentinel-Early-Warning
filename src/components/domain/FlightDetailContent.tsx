import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, MapPin, Plane, Users } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import type { Flight } from '@/src/services/models';
import { formatIstDateTime, formatIstTime, formatMinutesDelta } from '@/src/utils/formatters';
import { FlightStatusBadge, RiskChip, SimulatedBadge } from '@/src/components/ui/StatusIndicators';

export const FlightDetailContent: React.FC<{
  flight: Flight;
  onNavigate?: () => void;
}> = ({ flight, onNavigate }) => {
  const { risks, gates } = useAeroStore();

  const linkedRisks = risks.filter((r) => r.relatedFlightIds.includes(flight.id));
  const assignedGate = gates.find(
    (g) => g.code === flight.gateAssigned && (g.airport === flight.origin || g.airport === flight.destination)
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-white">
              {flight.flightNumber}
            </span>
            <FlightStatusBadge status={flight.status} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {flight.airline} · {flight.aircraftType} · Tail {flight.tailNumber}
          </p>
        </div>
        <SimulatedBadge compact />
      </div>

      {/* Route Banner */}
      <div className="grid grid-cols-3 items-center gap-3 p-4 rounded-xl bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
        <div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Origin</p>
          <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-white">
            {flight.origin}
          </p>
          <p className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300 mt-0.5">
            Sched {formatIstTime(flight.scheduledDeparture)}
          </p>
          <p className="text-[11px] font-mono-tabular text-sky-600 dark:text-sky-400">
            Est {formatIstTime(flight.estimatedDeparture)}
          </p>
        </div>

        <div className="flex flex-col items-center justify-center text-center">
          <div className="flex items-center gap-2 text-slate-400">
            <span className="h-px w-6 bg-slate-300 dark:bg-slate-700" />
            <Plane className="w-4 h-4 text-sky-500" aria-hidden="true" />
            <span className="h-px w-6 bg-slate-300 dark:bg-slate-700" />
          </div>
          <span
            className={`text-xs font-mono-tabular font-medium mt-1 ${
              flight.delayMinutes > 15
                ? 'text-[#EB5757]'
                : flight.delayMinutes > 0
                  ? 'text-[#F2994A]'
                  : 'text-[#27AE60]'
            }`}
          >
            {formatMinutesDelta(flight.delayMinutes)}
          </span>
        </div>

        <div className="text-right">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Destination</p>
          <p className="text-lg font-bold font-mono-tabular text-slate-900 dark:text-white">
            {flight.destination}
          </p>
          <p className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300 mt-0.5">
            Sched {formatIstTime(flight.scheduledArrival)}
          </p>
          <p className="text-[11px] font-mono-tabular text-sky-600 dark:text-sky-400">
            Est {formatIstTime(flight.estimatedArrival)}
          </p>
        </div>
      </div>

      {/* Telemetry & Stand */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Gate</span>
          </div>
          <p className="text-sm font-semibold font-mono-tabular text-slate-900 dark:text-white mt-1">
            {flight.gateAssigned}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Altitude</span>
          </div>
          <p className="text-sm font-semibold font-mono-tabular text-slate-900 dark:text-white mt-1">
            {flight.altitudeFt ? `${flight.altitudeFt.toLocaleString()} ft` : 'On Ground'}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Plane className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ground Speed</span>
          </div>
          <p className="text-sm font-semibold font-mono-tabular text-slate-900 dark:text-white mt-1">
            {flight.speedKts ? `${flight.speedKts} kts` : '0 kts'}
          </p>
        </div>
        <div className="p-3 rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Passengers</span>
          </div>
          <p className="text-sm font-semibold font-mono-tabular text-slate-900 dark:text-white mt-1">
            {flight.passengers ?? '—'}
          </p>
        </div>
      </div>

      {/* Linked Gate */}
      {assignedGate && (
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                Assigned Stand: {assignedGate.airport} Gate {assignedGate.code}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {assignedGate.terminal} · {assignedGate.capacity}
                {assignedGate.hasConflict && assignedGate.conflictReason
                  ? ` · Conflict: ${assignedGate.conflictReason}`
                  : ' · No stand overlap detected'}
              </p>
            </div>
            <Link
              to="/gates"
              onClick={onNavigate}
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1 shrink-0"
            >
              Inspect Gate <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Linked Risks */}
      <div>
        <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
          Linked Operational Risks ({linkedRisks.length})
        </h3>
        {linkedRisks.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No active operational risk advisories linked to {flight.flightNumber}.
          </p>
        ) : (
          <div className="space-y-2.5">
            {linkedRisks.map((risk) => (
              <Link
                key={risk.id}
                to={`/risks/${risk.id}`}
                onClick={onNavigate}
                className="block p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-500/50 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-900 dark:text-white">
                    {risk.title}
                  </span>
                  <RiskChip severity={risk.severity} />
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
                  {risk.id} · Score {risk.score} · Prob {risk.probability}% ·{' '}
                  {formatIstDateTime(risk.predictedOccurrence)}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
