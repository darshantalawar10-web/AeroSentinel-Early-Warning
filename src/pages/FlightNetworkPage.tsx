import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import L from 'leaflet';
import { CircleMarker, MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from 'react-leaflet';
import { ExternalLink, Filter, Plane, RefreshCw, RotateCcw } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import type { Flight, FlightStatus, LiveTelemetryRecord } from '@/src/services/models';
import { formatIstDateTime, formatIstTime, formatMinutesDelta } from '@/src/utils/formatters';
import { getOpenSkyStatusLabel, getTelemetryAgeLabel } from '@/src/utils/telemetryStatus';
import { Button } from '@/src/components/ui/Button';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { DashboardSkeleton } from '@/src/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/src/components/ui/StateDisplay';
import { FlightStatusBadge, SimulatedBadge } from '@/src/components/ui/StatusIndicators';

function getBearingDeg(p1: [number, number], p2: [number, number]): number {
  const lat1 = (p1[0] * Math.PI) / 180;
  const lat2 = (p2[0] * Math.PI) / 180;
  const dLng = ((p2[1] - p1[1]) * Math.PI) / 180;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  const brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
}

function getAircraftPosition(flight: Flight): { pos: [number, number]; angle: number } {
  const pts = flight.route;
  if (pts.length < 2) {
    return { pos: pts[0] ?? [40.6413, -73.7781], angle: 0 };
  }
  const idx =
    flight.status === 'landed'
      ? pts.length - 1
      : flight.status === 'scheduled'
        ? 0
        : Math.floor(pts.length / 2);

  const p1 = pts[Math.max(0, idx - (idx === pts.length - 1 ? 1 : 0))];
  const p2 = pts[Math.min(pts.length - 1, idx + (idx === pts.length - 1 ? 0 : 1))];
  return {
    pos: pts[idx],
    angle: getBearingDeg(p1, p2),
  };
}

function createPlaneIcon(status: FlightStatus, angle: number, selected: boolean) {
  const color =
    status === 'diverted'
      ? '#EB5757'
      : status === 'delayed'
        ? '#F2994A'
        : status === 'landed'
          ? '#27AE60'
          : '#38BDF8';
  const size = selected ? 26 : 20;
  const ring = selected ? 'filter: drop-shadow(0 0 6px rgba(56,189,248,0.85));' : '';

  return L.divIcon({
    className: 'custom-plane-marker',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="transform: rotate(${angle}deg); ${ring} width:${size}px; height:${size}px; display:flex; align-items:center; justify-content:center;">
      <svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="${color}" stroke="#071028" stroke-width="1.2">
        <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z"/>
      </svg>
    </div>`,
  });
}

const MapViewportController: React.FC<{ center: [number, number]; zoom: number }> = ({
  center,
  zoom,
}) => {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom, { animate: true });
  }, [center, zoom, map]);
  return null;
};

export const FlightNetworkPage: React.FC = () => {
  const {
    flights,
    airports,
    theme,
    dataMode,
    liveTelemetry,
    lastSuccessfulTelemetryFetchedAt,
    liveTelemetryLoading,
    liveTelemetryError,
    loading,
    error,
    refreshAll,
    selectedAirport,
  } = useAeroStore();

  const [airlineFilter, setAirlineFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [delayMin, setDelayMin] = useState<number>(0);
  const [selectedFlightId, setSelectedFlightId] = useState<string | null>(null);
  const livePositions = useMemo(
    () =>
      (liveTelemetry?.records ?? []).filter(
        (record): record is LiveTelemetryRecord & { latitude: number; longitude: number } =>
          record.latitude !== null && record.longitude !== null
      ),
    [liveTelemetry]
  );

  const airlines = useMemo(
    () => Array.from(new Set(flights.map((f) => f.airline))).sort(),
    [flights]
  );

  const filteredFlights = useMemo(() => {
    return flights.filter((f) => {
      if (airlineFilter !== 'ALL' && f.airline !== airlineFilter) return false;
      if (statusFilter !== 'ALL' && f.status !== statusFilter) return false;
      if (f.delayMinutes < delayMin) return false;
      return true;
    });
  }, [flights, airlineFilter, statusFilter, delayMin]);

  const selectedFlight = useMemo(
    () => filteredFlights.find((f) => f.id === selectedFlightId) ?? null,
    [filteredFlights, selectedFlightId]
  );

  const mapView = useMemo<{ center: [number, number]; zoom: number }>(() => {
    if (selectedFlight) {
      const { pos } = getAircraftPosition(selectedFlight);
      return { center: pos, zoom: 5 };
    }
    if (selectedAirport !== 'ALL') {
      const hub = airports.find((a) => a.code === selectedAirport);
      if (hub) return { center: [hub.lat, hub.lng], zoom: 5 };
    }
    if (livePositions.length > 0) {
      const center: [number, number] = [
        livePositions.reduce((sum, record) => sum + (record.latitude ?? 0), 0) /
          livePositions.length,
        livePositions.reduce((sum, record) => sum + (record.longitude ?? 0), 0) /
          livePositions.length,
      ];
      return { center, zoom: 4 };
    }
    return { center: [44.5, -42.0], zoom: 3 };
  }, [selectedFlight, selectedAirport, airports, livePositions]);

  const tileUrl =
    theme === 'dark'
      ? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
      : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

  if (loading && flights.length === 0) return <DashboardSkeleton />;
  if (error) return <ErrorState message={error} onRetry={refreshAll} />;

  if (dataMode === 'live') {
    const telemetryStatus = liveTelemetryLoading
      ? 'Retrieving'
      : liveTelemetry?.status ?? 'unavailable';
    const cacheAge =
      liveTelemetry?.status === 'cached'
        ? getTelemetryAgeLabel(lastSuccessfulTelemetryFetchedAt)
        : null;
    const telemetryCenter: [number, number] =
      livePositions.length > 0
        ? [
            livePositions.reduce((sum, record) => sum + (record.latitude ?? 0), 0) /
              livePositions.length,
            livePositions.reduce((sum, record) => sum + (record.longitude ?? 0), 0) /
              livePositions.length,
          ]
        : [20, 78];

    return (
      <div className="space-y-4">
        <PanelCard
          title="Live Data · OpenSky telemetry"
          subtitle="Only OpenSky state vectors for its configured region are shown. They are not associated with selected airports; no seeded routes, status, delays, or gate claims are added."
          action={
            <Button size="sm" variant="ghost" onClick={() => void refreshAll()} disabled={loading}>
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </Button>
          }
        >
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Source</dt>
              <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                {liveTelemetry?.source ?? 'OpenSky Network'}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500 dark:text-slate-400">Response</dt>
              <dd className="mt-1 font-semibold text-slate-900 dark:text-white">
                {getOpenSkyStatusLabel(telemetryStatus)}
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

          {liveTelemetryLoading && (
            <p role="status" className="mt-4 text-xs text-sky-600 dark:text-sky-400">
              Requesting telemetry from OpenSky…
            </p>
          )}
          {liveTelemetryError && (
            <p role="alert" className="mt-4 text-xs text-rose-600 dark:text-rose-400">
              {liveTelemetryError}
            </p>
          )}
          {!liveTelemetryLoading && liveTelemetry?.status === 'empty' && (
            <p role="status" className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              OpenSky returned no aircraft states. No simulated aircraft are substituted.
            </p>
          )}
          {!liveTelemetryLoading &&
            !liveTelemetryError &&
            liveTelemetry?.status === 'unavailable' && (
            <p role="status" className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              {liveTelemetry.message ?? 'OpenSky is unavailable; no aircraft are shown.'}
            </p>
            )}
        </PanelCard>

        {(liveTelemetry?.records.length ?? 0) === 0 ? (
          <EmptyState
            title={
              telemetryStatus === 'empty'
                ? 'No Live Aircraft States'
                : telemetryStatus === 'cached'
                  ? 'No Cached Aircraft States'
                  : 'Live Telemetry Unavailable'
            }
            description={
              telemetryStatus === 'cached'
                ? 'The cached OpenSky response contains no aircraft states. No simulated aircraft are substituted.'
                : 'No provider records were returned. No simulated aircraft are substituted.'
            }
            actionLabel="Retry provider"
            onAction={() => void refreshAll()}
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {livePositions.length > 0 ? (
              <PanelCard className="lg:col-span-2 overflow-hidden" noPadding>
                <div className="h-[540px] w-full relative z-10">
                  <MapContainer
                    center={telemetryCenter}
                    zoom={4}
                    scrollWheelZoom
                    className="h-full w-full"
                  >
                    <TileLayer
                      url={tileUrl}
                      attribution="&copy; OpenStreetMap contributors &copy; CARTO"
                    />
                    {livePositions.map((record) => (
                      <CircleMarker
                        key={`opensky-${record.icao24}`}
                        center={[record.latitude, record.longitude]}
                        radius={8}
                        pathOptions={{
                          color: '#0F172A',
                          fillColor: '#FDE047',
                          fillOpacity: 0.95,
                          weight: 3,
                        }}
                      >
                        <Popup>
                          <div className="min-w-[180px] space-y-1 text-xs">
                            <p className="font-bold text-emerald-700">OpenSky telemetry</p>
                            <p>Callsign: {record.callsign || 'Not reported'}</p>
                            <p>ICAO24: {record.icao24}</p>
                            <p>
                              Position: {record.latitude.toFixed(4)}, {record.longitude.toFixed(4)}
                            </p>
                            <p>
                              Altitude: {record.altitudeFt !== null ? `${record.altitudeFt} ft` : 'Not reported'}
                            </p>
                            <p>
                              Speed: {record.speedKts !== null ? `${record.speedKts} kts` : 'Not reported'}
                            </p>
                          </div>
                        </Popup>
                      </CircleMarker>
                    ))}
                  </MapContainer>
                </div>
              </PanelCard>
            ) : (
              <PanelCard className="lg:col-span-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  The provider returned state vectors but no coordinates for the map.
                </p>
              </PanelCard>
            )}
            <PanelCard
              title="Provider State Vectors"
              subtitle={`${liveTelemetry?.records.length ?? 0} records returned`}
              noPadding
            >
              <div className="max-h-[540px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
                {liveTelemetry?.records.map((record) => (
                  <div key={record.icao24} className="p-3 text-xs space-y-1">
                    <p className="font-semibold font-mono-tabular text-slate-900 dark:text-white">
                      {record.callsign || 'Callsign not reported'} · {record.icao24}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Position:{' '}
                      {record.latitude !== null && record.longitude !== null
                        ? `${record.latitude.toFixed(4)}, ${record.longitude.toFixed(4)}`
                        : 'Not reported'}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Altitude: {record.altitudeFt !== null ? `${record.altitudeFt} ft` : 'Not reported'}
                      {' · '}Speed: {record.speedKts !== null ? `${record.speedKts} kts` : 'Not reported'}
                    </p>
                  </div>
                ))}
              </div>
            </PanelCard>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Tracking <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">{filteredFlights.length}</span> simulated flights · Click a demo aircraft or route to synchronize selection
        </p>
        <SimulatedBadge />
      </div>

      {/* Filters Toolbar */}
      <PanelCard>
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
            <Filter className="w-3.5 h-3.5" /> Filters:
          </span>

          <label htmlFor="fn-airline" className="sr-only">
            Filter by Airline
          </label>
          <select
            id="fn-airline"
            value={airlineFilter}
            onChange={(e) => setAirlineFilter(e.target.value)}
            className="h-9 px-2.5 text-xs rounded-lg bg-slate-100 dark:bg-[#071028] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="ALL">All Airlines</option>
            {airlines.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <label htmlFor="fn-status" className="sr-only">
            Filter by Status
          </label>
          <select
            id="fn-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-2.5 text-xs rounded-lg bg-slate-100 dark:bg-[#071028] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white cursor-pointer"
          >
            <option value="ALL">All Statuses</option>
            <option value="enroute">Enroute</option>
            <option value="delayed">Delayed</option>
            <option value="diverted">Diverted</option>
            <option value="scheduled">Scheduled</option>
            <option value="landed">Landed</option>
          </select>

          <label htmlFor="fn-delay" className="sr-only">
            Minimum Delay Threshold
          </label>
          <select
            id="fn-delay"
            value={delayMin}
            onChange={(e) => setDelayMin(Number(e.target.value))}
            className="h-9 px-2.5 text-xs rounded-lg bg-slate-100 dark:bg-[#071028] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white cursor-pointer"
          >
            <option value={0}>Any Delay</option>
            <option value={15}>Delay ≥ 15 min</option>
            <option value={30}>Delay ≥ 30 min</option>
          </select>

          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setAirlineFilter('ALL');
              setStatusFilter('ALL');
              setDelayMin(0);
              setSelectedFlightId(null);
            }}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </Button>
        </div>
      </PanelCard>

      {/* Map + Synchronized Side Flight List */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <PanelCard className="lg:col-span-2 overflow-hidden" noPadding>
          <div className="h-[540px] w-full relative z-10">
            <MapContainer
              center={mapView.center}
              zoom={mapView.zoom}
              scrollWheelZoom
              className="h-full w-full"
            >
              <MapViewportController center={mapView.center} zoom={mapView.zoom} />
              <TileLayer
                url={tileUrl}
                attribution="&copy; OpenStreetMap contributors &copy; CARTO"
              />

              {/* Airport Hub Markers */}
              {airports.map((hub) => (
                <CircleMarker
                  key={hub.code}
                  center={[hub.lat, hub.lng]}
                  radius={6}
                  pathOptions={{
                    color: '#38BDF8',
                    fillColor: '#0EA5E9',
                    fillOpacity: 0.75,
                    weight: 2,
                  }}
                >
                  <Popup>
                    <div className="text-xs space-y-1">
                      <p className="font-bold font-mono-tabular">
                        {hub.code} ({hub.iata})
                      </p>
                      <p>{hub.name}</p>
                      <p className="text-slate-400">Runways: {hub.activeRunways.join(', ')}</p>
                    </div>
                  </Popup>
                </CircleMarker>
              ))}

              {/* Route Polylines + Aircraft Markers */}
              {filteredFlights.map((flight) => {
                const isSelected = flight.id === selectedFlightId;
                const { pos, angle } = getAircraftPosition(flight);
                const lineColor =
                  flight.status === 'diverted'
                    ? '#EB5757'
                    : flight.status === 'delayed'
                      ? '#F2994A'
                      : flight.status === 'landed'
                        ? '#27AE60'
                        : '#38BDF8';

                return (
                  <React.Fragment key={flight.id}>
                    <Polyline
                      positions={flight.route}
                      eventHandlers={{
                        click: () => setSelectedFlightId(flight.id),
                      }}
                      pathOptions={{
                        color: lineColor,
                        weight: isSelected ? 3.5 : 1.75,
                        opacity: isSelected ? 0.95 : 0.45,
                        dashArray: flight.status === 'scheduled' ? '5 6' : undefined,
                        className: 'flight-route-line',
                      }}
                    />
                    <Marker
                      position={pos}
                      icon={createPlaneIcon(flight.status, angle, isSelected)}
                      eventHandlers={{
                        click: () => setSelectedFlightId(flight.id),
                      }}
                    >
                      <Popup>
                        <div className="text-xs space-y-1.5 min-w-[190px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold font-mono-tabular">
                              {flight.flightNumber}
                            </span>
                            <span className="capitalize font-medium">{flight.status}</span>
                          </div>
                          <p className="font-mono-tabular">
                            {flight.origin} → {flight.destination} · {flight.aircraftType}
                          </p>
                          <p className="font-mono-tabular text-[11px] opacity-80">
                            Sched Arr: {formatIstTime(flight.scheduledArrival)} · Est:{' '}
                            {formatIstTime(flight.estimatedArrival)}
                          </p>
                          <p className="font-mono-tabular text-[11px]">
                            Predicted Delay: {formatMinutesDelta(flight.delayMinutes)} (Simulated)
                          </p>
                          <Link
                            to={`/flights/${flight.id}`}
                            className="inline-flex items-center gap-1 text-sky-400 hover:underline font-medium pt-1"
                          >
                            Flight Telemetry <ExternalLink className="w-3 h-3" />
                          </Link>
                        </div>
                      </Popup>
                    </Marker>
                  </React.Fragment>
                );
              })}
              {liveTelemetry?.records.map((record) => {
                if (record.latitude === null || record.longitude === null) return null;
                return (
                  <CircleMarker
                    key={`opensky-${record.icao24}`}
                    center={[record.latitude, record.longitude]}
                    radius={8}
                    pathOptions={{
                      color: '#0F172A',
                      fillColor: '#FDE047',
                      fillOpacity: 0.95,
                      weight: 3,
                    }}
                  >
                    <Popup>
                      <div className="min-w-[180px] space-y-1 text-xs">
                        <p className="font-bold text-emerald-700">OpenSky telemetry</p>
                        <p>Callsign: {record.callsign || 'Not reported'}</p>
                        <p>ICAO24: {record.icao24}</p>
                        <p>
                          Position: {record.latitude.toFixed(4)}, {record.longitude.toFixed(4)}
                        </p>
                        <p>
                          Altitude: {record.altitudeFt !== null ? `${record.altitudeFt} ft` : 'Not reported'}
                        </p>
                        <p>
                          Speed: {record.speedKts !== null ? `${record.speedKts} kts` : 'Not reported'}
                        </p>
                        <p>
                          On ground: {record.onGround === null ? 'Not reported' : record.onGround ? 'Yes' : 'No'}
                        </p>
                        <p>
                          Position observed:{' '}
                          {record.positionTimeUnix !== null
                            ? formatIstTime(record.positionTimeUnix * 1000)
                            : 'Not reported'}
                        </p>
                        <p>
                          Last contact:{' '}
                          {record.lastContactUnix !== null
                            ? formatIstTime(record.lastContactUnix * 1000)
                            : 'Not reported'}
                        </p>
                      </div>
                    </Popup>
                  </CircleMarker>
                );
              })}
            </MapContainer>
          </div>
        </PanelCard>

        {/* Side Synchronized List */}
        <PanelCard
          title="Synchronized Flight List"
          subtitle={`${filteredFlights.length} matching flights`}
          noPadding
        >
          {filteredFlights.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="No Flights Match"
                description="Reset airline, status, or delay filters to inspect network routes."
              />
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[480px] overflow-y-auto">
              {filteredFlights.map((flight) => {
                const active = flight.id === selectedFlightId;
                return (
                  <div
                    key={flight.id}
                    onClick={() => setSelectedFlightId(flight.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedFlightId(flight.id);
                      }
                    }}
                    className={`px-4 py-3 transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/12 border-l-2 border-sky-500'
                        : 'hover:bg-slate-50 dark:hover:bg-[#112046]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Plane className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                        <span className="text-xs font-bold font-mono-tabular text-slate-900 dark:text-white">
                          {flight.flightNumber}
                        </span>
                        <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                          {flight.origin} → {flight.destination}
                        </span>
                      </div>
                      <FlightStatusBadge status={flight.status} />
                    </div>
                    <div className="flex items-center justify-between mt-1.5 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                      <span>
                        {flight.airline} · Gate {flight.gateAssigned}
                      </span>
                      <span
                        className={
                          flight.delayMinutes >= 30
                            ? 'text-[#EB5757] font-semibold'
                            : flight.delayMinutes > 0
                              ? 'text-[#F2994A] font-semibold'
                              : 'text-[#27AE60]'
                        }
                      >
                        {formatMinutesDelta(flight.delayMinutes)}
                      </span>
                    </div>
                    {active && (
                      <div className="mt-2 pt-2 border-t border-slate-200 dark:border-slate-800 flex justify-end">
                        <Link
                          to={`/flights/${flight.id}`}
                          className="text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline inline-flex items-center gap-1"
                        >
                          Open Detail Page <ExternalLink className="w-3 h-3" />
                        </Link>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </PanelCard>
      </div>
    </div>
  );
};
