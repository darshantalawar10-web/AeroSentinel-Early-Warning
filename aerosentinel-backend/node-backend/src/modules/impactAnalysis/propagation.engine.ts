import type { RiskSeverity } from '@prisma/client';

export interface GraphNodeInput {
  id: string;
  nodeType: string;
  label: string;
  subtitle: string;
  airportCode: string;
  severity: RiskSeverity;
  linkedEntityId: string;
  posX: number;
  posY: number;
  metrics: unknown;
}

export interface GraphEdgeInput {
  id: string;
  sourceEventId: string;
  targetEventId: string;
  relationType: string;
  strength: number;
  label: string;
}

export interface RiskLinkInput {
  id: string;
  relatedFlightIds: string[];
  relatedGateIds: string[];
  suggestedActions: string[];
}

export interface FlightDelayInput {
  id: string;
  delayMinutes: number;
}

export interface PropagationTraversalResult {
  triggerId: string;
  impactedNodeIds: string[];
  visitedEdges: GraphEdgeInput[];
  depthByNode: Record<string, number>;
  affectedFlightIds: string[];
  affectedGateIds: string[];
  totalDelayMinutes: number;
  impactSeverity: RiskSeverity;
  mitigationOptions: string[];
}

export function traverseDisruptionCascade(params: {
  triggerId: string;
  nodes: GraphNodeInput[];
  edges: GraphEdgeInput[];
  risks: RiskLinkInput[];
  flights: FlightDelayInput[];
}): PropagationTraversalResult {
  const { triggerId, nodes, edges, risks, flights } = params;

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const riskMap = new Map(risks.map((r) => [r.id, r]));
  const flightDelayMap = new Map(flights.map((f) => [f.id, f.delayMinutes]));

  const visitedNodeSet = new Set<string>([triggerId]);
  const visitedEdgeIds = new Set<string>();
  const visitedEdges: GraphEdgeInput[] = [];
  const depthByNode: Record<string, number> = { [triggerId]: 0 };
  const queue: string[] = [triggerId];

  // Breadth-first DAG traversal with cycle guard
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    const currentDepth = depthByNode[currentId] ?? 0;

    for (const edge of edges) {
      if (edge.sourceEventId === currentId) {
        if (!visitedEdgeIds.has(edge.id)) {
          visitedEdgeIds.add(edge.id);
          visitedEdges.push(edge);
        }

        if (!visitedNodeSet.has(edge.targetEventId) && nodeMap.has(edge.targetEventId)) {
          visitedNodeSet.add(edge.targetEventId);
          depthByNode[edge.targetEventId] = currentDepth + 1;
          queue.push(edge.targetEventId);
        }
      }
    }
  }

  const impactedNodes = nodes.filter((n) => visitedNodeSet.has(n.id));
  const flightIdSet = new Set<string>();
  const gateIdSet = new Set<string>();
  const mitigationSet = new Set<string>();

  for (const node of impactedNodes) {
    if (node.nodeType === 'flight') {
      flightIdSet.add(node.linkedEntityId);
    } else if (node.nodeType === 'gate') {
      gateIdSet.add(node.linkedEntityId);
    } else if (node.nodeType === 'risk' || node.nodeType === 'disruption') {
      const risk = riskMap.get(node.linkedEntityId);
      if (risk) {
        risk.relatedFlightIds.forEach((fid) => flightIdSet.add(fid));
        risk.relatedGateIds.forEach((gid) => gateIdSet.add(gid));
        risk.suggestedActions.forEach((action) => mitigationSet.add(action));
      }
    }
  }

  const affectedFlightIds = [...flightIdSet];
  const affectedGateIds = [...gateIdSet];

  const totalDelayMinutes = affectedFlightIds.reduce(
    (sum, fid) => sum + (flightDelayMap.get(fid) ?? 0),
    0
  );

  const hasCriticalNode = impactedNodes.some((n) => n.severity === 'critical');
  const impactSeverity: RiskSeverity =
    hasCriticalNode || totalDelayMinutes >= 100
      ? 'critical'
      : totalDelayMinutes >= 45 || impactedNodes.some((n) => n.severity === 'high')
        ? 'high'
        : totalDelayMinutes >= 15
          ? 'medium'
          : 'low';

  return {
    triggerId,
    impactedNodeIds: impactedNodes.map((n) => n.id),
    visitedEdges,
    depthByNode,
    affectedFlightIds,
    affectedGateIds,
    totalDelayMinutes,
    impactSeverity,
    mitigationOptions: [...mitigationSet],
  };
}
