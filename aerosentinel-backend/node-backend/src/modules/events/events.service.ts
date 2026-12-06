import { toCorrelationEdgeDto, toCorrelationNodeDto } from '../../utils/dtoMappers.js';
import { findCorrelationGraph, findOperationalEvents } from './events.repository.js';
import type { CorrelationGraphQuery, ListEventsQuery } from './events.schema.js';

export async function listEventsService(query: ListEventsQuery) {
  const events = await findOperationalEvents(query);
  return events.map((ev) => ({
    ...toCorrelationNodeDto(ev),
    occurredAt: ev.occurredAt.toISOString(),
  }));
}

export async function getCorrelationGraphService(query: CorrelationGraphQuery) {
  const { nodes, edges } = await findCorrelationGraph(query);
  return {
    nodes: nodes.map(toCorrelationNodeDto),
    edges: edges.map(toCorrelationEdgeDto),
  };
}
