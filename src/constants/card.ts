import type { CardStatus, ConnectionEdgeType } from "@/types/project";

export const CARD_STATUSES: CardStatus[] = ["not_started", "in_progress", "done", "blocked"];

export const CARD_STATUS_LABEL: Record<CardStatus, string> = {
  not_started: "대기",
  in_progress: "진행 중",
  done: "완료",
  blocked: "보류",
};

// design_system.md §6.4 — 카드 상태 배지 매핑
export const CARD_STATUS_BADGE_VARIANT: Record<
  CardStatus,
  "secondary" | "info" | "success" | "warning"
> = {
  not_started: "secondary",
  in_progress: "info",
  done: "success",
  blocked: "warning",
};

export const EDGE_TYPES: ConnectionEdgeType[] = ["data", "control", "dependency"];

export const EDGE_TYPE_LABEL: Record<ConnectionEdgeType, string> = {
  data: "데이터 흐름",
  control: "제어/순서",
  dependency: "선행 의존",
};
