"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";

import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { CARD_STATUS_BADGE_VARIANT, CARD_STATUS_LABEL } from "@/constants/card";
import { cn } from "@/lib/utils";
import type { Card } from "@/types/project";

export type FeatureCardNodeType = Node<{ card: Card }, "featureCard">;

export function FeatureCardNode({ data, selected }: NodeProps<FeatureCardNodeType>) {
  const { card } = data;
  const doneTodos = card.todos.filter((todo) => todo.done).length;

  return (
    <div
      className={cn(
        "w-[280px] rounded-xl bg-card p-3 text-sm ring-1 ring-foreground/10 transition-shadow",
        selected && "shadow-md ring-[3px] ring-ring/50",
        card.status === "in_progress" && "border-l-2 border-l-info",
        card.status === "blocked" && "ring-warning/40",
      )}
    >
      <Handle type="target" position={Position.Left} className="!size-2 !bg-muted-foreground" />
      <Handle type="source" position={Position.Right} className="!size-2 !bg-muted-foreground" />

      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 font-heading text-base font-medium">{card.title}</span>
        <Badge variant={CARD_STATUS_BADGE_VARIANT[card.status]} className="shrink-0">
          {CARD_STATUS_LABEL[card.status]}
        </Badge>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <span className="shrink-0 text-xs text-muted-foreground">
          {card.todos.length > 0 ? `${doneTodos}/${card.todos.length} 완료` : "Todo 없음"}
        </span>
        <Progress value={card.progress} className="flex-1" />
      </div>

      {card.completionCriteria.length > 0 && (
        <Badge variant="outline" className="mt-2">
          완료 조건 {card.completionCriteria.length}
        </Badge>
      )}

      <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>문서 {card.relatedDocPaths.length}개</span>
        <span>{new Date(card.updatedAt).toLocaleDateString("ko-KR")}</span>
      </div>
    </div>
  );
}
