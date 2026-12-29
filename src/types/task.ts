export type TaskKind = "plan" | "execute" | "import_cards" | "retrospect";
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
  | "awaiting_commit_approval"
  | "awaiting_push_approval"
  | "done";

export interface TaskTestResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

/** Gate 2에서 실행된 검증 계층 하나(예: 린트, 타입체크, 단위 테스트)의 기록. */
export interface TaskTestRun {
  label: string;
  command: string;
  result: TaskTestResult;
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
  /** Gate 2에서 선택된 테스트 명령(여러 계층을 돌렸으면 마지막 — 실패했으면 그 실패한 계층). */
  testCommand: string | null;
  /** testing 단계 실행 결과(여러 계층을 돌렸으면 마지막 — 실패했으면 그 실패한 계층 결과). */
  testResult: TaskTestResult | null;
  /**
   * 이번 testing 단계에서 실제로 돌린 검증 계층들의 누적 기록(순서대로). 등록된 테스트
   * 명령이 여러 개면(린트/타입체크/단위 테스트 등) 전부 순서대로 여기 쌓인다 — 하나라도
   * 실패하면 그 자리에서 멈추고 뒤 계층은 기록되지 않는다. 명령을 1개만 골라 돌렸거나
   * (수동 Gate 2) 직접 실행 결과만 기록한 경우(수동 확인)는 비어 있을 수 있다 — 그때는
   * testCommand/testResult 단일 값으로 화면에 표시한다.
   */
  testRuns: TaskTestRun[];
  /** Gate 4(커밋 승인)에서 승인되어 실제로 커밋에 쓰인 메시지. 건너뛰었거나 아직 미도달이면 null. */
  commitMessage: string | null;
  /** Gate 5(push 승인)에서 실제로 push했는지. 건너뛰었거나 아직 미도달이면 false. */
  pushed: boolean;
  /**
   * Gate 1 승인 시 "완전 자동 진행"을 선택했는지. true면 서버가 각 Gate 전환 직후 사람의
   * 버튼 클릭 없이 다음 단계로 스스로 체이닝한다(auto-pipeline.ts). 테스트 실패 시에만
   * awaiting_result_approval에서 멈추고 기존 재시도/중단/수동반영 UI로 넘어간다.
   * 재시도로 새로 생기는 execute Task에도 그대로 전파된다.
   */
  autoRun: boolean;
}

/**
 * 이 Task가 아직 "끝나지 않았는지" 판단한다 — status가 running이면 CLI 호출이 도는 중이고,
 * success인데 phase가 아직 null(파이프라인 미도달)도 "done"도 아니면 사용자의 다음 Gate 승인을
 * 기다리는 중이다. failed/cancelled, 또는 phase가 null/"done"인 success는 더 진행되지 않는
 * 종료 상태로 본다. 카드 패널의 복원(mount 시 재조회)과 중복 실행 방지 가드가 함께 쓴다.
 */
export function isTaskActive(task: Pick<Task, "status" | "phase">): boolean {
  if (task.status === "running") return true;
  if (task.status !== "success") return false;
  return task.phase !== null && task.phase !== "done";
}
