export type TaskKind = "plan" | "execute" | "import_cards";
export type TaskStatus = "running" | "success" | "failed" | "cancelled";

/**
 * 4단계(개발 자동화) 파이프라인의 진행 단계 (docs/STAGE4_DEV_AUTOMATION.md 3절).
 * plan/execute를 단순 1회 호출로 쓰는 지금 단계에서는 null.
 */
export type TaskPhase =
  | "planning"
  | "awaiting_plan_approval"
  | "applying"
  | "awaiting_test_approval"
  | "testing"
  | "awaiting_result_approval"
  | "updating_card"
  | "done";

export interface TaskTestResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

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
  /** 파이프라인 진행 단계. 파이프라인을 쓰지 않는 Task는 null. */
  phase: TaskPhase | null;
  /** Gate 1 승인 후 확정된, 이 Task가 수정할 수 있는 파일 경로 목록. */
  allowedPaths: string[] | null;
  /** applying 단계 완료 후 생성된 git diff 요약. */
  diffSummary: string | null;
  /** Gate 2에서 선택된 테스트 명령. */
  testCommand: string | null;
  /** testing 단계 실행 결과. */
  testResult: TaskTestResult | null;
}
