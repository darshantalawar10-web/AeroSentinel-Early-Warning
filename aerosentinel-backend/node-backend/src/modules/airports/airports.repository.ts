import { prisma } from '../../config/prisma.js';

export async function listAirportsFromDb() {
  return prisma.airport.findMany({
    orderBy: { code: 'asc' },
  });
}

export async function findAirportByCode(code: string) {
  return prisma.airport.findUnique({
    where: { code: code.toUpperCase() },
  });
}
