"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import type { GitStatusResult } from "@/lib/local-store/git-status";
import { CARD_STATUSES, CARD_STATUS_LABEL } from "@/constants/card";
import type { CardStatus, ProjectMeta, TestCommand } from "@/types/project";
import { isTaskActive } from "@/types/task";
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
export function AiTaskPanel({
  projectId,
  cardId,
  cardTitle,
  cardStatus,
  projectDoneCount,
  projectCardCount,
  onUpdateCard,
}: {
  projectId: string;
  cardId: string;
  cardTitle: string;
  cardStatus: CardStatus;
  /** Gate 3 반영 시 "N/M카드 완료" 토스트에 쓸, 반영 전 기준 프로젝트 전체 진행도. */
  projectDoneCount: number;
  projectCardCount: number;
  /** Gate 3 반영 — 기존 카드 상태 수정 경로(card-detail-panel의 상태 선택)를 그대로 재사용한다. */
  onUpdateCard: (patch: { status: CardStatus }) => void;
}) {
  const [planTask, setPlanTask] = useState<Task | null>(null);
  const [executeTask, setExecuteTask] = useState<Task | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Gate 1(계획 승인) 편집용 임시 입력값. 승인 대기 상태로 처음 들어올 때 한 번만 채운다.
  const [filesDraft, setFilesDraft] = useState<string | null>(null);
  // taskId를 같이 들고 있어서, 다른 plan Task로 넘어가면 이전 결과를 쓰지 않게 한다.
  const [gitStatus, setGitStatus] = useState<{ taskId: string; status: GitStatusResult } | null>(
    null,
  );
  // Gate 4: allowedPaths 없이(범위 제한 없이) 승인된 작업은 커밋 대상 파일을 서버가 실제
  // git 변경 목록으로 대신 정하므로, 미리보기도 같은 목록을 보여주기 위해 따로 조회한다.
  const [commitFilesFallback, setCommitFilesFallback] = useState<{
    taskId: string;
    files: string[];
  } | null>(null);
  const [gitWarningAck, setGitWarningAck] = useState(false);
  // Gate 1에서 승인/거부 대신 직접 입력해 다시 요청할 내용.
  const [feedbackText, setFeedbackText] = useState("");
  // Gate 2(테스트 실행 승인) 상태. taskId를 같이 들고 있어서 다른 execute Task로 넘어가면 버린다.
  const [testCommands, setTestCommands] = useState<{ taskId: string; commands: TestCommand[] } | null>(
    null,
  );
  const [selectedCommandId, setSelectedCommandId] = useState<string | null>(null);
  // Gate 2: 허용 목록 실행 대신 사용자가 직접 실행해본 결과를 기록할 때 쓰는 명령 입력값.
  const [manualTestCommand, setManualTestCommand] = useState("");
  // Gate 3(카드 반영) 선택값. null이면 테스트 결과 기준 기본 제안값을 보여준다.
  const [cardStatusChoice, setCardStatusChoice] = useState<CardStatus | null>(null);
  // Gate 4(커밋 승인) 편집용 임시 입력값. taskId를 같이 들고 있어서, 다른 execute Task로
  // 넘어가면(allowedPaths가 바뀌었을 수 있어) 이전에 편집한 메시지를 쓰지 않는다.
  const [commitDraft, setCommitDraft] = useState<{ taskId: string; text: string } | null>(null);
  // "완전 자동 진행" 체크박스. 등록된 테스트 명령이 하나도 없으면 "완료"를 검증할 방법이
  // 없어 비활성화한다(검증 우선 원칙) — null이면 아직 조회 전이라 임시로 꺼둔다.
  const [autoRun, setAutoRun] = useState(false);
  const [autoRunAvailable, setAutoRunAvailable] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { project } = await requestJson<{ project: ProjectMeta }>(
          `/api/bridge/projects/${projectId}`,
        );
        if (!cancelled) setAutoRunAvailable(project.testCommands.length > 0);
      } catch {
        if (!cancelled) setAutoRunAvailable(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId]);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    },
    [],
  );

  // Gate 1 승인 대기로 들어오면, 승인 전에 보여줄 git 상태(커밋 안 된 변경/저장소 여부)를 조회한다.
  useEffect(() => {
    const taskId = planTask?.id;
    const phase = planTask?.phase;
    if (!taskId || phase !== "awaiting_plan_approval") return;
    let cancelled = false;
    (async () => {
      try {
        const { status } = await requestJson<{ status: GitStatusResult }>(
          `/api/bridge/projects/${projectId}/git-status`,
        );
        if (!cancelled) setGitStatus({ taskId, status });
      } catch {
        // 조회 실패는 조용히 무시한다 — 승인 자체를 막지 않는다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [planTask?.id, planTask?.phase, projectId]);

  // Gate 4 승인 대기로 들어왔는데 allowedPaths가 비어 있으면(범위 제한 없이 실행된 작업),
  // 실제로 커밋될 파일이 무엇인지 미리 보여주기 위해 git 상태를 조회한다.
  useEffect(() => {
    const taskId = executeTask?.id;
    const phase = executeTask?.phase;
    if (!taskId || phase !== "awaiting_commit_approval") return;
    if ((executeTask?.allowedPaths?.length ?? 0) > 0) return;
    let cancelled = false;
    (async () => {
      try {
        const { status } = await requestJson<{ status: GitStatusResult }>(
          `/api/bridge/projects/${projectId}/git-status`,
        );
        if (!cancelled) setCommitFilesFallback({ taskId, files: status.changedFiles });
      } catch {
        // 조회 실패해도 "변경 파일 정보 없음"으로 보일 뿐, 승인 자체를 막지 않는다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [executeTask?.id, executeTask?.phase, executeTask?.allowedPaths, projectId]);

  // Gate 2 승인 대기로 들어오면, 고를 수 있는 테스트 명령 목록(프로젝트 설정)을 조회한다.
  useEffect(() => {
    const taskId = executeTask?.id;
    const phase = executeTask?.phase;
    if (!taskId || phase !== "awaiting_test_approval") return;
    let cancelled = false;
    (async () => {
      try {
        const { project } = await requestJson<{ project: ProjectMeta }>(
          `/api/bridge/projects/${projectId}`,
        );
        if (!cancelled) setTestCommands({ taskId, commands: project.testCommands });
      } catch {
        // 조회 실패해도 "등록된 테스트 명령 없음"으로 보일 뿐, 승인 자체를 막지 않는다.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [executeTask?.id, executeTask?.phase, projectId]);

  // 사용자가 아직 편집하지 않았으면(filesDraft === null) plan이 제안한 후보 목록을 보여준다.
  const filesDraftText = filesDraft ?? (planTask?.allowedPaths ?? []).join("\n");
  const currentGitStatus =
    planTask && gitStatus?.taskId === planTask.id ? gitStatus.status : null;
  const draftPaths = filesDraftText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  // 진짜 위험한 경우는 "지금 승인하려는 파일"과 "이미 커밋 안 된 파일"이 겹칠 때뿐이다 —
  // 안 겹치면 그 dirty 파일은 어차피 AI가 못 건드리므로(allowedPaths 강제) 경고가 필요 없다.
  const overlapFiles = currentGitStatus
    ? currentGitStatus.changedFiles.filter((f) => draftPaths.includes(f))
    : [];
  // git 저장소가 아닌 경우는 "겹침" 자체를 판단할 수 없어 체크박스로 계속 진행을 허용한다.
  const needsRepoAck = !!currentGitStatus && !currentGitStatus.isRepo;
  // 겹치는 파일이 있으면 체크박스로 넘어가지 못하게 하고, 먼저 커밋해야만 승인할 수 있다.
  const blockedByOverlap = overlapFiles.length > 0;
  const currentTestCommands =
    executeTask && testCommands?.taskId === executeTask.id ? testCommands.commands : [];
  // 테스트가 성공했으면 "완료"를, 실패했으면 "보류"를 기본값으로 제안한다 — 사용자가 바꿀 수 있다.
  const suggestedStatus: CardStatus =
    executeTask?.testResult?.exitCode === 0 ? "done" : "blocked";
  const cardStatusValue = cardStatusChoice ?? suggestedStatus;
  // Gate 4: 커밋 메시지 초안. 승인된 파일 범위(allowedPaths)를 그대로 본문에 나열한다 —
  // 실제 커밋도 이 범위만 대상으로 하므로, 보여주는 파일과 커밋되는 파일이 항상 일치한다.
  const commitMessageText =
    executeTask && commitDraft?.taskId === executeTask.id
      ? commitDraft.text
      : (() => {
          const files = executeTask?.allowedPaths?.length
            ? executeTask.allowedPaths
            : commitFilesFallback && commitFilesFallback.taskId === executeTask?.id
              ? commitFilesFallback.files
              : [];
          const fileList = files.length
            ? files.map((f) => `- ${f}`).join("\n")
            : "- (변경 파일 정보 없음)";
          return `feat: ${cardTitle}\n\n변경 파일:\n${fileList}`;
        })();

  const pollTask = useCallback(
    (taskId: string, onUpdate: (task: Task) => void) => {
      const tick = async () => {
        try {
          const { task } = await requestJson<{ task: Task }>(
            `/api/bridge/projects/${projectId}/tasks/${taskId}`,
          );
          onUpdate(task);
          if (task.status === "running" || task.phase === "testing") {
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

  // 카드 패널이 (다른 카드를 봤다가 돌아오는 등으로) 새로 mount될 때, 이 카드에 이미 기록된
  // 작업이 있으면 복원한다 — 그래야 백그라운드에서 계속 돌고 있는 작업을 "진행 중"으로 보여줄
  // 수 있고, 끝난 작업의 마지막 결과(성공/실패)도 빈 화면이 아니라 그대로 보여줄 수 있다.
  useEffect(() => {
    // "한 번만 복원" 가드를 ref로 걸면(restoredRef.current 체크) React Strict Mode의
    // 의도된 effect 이중 실행(mount→cleanup→mount) 때문에 깨진다 — 첫 실행이 fetch를 시작하자마자
    // cleanup이 cancelled를 true로 만들어 그 결과를 버리고, 두 번째 실행은 ref가 이미 true라
    // 아예 fetch를 새로 시작하지 않아서 복원이 영영 안 된다(에러 없이 조용히 실패). ref 가드
    // 없이 cancelled 플래그만으로 막아야 두 번째 실행이 정상적으로 다시 fetch한다.
    let cancelled = false;
    (async () => {
      try {
        const { tasks } = await requestJson<{ tasks: Task[] }>(
          `/api/bridge/projects/${projectId}/cards/${cardId}/tasks`,
        );
        if (cancelled || tasks.length === 0) return;

        const lastOfKind = (kind: Task["kind"]) =>
          [...tasks].reverse().find((t) => t.kind === kind) ?? null;

        const lastPlan = lastOfKind("plan");
        const lastExecute = lastOfKind("execute");

        if (lastPlan) {
          setPlanTask(lastPlan);
          if (lastPlan.status === "running") {
            pollTask(lastPlan.id, setPlanTask);
          }
        }

        // execute는 "현재(가장 최근) plan의 결과"일 때만 함께 복원한다 — 복원된 plan보다
        // 더 오래된 execute라면 이전에 끝난 별개 파이프라인이라 같이 보여주면 혼동만 준다.
        if (lastExecute && (!lastPlan || lastExecute.createdAt > lastPlan.createdAt)) {
          setExecuteTask(lastExecute);
          if (lastExecute.status === "running" || lastExecute.phase === "testing") {
            pollTask(lastExecute.id, setExecuteTask);
          }
        }
      } catch (err) {
        // 예전엔 조용히 무시했지만, 그러면 복원이 실패해도 "아직 아무 작업도 안 한 빈 카드"와
        // 똑같아 보여 구분이 안 됐다(승인 대기 중인 작업이 분명히 있는데 버튼이 안 보이는 등) —
        // 원인을 바로 알 수 있게 에러로 보여준다.
        if (!cancelled) {
          setError(
            err instanceof Error
              ? `이전 작업 기록을 불러오지 못했습니다: ${err.message}`
              : "이전 작업 기록을 불러오지 못했습니다.",
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [projectId, cardId, pollTask]);

  // Gate 미해결 상태(복원된 것 포함)로 아직 끝나지 않은 파이프라인이 있으면, 같은 카드에
  // 새 계획 생성을 막는다(서버도 동일하게 막지만, 여기서 먼저 걸러 불필요한 요청/에러를 줄인다).
  const pipelineActive =
    (planTask != null && isTaskActive(planTask)) || (executeTask != null && isTaskActive(executeTask));

  async function handlePlan() {
    setError(null);
    setFilesDraft(null);
    setGitStatus(null);
    setGitWarningAck(false);
    setFeedbackText("");
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/cards/${cardId}/plan`,
        { method: "POST", body: JSON.stringify({ autoRun: autoRunAvailable ? autoRun : false }) },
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
      setGitStatus(null);
      setGitWarningAck(false);
      setFeedbackText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "계획 거부에 실패했습니다.");
    }
  }

  // Gate 1에서 승인/거부 대신, 사용자가 직접 입력한 요청을 반영해 계획을 다시 만든다.
  // 서버의 "같은 카드에 이미 진행 중인 plan Task가 있으면 막는" 가드에 걸리지 않도록,
  // 먼저 현재 plan Task를 reject-plan으로 정리한 뒤 새 요청을 보낸다.
  async function handleReplanWithFeedback() {
    if (!planTask || !feedbackText.trim()) return;
    setError(null);
    try {
      await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${planTask.id}/reject-plan`,
        { method: "POST" },
      );
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/cards/${cardId}/plan`,
        {
          method: "POST",
          body: JSON.stringify({ feedback: feedbackText, previousPlanText: planTask.resultText }),
        },
      );
      setPlanTask(task);
      setExecuteTask(null);
      setFilesDraft(null);
      setGitStatus(null);
      setGitWarningAck(false);
      setFeedbackText("");
      pollTask(task.id, setPlanTask);
    } catch (err) {
      setError(err instanceof Error ? err.message : "요청 반영에 실패했습니다.");
    }
  }

  async function handleGitInit() {
    setError(null);
    try {
      const { status } = await requestJson<{ status: GitStatusResult }>(
        `/api/bridge/projects/${projectId}/git-init`,
        { method: "POST" },
      );
      if (planTask) setGitStatus({ taskId: planTask.id, status });
    } catch (err) {
      setError(err instanceof Error ? err.message : "git 초기화에 실패했습니다.");
    }
  }

  async function handleCommitOverlap() {
    if (!planTask) return;
    setError(null);
    try {
      const { status } = await requestJson<{ status: GitStatusResult }>(
        `/api/bridge/projects/${projectId}/git-commit`,
        { method: "POST", body: JSON.stringify({ files: overlapFiles }) },
      );
      setGitStatus({ taskId: planTask.id, status });
    } catch (err) {
      setError(err instanceof Error ? err.message : "커밋에 실패했습니다.");
    }
  }

  async function handleExecute(
    previousFailure?: { command: string; exitCode: number; stdout: string; stderr: string },
    autoRun?: boolean,
  ) {
    setError(null);
    setTestCommands(null);
    setSelectedCommandId(null);
    setCardStatusChoice(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/cards/${cardId}/execute`,
        {
          method: "POST",
          body: JSON.stringify({
            allowedPaths: planTask?.allowedPaths ?? [],
            previousFailure,
            autoRun: autoRun ?? false,
          }),
        },
      );
      setExecuteTask(task);
      pollTask(task.id, setExecuteTask);
    } catch (err) {
      setError(err instanceof Error ? err.message : "실행에 실패했습니다.");
    }
  }

  // Gate 3 "재시도": 직전 테스트 실패 로그를 그대로 넘겨 같은 파일 범위에서 다시 시도한다.
  // autoRun이었던 작업이면 재시도 Task도 autoRun을 물려받아, 이번엔 성공 시 다시 자동으로 이어진다.
  function handleRetryExecute() {
    if (!executeTask?.testResult || !executeTask.testCommand) return;
    void handleExecute(
      {
        command: executeTask.testCommand,
        exitCode: executeTask.testResult.exitCode,
        stdout: executeTask.testResult.stdout,
        stderr: executeTask.testResult.stderr,
      },
      executeTask.autoRun,
    );
  }

  async function handleRunTest() {
    if (!executeTask || !selectedCommandId) return;
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${executeTask.id}/run-test`,
        { method: "POST", body: JSON.stringify({ commandId: selectedCommandId }) },
      );
      setExecuteTask(task);
      pollTask(task.id, setExecuteTask);
    } catch (err) {
      setError(err instanceof Error ? err.message : "테스트 실행에 실패했습니다.");
    }
  }

  /**
   * Gate 2: ThinkFlow가 대신 돌리는 대신, 사용자가 자기 터미널에서 직접 실행해본 결과를
   * 그대로 기록한다(명령 자체는 실행하지 않음 — 그래서 허용 목록 밖의 명령도 쓸 수 있다).
   */
  async function handleRecordManualTestResult(passed: boolean) {
    if (!executeTask || !manualTestCommand.trim()) return;
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${executeTask.id}/manual-test-result`,
        { method: "POST", body: JSON.stringify({ command: manualTestCommand.trim(), passed }) },
      );
      setExecuteTask(task);
      setManualTestCommand("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "결과 기록에 실패했습니다.");
    }
  }

  /** Gate 3 마감: status를 주면 카드에 반영(onUpdateCard)한 뒤, Task를 "done"으로 닫는다. */
  async function handleFinalize(status: CardStatus | null) {
    if (!executeTask) return;
    setError(null);
    try {
      if (status) {
        onUpdateCard({ status });
        // 개발 진행도 토스트 — "건너뛰기"(status===null)는 반영한 게 없어 띄우지 않는다.
        const wasDone = cardStatus === "done";
        const isDone = status === "done";
        const adjustedDoneCount = projectDoneCount + (isDone === wasDone ? 0 : isDone ? 1 : -1);
        toast.success(
          `"${cardTitle}" 처리 완료 — 프로젝트 진행 ${adjustedDoneCount}/${projectCardCount}카드`,
        );
      }
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${executeTask.id}/finalize`,
        { method: "POST" },
      );
      setExecuteTask(task);
    } catch (err) {
      setError(err instanceof Error ? err.message : "반영에 실패했습니다.");
    }
  }

  /** Gate 4 승인: 보여준(또는 직접 고친) 메시지로 승인된 파일 범위만 커밋한다. push는 하지 않는다. */
  async function handleApproveCommit() {
    if (!executeTask) return;
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${executeTask.id}/commit`,
        { method: "POST", body: JSON.stringify({ message: commitMessageText }) },
      );
      setExecuteTask(task);
    } catch (err) {
      setError(err instanceof Error ? err.message : "커밋에 실패했습니다.");
    }
  }

  async function handleSkipCommit() {
    if (!executeTask) return;
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${executeTask.id}/skip-commit`,
        { method: "POST" },
      );
      setExecuteTask(task);
    } catch (err) {
      setError(err instanceof Error ? err.message : "건너뛰기에 실패했습니다.");
    }
  }

  /** Gate 5 승인: 커밋한 내용을 origin으로 push한다. 명시적으로 승인하기 전까지는 호출되지 않는다. */
  async function handleApprovePush() {
    if (!executeTask) return;
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${executeTask.id}/push`,
        { method: "POST" },
      );
      setExecuteTask(task);
    } catch (err) {
      setError(err instanceof Error ? err.message : "push에 실패했습니다.");
    }
  }

  async function handleSkipPush() {
    if (!executeTask) return;
    setError(null);
    try {
      const { task } = await requestJson<{ task: Task }>(
        `/api/bridge/projects/${projectId}/tasks/${executeTask.id}/skip-push`,
        { method: "POST" },
      );
      setExecuteTask(task);
    } catch (err) {
      setError(err instanceof Error ? err.message : "건너뛰기에 실패했습니다.");
    }
  }

  return (
    <div className="tf-cdAi">
      <div className="tf-cdAiHead">
        <span>AI 작업 (Claude Code)</span>
        <button type="button" className="tf-btn" onClick={handlePlan} disabled={pipelineActive}>
          {planTask?.status === "running" ? "계획 생성 중..." : "작업 계획 만들기"}
        </button>
      </div>

      <label
        className="tf-cdAiNote"
        style={{ display: "flex", alignItems: "center", gap: "4px", cursor: "pointer" }}
        title={
          autoRunAvailable === false
            ? "등록된 테스트 명령이 없어 자동 진행을 켤 수 없습니다. 프로젝트 설정에서 테스트 명령을 먼저 등록하세요."
            : "계획 승인부터 테스트·카드 반영·회고 작성·커밋·push까지 승인 없이 진행합니다. 테스트가 실패했을 때만 멈춥니다."
        }
      >
        <input
          type="checkbox"
          checked={autoRun}
          disabled={pipelineActive || !autoRunAvailable}
          onChange={(e) => setAutoRun(e.target.checked)}
        />
        완전 자동 진행 (승인 없이 끝까지, 실패 시에만 멈춤)
      </label>

      {planTask && <TaskResult task={planTask} runningLabel="계획 생성" />}

      {planTask?.autoRun && isTaskActive(planTask) && (
        <p className="tf-cdAiNote">자동 진행 중 — 현재 단계: {planTask.phase ?? planTask.status}</p>
      )}
      {executeTask?.autoRun && isTaskActive(executeTask) && executeTask.phase !== "awaiting_result_approval" && (
        <p className="tf-cdAiNote">자동 진행 중 — 현재 단계: {executeTask.phase ?? executeTask.status}</p>
      )}

      {planTask?.phase === "awaiting_plan_approval" && !planTask.autoRun && (
        <div className="tf-cdAiGate">
          <p className="tf-cdAiNote">
            계획이 제안한 수정 대상 파일 목록입니다. 필요하면 직접 고친 뒤 승인하세요(한 줄에
            경로 하나, 프로젝트 루트 기준).
          </p>
          <textarea
            className="tf-cdTextarea"
            value={filesDraftText}
            onChange={(e) => {
              setFilesDraft(e.target.value);
              setGitWarningAck(false);
            }}
            rows={4}
          />

          {currentGitStatus && !currentGitStatus.isRepo && (
            <div className="tf-cdAiGitWarn">
              <p className="tf-cdAiNote">
                이 프로젝트 폴더는 아직 git 저장소가 아닙니다 — 변경 전 상태로 되돌릴 복구
                지점이 없습니다.
              </p>
              <button type="button" className="tf-btn" onClick={handleGitInit}>
                git init 실행
              </button>
            </div>
          )}
          {currentGitStatus && currentGitStatus.isRepo && blockedByOverlap && (
            <div className="tf-cdAiGitWarn">
              <p className="tf-cdAiNote">
                지금 승인하려는 파일 중 {overlapFiles.length}개가 이미 커밋되지 않은 상태입니다:{" "}
                {overlapFiles.slice(0, 5).join(", ")}
                {overlapFiles.length > 5 ? " ..." : ""}. AI가 이 파일을 고치면 직접 고친 내용과
                섞여서, 나중에 AI가 바꾼 부분만 따로 되돌리기 어려워집니다 — 먼저 커밋해야
                승인할 수 있습니다.
              </p>
              <button type="button" className="tf-btn" onClick={handleCommitOverlap}>
                지금 커밋하기
              </button>
            </div>
          )}
          {currentGitStatus &&
            currentGitStatus.isRepo &&
            !currentGitStatus.isClean &&
            !blockedByOverlap && (
              <p className="tf-cdAiNote">
                커밋되지 않은 변경사항이 {currentGitStatus.changedFiles.length}개 있지만, 지금
                승인하려는 파일과는 겹치지 않습니다. (
                {currentGitStatus.changedFiles.slice(0, 5).join(", ")}
                {currentGitStatus.changedFiles.length > 5 ? " ..." : ""})
              </p>
            )}
          {needsRepoAck && (
            <label className="tf-cdAiGitAck">
              <input
                type="checkbox"
                checked={gitWarningAck}
                onChange={(e) => setGitWarningAck(e.target.checked)}
              />
              git 없이(복구 지점 없이) 계속 진행합니다
            </label>
          )}

          <div className="tf-cdAiGateActions">
            <button
              type="button"
              className="tf-btn tf-btnDark"
              onClick={handleApprovePlan}
              disabled={blockedByOverlap || (needsRepoAck && !gitWarningAck)}
            >
              계획 승인
            </button>
            <button type="button" className="tf-btn" onClick={handleRejectPlan}>
              거부
            </button>
          </div>

          <hr className="tf-cdDivider" />
          <p className="tf-cdAiNote">
            이 계획이 마음에 들지 않으면, 원하는 방향을 직접 적어서 다시 요청할 수 있습니다.
          </p>
          <textarea
            className="tf-cdTextarea"
            placeholder="예: 이 파일은 건드리지 말고, 다른 방식으로 구현해줘"
            value={feedbackText}
            onChange={(e) => setFeedbackText(e.target.value)}
            rows={3}
          />
          <div className="tf-cdAiGateActions">
            <button
              type="button"
              className="tf-btn"
              onClick={handleReplanWithFeedback}
              disabled={!feedbackText.trim()}
            >
              이 요청으로 계획 다시 만들기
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
            onClick={() => handleExecute()}
            disabled={executeTask?.status === "running"}
          >
            {executeTask?.status === "running" ? "실행 중..." : "이 계획대로 실행"}
          </button>
        </div>
      )}

      {executeTask && <TaskResult task={executeTask} runningLabel="실행" />}

      {executeTask?.diffSummary != null && (
        <div className="tf-cdAiGate">
          <p className="tf-cdAiNote">변경 내용(diff)입니다.</p>
          <pre className="tf-cdAiDiff">{executeTask.diffSummary || "(변경 없음)"}</pre>
        </div>
      )}

      {executeTask?.phase === "awaiting_test_approval" && !executeTask.autoRun && (
        <div className="tf-cdAiGate">
          <p className="tf-cdAiNote">확인했으면 실행할 테스트를 고르세요.</p>

          {currentTestCommands.length === 0 ? (
            <p className="tf-cdAiNote">
              등록된 테스트 명령이 없습니다. 프로젝트 설정(연필 아이콘)에서 먼저 추가하세요.
            </p>
          ) : (
            <select
              className="tf-cdSelect"
              value={selectedCommandId ?? ""}
              onChange={(e) => setSelectedCommandId(e.target.value || null)}
            >
              <option value="" disabled>
                실행할 테스트 명령 선택
              </option>
              {currentTestCommands.map((tc) => (
                <option key={tc.id} value={tc.id}>
                  {tc.label} ({tc.command})
                </option>
              ))}
            </select>
          )}

          <div className="tf-cdAiGateActions">
            <button
              type="button"
              className="tf-btn tf-btnDark"
              onClick={handleRunTest}
              disabled={!selectedCommandId}
            >
              테스트 실행
            </button>
          </div>

          <hr className="tf-cdDivider" />
          <p className="tf-cdAiNote">
            또는, 직접 터미널에서 실행해본 결과만 기록할 수 있습니다(허용 목록에 없는 명령도
            가능 — 실제로 실행하지는 않고 결과만 남깁니다).
          </p>
          <input
            className="tf-cdInput"
            placeholder="직접 실행한 명령 (예: npm run build)"
            value={manualTestCommand}
            onChange={(e) => setManualTestCommand(e.target.value)}
          />
          <div className="tf-cdAiGateActions">
            <button
              type="button"
              className="tf-btn tf-btnDark"
              onClick={() => handleRecordManualTestResult(true)}
              disabled={!manualTestCommand.trim()}
            >
              통과로 기록
            </button>
            <button
              type="button"
              className="tf-btn"
              onClick={() => handleRecordManualTestResult(false)}
              disabled={!manualTestCommand.trim()}
            >
              실패로 기록
            </button>
          </div>
        </div>
      )}

      {executeTask?.phase === "testing" && (
        <p className="tf-cdAiRunning">
          테스트 실행 중입니다... ({executeTask.testCommand})
        </p>
      )}

      {executeTask?.phase === "awaiting_result_approval" && executeTask.testResult && (
        <div className="tf-cdAiGate">
          {executeTask.testRuns.length > 1 && (
            <ul className="tf-cdAiNote">
              {executeTask.testRuns.map((run, i) => (
                <li key={`${run.command}-${i}`}>
                  {run.result.exitCode === 0 ? "✓" : "✗"} {run.label} (종료 코드 {run.result.exitCode})
                </li>
              ))}
            </ul>
          )}
          <p
            className={
              executeTask.testResult.exitCode === 0 ? "tf-cdAiNote" : "tf-cdAiError"
            }
          >
            {executeTask.testResult.exitCode === 0 ? "테스트 성공" : "테스트 실패"} (종료 코드{" "}
            {executeTask.testResult.exitCode}, 명령: {executeTask.testCommand})
          </p>
          {executeTask.testResult.stdout && (
            <pre className="tf-cdAiDiff">{executeTask.testResult.stdout}</pre>
          )}
          {executeTask.testResult.stderr && (
            <pre className="tf-cdAiDiff tf-cdAiDiffError">{executeTask.testResult.stderr}</pre>
          )}

          {executeTask.testResult.exitCode === 0 ? (
            <>
              <p className="tf-cdAiNote">
                테스트 결과가 확인됐습니다. 카드 상태를 바꿔서 반영하거나, 건너뛰고 나중에
                직접 바꿀 수 있습니다.
              </p>
              <select
                className="tf-cdSelect"
                value={cardStatusValue}
                onChange={(e) => setCardStatusChoice(e.target.value as CardStatus)}
              >
                {CARD_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {CARD_STATUS_LABEL[status]}
                  </option>
                ))}
              </select>
              <div className="tf-cdAiGateActions">
                <button
                  type="button"
                  className="tf-btn tf-btnDark"
                  onClick={() => handleFinalize(cardStatusValue)}
                >
                  카드에 반영
                </button>
                <button type="button" className="tf-btn" onClick={() => handleFinalize(null)}>
                  건너뛰기
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="tf-cdAiNote">
                테스트가 실패했습니다. 다시 시도하거나, 중단하고 보류로 남기거나, 직접 판단해서
                &ldquo;진행 중&rdquo;으로만 남길 수 있습니다(테스트가 실패했으니 자동으로 완료
                처리하지는 않습니다).
              </p>
              <div className="tf-cdAiGateActions">
                <button type="button" className="tf-btn tf-btnDark" onClick={handleRetryExecute}>
                  재시도
                </button>
                <button type="button" className="tf-btn" onClick={() => handleFinalize("blocked")}>
                  중단(보류로 반영)
                </button>
                <button
                  type="button"
                  className="tf-btn"
                  onClick={() => handleFinalize("in_progress")}
                >
                  수동 반영(진행 중으로)
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {executeTask?.phase === "awaiting_commit_approval" && !executeTask.autoRun && (
        <div className="tf-cdAiGate">
          <p className="tf-cdAiNote">
            변경 사항을 git에 커밋할까요? 아래 메시지를 확인하거나 직접 고친 뒤 승인하세요.
            승인된 파일 범위만 커밋합니다(원격이 연결된 저장소면, 커밋 후 push 여부를 다시
            물어봅니다).
          </p>
          <textarea
            className="tf-cdTextarea"
            value={commitMessageText}
            onChange={(e) =>
              executeTask && setCommitDraft({ taskId: executeTask.id, text: e.target.value })
            }
            rows={6}
          />
          <div className="tf-cdAiGateActions">
            <button type="button" className="tf-btn tf-btnDark" onClick={handleApproveCommit}>
              커밋 승인
            </button>
            <button type="button" className="tf-btn" onClick={handleSkipCommit}>
              건너뛰기
            </button>
          </div>
        </div>
      )}

      {executeTask?.phase === "awaiting_push_approval" && !executeTask.autoRun && (
        <div className="tf-cdAiGate">
          <p className="tf-cdAiNote">
            방금 커밋한 내용을 원격(origin)으로 push할까요? 승인하면 현재 브랜치를 push합니다.
          </p>
          <div className="tf-cdAiGateActions">
            <button type="button" className="tf-btn tf-btnDark" onClick={handleApprovePush}>
              push 승인
            </button>
            <button type="button" className="tf-btn" onClick={handleSkipPush}>
              건너뛰기
            </button>
          </div>
        </div>
      )}

      {executeTask?.phase === "done" && (
        <p className="tf-cdAiNote">
          이 작업이 마무리되었습니다.
          {executeTask.commitMessage && (
            <>
              {" "}
              커밋됨: <code>{executeTask.commitMessage.split("\n")[0]}</code>
            </>
          )}
          {executeTask.pushed && " · push 완료"}
        </p>
      )}

      {error && <p className="tf-cdAiError">{error}</p>}

      <p className="tf-cdAiNote">
        실행 후에는 변경된 코드를 직접 확인하고, 필요하면 위 상태·Todo를 직접 갱신하세요. AI의
        응답을 그대로 완료로 간주하지 않습니다.
      </p>
    </div>
  );
}
