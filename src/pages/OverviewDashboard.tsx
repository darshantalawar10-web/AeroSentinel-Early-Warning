import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  CloudLightning,
  Plane,
  ShieldAlert,
  SquareKanban,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import type { Flight, RiskEvent } from '@/src/services/models';
import { formatIstDateTime } from '@/src/utils/formatters';
import { getOpenSkyStatusLabel, getTelemetryAgeLabel } from '@/src/utils/telemetryStatus';
import {
  buildFlightActivitySeries,
  createUtcTimeRange,
  filterAlertsInUtcRange,
  filterFlightsInUtcRange,
  filterGatesInUtcRange,
  filterRisksInUtcRange,
  filterWeatherInUtcRange,
  getDashboardWindowStatus,
  getLatestTimestamp,
} from '@/src/utils/dashboardDateFilters';
import { FlightDetailContent } from '@/src/components/domain/FlightDetailContent';
import { RiskDetailContent } from '@/src/components/domain/RiskDetailContent';
import { ActiveAlertsList } from '@/src/components/overview/ActiveAlertsList';
import { EarlyWarningPanel } from '@/src/components/overview/EarlyWarningPanel';
import { HazardAdvisorySimulator } from '@/src/components/overview/HazardAdvisorySimulator';
import { MonitoredFlightsCard } from '@/src/components/overview/MonitoredFlightsCard';
import { RiskDistributionCharts } from '@/src/components/overview/RiskDistributionCharts';
import { Button } from '@/src/components/ui/Button';
import { ModalDrawer } from '@/src/components/ui/ModalDrawer';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { DashboardSkeleton } from '@/src/components/ui/Skeleton';
import { ErrorState } from '@/src/components/ui/StateDisplay';
import {
  RiskChip,
  SimulatedBadge,
  WeatherLevelBadge,
} from '@/src/components/ui/StatusIndicators';

const AnimatedNumber: React.FC<{ value: number }> = ({ value }) => {
  const [displayValue, setDisplayValue] = useState(0);
  const currentValue = useRef(0);

  useEffect(() => {
    const startValue = currentValue.current;
    const startTime = performance.now();
    const duration = 650;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduceMotion || startValue === value) {
      currentValue.current = value;
      setDisplayValue(value);
      return;
    }

    let frameId = 0;
    const tick = (now: number) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - (1 - progress) ** 3;
      const nextValue = Math.round(startValue + (value - startValue) * eased);
      currentValue.current = nextValue;
      setDisplayValue(nextValue);

      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value]);

  return (
    <>
      <span aria-hidden="true">{displayValue}</span>
      <span className="sr-only">{value}</span>
    </>
  );
};

export const OverviewDashboard: React.FC = () => {
  const {
    dataMode,
    airports,
    flights,
    gates,
    risks,
    weather,
    notifications,
    loading,
    error,
    selectedAirport,
    dateRangeWindow,
    selectedDate,
    refreshAll,
    acknowledgeAlert,
    liveTelemetry,
    lastSuccessfulTelemetryFetchedAt,
    liveTelemetryLoading,
    liveTelemetryError,
  } = useAeroStore();

  const [carouselIdx, setCarouselIdx] = useState(0);
  const [selectedFlight, setSelectedFlight] = useState<Flight | null>(null);
  const [selectedRisk, setSelectedRisk] = useState<RiskEvent | null>(null);
  const [visibleSeries, setVisibleSeries] = useState({
    departures: true,
    arrivals: true,
    delayed: true,
  });

  const timeRange = useMemo(
    () => createUtcTimeRange(selectedDate, dateRangeWindow),
    [selectedDate, dateRangeWindow]
  );
  const windowFlights = useMemo(
    () => (timeRange ? filterFlightsInUtcRange(flights, timeRange) : []),
    [flights, timeRange]
  );
  const windowGates = useMemo(
    () => (timeRange ? filterGatesInUtcRange(gates, timeRange) : []),
    [gates, timeRange]
  );
  const windowRisks = useMemo(
    () => (timeRange ? filterRisksInUtcRange(risks, timeRange) : []),
    [risks, timeRange]
  );
  const windowWeather = useMemo(
    () => (timeRange ? filterWeatherInUtcRange(weather, timeRange) : []),
    [weather, timeRange]
  );
  const windowNotifications = useMemo(
    () => (timeRange ? filterAlertsInUtcRange(notifications, timeRange) : []),
    [notifications, timeRange]
  );
  const latestDashboardTimestamp = useMemo(
    () =>
      getLatestTimestamp([
        ...flights.flatMap((flight) => [flight.scheduledDeparture, flight.scheduledArrival]),
        ...gates.flatMap((gate) => [
          ...gate.schedule.flatMap((slot) => [slot.start, slot.end]),
          ...gate.history.map((entry) => entry.timestamp),
        ]),
        ...risks.map((risk) => risk.predictedOccurrence),
        ...weather.flatMap((observation) => [observation.start, observation.end]),
        ...notifications.map((notification) => notification.createdAt),
      ]),
    [flights, gates, risks, weather, notifications]
  );
  const windowRecordCount =
    windowFlights.length +
    windowGates.length +
    windowRisks.length +
    windowWeather.length +
    windowNotifications.length;
  const sourceRecordCount =
    flights.length + gates.length + risks.length + weather.length + notifications.length;
  const windowDataStatus = timeRange
    ? getDashboardWindowStatus(
        windowRecordCount,
        sourceRecordCount,
        latestDashboardTimestamp,
        timeRange
      )
    : 'missing';

  const activitySeries = useMemo(() => {
    return timeRange
      ? buildFlightActivitySeries(windowFlights, timeRange, dateRangeWindow)
      : [];
  }, [windowFlights, timeRange, dateRangeWindow]);

  const highPriorityRisks = useMemo(
    () =>
      windowRisks
        .filter((r) => r.status !== 'resolved')
        .sort((a, b) => b.score - a.score),
    [windowRisks]
  );

  const activeCarouselRisk =
    highPriorityRisks.length > 0
      ? highPriorityRisks[carouselIdx % highPriorityRisks.length]
      : null;

  const delayedFlights = useMemo(
    () => windowFlights.filter((f) => f.status === 'delayed' || f.status === 'diverted'),
    [windowFlights]
  );

  const gateConflicts = useMemo(() => windowGates.filter((g) => g.hasConflict), [windowGates]);

  const openAlerts = useMemo(
    () => windowNotifications.filter((n) => !n.acknowledgedAt),
    [windowNotifications]
  );

  if (loading && flights.length === 0) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={refreshAll} />;
  }

  if (dataMode === 'live') {
    const status = liveTelemetryLoading
      ? 'Retrieving'
      : liveTelemetry?.status ?? 'unavailable';
    const cacheAge =
      liveTelemetry?.status === 'cached'
        ? getTelemetryAgeLabel(lastSuccessfulTelemetryFetchedAt)
        : null;
    const statusStyles: Record<string, string> = {
      Retrieving: 'text-sky-600 dark:text-sky-400',
      live: 'text-emerald-600 dark:text-emerald-400',
      cached: 'text-amber-600 dark:text-amber-400',
      empty: 'text-slate-500 dark:text-slate-400',
      unavailable: 'text-rose-600 dark:text-rose-400',
    };

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Live Data · Provider responses only
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              No seeded flights, gates, risks, alerts, or analytics are included in this mode.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => void refreshAll()} disabled={loading}>
            Refresh provider data
          </Button>
        </div>

        <PanelCard
          title="OpenSky Flight Telemetry"
          subtitle="Reported state vectors for OpenSky's configured region; airport selection does not imply association. Telemetry alone does not establish delays, gate conflicts, passenger impact, or disruption propagation."
        >
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Source</dt>
              <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                {liveTelemetry?.source ?? 'OpenSky Network'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Response status</dt>
              <dd className={`mt-1 font-semibold ${statusStyles[status] ?? statusStyles.unavailable}`}>
                {getOpenSkyStatusLabel(status)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">
                Last successful provider fetch
              </dt>
              <dd className="mt-1 font-mono-tabular text-slate-900 dark:text-white">
                {lastSuccessfulTelemetryFetchedAt
                  ? formatIstDateTime(lastSuccessfulTelemetryFetchedAt)
                  : 'Not available'}
                {cacheAge && (
                  <span className="block mt-1 font-sans text-slate-500 dark:text-slate-400">
                    {cacheAge}
                  </span>
                )}
              </dd>
            </div>
          </dl>

          {liveTelemetryLoading ? (
            <p role="status" className="mt-5 text-xs text-sky-600 dark:text-sky-400">
              Requesting telemetry from the configured provider…
            </p>
          ) : liveTelemetry?.status === 'live' || liveTelemetry?.status === 'cached' ? (
            <p className="mt-5 text-xs text-slate-600 dark:text-slate-300">
              {liveTelemetry.records.length} state vectors returned by the provider. See Flight
              Network for reported positions and fields.
            </p>
          ) : (
            <p
              role={status === 'unavailable' ? 'alert' : 'status'}
              className="mt-5 text-xs text-slate-600 dark:text-slate-300"
            >
              {liveTelemetryError ??
                liveTelemetry?.message ??
                (status === 'empty'
                  ? 'The provider returned no aircraft states for this request.'
                  : 'No live provider response is available.')}
            </p>
          )}
        </PanelCard>

        <EarlyWarningPanel mode="live" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Operational Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-white">
            {selectedAirport === 'ALL'
              ? `Global ${airports.length}-Hub Network`
              : `${selectedAirport} Hub Operations`}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">Ref {selectedDate} UTC</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">Window: {dateRangeWindow.toUpperCase()}</span>
        </div>
        <SimulatedBadge />
      </div>

      <div
        role="status"
        aria-live="polite"
        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0c1838] px-4 py-2.5 text-xs text-slate-600 dark:text-slate-300"
      >
        {!timeRange ? (
          'Choose a valid operations date to view timestamped dashboard data.'
        ) : windowDataStatus === 'available' ? (
          `Showing records timestamped within this UTC window. Displayed times are IST. Dashboard data is simulated; selecting a date does not create live data.`
        ) : windowDataStatus === 'missing' ? (
          'No timestamped dashboard records are available. The date selector does not generate or fetch live data.'
        ) : windowDataStatus === 'stale' ? (
          `No records overlap this window. The latest available record is ${latestDashboardTimestamp ? formatIstDateTime(latestDashboardTimestamp) : 'undated'}; the demo data is older than the selected date.`
        ) : (
          `No records overlap this window. The latest available record is ${latestDashboardTimestamp ? formatIstDateTime(latestDashboardTimestamp) : 'undated'}, outside the selected date/time range.`
        )}
      </div>

      {/* KPI Strip (4 tiles) */}
      <div className="dashboard-stagger grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <PanelCard>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Monitored Flights
            </p>
            <Plane className="w-4 h-4 text-sky-500" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-2">
            <AnimatedNumber value={windowFlights.length} />
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
            {delayedFlights.length} delayed or diverted ·{' '}
            {windowFlights.filter((f) => f.status === 'enroute').length} airborne
          </p>
        </PanelCard>

        <PanelCard>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Active Unack Alerts · Demo Scenario
            </p>
            <ShieldAlert className="w-4 h-4 text-[#EB5757]" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-2">
            <AnimatedNumber value={openAlerts.length} />
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
            Current Demo Scenario: {windowNotifications.length} total alerts ·{' '}
            {windowRisks.filter((r) => r.severity === 'critical').length} critical risks
          </p>
        </PanelCard>

        <PanelCard>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Predicted Disruptions (Simulated)
            </p>
            <AlertTriangle className="w-4 h-4 text-[#F2994A]" aria-hidden="true" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-2">
            <AnimatedNumber value={highPriorityRisks.filter((r) => r.probability >= 65).length} />
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Composite score ≥ 65% probability · Demo data
          </p>
        </PanelCard>

        <PanelCard>
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Gate Occupancy Conflicts
            </p>
            <SquareKanban className="w-4 h-4 text-[#EB5757]" aria-hidden="true" />
          </div>
          <div className="flex items-baseline justify-between mt-2">
            <p className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white">
              <AnimatedNumber value={gateConflicts.length} />
            </p>
            <Link
              to="/gates"
              className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
            >
              Resolve <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono-tabular">
            {windowGates.filter((g) => g.status === 'free').length} spare stands available
          </p>
        </PanelCard>
      </div>

      <EarlyWarningPanel mode="demo" />

      <HazardAdvisorySimulator />

      {/* High-Priority Risks Carousel */}
      {activeCarouselRisk && (
        <PanelCard
          title="High-Priority Risk Watch (Simulated)"
          subtitle="Click any risk card to inspect detected signals, simulated rationale, and acknowledgement controls"
          action={
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400 mr-1">
                {(carouselIdx % highPriorityRisks.length) + 1} / {highPriorityRisks.length}
              </span>
              <Button
                size="sm"
                variant="secondary"
                aria-label="Previous priority risk"
                onClick={() =>
                  setCarouselIdx((i) => (i - 1 + highPriorityRisks.length) % highPriorityRisks.length)
                }
              >
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                size="sm"
                variant="secondary"
                aria-label="Next priority risk"
                onClick={() => setCarouselIdx((i) => (i + 1) % highPriorityRisks.length)}
              >
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          }
        >
          <div
            role="button"
            tabIndex={0}
            onClick={() => setSelectedRisk(activeCarouselRisk)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setSelectedRisk(activeCarouselRisk);
              }
            }}
            className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-xl bg-slate-50 dark:bg-[#071028] border border-slate-200 dark:border-slate-800 hover:border-sky-500/50 transition-colors cursor-pointer"
          >
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                <span>{activeCarouselRisk.id}</span>
                <span aria-hidden="true">·</span>
                <span>{activeCarouselRisk.airport}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{activeCarouselRisk.category}</span>
                <span aria-hidden="true">·</span>
                <span>Predicted {formatIstDateTime(activeCarouselRisk.predictedOccurrence)}</span>
              </div>
              <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                {activeCarouselRisk.title}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                {activeCarouselRisk.description}
              </p>
            </div>
            <div className="flex items-center gap-4 shrink-0">
              <div className="text-right">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Score / Prob</p>
                <p className="text-sm font-bold font-mono-tabular text-slate-900 dark:text-white">
                  {activeCarouselRisk.score} · {activeCarouselRisk.probability}%
                </p>
              </div>
              <RiskChip severity={activeCarouselRisk.severity} />
            </div>
          </div>
        </PanelCard>
      )}

      {/* Charts Row: Flight Activity + Risk Distribution Charts */}
      <div className="dashboard-stagger grid grid-cols-1 lg:grid-cols-3 gap-4">
        <PanelCard
          className="lg:col-span-2"
          title={`Flight Activity & Delays (${dateRangeWindow.toUpperCase()} Window)`}
          subtitle="Click legend items to toggle series visibility"
          action={
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {(
                [
                  { key: 'departures', label: 'Departures', color: '#38BDF8' },
                  { key: 'arrivals', label: 'Arrivals', color: '#27AE60' },
                  { key: 'delayed', label: 'Delayed', color: '#F2994A' },
                ] as const
              ).map((item) => {
                const active = visibleSeries[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setVisibleSeries((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-medium transition-opacity cursor-pointer ${
                      active
                        ? 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-[#112046] text-slate-900 dark:text-white'
                        : 'border-transparent opacity-45 text-slate-500'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm"
                      style={{ backgroundColor: item.color }}
                      aria-hidden="true"
                    />
                    {item.label}
                  </button>
                );
              })}
            </div>
          }
        >
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activitySeries} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="depGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38BDF8" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="arrGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#27AE60" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#27AE60" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                <XAxis dataKey="hour" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0c1838',
                    borderColor: 'rgba(148,163,184,0.25)',
                    borderRadius: '8px',
                    fontSize: '12px',
                    color: '#f8fafc',
                  }}
                />
                {visibleSeries.departures && (
                  <Area
                    type="monotone"
                    dataKey="departures"
                    name="Departures"
                    stroke="#38BDF8"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#depGrad)"
                  />
                )}
                {visibleSeries.arrivals && (
                  <Area
                    type="monotone"
                    dataKey="arrivals"
                    name="Arrivals"
                    stroke="#27AE60"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#arrGrad)"
                  />
                )}
                {visibleSeries.delayed && (
                  <Area
                    type="monotone"
                    dataKey="delayed"
                    name="Delayed"
                    stroke="#F2994A"
                    strokeWidth={2}
                    fillOpacity={0.1}
                    fill="#F2994A"
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </PanelCard>

        <RiskDistributionCharts risks={windowRisks} />
      </div>

      {/* Bottom Grid: Monitored Flights Card + Active Alerts List + Weather Summary & Recent Events */}
      <div className="dashboard-stagger grid grid-cols-1 lg:grid-cols-3 gap-4">
        <MonitoredFlightsCard
          flights={windowFlights}
          onSelectFlight={(flight) => setSelectedFlight(flight)}
        />

        <ActiveAlertsList
          alerts={notifications}
          onAcknowledge={(id) => acknowledgeAlert(id)}
          onSelectRiskById={(riskId) => {
            const found = windowRisks.find((r) => r.id === riskId);
            if (found) setSelectedRisk(found);
          }}
        />

        {/* Weather Summary + Recent Events */}
        <div className="space-y-4">
          <PanelCard
            title="Hub Weather Snapshot"
            action={
              <Link
                to="/weather"
                className="text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
              >
                Radar View
              </Link>
            }
          >
            <div className="space-y-3">
              {windowWeather.slice(0, 3).map((wx) => (
                <div
                  key={wx.id}
                  className="flex items-start justify-between gap-3 pb-3 border-b last:border-b-0 last:pb-0 border-slate-200 dark:border-slate-800"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <CloudLightning className="weather-icon-drift w-3.5 h-3.5 text-sky-500 shrink-0" />
                      <span className="text-xs font-bold font-mono-tabular text-slate-900 dark:text-white">
                        {wx.airport}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {wx.conditions}
                      </span>
                    </div>
                    <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 mt-1">
                      {wx.temperature}°C · Wind {wx.wind.speedKts} kts {wx.wind.cardinal} · Vis{' '}
                      {wx.visibilityKm} km
                    </p>
                  </div>
                  <WeatherLevelBadge level={wx.advisoryLevel} />
                </div>
              ))}
            </div>
          </PanelCard>

          <PanelCard title="Recent Operational Events">
            <div className="space-y-2.5">
              {windowRisks.slice(0, 3).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRisk(r)}
                  className="w-full text-left flex items-start justify-between gap-2 text-xs hover:text-sky-500 transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                      {r.title}
                    </p>
                    <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                      {r.airport} · {formatIstDateTime(r.predictedOccurrence)}
                    </p>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-sky-600 dark:text-sky-400 shrink-0">
                    {r.score}
                  </span>
                </button>
              ))}
            </div>
          </PanelCard>
        </div>
      </div>

      {/* Flight Detail Drawer */}
      <ModalDrawer
        open={Boolean(selectedFlight)}
        onClose={() => setSelectedFlight(null)}
        title={selectedFlight ? `Flight ${selectedFlight.flightNumber}` : 'Flight Details'}
        subtitle={
          selectedFlight
            ? `${selectedFlight.origin} → ${selectedFlight.destination} · ${selectedFlight.airline}`
            : undefined
        }
      >
        {selectedFlight && (
          <FlightDetailContent
            flight={selectedFlight}
            onNavigate={() => setSelectedFlight(null)}
          />
        )}
      </ModalDrawer>

      {/* Risk Detail Drawer */}
      <ModalDrawer
        open={Boolean(selectedRisk)}
        onClose={() => setSelectedRisk(null)}
        title={selectedRisk ? `Risk ${selectedRisk.id}` : 'Risk Details'}
        subtitle={selectedRisk ? `${selectedRisk.airport} · ${selectedRisk.category}` : undefined}
      >
        {selectedRisk && (
          <RiskDetailContent risk={selectedRisk} onNavigate={() => setSelectedRisk(null)} />
        )}
      </ModalDrawer>
    </div>
  );
};
