import { emitToAirportRooms } from '../../sockets/socket.server.js';
import { toAlertNotificationDto } from '../../utils/dtoMappers.js';
import { AppError } from '../../utils/errors.js';
import { acknowledgeAlertInDb, findAlerts } from './alerts.repository.js';
import type { AcknowledgeAlertBody, ListAlertsQuery } from './alerts.schema.js';

export async function listAlertsService(query: ListAlertsQuery) {
  const rows = await findAlerts(query);
  return rows.map(toAlertNotificationDto);
}

export async function acknowledgeAlertService(
  routeAlertId: string,
  body: AcknowledgeAlertBody,
  user: { id?: string; name: string }
) {
  if (body.id && body.id !== routeAlertId) {
    throw new AppError(
      400,
      'ALERT_ID_MISMATCH',
      `Route alertId "${routeAlertId}" does not match body id "${body.id}".`
    );
  }

  const updated = await acknowledgeAlertInDb({
    alertId: routeAlertId,
    userId: user.id,
    operatorName: body.operator ?? user.name,
    note: body.note,
    resolve: Boolean(body.resolve),
  });

  const dto = toAlertNotificationDto(updated);

  emitToAirportRooms(dto.airport, 'risk:acknowledged', {
    id: dto.linkedRiskId ?? dto.id,
    status: body.resolve ? 'resolved' : 'acknowledged',
    acknowledgedBy: dto.acknowledgedBy ?? body.operator ?? user.name,
    acknowledgedAt: dto.acknowledgedAt ?? new Date().toISOString(),
  });

  return dto;
}
