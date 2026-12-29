import type { TaskKind, TaskPhase, TaskStatus } from "@/types/task";

export const TASK_KIND_LABEL: Record<TaskKind, string> = {
  plan: "계획 생성",
  execute: "실행",
  import_cards: "문서 가져오기",
  retrospect: "회고 생성",
};

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  running: "실행 중",
  success: "성공",
  failed: "실패",
  cancelled: "취소됨",
};

export const TASK_STATUS_BADGE_VARIANT: Record<
  TaskStatus,
  "info" | "success" | "destructive" | "secondary"
> = {
  running: "info",
  success: "success",
  failed: "destructive",
  cancelled: "secondary",
};

export const TASK_PHASE_LABEL: Record<Exclude<TaskPhase, null>, string> = {
  planning: "계획 생성 중",
  awaiting_plan_approval: "Gate 1: 계획 승인 대기",
  applying: "코드 적용 중",
  awaiting_test_approval: "Gate 2: 테스트 실행 대기",
  testing: "테스트 실행 중",
  awaiting_result_approval: "Gate 3: 결과 반영 대기",
  updating_card: "카드 반영 중",
  awaiting_commit_approval: "Gate 4: 커밋 승인 대기",
  awaiting_push_approval: "Gate 5: push 승인 대기",
  done: "파이프라인 종료",
};
