"use client";

import { useState } from "react";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { Task, TaskKind, TaskPhase, TaskStatus } from "@/types/task";

const KIND_LABEL: Record<TaskKind, string> = {
  plan: "계획 생성",
  execute: "실행",
  import_cards: "문서 가져오기",
};

const STATUS_LABEL: Record<TaskStatus, string> = {
  running: "실행 중",
  success: "성공",
  failed: "실패",
  cancelled: "취소됨",
};

const STATUS_BADGE_VARIANT: Record<TaskStatus, "info" | "success" | "destructive" | "secondary"> = {
  running: "info",
  success: "success",
  failed: "destructive",
  cancelled: "secondary",
};

const PHASE_LABEL: Record<Exclude<TaskPhase, null>, string> = {
  planning: "계획 생성 중",
  awaiting_plan_approval: "Gate 1: 계획 승인 대기",
  applying: "코드 적용 중",
  awaiting_test_approval: "Gate 2: 테스트 실행 대기",
  testing: "테스트 실행 중",
  awaiting_result_approval: "Gate 3: 결과 반영 대기",
  updating_card: "카드 반영 중",
  done: "파이프라인 종료",
};

const MAX_TEXT_CHARS = 4000;

function truncate(text: string): string {
  return text.length > MAX_TEXT_CHARS
    ? `${text.slice(0, MAX_TEXT_CHARS)}\n...(너무 길어 생략됨)`
    : text;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", { hour12: false });
}

async function fetchTasks(projectId: string, cardId: string): Promise<Task[]> {
  const response = await fetch(`/api/bridge/projects/${projectId}/cards/${cardId}/tasks`);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      data && typeof data.error === "string" ? data.error : "실행 기록을 불러오지 못했습니다.",
    );
  }
  return (data?.tasks ?? []) as Task[];
}

/** 이 카드에 대해 과거에 실행된 모든 Task(plan/execute)를 최신순으로 보여주는, 읽기 전용 기록 패널. */
export function CardTaskLogPanel({ projectId, cardId }: { projectId: string; cardId: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  function handleToggleOpen() {
    const next = !open;
    setOpen(next);
    if (next && tasks === null && !loading) {
      setLoading(true);
      setError(null);
      fetchTasks(projectId, cardId)
        .then((loaded) => setTasks(loaded))
        .catch((err) => setError(err instanceof Error ? err.message : "실행 기록을 불러오지 못했습니다."))
        .finally(() => setLoading(false));
    }
  }

  const sorted = tasks ? [...tasks].reverse() : [];

  return (
    <div className="tf-cdField">
      <button
        type="button"
        className="tf-cdAccordionHead"
        onClick={handleToggleOpen}
        aria-expanded={open}
      >
        {open ? <ChevronDownIcon className="size-3.5" /> : <ChevronRightIcon className="size-3.5" />}
        <span className="tf-cdLabel">실행 기록{tasks ? ` (${tasks.length})` : ""}</span>
      </button>

      {open && (
        <div className="tf-cdLogList">
          {loading && <p className="tf-cdAiNote">불러오는 중...</p>}
          {!loading && error && <p className="tf-cdAiError">{error}</p>}
          {!loading && !error && sorted.length === 0 && (
            <p className="tf-cdAiNote">아직 이 카드에서 실행한 작업이 없습니다.</p>
          )}
          {!loading &&
            !error &&
            sorted.map((task) => {
              const isExpanded = expandedId === task.id;
              return (
                <div key={task.id} className="tf-cdLogRow">
                  <button
                    type="button"
                    className="tf-cdLogRowHead"
                    onClick={() => setExpandedId(isExpanded ? null : task.id)}
                    aria-expanded={isExpanded}
                  >
                    {isExpanded ? (
                      <ChevronDownIcon className="size-3" />
                    ) : (
                      <ChevronRightIcon className="size-3" />
                    )}
                    <span className="tf-cdLogKind">{KIND_LABEL[task.kind]}</span>
                    <Badge variant={STATUS_BADGE_VARIANT[task.status]}>
                      {STATUS_LABEL[task.status]}
                    </Badge>
                    {task.phase && (
                      <span className="tf-cdLogPhase">{PHASE_LABEL[task.phase]}</span>
                    )}
                    <span className="tf-cdLogTime">{formatDateTime(task.createdAt)}</span>
                  </button>

                  {isExpanded && (
                    <div className="tf-cdLogDetail">
                      {task.error && <p className="tf-cdAiError">{task.error}</p>}
                      {task.resultText && (
                        <div>
                          <span className="tf-cdLabel">응답</span>
                          <p className="tf-cdAiResult">{truncate(task.resultText)}</p>
                        </div>
                      )}
                      {task.allowedPaths && task.allowedPaths.length > 0 && (
                        <div>
                          <span className="tf-cdLabel">수정 범위</span>
                          <p className="tf-cdAiResult">{task.allowedPaths.join("\n")}</p>
                        </div>
                      )}
                      {task.diffSummary && (
                        <div>
                          <span className="tf-cdLabel">변경 diff</span>
                          <pre className="tf-cdAiDiff">{truncate(task.diffSummary)}</pre>
                        </div>
                      )}
                      {task.testCommand && (
                        <div>
                          <span className="tf-cdLabel">테스트 명령</span>
                          <p className="tf-cdAiResult">{task.testCommand}</p>
                        </div>
                      )}
                      {task.testResult && (
                        <div>
                          <span className="tf-cdLabel">
                            테스트 결과 (exit {task.testResult.exitCode})
                          </span>
                          <pre
                            className={
                              task.testResult.exitCode === 0
                                ? "tf-cdAiDiff"
                                : "tf-cdAiDiff tf-cdAiDiffError"
                            }
                          >
                            {truncate(task.testResult.stdout + (task.testResult.stderr ? `\n${task.testResult.stderr}` : ""))}
                          </pre>
                        </div>
                      )}
                      {task.costUsd !== null && (
                        <p className="tf-cdAiNote">비용: ${task.costUsd.toFixed(4)}</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
