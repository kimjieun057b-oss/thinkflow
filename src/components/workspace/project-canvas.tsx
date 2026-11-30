"use client";

import { useCallback, useEffect, useMemo } from "react";
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type NodeMouseHandler,
  type OnConnect,
  type OnNodeDrag,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { CardConnectionEdge, type CardConnectionEdgeType } from "./card-connection-edge";
import { FeatureCardNode, type FeatureCardNodeType } from "./feature-card-node";
import type { Card, CardConnection } from "@/types/project";

/** 사이드바(PAGE STRUCTURE)에서 항목을 클릭했을 때만 캔버스가 그 카드로 날아가게
 * 만드는 신호. 캔버스에서 직접 카드를 클릭한 selection과는 구분한다 — 캔버스 안에서
 * 클릭할 땐 이미 보이는 카드라 강제로 확대/이동하면 오히려 방해가 된다. nonce는
 * 같은 카드를 다시 클릭해도 effect가 다시 실행되게 하기 위한 값이다. */
export type FocusRequest = { cardId: string; nonce: number };

const nodeTypes = { featureCard: FeatureCardNode };
const edgeTypes = { cardConnection: CardConnectionEdge };

function toNode(card: Card): FeatureCardNodeType {
  return { id: card.id, type: "featureCard", position: card.position, data: { card } };
}

function toEdge(
  connection: CardConnection,
  onDelete: (connectionId: string) => void,
): CardConnectionEdgeType {
  return {
    id: connection.id,
    source: connection.sourceCardId,
    target: connection.targetCardId,
    type: "cardConnection",
    data: { edgeType: connection.edgeType, onDelete },
  };
}

function CanvasInner({
  cards,
  connections,
  selectedCardId,
  onSelectCard,
  onMoveCard,
  onConnectCards,
  onDeleteConnection,
  focusRequest,
}: {
  cards: Card[];
  connections: CardConnection[];
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onMoveCard: (cardId: string, position: { x: number; y: number }) => void;
  onConnectCards: (sourceCardId: string, targetCardId: string) => void;
  onDeleteConnection: (connectionId: string) => void;
  focusRequest: FocusRequest | null;
}) {
  const [nodes, setNodes, onNodesChange] = useNodesState<FeatureCardNodeType>(cards.map(toNode));
  const [edges, setEdges, onEdgesChange] = useEdgesState<CardConnectionEdgeType>(
    connections.map((connection) => toEdge(connection, onDeleteConnection)),
  );
  const { fitView } = useReactFlow();

  // cards/connections are the source of truth (server-confirmed state);
  // re-sync the canvas whenever the parent's data changes.
  useEffect(() => {
    setNodes(cards.map(toNode));
  }, [cards, setNodes]);
  useEffect(() => {
    setEdges(connections.map((connection) => toEdge(connection, onDeleteConnection)));
  }, [connections, onDeleteConnection, setEdges]);

  useEffect(() => {
    if (!focusRequest) return;
    void fitView({ nodes: [{ id: focusRequest.cardId }], duration: 450, maxZoom: 1.2, padding: 0.4 });
  }, [focusRequest, fitView]);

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
  onDeleteConnection: (connectionId: string) => void;
  focusRequest: FocusRequest | null;
}) {
  return (
    <div className="h-full min-h-0 w-full">
      <ReactFlowProvider>
        <CanvasInner {...props} />
      </ReactFlowProvider>
    </div>
  );
}
