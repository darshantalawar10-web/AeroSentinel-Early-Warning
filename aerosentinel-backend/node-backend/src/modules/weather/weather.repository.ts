import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';

export async function findWeatherObservations(airport?: string) {
  const where: Prisma.WeatherObservationWhereInput = {};
  if (airport && airport !== 'ALL') {
    where.airportCode = airport;
  }

  return prisma.weatherObservation.findMany({
    where,
    orderBy: [{ airportCode: 'asc' }, { fetchedAt: 'desc' }],
  });
}

export async function findWeatherAirport(airportCode: string) {
  return prisma.airport.findUnique({
    where: { code: airportCode },
  });
}

export async function findWeatherAirports(airportCode?: string) {
  return prisma.airport.findMany({
    where: airportCode && airportCode !== 'ALL' ? { code: airportCode } : undefined,
    orderBy: { code: 'asc' },
  });
}

export async function findLatestObservationForAirport(airportCode: string) {
  return prisma.weatherObservation.findFirst({
    where: { airportCode },
    orderBy: { fetchedAt: 'desc' },
  });
}

export async function findWeatherRisksFromDb(airport?: string) {
  const where: Prisma.RiskAlertWhereInput = {
    category: 'weather',
    recordType: { in: ['risk', 'event'] },
  };
  if (airport && airport !== 'ALL') {
    where.airportCode = airport;
  }

  return prisma.riskAlert.findMany({
    where,
    include: {
      acknowledgements: true,
    },
    orderBy: [{ score: 'desc' }, { predictedOccurrence: 'asc' }],
  });
}
