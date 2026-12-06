import { emitToAirportRooms } from '../../sockets/socket.server.js';
import {
  toCorrelationEdgeDto,
  toCorrelationNodeDto,
  toFlightDto,
  toGateDto,
} from '../../utils/dtoMappers.js';
import { AppError } from '../../utils/errors.js';
import {
  findTriggerEventByIdOrEntity,
  loadCorrelationContext,
  upsertDisruptionImpactSnapshot,
} from './impactAnalysis.repository.js';
import { traverseDisruptionCascade } from './propagation.engine.js';

export async function listImpactAnalysisTriggersService(airport?: string) {
  const { nodes, edges, risks, flights, savedImpacts } = await loadCorrelationContext(airport);

  const triggerNodes = nodes.filter(
    (n) => n.nodeType === 'weather' || n.nodeType === 'risk' || n.nodeType === 'flight'
  );

  const summaries = triggerNodes.map((trigger) => {
    const cascade = traverseDisruptionCascade({
      triggerId: trigger.id,
      nodes,
      edges,
      risks,
      flights,
    });

    const persisted = savedImpacts.find((imp) => imp.triggerEventId === trigger.id);

    return {
      triggerId: trigger.id,
      linkedEntityId: trigger.linkedEntityId,
      label: trigger.label,
      subtitle: trigger.subtitle,
      nodeType: trigger.nodeType,
      airport: trigger.airportCode,
      severity: trigger.severity,
      impactedNodeCount: cascade.impactedNodeIds.length,
      affectedFlightCount: cascade.affectedFlightIds.length,
      affectedGateCount: cascade.affectedGateIds.length,
      estimatedDelayMinutes: cascade.totalDelayMinutes,
      impactSeverity: cascade.impactSeverity,
      lastComputedAt: persisted?.computedAt.toISOString() ?? null,
      predicted: true,
      simulated: true,
    };
  });

  return {
    triggers: summaries,
    predicted: true,
    simulated: true,
  };
}

export async function getImpactAnalysisByTriggerService(idOrLinkedEntity: string) {
  const triggerNode = await findTriggerEventByIdOrEntity(idOrLinkedEntity);
  if (!triggerNode) {
    throw new AppError(
      404,
      'TRIGGER_NOT_FOUND',
      `Operational trigger "${idOrLinkedEntity}" was not found.`
    );
  }

  const { nodes, edges, risks, flights, gates } = await loadCorrelationContext('ALL');

  const cascade = traverseDisruptionCascade({
    triggerId: triggerNode.id,
    nodes,
    edges,
    risks,
    flights,
  });

  const impactedNodeSet = new Set(cascade.impactedNodeIds);
  const affectedFlightSet = new Set(cascade.affectedFlightIds);
  const affectedGateSet = new Set(cascade.affectedGateIds);

  const impactedNodes = nodes
    .filter((n) => impactedNodeSet.has(n.id))
    .map(toCorrelationNodeDto);
  const visitedEdges = cascade.visitedEdges.map(toCorrelationEdgeDto);
  const affectedFlights = flights
    .filter((f) => affectedFlightSet.has(f.id))
    .map((f) => toFlightDto(f));
  const affectedGates = gates
    .filter((g) => affectedGateSet.has(g.id))
    .map(toGateDto);

  await upsertDisruptionImpactSnapshot({
    triggerEventId: triggerNode.id,
    affectedFlightIds: cascade.affectedFlightIds,
    affectedGateIds: cascade.affectedGateIds,
    estimatedDelayMinutes: cascade.totalDelayMinutes,
    impactSeverity: cascade.impactSeverity,
  });

  emitToAirportRooms(triggerNode.airportCode, 'disruption:propagated', {
    triggerId: triggerNode.id,
    affectedFlightIds: cascade.affectedFlightIds,
    affectedGateIds: cascade.affectedGateIds,
    totalDelayMinutes: cascade.totalDelayMinutes,
    predicted: true,
    simulated: true,
  });

  return {
    triggerId: triggerNode.id,
    triggerNode: toCorrelationNodeDto(triggerNode),
    impactedNodes,
    visitedEdges,
    depthByNode: cascade.depthByNode,
    affectedFlights,
    affectedGates,
    totalDelayMinutes: cascade.totalDelayMinutes,
    impactSeverity: cascade.impactSeverity,
    mitigationOptions: cascade.mitigationOptions,
    predicted: true,
    simulated: true,
  };
}
