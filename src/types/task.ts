export type TaskKind = "plan" | "execute" | "import_cards";
export type TaskStatus = "running" | "success" | "failed";

/**
 * 카드 하나(또는 "import_cards"의 경우 문서 1개)에 대해 Claude Code CLI를 한 번
 * 호출한 기록. "완료"는 AI 응답이 아니라 이 레코드의 status(success/failed)로
 * 판정한다 (검증 우선 원칙, must-follow-checklist.md 항목 6).
 */
export interface Task {
  id: string;
  /** "import_cards"는 특정 카드에 속하지 않는 프로젝트 단위 작업이라 null. */
  cardId: string | null;
  kind: TaskKind;
  status: TaskStatus;
  prompt: string;
  resultText: string | null;
  costUsd: number | null;
  error: string | null;
  createdAt: string;
  updatedAt: string;
}
