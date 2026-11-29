"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { Task } from "@/types/task";

async function requestJson<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(typeof data.error === "string" ? data.error : "요청에 실패했습니다.");
  }
  return data as T;
}

function TaskResult({ task, runningLabel }: { task: Task; runningLabel: string }) {
  if (task.status === "running") {
    return <p className="tf-cdAiRunning">{runningLabel} 중입니다...</p>;
  }
  if (task.status === "failed") {
    return <p className="tf-cdAiError">실패: {task.error}</p>;
  }
  return (
    <div className="tf-cdAiResult">
      <p>{task.resultText || "(응답 없음)"}</p>
      {task.costUsd != null && <p className="tf-cdAiNote">비용 ${task.costUsd.toFixed(4)}</p>}
    </div>
  );
}

/**
 * 카드 상세 패널의 "AI 작업" 영역. Local Agent Bridge의 plan/execute 엔드포인트를
 * 호출하고 Task 상태를 폴링한다 (data-and-transactions.md "작업 실행(Task) 흐름").
 * 카드가 바뀔 때마다 부모가 `key={cardId}`로 이 컴포넌트를 새로 마운트해
 * 이전 카드의 폴링/상태가 섞이지 않게 한다.
 */
export function AiTaskPanel({ projectId, cardId }: { projectId: string; cardId: string }) {
  const [planTask, setPlanTask] = useState<Task | null>(null);
  const [executeTask, setExecuteTask] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    },
    [],
  );

  const pollTask = useCallback(
    (taskId: string, onUpdate: (task: Task) => void) => {
      const tick = async () => {
        try {
          const { task } = await requestJson<{ task: Task }>(
            `/api/bridge/projects/${projectId}/tasks/${taskId}`,
          );
          onUpdate(task);
          if (task.status === "running") {
            pollTimer.current = setTimeout(tick, 2000);
          }
        } catch {
          pollTimer.current = setTimeout(tick, 3000);
        }
      };
      void tick();
    },
    [projectId],
  );

  async function handlePlan() {
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/cards/${cardId}/plan`,
        { method: "POST" },
      );
      setPlanTask(task);
      setExecuteTask(null);
      pollTask(task.id, setPlanTask);
    } catch (err) {
      setError(err instanceof Error ? err.message : "계획 생성에 실패했습니다.");
    }
  }

  async function handleExecute() {
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/cards/${cardId}/execute`,
        { method: "POST" },
      );
      setExecuteTask(task);
      pollTask(task.id, setExecuteTask);
    } catch (err) {
      setError(err instanceof Error ? err.message : "실행에 실패했습니다.");
    }
  }

  return (
    <div className="tf-cdAi">
      <div className="tf-cdAiHead">
        <span>AI 작업 (Claude Code)</span>
        <button
          type="button"
          className="tf-btn"
          onClick={handlePlan}
          disabled={planTask?.status === "running"}
        >
          {planTask?.status === "running" ? "계획 생성 중..." : "작업 계획 만들기"}
        </button>
      </div>

      {planTask && <TaskResult task={planTask} runningLabel="계획 생성" />}

      {planTask?.status === "success" && (
        <button
          type="button"
          className="tf-btn tf-btnDark"
          onClick={handleExecute}
          disabled={executeTask?.status === "running"}
        >
          {executeTask?.status === "running" ? "실행 중..." : "이 계획대로 실행"}
        </button>
      )}

      {executeTask && <TaskResult task={executeTask} runningLabel="실행" />}

      {error && <p className="tf-cdAiError">{error}</p>}

      <p className="tf-cdAiNote">
        실행 후에는 변경된 코드를 직접 확인하고, 필요하면 위 상태·Todo를 직접 갱신하세요. AI의
        응답을 그대로 완료로 간주하지 않습니다.
      </p>
    </div>
  );
}
