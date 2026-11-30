"use client";

import { BaseEdge, EdgeLabelRenderer, getSmoothStepPath, type Edge, type EdgeProps } from "@xyflow/react";
import { XIcon } from "lucide-react";

import type { ConnectionEdgeType } from "@/types/project";
import "./card-connection-edge.css";

export type CardConnectionEdgeType = Edge<
  { edgeType: ConnectionEdgeType; onDelete?: (connectionId: string) => void },
  "cardConnection"
>;

const EDGE_STYLE: Record<ConnectionEdgeType, { stroke: string; dash?: string }> = {
  data: { stroke: "var(--color-border)" },
  control: { stroke: "var(--color-muted-foreground)", dash: "4 4" },
  dependency: { stroke: "var(--color-foreground)" },
};

export function CardConnectionEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  markerEnd,
  selected,
}: EdgeProps<CardConnectionEdgeType>) {
  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });
  const style = EDGE_STYLE[data?.edgeType ?? "data"];

  return (
    <>
      <BaseEdge
        path={edgePath}
        markerEnd={markerEnd}
        style={{ stroke: style.stroke, strokeWidth: 1.5, strokeDasharray: style.dash }}
      />
      {selected && data?.onDelete && (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="tf-edgeDeleteBtn"
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
            onClick={(event) => {
              event.stopPropagation();
              data.onDelete?.(id);
            }}
            title="연결 삭제"
          >
            <XIcon className="size-3" />
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
