"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useReactFlow,
  type Connection,
  type Node,
  type NodeMouseHandler,
  type OnConnect,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { computeSwimlaneLayout } from "@/lib/layout/swimlane-layout";
import { CardAccordionNode, type CardAccordionNodeType } from "./card-accordion-node";
import { CardConnectionEdge, type CardConnectionEdgeType } from "./card-connection-edge";
import type { CardPatch } from "./card-detail-panel";
import { FeatureCardNode, type FeatureCardNodeType } from "./feature-card-node";
import { LaneLabelNode, type LaneLabelNodeType } from "./lane-label-node";
import type { Card, CardConnection } from "@/types/project";

/** 사이드바(PAGE STRUCTURE)에서 항목을 클릭했을 때만 캔버스가 그 카드로 날아가게
 * 만드는 신호. 캔버스에서 직접 카드를 클릭한 selection과는 구분한다 — 캔버스 안에서
 * 클릭할 땐 이미 보이는 카드라 강제로 확대/이동하면 오히려 방해가 된다. nonce는
 * 같은 카드를 다시 클릭해도 effect가 다시 실행되게 하기 위한 값이다. */
export type FocusRequest = { cardId: string; nonce: number };

/** 선택된 카드 아래 펼쳐지는 아코디언의 고정 높이 — CardDetailPanel이 내부 스크롤을
 * 갖고 있어(tf-cd: overflow-y:auto), 내용이 더 길어도 이 높이 안에서 스크롤된다. */
const ACCORDION_HEIGHT = 640;

const nodeTypes = { featureCard: FeatureCardNode, laneLabel: LaneLabelNode, cardAccordion: CardAccordionNode };
const edgeTypes = { cardConnection: CardConnectionEdge };

type AnyWorkspaceNode = FeatureCardNodeType | LaneLabelNodeType | CardAccordionNodeType;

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
  projectId,
  cards,
  connections,
  selectedCardId,
  onSelectCard,
  onConnectCards,
  onDeleteConnection,
  focusRequest,
  projectDoneCount,
  projectCardCount,
  onUpdateCard,
  onDeleteCard,
  onAddTodo,
  onToggleTodo,
  onDeleteTodo,
}: {
  projectId: string;
  cards: Card[];
  connections: CardConnection[];
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onConnectCards: (sourceCardId: string, targetCardId: string) => void;
  onDeleteConnection: (connectionId: string) => void;
  focusRequest: FocusRequest | null;
  projectDoneCount: number;
  projectCardCount: number;
  onUpdateCard: (cardId: string, patch: CardPatch) => void;
  onDeleteCard: (cardId: string) => void;
  onAddTodo: (cardId: string, title: string) => void;
  onToggleTodo: (cardId: string, todoId: string, done: boolean) => void;
  onDeleteTodo: (cardId: string, todoId: string) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(800);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) setContainerWidth(width);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const [edges, setEdges, onEdgesChange] = useEdgesState<CardConnectionEdgeType>(
    connections.map((connection) => toEdge(connection, onDeleteConnection)),
  );
  const { fitView } = useReactFlow();

  useEffect(() => {
    setEdges(connections.map((connection) => toEdge(connection, onDeleteConnection)));
  }, [connections, onDeleteConnection, setEdges]);

  useEffect(() => {
    if (!focusRequest) return;
    void fitView({ nodes: [{ id: focusRequest.cardId }], duration: 450, maxZoom: 1.2, padding: 0.4 });
  }, [focusRequest, fitView]);

  const selectedCard = useMemo(
    () => (selectedCardId ? (cards.find((card) => card.id === selectedCardId) ?? null) : null),
    [cards, selectedCardId],
  );

  const layout = useMemo(
    () =>
      computeSwimlaneLayout({
        cards,
        containerWidth,
        selectedCardId: selectedCard ? selectedCardId : null,
        accordionHeight: ACCORDION_HEIGHT,
      }),
    [cards, containerWidth, selectedCard, selectedCardId],
  );

  const handleNodeClick = useCallback<NodeMouseHandler>(
    (_event, node) => {
      if (node.type !== "featureCard") return;
      onSelectCard(node.id === selectedCardId ? null : node.id);
    },
    [onSelectCard, selectedCardId],
  );

  const handlePaneClick = useCallback(() => onSelectCard(null), [onSelectCard]);

  const handleConnect = useCallback<OnConnect>(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      onConnectCards(connection.source, connection.target);
    },
    [onConnectCards],
  );

  const nodes = useMemo<AnyWorkspaceNode[]>(() => {
    const laneNodes: LaneLabelNodeType[] = layout.lanes.map((lane) => ({
      id: `lane-${lane.status}`,
      type: "laneLabel",
      position: { x: 0, y: lane.y },
      draggable: false,
      selectable: false,
      data: { status: lane.status, height: lane.height },
    }));

    const featureNodes: FeatureCardNodeType[] = cards.map((card) => ({
      id: card.id,
      type: "featureCard",
      position: layout.nodePositions[card.id] ?? { x: 0, y: 0 },
      draggable: false,
      selected: card.id === selectedCardId,
      data: { card },
    }));

    const accordionNodes: CardAccordionNodeType[] =
      selectedCard && layout.accordion
        ? [
            {
              id: `${selectedCard.id}-accordion`,
              type: "cardAccordion",
              position: { x: layout.accordion.x, y: layout.accordion.y },
              draggable: false,
              selectable: false,
              data: {
                projectId,
                card: selectedCard,
                projectDoneCount,
                projectCardCount,
                width: layout.accordion.width,
                height: ACCORDION_HEIGHT,
                onUpdateCard: (patch: CardPatch) => onUpdateCard(selectedCard.id, patch),
                onDeleteCard: () => onDeleteCard(selectedCard.id),
                onAddTodo: (title: string) => onAddTodo(selectedCard.id, title),
                onToggleTodo: (todoId: string, done: boolean) =>
                  onToggleTodo(selectedCard.id, todoId, done),
                onDeleteTodo: (todoId: string) => onDeleteTodo(selectedCard.id, todoId),
              },
            },
          ]
        : [];

    return [...laneNodes, ...featureNodes, ...accordionNodes];
  }, [
    cards,
    layout,
    selectedCard,
    selectedCardId,
    projectId,
    projectDoneCount,
    projectCardCount,
    onUpdateCard,
    onDeleteCard,
    onAddTodo,
    onToggleTodo,
    onDeleteTodo,
  ]);

  return (
    <div ref={wrapperRef} className="h-full w-full">
      <ReactFlow
        nodes={nodes as Node[]}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onEdgesChange={onEdgesChange}
        onNodeClick={handleNodeClick}
        onPaneClick={handlePaneClick}
        onConnect={handleConnect}
        nodesDraggable={false}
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
    </div>
  );
}

export function ProjectCanvas(props: {
  projectId: string;
  cards: Card[];
  connections: CardConnection[];
  selectedCardId: string | null;
  onSelectCard: (cardId: string | null) => void;
  onConnectCards: (sourceCardId: string, targetCardId: string) => void;
  onDeleteConnection: (connectionId: string) => void;
  focusRequest: FocusRequest | null;
  projectDoneCount: number;
  projectCardCount: number;
  onUpdateCard: (cardId: string, patch: CardPatch) => void;
  onDeleteCard: (cardId: string) => void;
  onAddTodo: (cardId: string, title: string) => void;
  onToggleTodo: (cardId: string, todoId: string, done: boolean) => void;
  onDeleteTodo: (cardId: string, todoId: string) => void;
}) {
  return (
    <div className="h-full min-h-0 w-full">
      <ReactFlowProvider>
        <CanvasInner {...props} />
      </ReactFlowProvider>
    </div>
  );
}
