import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { resolveTasksFile } from "./paths";
import { getRegistryEntry } from "./registry";
import type { Task, TaskKind } from "@/types/task";

function now(): string {
  return new Date().toISOString();
}

async function readTasks(rootPath: string): Promise<Task[]> {
  const file = resolveTasksFile(rootPath);
  try {
    const raw = await fs.readFile(file, "utf-8");
    return JSON.parse(raw) as Task[];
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
  input: { cardId: string | null; kind: TaskKind; prompt: string },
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
