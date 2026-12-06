import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Circle, CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import { CloudRain, Compass, Eye, Thermometer, Wind } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import { apiProvider } from '@/src/services/apiProvider';
import type { WeatherRiskEvaluationResponse } from '@/src/services/models';
import { formatIstDateTime } from '@/src/utils/formatters';
import { getWeatherTimestampLabel } from '@/src/utils/weatherTimestamp';
import { Button } from '@/src/components/ui/Button';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { DashboardSkeleton } from '@/src/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/src/components/ui/StateDisplay';
import { SimulatedBadge, WeatherLevelBadge } from '@/src/components/ui/StatusIndicators';

function getWeatherSourceLabel(
  observation: {
    origin?: 'real' | 'cached' | 'simulated';
    provenance?: string;
  },
  apiMode: 'api' | 'mock'
): string {
  if (observation.provenance === 'open-meteo') return 'Live Open-Meteo';
  if (observation.provenance === 'open-meteo-cache') return 'Cached Open-Meteo';
  if (observation.provenance === 'simulated-fallback') return 'Simulated fallback';
  if (observation.provenance === 'stored-observation') {
    return observation.origin === 'simulated'
      ? 'Stored simulated observation'
      : 'Stored observation';
  }
  return apiMode === 'mock' || observation.origin === 'simulated'
    ? 'Simulated demo data'
    : 'Stored observation';
}

export const WeatherMonitoringPage: React.FC = () => {
  const {
    apiMode,
    dataMode,
    authRequired,
    weather,
    flights,
    risks,
    theme,
    loading,
    error,
    weatherLoading,
    weatherError,
    weatherMode,
    liveWeatherStatus,
    refreshAll,
    refreshWeather,
    selectedAirport,
  } = useAeroStore();
  const [selectedWxId, setSelectedWxId] = useState<string>(weather[0]?.id ?? 'WX-JFK-01');
  const [riskEvaluation, setRiskEvaluation] = useState<WeatherRiskEvaluationResponse | null>(null);
  const [riskEvaluationLoading, setRiskEvaluationLoading] = useState(false);
  const [riskEvaluationError, setRiskEvaluationError] = useState<string | null>(null);

  const activeWx = weather.find((w) => w.id === selectedWxId) ?? weather[0];

  const tileUrl =
    theme === 'dark'
      ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
      : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

  const levelColor: Record<string, string> = {
    severe: '#EB5757',
    warning: '#F2994A',
    advisory: '#38BDF8',
    normal: '#27AE60',
  };

  const evaluateLiveWeatherRisk = async () => {
    if (!activeWx || apiMode !== 'api' || authRequired) return;

    setRiskEvaluationLoading(true);
    setRiskEvaluationError(null);
    setRiskEvaluation(null);
    try {
      const result = await apiProvider.evaluateHubRisk({
        airport: activeWx.airport,
        useLiveWeather: true,
      });
      setRiskEvaluation(result);
    } catch (evaluationError) {
      setRiskEvaluationError(
        evaluationError instanceof Error
          ? evaluationError.message
          : 'Unable to evaluate weather risk.'
      );
    } finally {
      setRiskEvaluationLoading(false);
    }
  };

  const weatherControls = (
    <>
      {dataMode === 'live' && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Source: {liveWeatherStatus?.source ?? 'Open-Meteo'} · Status:{' '}
          {liveWeatherStatus?.status.toUpperCase() ?? 'NOT REQUESTED'} ·{' '}
          {liveWeatherStatus?.status === 'live' || liveWeatherStatus?.status === 'cached'
            ? 'Retrieved: '
            : 'Request time: '}
          {liveWeatherStatus
            ? formatIstDateTime(liveWeatherStatus.fetchedAt)
            : 'Not retrieved'}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {dataMode === 'live'
            ? 'Live mode displays only Open-Meteo provider responses; stored and simulated observations are excluded.'
            : 'Airport weather observations and simulated precipitation radar cells'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {weatherMode === 'live' ? (
            <span className="text-xs font-medium text-sky-600 dark:text-sky-400">
              Live request made; source is shown on each card.
            </span>
          ) : apiMode === 'mock' ? (
            <SimulatedBadge />
          ) : (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Stored observations; source is shown on each card.
            </span>
          )}
          {apiMode === 'api' && (
            <>
              <Button
                size="sm"
                onClick={() => void refreshWeather(true)}
                disabled={weatherLoading || authRequired}
              >
                {weatherLoading ? 'Requesting…' : 'Refresh from Open-Meteo'}
              </Button>
              {dataMode !== 'live' && weatherMode === 'live' && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void refreshWeather(false)}
                  disabled={weatherLoading}
                >
                  Use stored observations
                </Button>
              )}
            </>
          )}
        </div>
      </div>
      {apiMode === 'api' && authRequired && (
        <p role="status" className="text-xs text-slate-500 dark:text-slate-400">
          {dataMode === 'live'
            ? 'Sign in to request Open-Meteo weather. No stored observations are shown in Live Data mode.'
            : 'Sign in to request Open-Meteo weather. Stored observations remain available.'}
        </p>
      )}
      {weatherError && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          Weather refresh failed: {weatherError}
        </p>
      )}
    </>
  );

  if (loading && weather.length === 0) return <DashboardSkeleton />;
  if (error) {
    return (
      <div className="space-y-5">
        {weatherControls}
        <ErrorState message={error} onRetry={refreshAll} />
      </div>
    );
  }
  if (dataMode === 'live') {
    return (
      <div className="space-y-5">
        {weatherControls}
        {weatherLoading && weather.length === 0 ? (
          <p role="status" className="text-xs text-sky-600 dark:text-sky-400">
            Requesting live weather from Open-Meteo…
          </p>
        ) : weather.length === 0 ? (
          <EmptyState
            title="No Live Weather Response"
            description={
              weatherError ??
              'No live or cached Open-Meteo observations are available. Stored and simulated weather is not substituted.'
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {weather.map((wx) => (
              <PanelCard key={wx.id} title={`${wx.airport} · ${wx.conditions}`}>
                <div className="space-y-3 text-xs">
                  <p className="text-slate-500 dark:text-slate-400">
                    Source: {getWeatherSourceLabel(wx, apiMode)}
                  </p>
                  <p className="text-slate-500 dark:text-slate-400">
                    Retrieved: {wx.fetchedAt ? formatIstDateTime(wx.fetchedAt) : 'Not reported'}
                    {wx.observedAt &&
                      ` · ${getWeatherTimestampLabel(wx)}: ${formatIstDateTime(wx.observedAt)}`}
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <p>Temperature: {wx.temperature}°C</p>
                    <p>Wind: {wx.wind.speedKts} kts</p>
                    <p>Visibility: {wx.visibilityKm} km</p>
                    <p>Precipitation: {wx.precipitationMmHr} mm/hr</p>
                  </div>
                  <p className="text-slate-500 dark:text-slate-400">{wx.summary}</p>
                </div>
              </PanelCard>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (weather.length === 0) {
    return (
      <div className="space-y-5">
        {weatherControls}
        <EmptyState
          title="No Weather Observations"
          description={
            selectedAirport === 'ALL'
              ? 'No weather observations are available for any monitored hub.'
              : `No weather observations are available for ${selectedAirport}.`
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {weatherControls}

      {/* Hub METAR Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {weather.map((wx) => {
          const isSelected = activeWx?.id === wx.id;
          return (
            <PanelCard
              key={wx.id}
              className={`transition-colors cursor-pointer ${
                isSelected ? 'border-sky-500/70' : 'hover:border-sky-500/40'
              }`}
            >
              <div
                role="button"
                tabIndex={0}
                onClick={() => setSelectedWxId(wx.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedWxId(wx.id);
                  }
                }}
                className="space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-bold font-mono-tabular text-slate-900 dark:text-white">
                        {wx.airport}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
                        {wx.provenance === 'open-meteo' || wx.provenance === 'open-meteo-cache'
                          ? 'forecast'
                          : wx.type}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-700 dark:text-slate-200 mt-0.5">
                      {wx.conditions}
                    </p>
                  </div>
                  <WeatherLevelBadge level={wx.advisoryLevel} />
                </div>

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {getWeatherSourceLabel(wx, apiMode)}
                  {wx.observedAt &&
                    ` · ${getWeatherTimestampLabel(wx)}: ${formatIstDateTime(wx.observedAt)}`}
                </p>

                <div className="grid grid-cols-4 gap-2 pt-1 text-xs">
                  <div className="p-2 rounded bg-slate-50 dark:bg-[#071028]">
                    <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                      <Thermometer className="w-3 h-3" /> Temp
                    </div>
                    <p className="font-mono-tabular font-semibold mt-0.5">{wx.temperature}°C</p>
                  </div>
                  <div className="p-2 rounded bg-slate-50 dark:bg-[#071028]">
                    <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                      <Wind className="w-3 h-3" /> Wind
                    </div>
                    <p className="font-mono-tabular font-semibold mt-0.5">
                      {wx.wind.speedKts}
                      {wx.wind.gustKts ? `G${wx.wind.gustKts}` : ''} kt
                    </p>
                  </div>
                  <div className="p-2 rounded bg-slate-50 dark:bg-[#071028]">
                    <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                      <Eye className="w-3 h-3" /> Vis
                    </div>
                    <p className="font-mono-tabular font-semibold mt-0.5">{wx.visibilityKm} km</p>
                  </div>
                  <div className="p-2 rounded bg-slate-50 dark:bg-[#071028]">
                    <div className="flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                      <CloudRain className="w-3 h-3" /> Precip
                    </div>
                    <p className="font-mono-tabular font-semibold mt-0.5">
                      {wx.precipitationMmHr} mm
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {wx.summary}
                </p>

                <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 pt-1">
                  <span>
                    Ceiling:{' '}
                    {wx.ceilingFt === undefined ? 'Not provided' : `${wx.ceilingFt} ft`}
                  </span>
                  <span>
                    {wx.affectedFlightIds.length} flights · {wx.linkedRiskIds.length} risks
                  </span>
                </div>
              </div>
            </PanelCard>
          );
        })}
      </div>

      {/* Weather Overlay Map + Simulated Radar Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <PanelCard
          className="lg:col-span-2 overflow-hidden"
          title="Weather Data Map"
          subtitle="Forecast records are points; stored weather overlays are circles."
          noPadding
        >
          <div className="h-[420px] w-full relative z-10">
            <MapContainer
              center={activeWx ? activeWx.coords : [43.0, -40.0]}
              zoom={3}
              scrollWheelZoom
              className="h-full w-full"
            >
              <TileLayer
                url={tileUrl}
                attribution="&copy; OpenStreetMap contributors &copy; CARTO"
                detectRetina={false}
              />
              {weather.map((wx) => {
                const color = levelColor[wx.advisoryLevel] || '#38BDF8';
                const popup = (
                  <Popup>
                    <div className="text-xs space-y-1">
                      <p className="font-bold font-mono-tabular">
                        {wx.airport} · {wx.conditions}
                      </p>
                      <p>
                        Wind {wx.wind.directionDeg}° at {wx.wind.speedKts} kts · Precip{' '}
                        {wx.precipitationMmHr} mm/hr
                      </p>
                      <p className="text-[11px] opacity-80">
                        Valid: {formatIstDateTime(wx.start)} – {formatIstDateTime(wx.end)}
                      </p>
                    </div>
                  </Popup>
                );

                return wx.type === 'forecast' ? (
                  <CircleMarker
                    key={wx.id}
                    center={wx.coords}
                    radius={7}
                    pathOptions={{ color, fillColor: color, fillOpacity: 0.8, weight: 2 }}
                  >
                    {popup}
                  </CircleMarker>
                ) : (
                  <Circle
                    key={wx.id}
                    center={wx.coords}
                    radius={(wx.cellRadiusKm ?? 0) * 2500}
                    pathOptions={{ color, fillColor: color, fillOpacity: 0.25, weight: 2 }}
                  >
                    {popup}
                  </Circle>
                );
              })}
            </MapContainer>
          </div>
        </PanelCard>

        {/* Simulated Precipitation Radar Snapshot + Linked Flights/Risks */}
        <div className="space-y-4">
          <PanelCard
            title={`Simulated Radar Scope · ${activeWx?.airport ?? ''}`}
            subtitle="SIMULATED / DEMO RADAR SNAPSHOT"
          >
            <div className="flex flex-col items-center">
              <svg
                viewBox="0 0 240 240"
                className="w-52 h-52 rounded-full bg-[#071028] border border-slate-700/80"
                role="img"
                aria-label={`Simulated radar snapshot for ${activeWx?.airport}`}
              >
                {/* Range rings */}
                <circle cx="120" cy="120" r="35" fill="none" stroke="rgba(148,163,184,0.22)" strokeDasharray="3 3" />
                <circle cx="120" cy="120" r="70" fill="none" stroke="rgba(148,163,184,0.22)" strokeDasharray="3 3" />
                <circle cx="120" cy="120" r="105" fill="none" stroke="rgba(148,163,184,0.22)" />
                <line x1="120" y1="8" x2="120" y2="232" stroke="rgba(148,163,184,0.18)" />
                <line x1="8" y1="120" x2="232" y2="120" stroke="rgba(148,163,184,0.18)" />

                <g className="weather-radar-sweep" aria-hidden="true">
                  <path
                    d="M120 120 L120 15 A105 105 0 0 1 194 45 Z"
                    fill="rgba(56,189,248,0.12)"
                    stroke="rgba(56,189,248,0.25)"
                  />
                </g>

                {/* Simulated reflectivity blobs */}
                {activeWx && activeWx.precipitationMmHr > 0 ? (
                  <>
                    <ellipse
                      cx="95"
                      cy="95"
                      rx="42"
                      ry="28"
                      transform="rotate(-28 95 95)"
                      fill="rgba(39,174,96,0.45)"
                    />
                    <ellipse
                      cx="92"
                      cy="92"
                      rx="26"
                      ry="16"
                      transform="rotate(-28 92 92)"
                      fill="rgba(242,153,74,0.65)"
                    />
                    {activeWx.advisoryLevel === 'severe' && (
                      <ellipse
                        cx="88"
                        cy="90"
                        rx="12"
                        ry="8"
                        transform="rotate(-28 88 90)"
                        fill="rgba(235,87,87,0.85)"
                      />
                    )}
                  </>
                ) : (
                  <circle cx="120" cy="120" r="24" fill="rgba(56,189,248,0.15)" />
                )}

                {/* Center Hub Marker */}
                <circle cx="120" cy="120" r="4" fill="#38BDF8" />
                <text x="126" y="116" fill="#e2e8f0" fontSize="10" fontFamily="JetBrains Mono">
                  {activeWx?.airport}
                </text>
              </svg>

              <div className="flex items-center justify-center gap-4 mt-3 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5 text-sky-500" />
                  Wind {activeWx?.wind.directionDeg}° ({activeWx?.wind.cardinal})
                </span>
                <span>Precip {activeWx?.precipitationMmHr} mm/hr</span>
              </div>
            </div>
          </PanelCard>

          {activeWx && (
            <PanelCard title="Affected Flights & Risks">
              <div className="space-y-3 text-xs">
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    Impacted Flights
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeWx.affectedFlightIds.map((fid) => {
                      const flt = flights.find((f) => f.id === fid);
                      return (
                        <Link
                          key={fid}
                          to={`/flights/${fid}`}
                          className="px-2 py-1 rounded bg-slate-100 dark:bg-[#071028] border border-slate-200 dark:border-slate-800 font-mono-tabular hover:border-sky-500"
                        >
                          {flt?.flightNumber ?? fid}
                        </Link>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                    Linked Operational Risks
                  </p>
                  <div className="space-y-1.5">
                    {activeWx.linkedRiskIds.map((rid) => {
                      const r = risks.find((item) => item.id === rid);
                      return (
                        <Link
                          key={rid}
                          to={`/risks/${rid}`}
                          className="block p-2 rounded border border-slate-200 dark:border-slate-800 hover:border-sky-500"
                        >
                          <span className="font-mono-tabular font-semibold text-sky-600 dark:text-sky-400">
                            {rid}
                          </span>{' '}
                          <span className="text-slate-700 dark:text-slate-200">
                            {r?.title ?? ''}
                          </span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
                {apiMode === 'api' && (
                  <div className="border-t border-slate-200 dark:border-slate-800 pt-3">
                    <Button
                      size="sm"
                      onClick={() => void evaluateLiveWeatherRisk()}
                      disabled={authRequired || riskEvaluationLoading}
                    >
                      {riskEvaluationLoading
                        ? 'Evaluating…'
                        : 'Evaluate risk with live weather'}
                    </Button>
                    {riskEvaluationError && (
                      <p role="alert" className="mt-2 text-xs text-rose-600 dark:text-rose-400">
                        {riskEvaluationError}
                      </p>
                    )}
                    {riskEvaluation && (
                      <div role="status" className="mt-2 space-y-1 text-xs">
                        <p className="font-semibold">
                          Rule-based score: {riskEvaluation.score}/100 ·{' '}
                          {riskEvaluation.severity} · {riskEvaluation.probability}% probability
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">
                          Weather: {getWeatherSourceLabel(riskEvaluation.weather, 'api')}
                          {riskEvaluation.weather.observedAt
                            ? ` · ${getWeatherTimestampLabel(riskEvaluation.weather)}: ${formatIstDateTime(riskEvaluation.weather.observedAt)}`
                            : ' · timestamp unavailable'}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">
                          This explainable score is simulated, not a trained ML prediction.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </PanelCard>
          )}
        </div>
      </div>
    </div>
  );
};
