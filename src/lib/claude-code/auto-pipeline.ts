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
import { runProjectTestSuiteTask } from "@/lib/local-store/run-tests";
import {
  approveCommit,
  approvePlanFiles,
  approvePush,
  completeTask,
  createTask,
  disableAutoRun,
  finalizeTask,
} from "@/lib/local-store/task-store";
import type { Card } from "@/types/project";
import type { Task } from "@/types/task";

/**
 * Gate 1(계획) 승인 직후, autoRun이면 사람의 "계획 승인" 클릭 없이 바로 다음 단계로
 * 넘어간다. plan이 파일 범위를 하나도 못 뽑았거나 겹침 커밋이 실패하면(안전하게 자동으로
 * 넘길 수 없음), `autoRun`을 꺼서 awaiting_plan_approval의 기존 수동 승인 화면이 보이게
 * 하고 사람이 직접 확인하게 둔다 — autoRun이 켜진 채로 방치하면 그 수동 화면 자체가
 * `!task.autoRun` 조건 때문에 렌더링되지 않아, 아무 버튼도 없이 멈춰버린다.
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
    await disableAutoRun(projectId, task.id);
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
      await disableAutoRun(projectId, task.id);
      return null;
    }
  }

  return approvePlanFiles(projectId, task.id, candidatePaths);
}

/**
 * Gate 2(테스트) 자동 실행. 프로젝트에 등록된 테스트 명령 전부를 등록된 순서대로 돌린다 —
 * 예를 들어 "린트" 다음에 "단위 테스트"를 등록해뒀다면 둘 다 통과해야 성공으로 본다(검증
 * 계층을 여러 개 묶는 것 — HARNESS_GUIDE.md A.2). 사람 승인은 Gate 1(계획 승인) 한 번뿐이고,
 * 이후 여러 계층을 자동으로 순차 실행하는 것은 그 승인 범위 안의 일이지 추가 승인이 아니다.
 * 한 계층이라도 실패하면 뒤 계층은 돌리지 않고 그 실패 결과 그대로 사람에게 보여준다(아래
 * onAutoTestSettled). 등록된 테스트 명령이 없으면 "완료"를 자동으로 확정할 방법이 없으므로
 * 진행하지 않는다(검증 우선 원칙) — `autoRun`을 꺼서 awaiting_test_approval의 기존 수동
 * 테스트 선택 화면이 보이게 하고 사람이 직접 고르게 둔다(안 끄면 그 화면도 `!task.autoRun`
 * 조건 때문에 안 보여서 아무 버튼 없이 멈춘다).
 */
export async function autoRunTest(projectId: string, task: Task): Promise<void> {
  if (!task.autoRun || task.kind !== "execute" || task.phase !== "awaiting_test_approval") return;

  const project = await getProject(projectId);
  const testCommands = project?.testCommands ?? [];
  if (testCommands.length === 0) {
    await disableAutoRun(projectId, task.id);
    return;
  }

  await runProjectTestSuiteTask(projectId, task.id, testCommands, (settled) =>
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

/**
 * 아래 세 "멈추는" 지점(커밋할 파일 없음/커밋 실패/push 실패) 모두, Task는 이미
 * awaiting_commit_approval 또는 awaiting_push_approval에 있다 — 그 phase의 기존 수동 승인
 * 화면(커밋/push 승인 또는 건너뛰기 버튼)이 그대로 쓸 수 있으므로, 새 화면을 만드는 대신
 * `disableAutoRun`으로 그 화면이 보이게만 한다(안 끄면 `!task.autoRun` 조건 때문에 안 보여서
 * 아무 버튼 없이 멈춘다).
 */
async function autoCommitAndPush(
  projectId: string,
  rootPath: string,
  task: Task,
  commitMessage: string,
): Promise<void> {
  const files = await resolveCardCommitFiles(rootPath, task.allowedPaths);
  if (files.length === 0) {
    await disableAutoRun(projectId, task.id);
    return;
  }

  try {
    await commitFiles(rootPath, files, commitMessage);
  } catch {
    // 커밋 실패 — Task는 awaiting_commit_approval에 남아 사람이 수동으로 처리하게 둔다.
    await disableAutoRun(projectId, task.id);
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
    await disableAutoRun(projectId, task.id);
  }
}

const MAX_CONTEXT_CHARS = 4_000;
function truncate(text: string): string {
  return text.length > MAX_CONTEXT_CHARS ? `${text.slice(0, MAX_CONTEXT_CHARS)}\n...(생략)` : text;
}

function buildRetrospectPrompt(card: Card, task: Task): string {
  const diff = task.diffSummary ? truncate(task.diffSummary) : "(diff 없음)";
  // 검증 계층이 여러 개면(린트/타입체크/단위 테스트 등) 전부 나열한다 — 마지막 계층
  // 결과만 보여주면 앞서 통과한 계층들이 회고에서 누락된다.
  const test =
    task.testRuns.length > 0
      ? task.testRuns
          .map(
            (run, i) =>
              `${i + 1}. ${run.label} (${run.command}) — 종료 코드 ${run.result.exitCode}${
                run.result.exitCode !== 0 ? `\nstderr:\n${truncate(run.result.stderr)}` : ""
              }`,
          )
          .join("\n")
      : task.testResult
        ? `종료 코드 ${task.testResult.exitCode}\nstdout:\n${truncate(task.testResult.stdout)}\nstderr:\n${truncate(task.testResult.stderr)}`
        : "(테스트 결과 없음)";

  return `카드 "${card.title}" 작업이 테스트까지 통과해 자동으로 완료 처리됩니다. 아래 두 코드블록으로만 답하세요.

카드 설명: ${card.description || "(설명 없음)"}
완료 조건: ${card.completionCriteria.join("; ") || "(없음)"}

변경 diff 요약:
${diff}

검증 결과(${task.testRuns.length > 0 ? `${task.testRuns.length}개 계층` : task.testCommand ?? "(없음)"}):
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
