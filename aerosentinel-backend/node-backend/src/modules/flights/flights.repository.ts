import type { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import type { ListFlightsQuery } from './flights.schema.js';

export async function findFlights(query: ListFlightsQuery) {
  const where: Prisma.FlightWhereInput = {};

  if (query.airport && query.airport !== 'ALL') {
    where.OR = [{ originCode: query.airport }, { destinationCode: query.airport }];
  }

  if (query.status) {
    where.status = query.status;
  }

  if (query.airline) {
    where.airline = { contains: query.airline, mode: 'insensitive' };
  }

  if (query.minDelay !== undefined) {
    where.delayMinutes = { gte: query.minDelay };
  }

  if (query.search) {
    const term = query.search;
    where.AND = [
      {
        OR: [
          { id: { contains: term, mode: 'insensitive' } },
          { flightNumber: { contains: term, mode: 'insensitive' } },
          { airline: { contains: term, mode: 'insensitive' } },
          { originCode: { contains: term, mode: 'insensitive' } },
          { destinationCode: { contains: term, mode: 'insensitive' } },
          { tailNumber: { contains: term, mode: 'insensitive' } },
        ],
      },
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [rows, total] = await Promise.all([
    prisma.flight.findMany({
      where,
      orderBy: [{ scheduledDeparture: 'asc' }, { id: 'asc' }],
      skip,
      take: query.limit,
    }),
    prisma.flight.count({ where }),
  ]);

  return { rows, total };
}

export async function findFlightByIdOrNumber(idOrNumber: string) {
  return prisma.flight.findFirst({
    where: {
      OR: [
        { id: { equals: idOrNumber, mode: 'insensitive' } },
        { flightNumber: { equals: idOrNumber, mode: 'insensitive' } },
      ],
    },
  });
}

export async function findRisksForFlight(flightId: string) {
  return prisma.riskAlert.findMany({
    where: {
      recordType: { in: ['risk', 'event'] },
      relatedFlightIds: { has: flightId },
    },
    include: {
      acknowledgements: true,
    },
    orderBy: [{ score: 'desc' }, { predictedOccurrence: 'asc' }],
  });
}
