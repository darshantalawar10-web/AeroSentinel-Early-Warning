import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Background,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from '@xyflow/react';
import { toPng, toSvg } from 'html-to-image';
import {
  AlertTriangle,
  CloudLightning,
  Download,
  ExternalLink,
  Plane,
  RotateCcw,
  ShieldAlert,
  SquareKanban,
} from 'lucide-react';
import { useAeroStore } from '@/src/hooks/useAeroStore';
import { apiClient } from '@/src/services/apiClient';
import type { CorrelationDataset, CorrelationNodeData } from '@/src/services/models';
import { Button } from '@/src/components/ui/Button';
import { PanelCard } from '@/src/components/ui/PanelCard';
import { EmptyState } from '@/src/components/ui/StateDisplay';
import { DashboardSkeleton } from '@/src/components/ui/Skeleton';
import { RiskChip, SimulatedBadge } from '@/src/components/ui/StatusIndicators';

type CustomNodePayload = CorrelationNodeData & {
  dimmed?: boolean;
  selectedNode?: boolean;
};

const NODE_ICONS: Record<CorrelationNodeData['nodeType'], React.ElementType> = {
  weather: CloudLightning,
  flight: Plane,
  gate: SquareKanban,
  risk: ShieldAlert,
  disruption: AlertTriangle,
};

const SEVERITY_RING: Record<string, string> = {
  critical: 'border-[#EB5757]',
  high: 'border-[#F2994A]',
  medium: 'border-sky-500',
  low: 'border-[#27AE60]',
};

const CorrelationCustomNode: React.FC<NodeProps> = ({ data }) => {
  const payload = data as unknown as CustomNodePayload;
  const Icon = NODE_ICONS[payload.nodeType] ?? AlertTriangle;
  const borderCls = SEVERITY_RING[payload.severity] ?? 'border-slate-700';

  return (
    <div
      className={`w-[235px] rounded-xl bg-white dark:bg-[#0c1838] border-2 ${borderCls} px-3.5 py-2.5 shadow-lg transition-opacity ${
        payload.dimmed ? 'opacity-25' : 'opacity-100'
      } ${payload.selectedNode ? 'ring-2 ring-sky-400 ring-offset-2 ring-offset-[#071028]' : ''}`}
    >
      <Handle type="target" position={Position.Left} className="!bg-sky-400 !w-2 !h-2" />
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Icon className="w-3.5 h-3.5 text-sky-500 shrink-0" />
          <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {payload.nodeType} · {payload.airport}
          </span>
        </div>
      </div>
      <p className="text-xs font-semibold text-slate-900 dark:text-white mt-1 truncate">
        {payload.label}
      </p>
      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
        {payload.subtitle}
      </p>
      <Handle type="source" position={Position.Right} className="!bg-sky-400 !w-2 !h-2" />
    </div>
  );
};

const nodeTypes = {
  aviationNode: CorrelationCustomNode,
};

function getConnectedSubgraph(
  startId: string,
  edges: CorrelationDataset['edges']
): Set<string> {
  const visited = new Set<string>([startId]);
  // Traverse downstream
  const forwardQueue = [startId];
  while (forwardQueue.length > 0) {
    const curr = forwardQueue.shift()!;
    edges.forEach((e) => {
      if (e.source === curr && !visited.has(e.target)) {
        visited.add(e.target);
        forwardQueue.push(e.target);
      }
    });
  }
  // Traverse upstream
  const backwardQueue = [startId];
  while (backwardQueue.length > 0) {
    const curr = backwardQueue.shift()!;
    edges.forEach((e) => {
      if (e.target === curr && !visited.has(e.source)) {
        visited.add(e.source);
        backwardQueue.push(e.source);
      }
    });
  }
  return visited;
}

export const EventCorrelationPage: React.FC = () => {
  const { selectedAirport, theme, authRequired, dataMode } = useAeroStore();
  const [dataset, setDataset] = useState<CorrelationDataset | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const graphRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (dataMode === 'live') {
      setDataset({ nodes: [], edges: [] });
      setSelectedNodeId(null);
      return;
    }
    if (authRequired) return;
    let active = true;
    apiClient
      .getCorrelationGraph(selectedAirport)
      .then((data) => {
        if (active) {
          setDataset(data);
          setSelectedNodeId(null);
        }
      })
      .catch(() => {
        if (active) {
          setDataset({ nodes: [], edges: [] });
        }
      });
    return () => {
      active = false;
    };
  }, [selectedAirport, authRequired, dataMode]);

  const highlightedSet = useMemo(() => {
    if (!dataset || !selectedNodeId) return null;
    return getConnectedSubgraph(selectedNodeId, dataset.edges);
  }, [dataset, selectedNodeId]);

  const flowNodes: Node[] = useMemo(() => {
    if (!dataset) return [];
    return dataset.nodes.map((n) => ({
      id: n.id,
      type: 'aviationNode',
      position: n.position,
      data: {
        ...n,
        dimmed: highlightedSet ? !highlightedSet.has(n.id) : false,
        selectedNode: n.id === selectedNodeId,
      } as Record<string, unknown>,
    }));
  }, [dataset, highlightedSet, selectedNodeId]);

  const flowEdges: Edge[] = useMemo(() => {
    if (!dataset) return [];
    return dataset.edges.map((e) => {
      const inSubgraph = highlightedSet
        ? highlightedSet.has(e.source) && highlightedSet.has(e.target)
        : true;
      const stroke =
        e.relationType === 'conflicts_with'
          ? '#EB5757'
          : e.relationType === 'delays'
            ? '#F2994A'
            : '#38BDF8';
      return {
        id: e.id,
        source: e.source,
        target: e.target,
        label: `${e.label} (${Math.round(e.strength * 100)}%)`,
        animated: e.strength >= 0.85 && inSubgraph,
        markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        style: {
          stroke,
          strokeWidth: inSubgraph ? 1.5 + e.strength * 1.5 : 1,
          opacity: inSubgraph ? 0.95 : 0.15,
        },
        labelStyle: {
          fill: theme === 'dark' ? '#cbd5e1' : '#334155',
          fontSize: 10,
          fontFamily: 'JetBrains Mono',
        },
        labelBgStyle: {
          fill: theme === 'dark' ? '#071028' : '#ffffff',
          fillOpacity: 0.85,
        },
      };
    });
  }, [dataset, highlightedSet, theme]);

  const selectedNodeData = useMemo(
    () => dataset?.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [dataset, selectedNodeId]
  );

  const handleExport = useCallback(
    async (format: 'png' | 'svg') => {
      if (!graphRef.current) return;
      setExportStatus(`Exporting ${format.toUpperCase()}...`);
      try {
        const bg = theme === 'dark' ? '#071028' : '#f8fafc';
        const dataUrl =
          format === 'png'
            ? await toPng(graphRef.current, { backgroundColor: bg, pixelRatio: 2 })
            : await toSvg(graphRef.current, { backgroundColor: bg });
        const link = document.createElement('a');
        link.download = `aerosentinel-correlation-${selectedAirport.toLowerCase()}.${format}`;
        link.href = dataUrl;
        link.click();
        setExportStatus(`Exported ${format.toUpperCase()} snapshot.`);
      } catch {
        setExportStatus('Export failed. Try resetting zoom and retrying.');
      }
    },
    [selectedAirport, theme]
  );

  if (dataMode === 'live') {
    return (
      <EmptyState
        title="Event Correlation Unavailable in Live Data"
        description="Correlation edges are simulated demo data. OpenSky telemetry alone does not establish operational causality."
      />
    );
  }
  if (!dataset) return <DashboardSkeleton />;

  const entityLink = (node: CorrelationNodeData) => {
    if (node.nodeType === 'flight') return `/flights/${node.linkedEntityId}`;
    if (node.nodeType === 'risk' || node.nodeType === 'disruption') {
      return `/risks/${node.linkedEntityId}`;
    }
    if (node.nodeType === 'gate') return '/gates';
    return '/weather';
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Click any node to highlight its upstream causes and downstream cascade subgraph
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <SimulatedBadge compact />
          {selectedNodeId && (
            <Button size="sm" variant="ghost" onClick={() => setSelectedNodeId(null)}>
              <RotateCcw className="w-3.5 h-3.5" />
              Clear Subgraph
            </Button>
          )}
          <Button size="sm" variant="secondary" onClick={() => handleExport('png')}>
            <Download className="w-3.5 h-3.5" />
            Export PNG
          </Button>
          <Button size="sm" variant="secondary" onClick={() => handleExport('svg')}>
            <Download className="w-3.5 h-3.5" />
            Export SVG
          </Button>
        </div>
      </div>

      {exportStatus && (
        <p className="text-xs text-sky-600 dark:text-sky-400 font-mono-tabular">{exportStatus}</p>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
        {/* React Flow Canvas */}
        <PanelCard className="xl:col-span-3 overflow-hidden" noPadding>
          <div ref={graphRef} className="h-[580px] w-full bg-slate-50 dark:bg-[#071028]">
            <ReactFlow
              nodes={flowNodes}
              edges={flowEdges}
              nodeTypes={nodeTypes}
              onNodeClick={(_, node) => setSelectedNodeId(node.id)}
              onPaneClick={() => setSelectedNodeId(null)}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              proOptions={{ hideAttribution: true }}
            >
              <Background
                color={theme === 'dark' ? '#1e293b' : '#cbd5e1'}
                gap={20}
                size={1}
              />
              <Controls />
              <MiniMap
                nodeStrokeWidth={3}
                zoomable
                pannable
                nodeColor={(n) => {
                  const sev = (n.data as unknown as CorrelationNodeData)?.severity;
                  if (sev === 'critical') return '#EB5757';
                  if (sev === 'high') return '#F2994A';
                  return '#38BDF8';
                }}
              />
            </ReactFlow>
          </div>
        </PanelCard>

        {/* Inspector Side Panel */}
        <PanelCard
          title="Causal Node Inspector"
          subtitle={selectedNodeData ? selectedNodeData.id : 'Select a node on graph'}
        >
          {selectedNodeData ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-mono-tabular uppercase text-slate-500 dark:text-slate-400">
                    {selectedNodeData.nodeType} · {selectedNodeData.airport}
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white mt-0.5">
                    {selectedNodeData.label}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedNodeData.subtitle}
                  </p>
                </div>
                <RiskChip severity={selectedNodeData.severity} />
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800">
                {Object.entries(selectedNodeData.metrics).map(([k, v]) => (
                  <div key={k} className="px-3 py-2 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">{k}</span>
                    <span className="font-mono-tabular font-semibold text-slate-900 dark:text-white">
                      {v}
                    </span>
                  </div>
                ))}
              </div>

              <div className="text-xs text-slate-600 dark:text-slate-300">
                Connected nodes in highlighted causal chain:{' '}
                <span className="font-mono-tabular font-semibold text-sky-600 dark:text-sky-400">
                  {highlightedSet?.size ?? 1}
                </span>
              </div>

              <Link
                to={entityLink(selectedNodeData)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline"
              >
                Open Linked Operational Record <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          ) : (
            <div className="text-xs text-slate-500 dark:text-slate-400 space-y-3 leading-relaxed">
              <p>
                Select any weather event, flight, gate conflict, or risk node in the graph to isolate
                its connected causal chain.
              </p>
              <p>
                Edge colors indicate relationship types: orange for delay propagation, red for gate
                or stand conflicts, and cyan for triggers and cascading impacts.
              </p>
            </div>
          )}
        </PanelCard>
      </div>
    </div>
  );
};
