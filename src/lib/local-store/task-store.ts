import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { filterPathsWithinRoot } from "@/lib/claude-code/plan-files";

import { resolveTasksFile } from "./paths";
import { getRegistryEntry } from "./registry";
import type { Task, TaskKind, TaskTestResult } from "@/types/task";

function now(): string {
  return new Date().toISOString();
}

// 4단계 필드(phase/allowedPaths/diffSummary/testCommand/testResult) 도입 전에 저장된
// tasks.json 레코드를 읽을 때 누락된 필드를 안전한 기본값으로 채운다.
function normalizeTask(task: Partial<Task>): Task {
  return {
    ...task,
    phase: task.phase ?? null,
    allowedPaths: task.allowedPaths ?? null,
    diffSummary: task.diffSummary ?? null,
    testCommand: task.testCommand ?? null,
    testResult: task.testResult ?? null,
    commitMessage: task.commitMessage ?? null,
    pushed: task.pushed ?? false,
    autoRun: task.autoRun ?? false,
  } as Task;
}

async function readTasks(rootPath: string): Promise<Task[]> {
  const file = resolveTasksFile(rootPath);
  try {
    const raw = await fs.readFile(file, "utf-8");
    const tasks = JSON.parse(raw) as Partial<Task>[];
    return tasks.map(normalizeTask);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function writeTasks(rootPath: string, tasks: Task[]): Promise<void> {
  const file = resolveTasksFile(rootPath);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(tasks, null, 2)}\n`, "utf-8");
}

export async function createTask(
  projectId: string,
  input: {
    cardId: string | null;
    kind: TaskKind;
    prompt: string;
    allowedPaths?: string[] | null;
    autoRun?: boolean;
  },
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const timestamp = now();
  const task: Task = {
    id: randomUUID(),
    cardId: input.cardId,
    kind: input.kind,
    status: "running",
    prompt: input.prompt,
    resultText: null,
    costUsd: null,
    error: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    phase: null,
    allowedPaths: input.allowedPaths ?? null,
    diffSummary: null,
    testCommand: null,
    testResult: null,
    commitMessage: null,
    pushed: false,
    autoRun: input.autoRun ?? false,
  };

  const tasks = await readTasks(entry.rootPath);
  tasks.push(task);
  await writeTasks(entry.rootPath, tasks);
  return task;
}

export async function completeTask(
  projectId: string,
  taskId: string,
  patch: Pick<Task, "status" | "resultText" | "costUsd" | "error">,
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;

  // 사용자가 이미 취소한 작업이라면(status가 "running"이 아님), 뒤늦게 도착하는 백그라운드
  // 실행 결과로 그 취소 상태를 덮어쓰지 않는다.
  if (tasks[idx].status !== "running") return tasks[idx];

  const updated: Task = { ...tasks[idx], ...patch, updatedAt: now() };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/**
 * plan 호출이 끝난 뒤, 응답에서 추출한 "수정 대상 파일" 후보 목록을 Task에 기록하고
 * Gate 1(계획 승인) 대기 상태로 전환한다. 아직 사용자가 승인하지 않은 후보일 뿐이다.
 */
export async function setPlanFileCandidates(
  projectId: string,
  taskId: string,
  candidatePaths: string[],
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].kind !== "plan" || tasks[idx].status !== "success") return tasks[idx];

  const updated: Task = {
    ...tasks[idx],
    phase: "awaiting_plan_approval",
    allowedPaths: candidatePaths,
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/** Gate 1 승인: 사용자가 (편집 가능한) 파일 목록을 확정하면 phase를 "applying"으로 전환한다. */
export async function approvePlanFiles(
  projectId: string,
  taskId: string,
  approvedPaths: string[],
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_plan_approval") return tasks[idx];

  // 사용자가 직접 입력/수정한 경로이므로, 저장 전에 다시 한 번 루트 밖 경로를 걸러낸다.
  const safePaths = filterPathsWithinRoot(entry.rootPath, approvedPaths);

  const updated: Task = {
    ...tasks[idx],
    phase: "applying",
    allowedPaths: safePaths,
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/** Gate 1 거부: 승인 대기 상태를 취소하고 파이프라인 진행 상태를 비운다. */
export async function rejectPlan(projectId: string, taskId: string): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_plan_approval") return tasks[idx];

  const updated: Task = {
    ...tasks[idx],
    phase: null,
    allowedPaths: null,
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/**
 * execute가 성공하면 diff를 계산해 Gate 2(테스트 실행 승인) 대기 상태로 올린다.
 * phase가 아직 null인 execute Task에만 적용한다(이미 다음 단계로 넘어갔으면 건너뜀).
 */
export async function markAwaitingTestApproval(
  projectId: string,
  taskId: string,
  diffSummary: string | null,
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].kind !== "execute" || tasks[idx].status !== "success" || tasks[idx].phase !== null) {
    return tasks[idx];
  }

  const updated: Task = {
    ...tasks[idx],
    phase: "awaiting_test_approval",
    diffSummary,
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/** Gate 2 승인: 선택한 테스트 명령으로 testing 단계에 들어간다. */
export async function startTesting(
  projectId: string,
  taskId: string,
  testCommand: string,
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_test_approval") return tasks[idx];

  const updated: Task = {
    ...tasks[idx],
    phase: "testing",
    testCommand,
    testResult: null,
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/** testing 종료: 결과를 기록하고 Gate 3(카드 반영 승인) 대기 상태로 올린다. */
export async function completeTesting(
  projectId: string,
  taskId: string,
  testResult: TaskTestResult,
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "testing") return tasks[idx];

  const updated: Task = {
    ...tasks[idx],
    phase: "awaiting_result_approval",
    testResult,
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/**
 * Gate 2: 허용 목록 명령을 ThinkFlow가 대신 돌리는 대신, 사용자가 자기 터미널에서 직접
 * 실행해보고 그 결과만 기록하고 싶을 때 쓴다(허용 목록 실행과 달리 임의 명령 문자열을
 * 그대로 저장하지만, 실제로 실행하지는 않으므로 임의 셸 실행 위험은 없다). "testing" 단계를
 * 거치지 않고 바로 Gate 3(결과 승인 대기)로 올린다.
 */
export async function recordManualTestResult(
  projectId: string,
  taskId: string,
  input: { command: string; passed: boolean; note?: string },
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_test_approval") return tasks[idx];

  const note =
    input.note?.trim() ||
    (input.passed ? "사용자가 직접 실행해 통과를 확인했습니다." : "사용자가 직접 실행해 실패를 확인했습니다.");

  const updated: Task = {
    ...tasks[idx],
    phase: "awaiting_result_approval",
    testCommand: `(수동 확인) ${input.command}`,
    testResult: { exitCode: input.passed ? 0 : 1, stdout: note, stderr: "" },
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/**
 * Gate 3 종료: 사용자가 결과를 확인하고(카드에 반영했든 건너뛰었든) 다음 단계로 넘어간다.
 * 카드 상태 반영 자체는 여기서 하지 않는다 — 클라이언트가 기존 카드 수정 경로(onUpdateCard)로
 * 직접 처리하고, 이 함수는 그 뒤 Task의 진행 상태만 전환한다.
 * git 저장소가 아니면(skipCommitGate) 커밋할 대상이 없으므로 Gate 4 없이 바로 "done"으로
 * 마감하고, git 저장소이면 Gate 4(커밋 승인 대기)로 넘어간다.
 */
export async function finalizeTask(
  projectId: string,
  taskId: string,
  options?: { skipCommitGate?: boolean },
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_result_approval") return tasks[idx];

  const updated: Task = {
    ...tasks[idx],
    phase: options?.skipCommitGate ? "done" : "awaiting_commit_approval",
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/**
 * Gate 4 승인: 사용자가 (미리 작성된) 커밋 메시지를 확인/수정한 뒤 커밋을 승인했다.
 * 실제 git 커밋 실행은 호출부(route handler)에서 먼저 수행하고, 성공한 뒤에만 이 함수를
 * 불러 Task에 사용된 메시지를 기록한다. 원격(origin)이 있으면 Gate 5(push 승인 대기)로,
 * 없으면(push할 곳이 없음) 바로 "done"으로 마감한다.
 */
export async function approveCommit(
  projectId: string,
  taskId: string,
  message: string,
  options?: { skipPushGate?: boolean },
): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_commit_approval") return tasks[idx];

  const updated: Task = {
    ...tasks[idx],
    phase: options?.skipPushGate ? "done" : "awaiting_push_approval",
    commitMessage: message,
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/** Gate 4 건너뛰기: 커밋하지 않고 파이프라인만 "done"으로 마감한다(push할 것도 없다). */
export async function skipCommit(projectId: string, taskId: string): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_commit_approval") return tasks[idx];

  const updated: Task = { ...tasks[idx], phase: "done", updatedAt: now() };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/**
 * Gate 5 승인: 사용자가 push를 승인했다. 실제 git push 실행은 호출부(route handler)에서
 * 먼저 수행하고, 성공한 뒤에만 이 함수를 불러 pushed를 기록하고 파이프라인을 마감한다.
 */
export async function approvePush(projectId: string, taskId: string): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_push_approval") return tasks[idx];

  const updated: Task = { ...tasks[idx], phase: "done", pushed: true, updatedAt: now() };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/** Gate 5 건너뛰기: push하지 않고 파이프라인만 "done"으로 마감한다. */
export async function skipPush(projectId: string, taskId: string): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_push_approval") return tasks[idx];

  const updated: Task = { ...tasks[idx], phase: "done", updatedAt: now() };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/** 실행 중인 작업을 사용자가 취소했다고 기록한다. 실제 프로세스 종료는 별도(abortTask)로 처리한다. */
export async function cancelTask(projectId: string, taskId: string): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;

  if (tasks[idx].status !== "running") return tasks[idx];

  const updated: Task = {
    ...tasks[idx],
    status: "cancelled",
    error: "사용자가 취소했습니다.",
    updatedAt: now(),
  };
  tasks[idx] = updated;
  await writeTasks(entry.rootPath, tasks);
  return updated;
}

/**
 * 서버가 막 시작된 시점에 호출한다(instrumentation.ts). 이전 서버 프로세스가 죽으면서
 * 그 Task를 끝낼 백그라운드 작업도 함께 사라졌을 수 있는 두 경우를 정리한다:
 * - status가 "running"(plan/execute/import_cards CLI 호출 중): "failed"로 마감한다.
 * - phase가 "testing"(테스트 명령 실행 중): 마지막으로 완료된 phase인
 *   "awaiting_test_approval"로 되돌린다 — 사용자가 다시 테스트를 고를 수 있게.
 * 둘 다 이미 완료된 phase를 다시 호출하지 않고, 사용자가 명시적으로 다시 시도하게 한다
 * (docs/STAGE4_DEV_AUTOMATION.md 12절 "멱등성").
 */
export async function recoverStaleTasksForRoot(rootPath: string): Promise<number> {
  const tasks = await readTasks(rootPath);
  let recovered = 0;

  const updated = tasks.map((task) => {
    if (task.status === "running") {
      recovered += 1;
      return {
        ...task,
        status: "failed" as const,
        error: "서버가 재시작되어 이 작업이 중단되었습니다. 다시 시도해 주세요.",
        updatedAt: now(),
      };
    }
    if (task.phase === "testing") {
      recovered += 1;
      return {
        ...task,
        phase: "awaiting_test_approval" as const,
        testCommand: null,
        testResult: null,
        updatedAt: now(),
      };
    }
    return task;
  });

  if (recovered > 0) {
    await writeTasks(rootPath, updated);
  }
  return recovered;
}

export async function getTask(projectId: string, taskId: string): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  return tasks.find((t) => t.id === taskId) ?? null;
}

export async function getTasksForCard(projectId: string, cardId: string): Promise<Task[] | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  return tasks.filter((t) => t.cardId === cardId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** 상단 헤더의 "실행 기록" — 카드 구분 없이 이 프로젝트의 모든 Task를 보여줄 때 쓴다. */
export async function getAllTasks(projectId: string): Promise<Task[] | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  return [...tasks].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
