import React from 'react';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import type {
  FlightStatus,
  GateStatus,
  RiskSeverity,
  WeatherAdvisoryLevel,
} from '@/src/services/models';
import { useAeroStore } from '@/src/hooks/useAeroStore';

export const RiskChip: React.FC<{ severity: RiskSeverity; label?: string }> = ({
  severity,
  label,
}) => {
  const styles: Record<RiskSeverity, { color: string; text: string; Icon: React.ElementType }> = {
    low: {
      color: 'text-[#27AE60] bg-[#27AE60]/10 border-[#27AE60]/25',
      text: label || 'Low',
      Icon: CheckCircle2,
    },
    medium: {
      color: 'text-[#F2994A] bg-[#F2994A]/10 border-[#F2994A]/25',
      text: label || 'Medium',
      Icon: Info,
    },
    high: {
      color: 'text-[#F2994A] bg-[#F2994A]/15 border-[#F2994A]/35',
      text: label || 'High',
      Icon: AlertTriangle,
    },
    critical: {
      color: 'text-[#EB5757] bg-[#EB5757]/12 border-[#EB5757]/35',
      text: label || 'Critical',
      Icon: ShieldAlert,
    },
  };

  const { color, text, Icon } = styles[severity];

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${color} ${
        severity === 'critical' ? 'status-pulse status-pulse-critical' : ''
      }`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
};

export const FlightStatusBadge: React.FC<{ status: FlightStatus }> = ({ status }) => {
  const map: Record<FlightStatus, { cls: string; label: string }> = {
    scheduled: {
      cls: 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700',
      label: 'Scheduled',
    },
    enroute: {
      cls: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
      label: 'Enroute',
    },
    landed: {
      cls: 'text-[#27AE60] bg-[#27AE60]/10 border-[#27AE60]/25',
      label: 'Landed',
    },
    delayed: {
      cls: 'text-[#F2994A] bg-[#F2994A]/12 border-[#F2994A]/30',
      label: 'Delayed',
    },
    diverted: {
      cls: 'text-[#EB5757] bg-[#EB5757]/12 border-[#EB5757]/30',
      label: 'Diverted',
    },
  };

  const { cls, label } = map[status];
  const pulseClass =
    status === 'diverted'
      ? 'status-pulse status-pulse-critical'
      : status === 'delayed'
        ? 'status-pulse status-pulse-amber'
        : '';

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${cls} ${pulseClass}`}
    >
      {label}
    </span>
  );
};

export const GateStatusBadge: React.FC<{ status: GateStatus }> = ({ status }) => {
  const map: Record<GateStatus, { cls: string; label: string }> = {
    free: {
      cls: 'text-[#27AE60] bg-[#27AE60]/10 border-[#27AE60]/25',
      label: 'Available',
    },
    occupied: {
      cls: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
      label: 'Occupied',
    },
    turnaround: {
      cls: 'text-[#F2994A] bg-[#F2994A]/12 border-[#F2994A]/30',
      label: 'Turnaround',
    },
    conflict: {
      cls: 'text-[#EB5757] bg-[#EB5757]/12 border-[#EB5757]/35',
      label: 'Conflict Flagged',
    },
  };
  const { cls, label } = map[status];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${cls}`}
    >
      {label}
    </span>
  );
};

export const WeatherLevelBadge: React.FC<{ level: WeatherAdvisoryLevel }> = ({ level }) => {
  const map: Record<WeatherAdvisoryLevel, { cls: string; label: string }> = {
    normal: {
      cls: 'text-[#27AE60] bg-[#27AE60]/10 border-[#27AE60]/25',
      label: 'Nominal',
    },
    advisory: {
      cls: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/25',
      label: 'Advisory',
    },
    warning: {
      cls: 'text-[#F2994A] bg-[#F2994A]/12 border-[#F2994A]/30',
      label: 'Warning',
    },
    severe: {
      cls: 'text-[#EB5757] bg-[#EB5757]/12 border-[#EB5757]/35',
      label: 'Severe Alert',
    },
  };
  const { cls, label } = map[level];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border whitespace-nowrap shrink-0 ${cls}`}
    >
      {label}
    </span>
  );
};

export const SimulatedBadge: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { dataMode } = useAeroStore();
  if (dataMode !== 'demo') return null;

  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-medium tracking-wide rounded border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-300 whitespace-nowrap shrink-0"
      title="This view uses simulated demo data and is not a real operational prediction."
    >
      <Info className="w-3 h-3 shrink-0" aria-hidden="true" />
      <span>{compact ? 'SIMULATED / DEMO DATA' : 'SIMULATED / DEMO DATA — NOT REAL PREDICTIONS'}</span>
    </span>
  );
};
