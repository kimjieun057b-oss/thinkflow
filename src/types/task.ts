export type TaskKind = "plan" | "execute" | "import_cards";
export type TaskStatus = "running" | "success" | "failed" | "cancelled";

/** 카드(또는 문서 1개)에 대해 Claude Code CLI를 한 번 호출한 기록. */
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
