import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import type { RiskEvent } from '@/src/services/models';
import { formatIstDateTime } from '@/src/utils/formatters';
import { Button } from '@/src/components/ui/Button';
import { RiskChip, SimulatedBadge } from '@/src/components/ui/StatusIndicators';
import { TimelineList } from '@/src/components/ui/TimelineList';

export const RiskDetailContent: React.FC<{
  risk: RiskEvent;
  onNavigate?: () => void;
}> = ({ risk, onNavigate }) => {
  const { flights, gates, acknowledgeRisk } = useAeroStore();
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const relatedFlights = flights.filter((f) => risk.relatedFlightIds.includes(f.id));
  const relatedGates = gates.filter((g) => risk.relatedGateIds.includes(g.id));

  const handleAction = async (resolve: boolean) => {
    setSubmitting(true);
    try {
      await acknowledgeRisk({
        id: risk.id,
        note: note.trim() || undefined,
        resolve,
      });
      setNote('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
            <span>{risk.id}</span>
            <span aria-hidden="true">·</span>
            <span>{risk.airport}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{risk.category}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">Status: {risk.status}</span>
          </div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-white mt-1">
            {risk.title}
          </h3>
        </div>
        <RiskChip severity={risk.severity} />
      </div>

      <SimulatedBadge />

      {/* Score & Probability Metrics */}
      <div className="grid grid-cols-3 gap-3">
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Composite Score</p>
          <p className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-0.5">
            {risk.score}
            <span className="text-xs font-normal text-slate-400"> / 100</span>
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Probability</p>
          <p className="text-xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-0.5">
            {risk.probability}%
          </p>
        </div>
        <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">Predicted Window</p>
          <p className="text-xs font-semibold font-mono-tabular text-slate-900 dark:text-white mt-1.5">
            {formatIstDateTime(risk.predictedOccurrence)}
          </p>
        </div>
      </div>

      {/* Simulated Explanation */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800 space-y-2">
        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Simulated Operational Explanation
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {risk.description}
        </p>
      </div>

      {/* Detected Signals */}
      <div>
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
          Detected Signals ({risk.detectedSignals.length})
        </h4>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
          {risk.detectedSignals.map((sig, idx) => (
            <div key={idx} className="p-3 flex items-start justify-between gap-3 text-xs">
              <div>
                <p className="font-medium text-slate-900 dark:text-slate-100">{sig.type}</p>
                <p className="text-slate-600 dark:text-slate-300 mt-0.5">{sig.value}</p>
              </div>
              <div className="text-right shrink-0 font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                <p>{sig.source}</p>
                <p>{formatIstDateTime(sig.timestamp)}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Consequences & Suggested Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Downstream Consequences
          </h4>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
            {risk.consequences.map((c, idx) => (
              <li key={idx}>{c}</li>
            ))}
          </ul>
        </div>
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Recommended Actions (Simulated)
          </h4>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 list-disc pl-4">
            {risk.suggestedActions.map((a, idx) => (
              <li key={idx}>{a}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Connected Flights & Gates */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Connected Flights ({relatedFlights.length})
          </h4>
          <div className="space-y-1.5">
            {relatedFlights.map((f) => (
              <Link
                key={f.id}
                to={`/flights/${f.id}`}
                onClick={onNavigate}
                className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-500/50 text-xs transition-colors"
              >
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                  {f.flightNumber}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {f.origin} → {f.destination} · Gate {f.gateAssigned}
                </span>
              </Link>
            ))}
          </div>
        </div>
        <div>
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Connected Gates ({relatedGates.length})
          </h4>
          <div className="space-y-1.5">
            {relatedGates.map((g) => (
              <Link
                key={g.id}
                to="/gates"
                onClick={onNavigate}
                className="flex items-center justify-between px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-sky-500/50 text-xs transition-colors"
              >
                <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                  {g.airport} · Gate {g.code}
                </span>
                <span className="text-slate-500 dark:text-slate-400">{g.terminal}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Acknowledgement & Audit Trail */}
      <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800 space-y-3">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Operator Action & Audit Trail
        </h4>
        {risk.status !== 'resolved' && (
          <div className="space-y-2.5">
            <label htmlFor={`note-${risk.id}`} className="sr-only">
              Operational acknowledgement note
            </label>
            <input
              id={`note-${risk.id}`}
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional dispatch note (e.g., Coordinated gate reassignment to A08)..."
              className="w-full px-3 py-2 text-xs rounded-lg bg-white dark:bg-[#0c1838] border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-sky-500"
            />
            <div className="flex flex-wrap gap-2">
              {risk.status === 'open' && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => handleAction(false)}
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Acknowledge Alert
                </Button>
              )}
              <Button
                size="sm"
                variant="primary"
                disabled={submitting}
                onClick={() => handleAction(true)}
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Mark Resolved
              </Button>
            </div>
          </div>
        )}

        <div className="pt-2">
          <TimelineList
            items={risk.auditTrail.map((a) => ({
              id: a.id,
              timestamp: a.timestamp,
              actor: a.actor,
              title: a.action.replace('_', ' ').toUpperCase(),
              detail: a.note,
            }))}
          />
        </div>
      </div>
    </div>
  );
};
