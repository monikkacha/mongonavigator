import { useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { GraphEdge, GraphNode } from '@/lib/api';
import { RelationNode, type RelationNodeData } from './RelationNode';

interface Props {
  nodes: GraphNode[];
  edges: GraphEdge[];
  onOpenDoc: (node: GraphNode) => void;
}

const nodeTypes = { relation: RelationNode };

// Lay nodes out around the root: direct outbound to the right, direct
// inbound to the left, everything farther into a grid below. Users can drag
// freely from there — this is just a sane starting position.
function layout(graphNodes: GraphNode[], graphEdges: GraphEdge[]): Node[] {
  const root = graphNodes.find((n) => n.isRoot);
  if (!root) {
    return graphNodes.map((n, i) => ({
      id: n.id,
      type: 'relation',
      position: { x: (i % 4) * 280, y: Math.floor(i / 4) * 160 },
      data: makeData(n, edgeCount(n.id, graphEdges), () => {}),
    }));
  }

  const directOutbound: GraphNode[] = [];
  const directInbound: GraphNode[] = [];
  const farther: GraphNode[] = [];
  for (const n of graphNodes) {
    if (n.id === root.id) continue;
    const isOut = graphEdges.some((e) => e.source === root.id && e.target === n.id);
    const isIn = graphEdges.some((e) => e.source === n.id && e.target === root.id);
    if (isOut) directOutbound.push(n);
    else if (isIn) directInbound.push(n);
    else farther.push(n);
  }

  const positions = new Map<string, { x: number; y: number }>();
  positions.set(root.id, { x: 0, y: 0 });

  const COL = 360;
  const ROW = 150;
  directOutbound.forEach((n, i) => {
    positions.set(n.id, {
      x: COL,
      y: (i - (directOutbound.length - 1) / 2) * ROW,
    });
  });
  directInbound.forEach((n, i) => {
    positions.set(n.id, {
      x: -COL,
      y: (i - (directInbound.length - 1) / 2) * ROW,
    });
  });
  farther.forEach((n, i) => {
    positions.set(n.id, {
      x: (i % 3 - 1) * COL,
      y: Math.max(directInbound.length, directOutbound.length) * ROW * 0.6 + 240 + Math.floor(i / 3) * ROW,
    });
  });

  return graphNodes.map((n) => ({
    id: n.id,
    type: 'relation',
    position: positions.get(n.id) ?? { x: 0, y: 0 },
    data: makeData(n, edgeCount(n.id, graphEdges), () => {}),
  }));
}

function edgeCount(nodeId: string, edges: GraphEdge[]): number {
  let n = 0;
  for (const e of edges) if (e.source === nodeId || e.target === nodeId) n++;
  return n;
}

function makeData(n: GraphNode, ec: number, onOpenDoc: () => void): RelationNodeData {
  return {
    collection: n.collection,
    doc: n.doc,
    isRoot: n.isRoot,
    edgeCount: ec,
    onOpenDoc,
  };
}

export function RelationGraph({ nodes, edges, onOpenDoc }: Props) {
  const flowNodes = useMemo<Node[]>(
    () =>
      layout(nodes, edges).map((node) => ({
        ...node,
        data: {
          ...(node.data as RelationNodeData),
          // re-bind the click handler with the actual GraphNode payload
          onOpenDoc: () => {
            const original = nodes.find((n) => n.id === node.id);
            if (original) onOpenDoc(original);
          },
        },
      })),
    [nodes, edges, onOpenDoc],
  );

  const flowEdges = useMemo<Edge[]>(
    () =>
      edges.map((e) => ({
        id: e.id,
        source: e.source,
        target: e.target,
        label: e.field,
        animated: true,
        style: {
          stroke: 'hsl(var(--brand) / 0.7)',
          strokeWidth: 1.5,
        },
        labelStyle: {
          fill: 'hsl(var(--muted-foreground))',
          fontSize: 10,
          fontFamily: 'JetBrains Mono, monospace',
        },
        labelBgStyle: {
          fill: 'hsl(var(--card))',
        },
        labelBgPadding: [4, 2] as [number, number],
        labelBgBorderRadius: 4,
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: 'hsl(var(--brand))',
          width: 14,
          height: 14,
        },
      })),
    [edges],
  );

  return (
    <div className="h-full w-full">
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        fitView
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        proOptions={{ hideAttribution: true }}
        minZoom={0.25}
        maxZoom={2}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={16}
          size={1}
          color="hsl(var(--border))"
        />
        <Controls
          className="!rounded-md !border !bg-card !shadow-soft"
          showInteractive={false}
        />
      </ReactFlow>
    </div>
  );
}
