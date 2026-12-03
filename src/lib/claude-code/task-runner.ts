import { buildDiffSummary } from "@/lib/local-store/git-status";
import { getCard, getProjectRootPath } from "@/lib/local-store/project-data";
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
    return `${header}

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
  options?: { allowedPaths?: string[]; previousFailure?: PreviousTestFailure },
): Promise<Task | null> {
  const rootPath = await getProjectRootPath(projectId);
  const card = await getCard(projectId, cardId);
  if (!rootPath || !card) return null;

  // 동시 실행 가드: plan은 이 카드에 진행 중인(아직 Gate를 다 끝내지 않은) 작업이 있으면
  // 또 새로 만들지 못한다. execute는 plan이 applying 단계(이번 승인된 파이프라인)인 것은
  // 당연히 허용하되, 같은 카드에 execute가 이미 진행 중이면(중복 클릭 등) 거부한다.
  const existingTasks = (await getTasksForCard(projectId, cardId)) ?? [];
  if (kind === "plan" && existingTasks.some((t) => isTaskActive(t))) {
    throw new TaskConflictError(
      "이 카드에 이미 진행 중인 작업이 있습니다. 먼저 끝내거나 승인/거부한 뒤 다시 시도하세요.",
    );
  }
  if (kind === "execute" && existingTasks.some((t) => t.kind === "execute" && isTaskActive(t))) {
    throw new TaskConflictError("이 카드에 이미 실행 중인 작업이 있습니다.");
  }

  const allowedPaths = options?.allowedPaths;
  const prompt = buildPrompt(card, kind, projectId, allowedPaths, options?.previousFailure);
  const task = await createTask(projectId, { cardId, kind, prompt, allowedPaths });
  if (!task) return null;

  void executeInBackground(projectId, task.id, rootPath, prompt, kind, allowedPaths);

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
      await setPlanFileCandidates(projectId, taskId, safePaths);
    }

    // Gate 2: execute가 성공하면 diff를 계산해 테스트 실행 승인 대기 상태로 올린다.
    if (kind === "execute" && result.ok) {
      const diffSummary = await buildDiffSummary(rootPath);
      await markAwaitingTestApproval(projectId, taskId, diffSummary);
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
