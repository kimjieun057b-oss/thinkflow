"use client";

import { useEffect, useMemo, useState } from "react";
import { BellIcon, ChevronDownIcon, ChevronRightIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  TASK_KIND_LABEL,
  TASK_PHASE_LABEL,
  TASK_STATUS_BADGE_VARIANT,
  TASK_STATUS_LABEL,
} from "@/constants/task";
import type { Card } from "@/types/project";
import type { Task } from "@/types/task";
import "./project-task-log-button.css";

const MAX_TEXT_CHARS = 4000;
// 뭔가 실행 중일 때만 돌아가는 가벼운 폴링 — 끝나면 자동으로 멈춘다.
const POLL_INTERVAL_MS = 5000;

function truncate(text: string): string {
  return text.length > MAX_TEXT_CHARS
    ? `${text.slice(0, MAX_TEXT_CHARS)}\n...(너무 길어 생략됨)`
    : text;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", { hour12: false });
}

async function fetchProjectTasks(projectId: string): Promise<Task[]> {
  const response = await fetch(`/api/bridge/projects/${projectId}/tasks`);
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      data && typeof data.error === "string" ? data.error : "실행 기록을 불러오지 못했습니다.",
    );
  }
  return (data?.tasks ?? []) as Task[];
}

/**
 * 상단 헤더의 "실행 기록" 버튼 — 카드 하나가 아니라 프로젝트의 모든 카드에서 실행된
 * plan/execute/문서 가져오기 작업을 최신순으로, 알림 내역처럼 한 곳에서 볼 수 있게 한다.
 * 행을 클릭하면 펼쳐서 상세(diff/테스트 결과 등)를 보고, 카드 이름을 클릭하면 그 카드로 이동한다.
 */
export function ProjectTaskLogButton({
  projectId,
  cards,
  onSelectCard,
}: {
  projectId: string;
  cards: Card[];
  onSelectCard: (cardId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const cardTitleById = useMemo(() => new Map(cards.map((c) => [c.id, c.title])), [cards]);

  // 사용자가 직접 연 경우에는 로딩/에러를 화면에 보여준다.
  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) return;
    setLoading(true);
    setError(null);
    fetchProjectTasks(projectId)
      .then((loaded) => setTasks(loaded))
      .catch((err) =>
        setError(err instanceof Error ? err.message : "실행 기록을 불러오지 못했습니다."),
      )
      .finally(() => setLoading(false));
  }

  // 마운트 시 한 번 조용히 불러와서, 열어보기 전에도 "지금 실행 중인 작업이 있는지" 배지로 알려준다.
  useEffect(() => {
    let cancelled = false;
    fetchProjectTasks(projectId)
      .then((loaded) => {
        if (!cancelled) setTasks(loaded);
      })
      .catch(() => {
        // 조용히 무시한다 — 배지만 못 보여줄 뿐, 열면 다시 시도한다.
      });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const hasRunning = tasks?.some((t) => t.status === "running") ?? false;

  // 실행 중인 작업이 있는 동안에만 주기적으로(조용히) 갱신해, 다시 열지 않아도 배지로 알 수 있게 한다.
  useEffect(() => {
    if (!hasRunning) return;
    let cancelled = false;
    const timer = setInterval(() => {
      fetchProjectTasks(projectId)
        .then((loaded) => {
          if (!cancelled) setTasks(loaded);
        })
        .catch(() => {});
    }, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [hasRunning, projectId]);

  const sorted = tasks ? [...tasks].reverse() : [];

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger className="tf-btn tf-tlTrigger">
        <BellIcon className="size-3.5" />
        실행 기록
        {hasRunning && <span className="tf-tlDot" aria-hidden />}
      </PopoverTrigger>
      <PopoverContent className="tf-tlPopup overflow-auto max-h-[70vh]">
        <div className="tf-tlHead">실행 기록{tasks ? ` (${tasks.length})` : ""}</div>
        <div className="tf-tlList">
          {loading && <p className="tf-tlNote">불러오는 중...</p>}
          {!loading && error && <p className="tf-tlError">{error}</p>}
          {!loading && !error && sorted.length === 0 && (
            <p className="tf-tlNote">아직 실행한 작업이 없습니다.</p>
          )}
          {!loading &&
            !error &&
            sorted.map((task) => {
              const isExpanded = expandedId === task.id;
              const cardId = task.cardId;
              const cardTitle = cardId ? cardTitleById.get(cardId) : null;
              return (
                <div key={task.id} className="tf-tlRow">
                  <button
                    type="button"
                    className="tf-tlRowHead"
                    onClick={() => setExpandedId(isExpanded ? null : task.id)}
                    aria-expanded={isExpanded}
                  >
                    {isExpanded ? (
                      <ChevronDownIcon className="size-3" />
                    ) : (
                      <ChevronRightIcon className="size-3" />
                    )}
                    <Badge variant={TASK_STATUS_BADGE_VARIANT[task.status]}>
                      {TASK_STATUS_LABEL[task.status]}
                    </Badge>
                    <span className="tf-tlKind">{TASK_KIND_LABEL[task.kind]}</span>
                    <span className="tf-tlTime">{formatDateTime(task.createdAt)}</span>
                  </button>

                  <div className="tf-tlCardRow">
                    {cardId ? (
                      <button
                        type="button"
                        className="tf-tlCardLink"
                        onClick={() => {
                          onSelectCard(cardId);
                          setOpen(false);
                        }}
                      >
                        {cardTitle ?? "(삭제된 카드)"}
                      </button>
                    ) : (
                      <span className="tf-tlCardLink tf-tlCardLinkMuted">프로젝트 전체</span>
                    )}
                    {task.phase && <span className="tf-tlPhase">{TASK_PHASE_LABEL[task.phase]}</span>}
                  </div>

                  {isExpanded && (
                    <div className="tf-tlDetail">
                      {task.error && <p className="tf-tlError">{task.error}</p>}
                      {task.resultText && (
                        <div>
                          <span className="tf-tlLabel">응답</span>
                          <p className="tf-tlResult">{truncate(task.resultText)}</p>
                        </div>
                      )}
                      {task.allowedPaths && task.allowedPaths.length > 0 && (
                        <div>
                          <span className="tf-tlLabel">수정 범위</span>
                          <p className="tf-tlResult">{task.allowedPaths.join("\n")}</p>
                        </div>
                      )}
                      {task.diffSummary && (
                        <div>
                          <span className="tf-tlLabel">변경 diff</span>
                          <pre className="tf-tlDiff">{truncate(task.diffSummary)}</pre>
                        </div>
                      )}
                      {task.testCommand && (
                        <div>
                          <span className="tf-tlLabel">테스트 명령</span>
                          <p className="tf-tlResult">{task.testCommand}</p>
                        </div>
                      )}
                      {task.testResult && (
                        <div>
                          <span className="tf-tlLabel">
                            테스트 결과 (exit {task.testResult.exitCode})
                          </span>
                          <pre
                            className={
                              task.testResult.exitCode === 0 ? "tf-tlDiff" : "tf-tlDiff tf-tlDiffError"
                            }
                          >
                            {truncate(
                              task.testResult.stdout +
                                (task.testResult.stderr ? `\n${task.testResult.stderr}` : ""),
                            )}
                          </pre>
                        </div>
                      )}
                      {task.commitMessage && (
                        <div>
                          <span className="tf-tlLabel">커밋 메시지{task.pushed ? " (push됨)" : ""}</span>
                          <p className="tf-tlResult">{task.commitMessage}</p>
                        </div>
                      )}
                      {task.costUsd !== null && (
                        <p className="tf-tlNote">비용: ${task.costUsd.toFixed(4)}</p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
