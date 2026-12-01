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
  input: { cardId: string | null; kind: TaskKind; prompt: string; allowedPaths?: string[] | null },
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
 * Gate 3 종료: 사용자가 결과를 확인하고(카드에 반영했든 건너뛰었든) 파이프라인을 끝낸다.
 * 카드 상태 반영 자체는 여기서 하지 않는다 — 클라이언트가 기존 카드 수정 경로(onUpdateCard)로
 * 직접 처리하고, 이 함수는 그 뒤 Task의 진행 상태만 "done"으로 마감한다.
 */
export async function finalizeTask(projectId: string, taskId: string): Promise<Task | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const tasks = await readTasks(entry.rootPath);
  const idx = tasks.findIndex((t) => t.id === taskId);
  if (idx === -1) return null;
  if (tasks[idx].phase !== "awaiting_result_approval") return tasks[idx];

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
