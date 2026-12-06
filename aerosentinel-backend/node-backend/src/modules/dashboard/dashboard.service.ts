import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { toRiskEventDto } from '../../utils/dtoMappers.js';
import type { DashboardQuery } from './dashboard.schema.js';

export async function getDashboardOverviewService(query: DashboardQuery) {
  const airportFilter = query.airport && query.airport !== 'ALL' ? query.airport : undefined;

  const flightWhere: Prisma.FlightWhereInput = airportFilter
    ? { OR: [{ originCode: airportFilter }, { destinationCode: airportFilter }] }
    : {};

  const gateWhere: Prisma.GateWhereInput = airportFilter ? { airportCode: airportFilter } : {};
  const riskWhere: Prisma.RiskAlertWhereInput = {
    recordType: { in: ['risk', 'event'] },
    ...(airportFilter ? { airportCode: airportFilter } : {}),
  };

  const [flights, gates, risks] = await Promise.all([
    prisma.flight.findMany({ where: flightWhere }),
    prisma.gate.findMany({ where: gateWhere }),
    prisma.riskAlert.findMany({
      where: riskWhere,
      include: { acknowledgements: { orderBy: { createdAt: 'asc' } } },
      orderBy: [{ score: 'desc' }, { predictedOccurrence: 'asc' }],
    }),
  ]);

  const delayedFlights = flights.filter(
    (f) => f.status === 'delayed' || f.status === 'diverted' || f.delayMinutes >= 15
  ).length;
  const openAlerts = risks.filter((r) => r.status === 'open').length;
  const predictedDisruptions = risks.filter(
    (r) => r.status !== 'resolved' && (r.severity === 'critical' || r.severity === 'high')
  ).length;
  const gateConflicts = gates.filter((g) => g.hasConflict).length;

  return {
    kpis: {
      monitoredFlights: flights.length,
      delayedFlights,
      openAlerts,
      predictedDisruptions,
      gateConflicts,
    },
    highPriorityRisks: risks.slice(0, 5).map(toRiskEventDto),
    window: query.window,
    simulated: true,
  };
}

function shortenTerminalLabel(airportCode: string, terminal: string): string {
  const shortTerm = terminal
    .replace('Terminal ', 'T')
    .replace('Concourse ', '');
  return `${airportCode} ${shortTerm}`;
}

export async function getAnalyticsService(query: DashboardQuery) {
  const airportFilter = query.airport && query.airport !== 'ALL' ? query.airport : undefined;

  const flightWhere: Prisma.FlightWhereInput = airportFilter
    ? { OR: [{ originCode: airportFilter }, { destinationCode: airportFilter }] }
    : {};
  const gateWhere: Prisma.GateWhereInput = airportFilter ? { airportCode: airportFilter } : {};
  const riskWhere: Prisma.RiskAlertWhereInput = {
    recordType: { in: ['risk', 'event'] },
    ...(airportFilter ? { airportCode: airportFilter } : {}),
  };

  const [flights, gates, risks] = await Promise.all([
    prisma.flight.findMany({ where: flightWhere }),
    prisma.gate.findMany({ where: gateWhere }),
    prisma.riskAlert.findMany({ where: riskWhere }),
  ]);

  // 1. Flight activity time-series across 2-hour UTC operational buckets
  const bucketHours = [6, 8, 10, 12, 14, 16, 18, 20];
  const flightActivitySeries = bucketHours.map((hour) => {
    const label = `${String(hour).padStart(2, '0')}:00`;
    let departures = 0;
    let arrivals = 0;
    let delayed = 0;

    for (const f of flights) {
      const depH = f.scheduledDeparture.getUTCHours();
      const arrH = f.scheduledArrival.getUTCHours();
      const matchesDep = depH >= hour - 2 && depH < hour + 1;
      const matchesArr = arrH >= hour - 2 && arrH < hour + 1;

      if (matchesDep) departures += 1;
      if (matchesArr) arrivals += 1;
      if ((matchesDep || matchesArr) && (f.status === 'delayed' || f.status === 'diverted' || f.delayMinutes >= 15)) {
        delayed += 1;
      }
    }

    return { hour: label, departures, arrivals, delayed };
  });

  // 2. Live Risk distribution for latest day combined with 7-day historical trend
  const liveCategoryCounts = {
    weather: risks.filter((r) => r.category === 'weather').length,
    technical: risks.filter((r) => r.category === 'technical').length,
    crew: risks.filter((r) => r.category === 'crew').length,
    airspace: risks.filter((r) => r.category === 'airspace').length,
  };

  const riskTrendSeries = [
    { date: 'Nov 24', weather: 4, technical: 2, crew: 1, airspace: 2 },
    { date: 'Nov 25', weather: 3, technical: 3, crew: 2, airspace: 1 },
    { date: 'Nov 26', weather: 6, technical: 2, crew: 1, airspace: 3 },
    { date: 'Nov 27', weather: 8, technical: 3, crew: 2, airspace: 4 },
    { date: 'Nov 28', weather: 5, technical: 2, crew: 3, airspace: 2 },
    { date: 'Nov 29', weather: 7, technical: 4, crew: 2, airspace: 3 },
    { date: 'Nov 30', ...liveCategoryCounts },
  ];

  // 3. Delay trend using live PostgreSQL average delay & on-time % for active date
  const totalFlights = flights.length;
  const avgDelayMin =
    totalFlights > 0
      ? Number(
          (flights.reduce((acc, f) => acc + f.delayMinutes, 0) / totalFlights).toFixed(1)
        )
      : 0;
  const onTimeCount = flights.filter((f) => f.delayMinutes < 15 && f.status !== 'diverted').length;
  const onTimePct = totalFlights > 0 ? Number(((onTimeCount / totalFlights) * 100).toFixed(1)) : 100;
  const divertedCount = flights.filter((f) => f.status === 'diverted').length;

  const delayTrendSeries = [
    { date: 'Nov 24', avgDelayMin: 12.4, onTimePct: 88.2, divertedCount: 0 },
    { date: 'Nov 25', avgDelayMin: 11.1, onTimePct: 90.4, divertedCount: 0 },
    { date: 'Nov 26', avgDelayMin: 16.8, onTimePct: 83.5, divertedCount: 1 },
    { date: 'Nov 27', avgDelayMin: 21.5, onTimePct: 78.9, divertedCount: 2 },
    { date: 'Nov 28', avgDelayMin: 14.2, onTimePct: 86.1, divertedCount: 0 },
    { date: 'Nov 29', avgDelayMin: 18.6, onTimePct: 81.4, divertedCount: 1 },
    { date: 'Nov 30', avgDelayMin, onTimePct, divertedCount },
  ];

  // 4. Gate conflict histogram grouped by airport terminal from PostgreSQL gates
  const terminalMap = new Map<string, { conflicts: number; resolved: number }>();
  for (const gate of gates) {
    const label = shortenTerminalLabel(gate.airportCode, gate.terminal);
    const entry = terminalMap.get(label) ?? { conflicts: 0, resolved: 0 };
    if (gate.hasConflict) {
      entry.conflicts += 1;
    } else {
      entry.resolved += 1;
    }
    terminalMap.set(label, entry);
  }

  const gateConflictHistogram = Array.from(terminalMap.entries()).map(([terminal, counts]) => ({
    terminal,
    conflicts: counts.conflicts,
    resolved: counts.resolved,
  }));

  // 5. Simulated historical outcome precision benchmark
  const outcomeAccuracySeries = [
    { week: 'Wk 44', predictedDisruptions: 18, simulatedObserved: 15, precisionPct: 83.3 },
    { week: 'Wk 45', predictedDisruptions: 22, simulatedObserved: 19, precisionPct: 86.4 },
    { week: 'Wk 46', predictedDisruptions: 16, simulatedObserved: 14, precisionPct: 87.5 },
    { week: 'Wk 47', predictedDisruptions: 25, simulatedObserved: 21, precisionPct: 84.0 },
    { week: 'Wk 48', predictedDisruptions: 20, simulatedObserved: 18, precisionPct: 90.0 },
  ];

  return {
    flightActivitySeries,
    riskTrendSeries,
    delayTrendSeries,
    gateConflictHistogram,
    outcomeAccuracySeries,
  };
}
