"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Connection,
  type NodeMouseHandler,
  type OnConnect,
  type OnNodeDrag,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { CardConnectionEdge, type CardConnectionEdgeType } from "./card-connection-edge";
import { FeatureCardNode, type FeatureCardNodeType } from "./feature-card-node";
import type { Card, CardConnection } from "@/types/project";

const nodeTypes = { featureCard: FeatureCardNode };
const edgeTypes = { cardConnection: CardConnectionEdge };

function toNode(card: Card): FeatureCardNodeType {
  return { id: card.id, type: "featureCard", position: card.position, data: { card } };
}

function toEdge(connection: CardConnection): CardConnectionEdgeType {
  return {
    id: connection.id,
    source: connection.sourceCardId,
    target: connection.targetCardId,
    type: "cardConnection",
    data: { edgeType: connection.edgeType },
  };
}

function CanvasInner({
  cards,
  connections,
  selectedCardId,
  onSelectCard,
  onMoveCard,
  onConnectCards,
}: {
  cards: Card[];
  connections: CardConnection[];
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onMoveCard: (cardId: string, position: { x: number; y: number }) => void;
  onConnectCards: (sourceCardId: string, targetCardId: string) => void;
}) {
  const [nodes, setNodes, onNodesChange] = useNodesState<FeatureCardNodeType>(cards.map(toNode));
  const [edges, setEdges, onEdgesChange] = useEdgesState<CardConnectionEdgeType>(
    connections.map(toEdge),
  );

  // cards/connections are the source of truth (server-confirmed state);
  // re-sync the canvas whenever the parent's data changes.
  useEffect(() => {
    setNodes(cards.map(toNode));
  }, [cards, setNodes]);
  useEffect(() => {
    setEdges(connections.map(toEdge));
  }, [connections, setEdges]);

  const handleNodeClick = useCallback<NodeMouseHandler>(
    (_event, node) => onSelectCard(node.id),
    [onSelectCard],
  );

  const handlePaneClick = useCallback(() => onSelectCard(null), [onSelectCard]);

  const handleNodeDragStop = useCallback<OnNodeDrag<FeatureCardNodeType>>(
    (_event, node) => onMoveCard(node.id, node.position),
    [onMoveCard],
  );

  const handleConnect = useCallback<OnConnect>(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      onConnectCards(connection.source, connection.target);
    },
    [onConnectCards],
  );

  const displayNodes = useMemo(
    () => nodes.map((node) => ({ ...node, selected: node.id === selectedCardId })),
    [nodes, selectedCardId],
  );

  return (
    <ReactFlow
      nodes={displayNodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeClick={handleNodeClick}
      onNodeDragStop={handleNodeDragStop}
      onPaneClick={handlePaneClick}
      onConnect={handleConnect}
      panOnDrag
      panOnScroll={false}
      zoomOnScroll
      zoomOnPinch
      minZoom={0.25}
      maxZoom={1.5}
      fitView
      className="bg-background"
    >
      <Background gap={19} color="var(--color-border)" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

export function ProjectCanvas(props: {
  cards: Card[];
  connections: CardConnection[];
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onMoveCard: (cardId: string, position: { x: number; y: number }) => void;
  onConnectCards: (sourceCardId: string, targetCardId: string) => void;
}) {
  return (
    <div className="h-full min-h-0 w-full">
      <ReactFlowProvider>
        <CanvasInner {...props} />
      </ReactFlowProvider>
    </div>
  );
}
