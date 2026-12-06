import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Background,
  Edge,
  Handle,
  MarkerType,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from '@xyflow/react';
import { Activity, Clock, Plane, SquareKanban } from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import { ACTIVE_API_MODE, apiClient } from '@/src/services/apiClient';
import { apiProvider } from '@/src/services/apiProvider';
import type {
  CorrelationDataset,
  CorrelationNodeData,
  ImpactAnalysisResult,
} from '@/src/services/models';
import { formatMinutesDelta } from '@/src/utils/formatters';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { EmptyState } from '@/src/components/ui/StateDisplay';
import { DashboardSkeleton } from '@/src/components/ui/Skeleton';
import { FlightStatusBadge, GateStatusBadge, SimulatedBadge } from '@/src/components/ui/StatusIndicators';

const PropagationNode: React.FC<NodeProps> = ({ data }) => {
  const d = data as unknown as CorrelationNodeData;
  return (
    <div className="w-52 rounded-lg bg-white dark:bg-[#0c1838] border border-sky-500/50 px-3 py-2 shadow">
      <Handle type="target" position={Position.Left} className="!bg-sky-400 !w-2 !h-2" />
      <p className="text-[10px] font-mono-tabular uppercase text-sky-600 dark:text-sky-400">
        {d.nodeType} · {d.airport}
      </p>
      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{d.label}</p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{d.subtitle}</p>
      <Handle type="source" position={Position.Right} className="!bg-sky-400 !w-2 !h-2" />
    </div>
  );
};

const propNodeTypes = { propNode: PropagationNode };

export const ImpactAnalysisPage: React.FC = () => {
  const { flights, gates, risks, theme, authRequired, dataMode } = useAeroStore();
  const [graph, setGraph] = useState<CorrelationDataset | null>(null);
  const [selectedTriggerId, setSelectedTriggerId] = useState<string>('N-WX-JFK');
  const [backendImpact, setBackendImpact] = useState<ImpactAnalysisResult | null>(null);

  useEffect(() => {
    if (dataMode === 'live') {
      setGraph({ nodes: [], edges: [] });
      setBackendImpact(null);
      return;
    }
    if (authRequired) return;
    let active = true;
    apiClient
      .getCorrelationGraph('ALL')
      .then((g) => {
        if (active) setGraph(g);
      })
      .catch(() => {
        if (active) setGraph({ nodes: [], edges: [] });
      });
    return () => {
      active = false;
    };
  }, [authRequired, dataMode]);

  useEffect(() => {
    if (dataMode === 'live' || ACTIVE_API_MODE !== 'api' || authRequired || !selectedTriggerId) return;
    let active = true;
    apiProvider
      .getImpactAnalysis(selectedTriggerId)
      .then((res) => {
        if (active) setBackendImpact(res);
      })
      .catch(() => {
        if (active) setBackendImpact(null);
      });
    return () => {
      active = false;
    };
  }, [selectedTriggerId, authRequired, dataMode]);

  const triggerOptions = useMemo(() => {
    if (!graph) return [];
    return graph.nodes.filter(
      (n) => n.nodeType === 'weather' || n.nodeType === 'risk' || n.nodeType === 'flight'
    );
  }, [graph]);

  // Use server propagation result when in API mode (falls back cleanly to deterministic BFS)
  const impactResult = useMemo(() => {
    if (ACTIVE_API_MODE === 'api' && backendImpact && backendImpact.triggerId === selectedTriggerId) {
      return {
        impactedNodes: backendImpact.impactedNodes,
        visitedEdges: backendImpact.visitedEdges,
        affectedFlights: backendImpact.affectedFlights,
        affectedGates: backendImpact.affectedGates,
        totalDelayMinutes: backendImpact.totalDelayMinutes,
      };
    }

    if (!graph) return null;
    const visitedNodes = new Set<string>([selectedTriggerId]);
    const visitedEdges: CorrelationDataset['edges'] = [];
    const queue = [selectedTriggerId];

    while (queue.length > 0) {
      const current = queue.shift()!;
      graph.edges.forEach((edge) => {
        if (edge.source === current) {
          visitedEdges.push(edge);
          if (!visitedNodes.has(edge.target)) {
            visitedNodes.add(edge.target);
            queue.push(edge.target);
          }
        }
      });
    }

    const impactedNodes = graph.nodes.filter((n) => visitedNodes.has(n.id));
    const impactedFlightIds = new Set(
      impactedNodes.filter((n) => n.nodeType === 'flight').map((n) => n.linkedEntityId)
    );
    const impactedGateIds = new Set(
      impactedNodes.filter((n) => n.nodeType === 'gate').map((n) => n.linkedEntityId)
    );

    // Also include flights referenced by impacted risks
    impactedNodes
      .filter((n) => n.nodeType === 'risk' || n.nodeType === 'disruption')
      .forEach((n) => {
        const risk = risks.find((r) => r.id === n.linkedEntityId);
        risk?.relatedFlightIds.forEach((fid) => impactedFlightIds.add(fid));
        risk?.relatedGateIds.forEach((gid) => impactedGateIds.add(gid));
      });

    const affectedFlights = flights.filter((f) => impactedFlightIds.has(f.id));
    const affectedGates = gates.filter((g) => impactedGateIds.has(g.id));
    const totalDelayMinutes = affectedFlights.reduce((acc, f) => acc + f.delayMinutes, 0);

    return {
      impactedNodes,
      visitedEdges,
      affectedFlights,
      affectedGates,
      totalDelayMinutes,
    };
  }, [backendImpact, graph, selectedTriggerId, flights, gates, risks]);

  const flowNodes: Node[] = useMemo(() => {
    if (!impactResult) return [];
    // Compute horizontal depth from trigger
    const depths = new Map<string, number>([[selectedTriggerId, 0]]);
    const q = [selectedTriggerId];
    while (q.length > 0) {
      const curr = q.shift()!;
      const d = depths.get(curr) ?? 0;
      impactResult.visitedEdges.forEach((e) => {
        if (e.source === curr && !depths.has(e.target)) {
          depths.set(e.target, d + 1);
          q.push(e.target);
        }
      });
    }
    const rowCounters = new Map<number, number>();
    return impactResult.impactedNodes.map((n) => {
      const col = depths.get(n.id) ?? 0;
      const row = rowCounters.get(col) ?? 0;
      rowCounters.set(col, row + 1);
      return {
        id: n.id,
        type: 'propNode',
        position: { x: col * 275 + 24, y: row * 115 + 32 },
        data: n as unknown as Record<string, unknown>,
      };
    });
  }, [impactResult, selectedTriggerId]);

  const flowEdges: Edge[] = useMemo(() => {
    if (!impactResult) return [];
    return impactResult.visitedEdges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      label: e.label,
      animated: true,
      markerEnd: { type: MarkerType.ArrowClosed, color: '#F2994A' },
      style: { stroke: '#F2994A', strokeWidth: 2 },
      labelStyle: {
        fill: theme === 'dark' ? '#cbd5e1' : '#334155',
        fontSize: 10,
        fontFamily: 'JetBrains Mono',
      },
      labelBgStyle: {
        fill: theme === 'dark' ? '#071028' : '#ffffff',
        fillOpacity: 0.85,
      },
    }));
  }, [impactResult, theme]);

  if (dataMode === 'live') {
    return (
      <EmptyState
        title="Impact Analysis Unavailable in Live Data"
        description="Disruption propagation and passenger or delay impact are simulated scenario outputs, not conclusions from OpenSky telemetry."
      />
    );
  }
  if (!graph || !impactResult) return <DashboardSkeleton />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label
            htmlFor="trigger-event-select"
            className="text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            Initial Trigger Event:
          </label>
          <select
            id="trigger-event-select"
            value={selectedTriggerId}
            onChange={(e) => setSelectedTriggerId(e.target.value)}
            className="h-9 px-3 text-xs rounded-lg bg-white dark:bg-[#0c1838] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white cursor-pointer"
          >
            {triggerOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                [{opt.airport}] {opt.label} ({opt.nodeType})
              </option>
            ))}
          </select>
        </div>
        <SimulatedBadge />
      </div>

      {/* Impact Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <PanelCard>
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">Affected Flights</span>
            <Plane className="w-4 h-4 text-sky-500" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-2">
            {impactResult.affectedFlights.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Flights connected in cascade chain
          </p>
        </PanelCard>

        <PanelCard>
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">Impacted Gates</span>
            <SquareKanban className="w-4 h-4 text-[#F2994A]" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-slate-900 dark:text-white mt-2">
            {impactResult.affectedGates.length}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Stands experiencing turnaround pressure
          </p>
        </PanelCard>

        <PanelCard>
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Expected Downstream Delay (Simulated)
            </span>
            <Clock className="w-4 h-4 text-[#EB5757]" />
          </div>
          <p className="text-2xl font-bold font-mono-tabular text-[#EB5757] mt-2">
            {impactResult.totalDelayMinutes} min
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Aggregate cascade across {impactResult.impactedNodes.length} events
          </p>
        </PanelCard>
      </div>

      {/* Cascading Propagation Graph */}
      <PanelCard
        title="Downstream Propagation Graph (Simulated)"
        subtitle="Computed left-to-right causal cascade from selected trigger"
        noPadding
      >
        <div className="h-[340px] w-full bg-slate-50 dark:bg-[#071028]">
          <ReactFlow
            nodes={flowNodes}
            edges={flowEdges}
            nodeTypes={propNodeTypes}
            fitView
            fitViewOptions={{ padding: 0.2 }}
            proOptions={{ hideAttribution: true }}
          >
            <Background color={theme === 'dark' ? '#1e293b' : '#cbd5e1'} gap={20} />
          </ReactFlow>
        </div>
      </PanelCard>

      {/* Affected Flights & Gates */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <PanelCard title={`Affected Flights (${impactResult.affectedFlights.length})`} noPadding>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {impactResult.affectedFlights.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
                No flights directly impacted by this trigger.
              </p>
            ) : (
              impactResult.affectedFlights.map((f) => (
                <Link
                  key={f.id}
                  to={`/flights/${f.id}`}
                  className="px-5 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-[#112046]/70 text-xs transition-colors"
                >
                  <div>
                    <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      {f.flightNumber}
                    </span>{' '}
                    <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                      {f.origin} → {f.destination} · Gate {f.gateAssigned}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular font-semibold text-[#F2994A]">
                      {formatMinutesDelta(f.delayMinutes)}
                    </span>
                    <FlightStatusBadge status={f.status} />
                  </div>
                </Link>
              ))
            )}
          </div>
        </PanelCard>

        <PanelCard title={`Impacted Gates (${impactResult.affectedGates.length})`} noPadding>
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {impactResult.affectedGates.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 dark:text-slate-400">
                No gates impacted by this trigger.
              </p>
            ) : (
              impactResult.affectedGates.map((g) => (
                <Link
                  key={g.id}
                  to="/gates"
                  className="px-5 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-[#112046]/70 text-xs transition-colors"
                >
                  <div>
                    <span className="font-mono-tabular font-bold text-slate-900 dark:text-white">
                      {g.airport} Gate {g.code}
                    </span>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {g.terminal} · {g.conflictReason || 'Elevated turnaround watch'}
                    </p>
                  </div>
                  <GateStatusBadge status={g.status} />
                </Link>
              ))
            )}
          </div>
        </PanelCard>
      </div>
    </div>
  );
};
