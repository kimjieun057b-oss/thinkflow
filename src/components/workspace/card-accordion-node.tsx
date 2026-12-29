"use client";

import type { Node, NodeProps } from "@xyflow/react";

import { CardDetailPanel, type CardPatch } from "./card-detail-panel";
import type { Card } from "@/types/project";
import "./card-accordion-node.css";

export type CardAccordionNodeType = Node<
  {
    projectId: string;
    card: Card;
    projectDoneCount: number;
    projectCardCount: number;
    width: number;
    height: number;
    onUpdateCard: (patch: CardPatch) => void;
    onDeleteCard: () => void;
    onAddTodo: (title: string) => void;
    onToggleTodo: (todoId: string, done: boolean) => void;
    onDeleteTodo: (todoId: string) => void;
  },
  "cardAccordion"
>;

/** 선택된 카드 바로 아래 캔버스 위에 펼쳐지는 상세 패널 — 기존 우측 사이드바에 있던
 * CardDetailPanel(제목/상태/설명/완료조건/Todo/관련문서/회고/AI 작업)을 그대로 담는다.
 * 드래그/패닝/휠 줌이 내부 폼 조작을 가로채지 않도록 nodrag/nowheel 클래스를 둔다. */
export function CardAccordionNode({ data }: NodeProps<CardAccordionNodeType>) {
  return (
    <div
      className="tf-cardAccordionWrap nodrag nowheel nopan"
      style={{ width: data.width, height: data.height }}
    >
      <CardDetailPanel
        projectId={data.projectId}
        card={data.card}
        projectDoneCount={data.projectDoneCount}
        projectCardCount={data.projectCardCount}
        onUpdateCard={data.onUpdateCard}
        onDeleteCard={data.onDeleteCard}
        onAddTodo={data.onAddTodo}
        onToggleTodo={data.onToggleTodo}
        onDeleteTodo={data.onDeleteTodo}
      />
    </div>
  );
}
