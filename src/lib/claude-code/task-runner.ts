import { getCard, getProjectRootPath } from "@/lib/local-store/project-data";
import { completeTask, createTask } from "@/lib/local-store/task-store";
import type { Card } from "@/types/project";
import type { Task, TaskKind } from "@/types/task";

import { MCP_SERVER_KEY, removeMcpConfig, writeMcpConfig } from "./mcp-config";
import { runClaudeCode } from "./run-claude-code";

const MCP_TOOL_NAMES = [
  `mcp__${MCP_SERVER_KEY}__get_card_context`,
  `mcp__${MCP_SERVER_KEY}__update_card_status`,
];

function buildPrompt(card: Card, kind: TaskKind, projectId: string): string {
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

ThinkFlow MCP 도구(get_card_context, update_card_status)를 사용할 때는 projectId="${projectId}", cardId="${card.id}"를 인자로 전달하세요.`;

  if (kind === "plan") {
    return `${header}

지금은 계획 단계입니다. 파일을 수정하지 말고, 이 카드를 구현하기 위한 구체적인 작업 계획(수정할 파일, 순서, 확인할 점)만 설명하세요.`;
  }

  return `${header}

승인된 작업입니다. 위 완료 조건과 Todo를 만족하도록 실제로 코드를 수정하세요. 작업을 마치면 무엇을 변경했는지와 어떻게 검증했는지(테스트 실행 여부 등)를 요약하세요. 가능하면 테스트를 실행하고 결과를 포함하세요.`;
}

/**
 * 카드 기준 Claude Code 작업(Task)을 시작한다. 즉시 status="running"인 Task를
 * 반환하고, 실제 CLI 호출은 백그라운드에서 계속 진행한다 — 호출자는
 * GET /api/bridge/projects/[id]/tasks/[taskId]로 폴링한다 (data-and-transactions.md
 * "Task 실행 흐름" 참고).
 */
export async function runCardTask(
  projectId: string,
  cardId: string,
  kind: TaskKind,
): Promise<Task | null> {
  const rootPath = await getProjectRootPath(projectId);
  const card = await getCard(projectId, cardId);
  if (!rootPath || !card) return null;

  const prompt = buildPrompt(card, kind, projectId);
  const task = await createTask(projectId, { cardId, kind, prompt });
  if (!task) return null;

  void executeInBackground(projectId, task.id, rootPath, prompt, kind);

  return task;
}

async function executeInBackground(
  projectId: string,
  taskId: string,
  rootPath: string,
  prompt: string,
  kind: TaskKind,
): Promise<void> {
  let mcpConfigPath: string | null = null;
  try {
    mcpConfigPath = await writeMcpConfig();
    const result = await runClaudeCode({
      cwd: rootPath,
      prompt,
      permissionMode: kind === "plan" ? "plan" : "acceptEdits",
      mcpConfigPath,
      allowedTools: MCP_TOOL_NAMES,
    });

    await completeTask(projectId, taskId, {
      status: result.ok ? "success" : "failed",
      resultText: result.resultText || null,
      costUsd: result.costUsd,
      error: result.ok ? null : result.stderr || "실행에 실패했습니다.",
    });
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
  }
}
