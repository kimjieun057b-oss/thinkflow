import { extractFencedBlock } from "./plan-files";
import { runClaudeCode } from "./run-claude-code";

import {
  checkGitStatus,
  commitFiles,
  hasRemote,
  pushCurrentBranch,
  resolveCardCommitFiles,
} from "@/lib/local-store/git-status";
import { getCard, getProject, getProjectRootPath, updateCard } from "@/lib/local-store/project-data";
import { runProjectTestTask } from "@/lib/local-store/run-tests";
import {
  approveCommit,
  approvePlanFiles,
  approvePush,
  completeTask,
  createTask,
  finalizeTask,
} from "@/lib/local-store/task-store";
import type { Card } from "@/types/project";
import type { Task } from "@/types/task";

/**
 * Gate 1(계획) 승인 직후, autoRun이면 사람의 "계획 승인" 클릭 없이 바로 다음 단계로
 * 넘어간다. plan이 파일 범위를 하나도 못 뽑았으면(안전하게 제한할 수 없음) 자동 진행을
 * 멈추고 사람이 직접 확인하게 둔다.
 *
 * 반환값: 승인에 성공해 "applying"으로 넘어갔으면 그 Task, 아니면 null(수동 대기로 둠).
 */
export async function autoApprovePlan(
  projectId: string,
  rootPath: string,
  task: Task,
): Promise<Task | null> {
  if (!task.autoRun || task.kind !== "plan" || task.phase !== "awaiting_plan_approval") {
    return null;
  }
  const candidatePaths = task.allowedPaths ?? [];
  if (candidatePaths.length === 0) {
    return null;
  }

  // 지금 승인하려는 파일과 겹치는 미커밋 변경이 있으면, 수동 흐름의 "지금 커밋하기"와
  // 같은 동작(그 파일만 커밋)을 자동으로 수행한 뒤 진행한다 — 승인 범위 밖 변경은 건드리지 않는다.
  const status = await checkGitStatus(rootPath);
  const overlap = status.changedFiles.filter((f) => candidatePaths.includes(f));
  if (overlap.length > 0) {
    try {
      await commitFiles(rootPath, overlap, "WIP: AI 작업 전 커밋(자동 진행)");
    } catch {
      // 커밋 실패 시 겹침이 그대로 남아 있으므로 자동 승인을 진행하지 않고 사람이 보게 둔다.
      return null;
    }
  }

  return approvePlanFiles(projectId, task.id, candidatePaths);
}

/**
 * Gate 2(테스트) 자동 실행. 프로젝트에 등록된 테스트 명령 중 첫 번째만 사용한다 — 여러 개를
 * 순차 실행하는 것은 지금 Task 모델(한 Task당 테스트 1회)에 맞지 않아 범위를 좁혔다.
 * 등록된 테스트 명령이 없으면 "완료"를 자동으로 확정할 방법이 없으므로 진행하지 않는다
 * (검증 우선 원칙) — awaiting_test_approval에 남아 사람이 직접 고르게 둔다.
 */
export async function autoRunTest(projectId: string, task: Task): Promise<void> {
  if (!task.autoRun || task.kind !== "execute" || task.phase !== "awaiting_test_approval") return;

  const project = await getProject(projectId);
  const testCommand = project?.testCommands?.[0];
  if (!testCommand) return;

  await runProjectTestTask(projectId, task.id, testCommand, (settled) =>
    onAutoTestSettled(projectId, settled),
  );
}

async function onAutoTestSettled(projectId: string, task: Task): Promise<void> {
  if (!task.autoRun || task.phase !== "awaiting_result_approval" || !task.testResult) return;
  if (!task.cardId) return;

  // 테스트 실패: 아무것도 자동 반영하지 않는다. 기존 재시도/중단/수동반영 3분기 UI가
  // 그대로 뜬다 — "재시도"로 만들어지는 새 execute Task도 autoRun을 물려받으므로, 재시도가
  // 성공하면 다시 이 체인이 이어진다(runCardTask 쪽에서 options.autoRun을 전달).
  if (task.testResult.exitCode !== 0) return;

  const rootPath = await getProjectRootPath(projectId);
  const card = await getCard(projectId, task.cardId);
  if (!rootPath || !card) return;

  const { retrospective, commitMessage } = await generateRetrospect(projectId, rootPath, card, task);

  // 카드 반영: Todo 전부 체크 + 상태 완료 + 회고 기록 (기존 onUpdateCard와 같은 서버 경로 재사용).
  await updateCard(projectId, card.id, {
    status: "done",
    todos: card.todos.map((t) => ({ ...t, done: true })),
    retrospective,
  });

  const gitStatus = await checkGitStatus(rootPath);
  const finalized = await finalizeTask(projectId, task.id, { skipCommitGate: !gitStatus.isRepo });
  if (!finalized) return;

  if (finalized.phase === "awaiting_commit_approval") {
    await autoCommitAndPush(projectId, rootPath, finalized, commitMessage);
  }
}

async function autoCommitAndPush(
  projectId: string,
  rootPath: string,
  task: Task,
  commitMessage: string,
): Promise<void> {
  const files = await resolveCardCommitFiles(rootPath, task.allowedPaths);
  if (files.length === 0) return;

  try {
    await commitFiles(rootPath, files, commitMessage);
  } catch {
    // 커밋 실패 — Task는 awaiting_commit_approval에 남아 사람이 수동으로 처리하게 둔다.
    return;
  }

  const remoteExists = await hasRemote(rootPath);
  const committed = await approveCommit(projectId, task.id, commitMessage, {
    skipPushGate: !remoteExists,
  });
  if (!committed || committed.phase !== "awaiting_push_approval") return;

  try {
    await pushCurrentBranch(rootPath);
    await approvePush(projectId, task.id);
  } catch {
    // push 실패(원격 거부, 네트워크 등) — Task는 awaiting_push_approval에 남아 사람이
    // 수동으로 재시도/건너뛰기를 선택하게 둔다. 자동으로 재시도하지 않는다.
  }
}

const MAX_CONTEXT_CHARS = 4_000;
function truncate(text: string): string {
  return text.length > MAX_CONTEXT_CHARS ? `${text.slice(0, MAX_CONTEXT_CHARS)}\n...(생략)` : text;
}

function buildRetrospectPrompt(card: Card, task: Task): string {
  const diff = task.diffSummary ? truncate(task.diffSummary) : "(diff 없음)";
  const test = task.testResult
    ? `종료 코드 ${task.testResult.exitCode}\nstdout:\n${truncate(task.testResult.stdout)}\nstderr:\n${truncate(task.testResult.stderr)}`
    : "(테스트 결과 없음)";

  return `카드 "${card.title}" 작업이 테스트까지 통과해 자동으로 완료 처리됩니다. 아래 두 코드블록으로만 답하세요.

카드 설명: ${card.description || "(설명 없음)"}
완료 조건: ${card.completionCriteria.join("; ") || "(없음)"}

변경 diff 요약:
${diff}

테스트 명령: ${task.testCommand ?? "(없음)"}
테스트 결과:
${test}

\`\`\`retrospective
(docs/HISTORY.md 형식 — 현황/발견한 문제/해결/회고 중 의미 있는 것만 2~5문장. 의미 있는 내용이 없으면 "특이사항 없음"이라고만 쓰세요)
\`\`\`

\`\`\`commit
(한 줄 커밋 메시지, 한국어, 50자 이내)
\`\`\``;
}

/**
 * 회고/커밋 메시지 생성 호출도 다른 Claude Code 호출처럼 Task로 기록해, 카드의 실행
 * 기록(비용 포함)에서 그대로 보인다. 실패해도 카드 자동 완료 자체를 막지 않도록, 에러는
 * Task에만 남기고 폴백 값으로 계속 진행한다.
 */
async function generateRetrospect(
  projectId: string,
  rootPath: string,
  card: Card,
  task: Task,
): Promise<{ retrospective: string | null; commitMessage: string }> {
  const fallbackCommitMessage = task.allowedPaths?.length
    ? `${card.title}: ${task.allowedPaths.join(", ")} 변경`
    : `${card.title} 작업 반영`;

  const prompt = buildRetrospectPrompt(card, task);
  const retrospectTask = await createTask(projectId, { cardId: card.id, kind: "retrospect", prompt });

  try {
    const result = await runClaudeCode({
      cwd: rootPath,
      prompt,
      permissionMode: "plan",
      timeoutMs: 5 * 60_000,
    });

    if (retrospectTask) {
      await completeTask(projectId, retrospectTask.id, {
        status: result.ok ? "success" : "failed",
        resultText: result.resultText || null,
        costUsd: result.costUsd,
        error: result.ok ? null : result.stderr || "회고 생성에 실패했습니다.",
      });
    }

    if (!result.ok || !result.resultText) {
      return { retrospective: null, commitMessage: fallbackCommitMessage };
    }
    const retrospective = extractFencedBlock(result.resultText, "retrospective");
    const commitBlock = extractFencedBlock(result.resultText, "commit");
    const commitMessage = commitBlock?.split("\n")[0]?.trim() || fallbackCommitMessage;
    return { retrospective, commitMessage };
  } catch (error) {
    if (retrospectTask) {
      await completeTask(projectId, retrospectTask.id, {
        status: "failed",
        resultText: null,
        costUsd: null,
        error: error instanceof Error ? error.message : "알 수 없는 오류",
      });
    }
    return { retrospective: null, commitMessage: fallbackCommitMessage };
  }
}
