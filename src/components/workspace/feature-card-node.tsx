"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";

import { CARD_STATUS_LABEL } from "@/constants/card";
import { cn } from "@/lib/utils";
import type { Card } from "@/types/project";
import "./feature-card-node.css";

export type FeatureCardNodeType = Node<{ card: Card }, "featureCard">;

export function FeatureCardNode({ data, selected }: NodeProps<FeatureCardNodeType>) {
  const { card } = data;
  const doneTodos = card.todos.filter((todo) => todo.done).length;

  return (
    <div
      className={cn(
        "tf-featureCard",
        `tf-cardStatus-${card.status}`,
        selected && "tf-featureCardSelected",
      )}
    >
      <Handle type="target" position={Position.Left} style={{ background: "#c9c3e6" }} className="size-2! border-0!" />
      <Handle type="source" position={Position.Right} style={{ background: "#c9c3e6" }} className="size-2! border-0!" />

      <div className="tf-nodeKicker">
        <span>{CARD_STATUS_LABEL[card.status]}</span>
        {card.completionCriteria.length > 0 && <span>조건 {card.completionCriteria.length}</span>}
      </div>
      <div className="tf-nodeTitle line-clamp-2">{card.title}</div>

      <div className="tf-cardMeta">
        <span>{card.todos.length > 0 ? `${doneTodos}/${card.todos.length} 완료` : "Todo 없음"}</span>
        <div className="tf-cardBar">
          <div className="tf-cardBarFill" style={{ width: `${card.progress}%` }} />
        </div>
      </div>

      <div className="tf-cardFooterRow">
        <span>문서 {card.relatedDocPaths.length}개</span>
        <span>{new Date(card.updatedAt).toLocaleDateString("ko-KR")}</span>
      </div>
    </div>
  );
}
