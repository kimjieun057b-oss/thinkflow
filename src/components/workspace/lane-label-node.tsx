"use client";

import type { Node, NodeProps } from "@xyflow/react";

import { CARD_STATUS_LABEL } from "@/constants/card";
import { cn } from "@/lib/utils";
import type { CardStatus } from "@/types/project";
import "./lane-label-node.css";

export type LaneLabelNodeType = Node<{ status: CardStatus; height: number }, "laneLabel">;

export function LaneLabelNode({ data }: NodeProps<LaneLabelNodeType>) {
  return (
    <div
      className={cn("tf-laneLabel", `tf-laneLabel-${data.status}`)}
      style={{ height: data.height }}
    >
      <span>{CARD_STATUS_LABEL[data.status]}</span>
    </div>
  );
}
