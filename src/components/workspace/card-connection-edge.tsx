"use client";

import { BaseEdge, getSmoothStepPath, type Edge, type EdgeProps } from "@xyflow/react";

import type { ConnectionEdgeType } from "@/types/project";

export type CardConnectionEdgeType = Edge<{ edgeType: ConnectionEdgeType }, "cardConnection">;

// design_system.md §6.6 — edgeType별 스타일
const EDGE_STYLE: Record<ConnectionEdgeType, { stroke: string; dash?: string }> = {
  data: { stroke: "var(--color-border)" },
  control: { stroke: "var(--color-muted-foreground)", dash: "4 4" },
  dependency: { stroke: "var(--color-foreground)" },
};

export function CardConnectionEdge({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
}: EdgeProps<CardConnectionEdgeType>) {
  const [edgePath] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });
  const style = EDGE_STYLE[data?.edgeType ?? "data"];

  return (
    <BaseEdge
      path={edgePath}
      markerEnd={markerEnd}
      style={{ stroke: style.stroke, strokeWidth: 1.5, strokeDasharray: style.dash }}
    />
  );
}
