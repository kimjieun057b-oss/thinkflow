import { buildDiffSummary } from "@/lib/local-store/git-status";
import { getCard, getProjectRootPath } from "@/lib/local-store/project-data";
import { enqueueProjectTask } from "@/lib/local-store/project-queue";
import {
  completeTask,
  createTask,
  getTasksForCard,
  markAwaitingTestApproval,
  setPlanFileCandidates,
} from "@/lib/local-store/task-store";
import type { Card } from "@/types/project";
import { isTaskActive } from "@/types/task";
import type { Task, TaskKind } from "@/types/task";

/**
 * 같은 카드에 이미 진행 중인(승인 대기 포함) 작업이 있어 새 요청을 거부할 때 던진다.
 * "프로젝트/카드 없음"(404)과 구분해 호출한 라우트가 409로 응답할 수 있게 한다.
 */
export class TaskConflictError extends Error {}

/**
 * "이 카드에 이미 진행 중인 작업이 있는지" 확인(getTasksForCard, 파일 읽기)과 그 결과로
 * 새 Task를 만드는(createTask, 파일 쓰기) 것 사이에는 await로 끊긴 간격이 있다. 그 사이에
 * 같은 카드에 대한 두 번째 요청(두 탭에서 거의 동시에 클릭하는 경우 등)이 들어오면 둘 다
 * "진행 중인 작업 없음"을 보고 통과해버려, 같은 카드에 Task가 2개 생길 수 있다. 파일 I/O는
 * 그 틈을 막기 어려우니, 같은 Node 프로세스 안에서는 이 동기 Set으로 그 확인~생성 구간 전체를
 * 잠궈 두 번째 요청이 끼어들 틈 자체를 없앤다.
 */
const pendingCardLocks = new Set<string>();

function lockKeyFor(projectId: string, cardId: string, kind: TaskKind): string {
  // plan은 카드 단위로 전체를 잠그고(같은 카드에 plan이든 execute든 진행 중이면 막음),
  // execute는 종류별로 따로 잠궈서 "plan이 applying 단계"인 정상 상태는 막지 않는다.
  return kind === "execute" ? `${projectId}:${cardId}:execute` : `${projectId}:${cardId}`;
}

import { autoApprovePlan, autoRunTest } from "./auto-pipeline";
import { MCP_SERVER_KEY, removeMcpConfig, writeMcpConfig } from "./mcp-config";
import { extractPlannedFiles, filterPathsWithinRoot } from "./plan-files";
import { removePermissionSettings, writePermissionSettings } from "./permission-settings";
import type { PermissionDenial } from "./run-claude-code";
import { runClaudeCode } from "./run-claude-code";

// docs/STAGE4_DEV_AUTOMATION.md 6절: update_card_status는 이 파이프라인(plan/execute)
// 호출에서 제외한다. 카드 상태 반영은 Gate 3 승인 후 사용자가 직접(card-detail-panel의
// 기존 상태 선택 UI를 통해) 반영하며, CLI가 작업 중간에 임의로 바꾸지 못하게 한다.
const MCP_TOOL_NAMES = [`mcp__${MCP_SERVER_KEY}__get_card_context`];

/** Gate 3 "재시도"에서 넘어오는, 직전 테스트 실패 정보. */
export interface PreviousTestFailure {
  command: string;
  exitCode: number;
  stdout: string;
  stderr: string;
}

/** Gate 1에서 "이 요청으로 계획 다시 만들기"로 넘어오는, 사용자가 직접 적은 추가 요청. */
export interface PlanFeedback {
  /** 사용자가 입력한 자유 텍스트 — 승인/거부만으로는 표현 못 하는 구체적 요청. */
  feedback: string;
  /** 이전에 제안됐던 계획 응답(resultText). AI가 뭘 바꿔야 하는지 맥락으로 참고한다. */
  previousPlanText: string | null;
}

const MAX_RETRY_LOG_CHARS = 3_000;

function truncateForPrompt(text: string): string {
  return text.length > MAX_RETRY_LOG_CHARS ? `${text.slice(0, MAX_RETRY_LOG_CHARS)}\n...(생략)` : text;
}

function buildPrompt(
  card: Card,
  kind: TaskKind,
  projectId: string,
  allowedPaths?: string[],
  previousFailure?: PreviousTestFailure,
  planFeedback?: PlanFeedback,
): string {
  const criteria = card.completionCriteria.length
    ? card.completionCriteria.map((c) => `- ${c}`).join("\n")
    : "(명시된 완료 조건 없음)";
  const todos = card.todos.length
    ? card.todos.map((t) => `- [${t.done ? "x" : " "}] ${t.title}`).join("\n")
    : "(등록된 Todo 없음)";

  const header = `ThinkFlow 프로젝트의 기능 카드 "${card.title}" 작업입니다.

설명: ${card.description || "(설명 없음)"}

완료 조건:
${criteria}

Todo:
${todos}

ThinkFlow MCP 도구(get_card_context)를 사용할 때는 projectId="${projectId}", cardId="${card.id}"를 인자로 전달하세요. 카드 상태는 이 도구로 바꿀 수 없습니다 — 테스트 결과가 확인된 뒤 사용자가 직접 반영합니다.`;

  if (kind === "plan") {
    // "이 요청으로 계획 다시 만들기": 이전 제안과 사용자 피드백을 같이 보여줘서, 처음부터
    // 다시 생각하지 않고 그 피드백을 반영해 고치도록 한다.
    const feedbackNote = planFeedback
      ? `\n\n이전에 이 카드에 대해 아래와 같은 계획을 제안했습니다:\n${
          planFeedback.previousPlanText
            ? truncateForPrompt(planFeedback.previousPlanText)
            : "(이전 제안 내용 없음)"
        }\n\n사용자가 이 제안에 대해 다음과 같이 요청했습니다. 이 요청을 반영해서 계획을 다시 작성하세요:\n${
          planFeedback.feedback
        }`
      : "";

    return `${header}${feedbackNote}

지금은 계획 단계입니다. 파일을 수정하지 말고, 이 카드를 구현하기 위한 구체적인 작업 계획(수정할 파일, 순서, 확인할 점)을 설명하세요.

마지막에는 수정하거나 새로 만들 파일의 경로를 프로젝트 루트 기준 상대경로로, 아래 형식의 코드블록 하나에 한 줄씩 나열하세요(그 외 설명 없이 경로만):

\`\`\`files
path/to/file1.ts
path/to/file2.tsx
\`\`\``;
  }

  // docs/STAGE4_DEV_AUTOMATION.md Gate 1: 계획 승인 시 확정된 파일 목록이 있으면 범위를 알려준다.
  // 실제 강제(permission-settings.ts의 dontAsk + allow 규칙)는 executeInBackground에서 하고,
  // 여기서는 모델에게도 같은 범위를 설명으로 한 번 더 알려준다(이중 안전장치).
  const scopeNote = allowedPaths?.length
    ? `\n\n이번 작업은 다음 파일로 범위가 제한되었습니다. 이 목록 밖의 파일은 수정하지 마세요:\n${allowedPaths
        .map((p) => `- ${p}`)
        .join("\n")}`
    : "";

  // Gate 3 "재시도": 이전 테스트 실패 로그를 그대로 알려주고, 같은 범위 안에서 고쳐보라고 한다.
  const retryNote = previousFailure
    ? `\n\n이전 시도에서 다음 테스트가 실패했습니다. 이 문제를 해결하도록 코드를 다시 고치세요(파일 범위는 여전히 위와 같습니다).
명령: ${previousFailure.command}
종료 코드: ${previousFailure.exitCode}
stdout:
${truncateForPrompt(previousFailure.stdout) || "(없음)"}
stderr:
${truncateForPrompt(previousFailure.stderr) || "(없음)"}`
    : "";

  return `${header}${scopeNote}${retryNote}

승인된 작업입니다. 위 완료 조건과 Todo를 만족하도록 실제로 코드를 수정하세요. 작업을 마치면 무엇을 변경했는지와 어떻게 검증했는지(테스트 실행 여부 등)를 요약하세요. 가능하면 테스트를 실행하고 결과를 포함하세요.`;
}

/** 카드 기준 Claude Code 작업을 시작한다. 즉시 running 상태의 Task를 반환하고, 실제 CLI 호출은 백그라운드에서 진행한다. */
export async function runCardTask(
  projectId: string,
  cardId: string,
  kind: TaskKind,
  options?: {
    allowedPaths?: string[];
    previousFailure?: PreviousTestFailure;
    planFeedback?: PlanFeedback;
    /** Gate 1에서 "완전 자동 진행"을 선택했는지. 재시도로 생기는 execute Task에도 전파한다. */
    autoRun?: boolean;
  },
): Promise<Task | null> {
  const rootPath = await getProjectRootPath(projectId);
  const card = await getCard(projectId, cardId);
  if (!rootPath || !card) return null;

  // 동시 실행 가드: plan은 이 카드에 진행 중인(아직 Gate를 다 끝내지 않은) 작업이 있으면
  // 또 새로 만들지 못한다. execute는 plan이 applying 단계(이번 승인된 파이프라인)인 것은
  // 당연히 허용하되, 같은 카드에 execute가 이미 진행 중이면(중복 클릭 등) 거부한다.
  // "확인 → 생성" 사이의 await 간격을 동기 Set 잠금으로 막아, 두 요청이 거의 동시에 들어와도
  // 둘 다 "진행 중 없음"을 통과해 Task가 2개 생기는 일이 없게 한다.
  const lockKey = lockKeyFor(projectId, cardId, kind);
  if (pendingCardLocks.has(lockKey)) {
    throw new TaskConflictError(
      kind === "execute"
        ? "이 카드에 이미 실행 중인 작업이 있습니다."
        : "이 카드에 이미 진행 중인 작업이 있습니다. 먼저 끝내거나 승인/거부한 뒤 다시 시도하세요.",
    );
  }
  pendingCardLocks.add(lockKey);

  let task: Task | null;
  try {
    const existingTasks = (await getTasksForCard(projectId, cardId)) ?? [];
    if (kind === "plan" && existingTasks.some((t) => isTaskActive(t))) {
      throw new TaskConflictError(
        "이 카드에 이미 진행 중인 작업이 있습니다. 먼저 끝내거나 승인/거부한 뒤 다시 시도하세요.",
      );
    }
    // "awaiting_result_approval"(Gate 3: 테스트 결과 보고 재시도/중단/반영을 고르는 대기 상태)은
    // 막지 않는다 — Gate 3의 "재시도" 버튼이 바로 이 상태에서 새 execute를 또 만드는 동작이라,
    // 여길 막으면 재시도 버튼 자체가 항상 막혀버린다. 진짜 동시 실행(applying/testing/
    // awaiting_test_approval)만 막으면 된다.
    if (
      kind === "execute" &&
      existingTasks.some(
        (t) => t.kind === "execute" && isTaskActive(t) && t.phase !== "awaiting_result_approval",
      )
    ) {
      throw new TaskConflictError("이 카드에 이미 실행 중인 작업이 있습니다.");
    }

    const allowedPaths = options?.allowedPaths;
    const prompt = buildPrompt(
      card,
      kind,
      projectId,
      allowedPaths,
      options?.previousFailure,
      options?.planFeedback,
    );
    task = await createTask(projectId, {
      cardId,
      kind,
      prompt,
      allowedPaths,
      autoRun: options?.autoRun,
    });
  } finally {
    pendingCardLocks.delete(lockKey);
  }
  if (!task) return null;
  const createdTask = task;

  // 같은 프로젝트 루트를 대상으로 하는 다른 CLI/테스트 실행과 겹치지 않도록 프로젝트별
  // 큐에 넣는다 — 실제 실행은 앞선 작업이 끝난 뒤 시작되고, Task는 이미 "running"으로
  // 생성되어 사용자에게 바로 보인다.
  void enqueueProjectTask(rootPath, () =>
    executeInBackground(
      projectId,
      cardId,
      createdTask.id,
      rootPath,
      createdTask.prompt,
      kind,
      options?.allowedPaths,
    ),
  );

  return task;
}

function formatPermissionDenials(denials: PermissionDenial[]): string {
  const lines = denials.map((d) => {
    const filePath =
      typeof d.toolInput === "object" && d.toolInput !== null && "file_path" in d.toolInput
        ? String((d.toolInput as { file_path?: unknown }).file_path)
        : "(알 수 없는 대상)";
    return `- ${d.toolName}: ${filePath}`;
  });
  return `\n\n[승인된 범위 밖이라 차단된 수정 시도]\n${lines.join("\n")}`;
}

async function executeInBackground(
  projectId: string,
  cardId: string,
  taskId: string,
  rootPath: string,
  prompt: string,
  kind: TaskKind,
  allowedPaths: string[] | undefined,
): Promise<void> {
  let mcpConfigPath: string | null = null;
  let settingsPath: string | null = null;
  try {
    mcpConfigPath = await writeMcpConfig();

    // Gate 1에서 승인된 파일 범위가 있으면 dontAsk + 허용 목록으로 실제로 강제한다
    // (docs/STAGE4_DEV_AUTOMATION.md 7절 PoC 결과: deny-all보다 이 방식이 실제로 동작함).
    // 범위가 없으면(레거시 호출 등) 기존처럼 제한 없이 수정 가능한 acceptEdits를 쓴다.
    const hasScopedPaths = kind === "execute" && !!allowedPaths && allowedPaths.length > 0;
    if (hasScopedPaths) {
      settingsPath = await writePermissionSettings(allowedPaths);
    }

    const result = await runClaudeCode({
      cwd: rootPath,
      prompt,
      permissionMode: kind === "plan" ? "plan" : hasScopedPaths ? "dontAsk" : "acceptEdits",
      mcpConfigPath,
      settingsPath: settingsPath ?? undefined,
      allowedTools: MCP_TOOL_NAMES,
      // execute는 실제 파일 수정(+대상에 따라 꽤 큰 작업)까지 포함해 plan보다 훨씬 오래 걸릴 수
      // 있다. run-claude-code.ts의 기본 5분은 plan 같은 조사성 호출 기준이라 execute에는 너무
      // 짧아서, 끝까지 가기도 전에 "시간 초과"로 죽는 일이 흔했다 — kind별로 다르게 준다.
      // 더 오래 걸려도 막힌 건 아니고, 끝나지 않으면 카드 패널의 "취소"로 언제든 멈출 수 있다.
      timeoutMs: kind === "execute" ? 30 * 60_000 : 10 * 60_000,
    });

    const deniedNote =
      result.permissionDenials.length > 0 ? formatPermissionDenials(result.permissionDenials) : "";

    await completeTask(projectId, taskId, {
      status: result.ok ? "success" : "failed",
      resultText: result.resultText ? `${result.resultText}${deniedNote}` : deniedNote || null,
      costUsd: result.costUsd,
      error: result.ok ? null : result.stderr || "실행에 실패했습니다.",
    });

    // Gate 1: plan이 성공하면 응답에서 수정 대상 파일 후보를 추출해 승인 대기 상태로 올린다.
    if (kind === "plan" && result.ok && result.resultText) {
      const candidates = extractPlannedFiles(result.resultText);
      const safePaths = filterPathsWithinRoot(rootPath, candidates);
      const planTask = await setPlanFileCandidates(projectId, taskId, safePaths);
      // 자동 진행: 승인 없이 바로 다음 단계(execute)로 넘어간다. 파일 범위를 하나도
      // 못 뽑았으면 안전하게 자동 승인할 수 없어 사람이 보게 그냥 둔다(auto-pipeline.ts).
      if (planTask) {
        const approved = await autoApprovePlan(projectId, rootPath, planTask);
        if (approved) {
          void runCardTask(projectId, cardId, "execute", {
            allowedPaths: approved.allowedPaths ?? safePaths,
            autoRun: true,
          });
        }
      }
    }

    // Gate 2: execute가 성공하면 diff를 계산해 테스트 실행 승인 대기 상태로 올린다.
    if (kind === "execute" && result.ok) {
      const diffSummary = await buildDiffSummary(rootPath);
      const execTask = await markAwaitingTestApproval(projectId, taskId, diffSummary);
      // 자동 진행: 등록된 테스트 명령으로 바로 실행한다(결과에 따라 이어지는 체인은
      // auto-pipeline.ts의 onAutoTestSettled가 처리). 실패해도 여기서는 기다리지 않는다 —
      // runProjectTestTask가 백그라운드 큐에서 완료될 때 체인이 이어진다.
      if (execTask) {
        void autoRunTest(projectId, execTask);
      }
    }
  } catch (error) {
    await completeTask(projectId, taskId, {
      status: "failed",
      resultText: null,
      costUsd: null,
      error: error instanceof Error ? error.message : "알 수 없는 오류",
    });
  } finally {
    if (mcpConfigPath) {
      await removeMcpConfig(mcpConfigPath);
    }
    if (settingsPath) {
      await removePermissionSettings(settingsPath);
    }
  }
}
