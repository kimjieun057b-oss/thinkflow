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
  if (task.status === "cancelled") {
    return <p className="tf-cdAiError">취소되었습니다.</p>;
  }
  return (
    <div className="tf-cdAiResult">
      <p>{task.resultText || "(응답 없음)"}</p>
      {task.costUsd != null && <p className="tf-cdAiNote">비용 ${task.costUsd.toFixed(4)}</p>}
    </div>
  );
}

/** 카드 상세 패널의 "AI 작업" 영역. plan/execute를 호출하고 Task 상태를 폴링한다. */
export function AiTaskPanel({ projectId, cardId }: { projectId: string; cardId: string }) {
  const [planTask, setPlanTask] = useState<Task | null>(null);
  const [executeTask, setExecuteTask] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Gate 1(계획 승인) 편집용 임시 입력값. 승인 대기 상태로 처음 들어올 때 한 번만 채운다.
  const [filesDraft, setFilesDraft] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    },
    [],
  );

  // 사용자가 아직 편집하지 않았으면(filesDraft === null) plan이 제안한 후보 목록을 보여준다.
  const filesDraftText = filesDraft ?? (planTask?.allowedPaths ?? []).join("\n");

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
    setFilesDraft(null);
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

  async function handleApprovePlan() {
    if (!planTask) return;
    setError(null);
    try {
      const allowedPaths = filesDraftText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${planTask.id}/approve-plan`,
        { method: "POST", body: JSON.stringify({ allowedPaths }) },
      );
      setPlanTask(task);
    } catch (err) {
      setError(err instanceof Error ? err.message : "계획 승인에 실패했습니다.");
    }
  }

  async function handleRejectPlan() {
    if (!planTask) return;
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${planTask.id}/reject-plan`,
        { method: "POST" },
      );
      setPlanTask(task);
      setFilesDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "계획 거부에 실패했습니다.");
    }
  }

  async function handleExecute() {
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/cards/${cardId}/execute`,
        { method: "POST", body: JSON.stringify({ allowedPaths: planTask?.allowedPaths ?? [] }) },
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

      {planTask?.phase === "awaiting_plan_approval" && (
        <div className="tf-cdAiGate">
          <p className="tf-cdAiNote">
            계획이 제안한 수정 대상 파일 목록입니다. 필요하면 직접 고친 뒤 승인하세요(한 줄에
            경로 하나, 프로젝트 루트 기준).
          </p>
          <textarea
            className="tf-cdTextarea"
            value={filesDraftText}
            onChange={(e) => setFilesDraft(e.target.value)}
            rows={4}
          />
          <div className="tf-cdAiGateActions">
            <button type="button" className="tf-btn tf-btnDark" onClick={handleApprovePlan}>
              계획 승인
            </button>
            <button type="button" className="tf-btn" onClick={handleRejectPlan}>
              거부
            </button>
          </div>
        </div>
      )}

      {planTask?.phase === "applying" && (
        <div className="tf-cdAiGate">
          <p className="tf-cdAiNote">
            승인된 파일 범위:{" "}
            {planTask.allowedPaths?.length ? planTask.allowedPaths.join(", ") : "(지정 없음)"}
          </p>
          <button
            type="button"
            className="tf-btn tf-btnDark"
            onClick={handleExecute}
            disabled={executeTask?.status === "running"}
          >
            {executeTask?.status === "running" ? "실행 중..." : "이 계획대로 실행"}
          </button>
        </div>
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
