import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

import {
  assertAbsoluteRootPath,
  resolveDocsDir,
  resolveProjectFile,
  resolveThinkflowDir,
} from "./paths";
import {
  addRegistryEntry,
  getRegistryEntry,
  readRegistry,
  removeRegistryEntry,
} from "./registry";
import type {
  Card,
  CardConnection,
  ConnectionEdgeType,
  ProjectMeta,
  TodoItem,
} from "@/types/project";

function now(): string {
  return new Date().toISOString();
}

function slugify(name: string): string {
  const slug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9가-힣]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return slug || "project";
}

async function readJsonFile<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf-8");
    return JSON.parse(raw) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return fallback;
    throw error;
  }
}

async function writeJsonFile(filePath: string, data: unknown): Promise<void> {
  await fs.writeFile(filePath, `${JSON.stringify(data, null, 2)}\n`, "utf-8");
}

function computeProgress(card: Pick<Card, "todos" | "status">): number {
  if (card.todos.length === 0) {
    return card.status === "done" ? 100 : 0;
  }
  const doneCount = card.todos.filter((t) => t.done).length;
  return Math.round((doneCount / card.todos.length) * 100);
}

// ---- project.json ----------------------------------------------------

async function readProjectMeta(rootPath: string): Promise<ProjectMeta | null> {
  return readJsonFile<ProjectMeta | null>(resolveProjectFile(rootPath, "project.json"), null);
}

async function writeProjectMeta(rootPath: string, meta: ProjectMeta): Promise<void> {
  await writeJsonFile(resolveProjectFile(rootPath, "project.json"), meta);
}

/** Bumps updatedAt whenever a card/connection under the project changes. */
async function touchProject(rootPath: string): Promise<void> {
  const meta = await readProjectMeta(rootPath);
  if (!meta) return;
  meta.updatedAt = now();
  await writeProjectMeta(rootPath, meta);
}

export async function listProjects(): Promise<ProjectMeta[]> {
  const entries = await readRegistry();
  const metas = await Promise.all(
    entries.map((entry) => readProjectMeta(entry.rootPath).catch(() => null)),
  );
  return metas
    .filter((meta): meta is ProjectMeta => meta !== null)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getProject(projectId: string): Promise<ProjectMeta | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;
  return readProjectMeta(entry.rootPath);
}

export async function createProject(input: {
  name: string;
  goal: string;
  rootPath?: string;
}): Promise<ProjectMeta> {
  const rootPath = input.rootPath?.trim()
    ? input.rootPath.trim()
    : path.join(os.homedir(), "ThinkFlowProjects", slugify(input.name));

  assertAbsoluteRootPath(rootPath);
  const normalizedRoot = path.resolve(rootPath);

  const id = randomUUID();
  const timestamp = now();

  await fs.mkdir(normalizedRoot, { recursive: true });
  await fs.mkdir(resolveDocsDir(normalizedRoot), { recursive: true });
  await fs.mkdir(path.join(resolveThinkflowDir(normalizedRoot), "logs"), { recursive: true });
  await fs.mkdir(path.join(resolveThinkflowDir(normalizedRoot), "index"), { recursive: true });

  const meta: ProjectMeta = {
    id,
    name: input.name,
    goal: input.goal,
    rootPath: normalizedRoot,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  await writeProjectMeta(normalizedRoot, meta);
  await writeJsonFile(resolveProjectFile(normalizedRoot, "cards.json"), [] satisfies Card[]);
  await writeJsonFile(
    resolveProjectFile(normalizedRoot, "connections.json"),
    [] satisfies CardConnection[],
  );

  await addRegistryEntry({ id, rootPath: normalizedRoot, createdAt: timestamp });

  return meta;
}

export async function updateProject(
  projectId: string,
  patch: Partial<Pick<ProjectMeta, "name" | "goal">>,
): Promise<ProjectMeta | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const meta = await readProjectMeta(entry.rootPath);
  if (!meta) return null;

  const updated: ProjectMeta = { ...meta, ...patch, updatedAt: now() };
  await writeProjectMeta(entry.rootPath, updated);
  return updated;
}

/** Un-registers the project. Local files under rootPath are left untouched (PRD local-first principle). */
export async function deleteProjectEntry(projectId: string): Promise<boolean> {
  return removeRegistryEntry(projectId);
}

// ---- cards.json --------------------------------------------------------

async function readCards(rootPath: string): Promise<Card[]> {
  return readJsonFile<Card[]>(resolveProjectFile(rootPath, "cards.json"), []);
}

async function writeCards(rootPath: string, cards: Card[]): Promise<void> {
  await writeJsonFile(resolveProjectFile(rootPath, "cards.json"), cards);
}

export async function getCards(projectId: string): Promise<Card[] | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;
  return readCards(entry.rootPath);
}

export async function createCard(
  projectId: string,
  input: { title: string; description: string; position: { x: number; y: number } },
): Promise<Card | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cards = await readCards(entry.rootPath);
  const timestamp = now();
  const card: Card = {
    id: randomUUID(),
    title: input.title,
    description: input.description,
    completionCriteria: [],
    todos: [],
    status: "not_started",
    progress: 0,
    relatedDocPaths: [],
    retrospective: null,
    position: input.position,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  cards.push(card);
  await writeCards(entry.rootPath, cards);
  await touchProject(entry.rootPath);
  return card;
}

export async function updateCard(
  projectId: string,
  cardId: string,
  patch: Partial<
    Pick<
      Card,
      "title" | "description" | "completionCriteria" | "status" | "position" | "retrospective"
    >
  >,
): Promise<Card | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cards = await readCards(entry.rootPath);
  const idx = cards.findIndex((c) => c.id === cardId);
  if (idx === -1) return null;

  const updated: Card = { ...cards[idx], ...patch, updatedAt: now() };
  updated.progress = computeProgress(updated);
  cards[idx] = updated;

  await writeCards(entry.rootPath, cards);
  await touchProject(entry.rootPath);
  return updated;
}

export async function deleteCard(projectId: string, cardId: string): Promise<boolean> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return false;

  const cards = await readCards(entry.rootPath);
  const next = cards.filter((c) => c.id !== cardId);
  if (next.length === cards.length) return false;
  await writeCards(entry.rootPath, next);

  // Cascade: a connection pointing at a deleted card is meaningless data, not useful history.
  const connections = await readConnections(entry.rootPath);
  const remaining = connections.filter(
    (conn) => conn.sourceCardId !== cardId && conn.targetCardId !== cardId,
  );
  if (remaining.length !== connections.length) {
    await writeConnections(entry.rootPath, remaining);
  }

  await touchProject(entry.rootPath);
  return true;
}

export async function addTodo(
  projectId: string,
  cardId: string,
  title: string,
): Promise<Card | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cards = await readCards(entry.rootPath);
  const idx = cards.findIndex((c) => c.id === cardId);
  if (idx === -1) return null;

  const todo: TodoItem = { id: randomUUID(), title, done: false };
  const card: Card = { ...cards[idx], todos: [...cards[idx].todos, todo], updatedAt: now() };
  card.progress = computeProgress(card);
  cards[idx] = card;

  await writeCards(entry.rootPath, cards);
  await touchProject(entry.rootPath);
  return card;
}

export async function updateTodo(
  projectId: string,
  cardId: string,
  todoId: string,
  patch: Partial<Pick<TodoItem, "title" | "done">>,
): Promise<Card | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cards = await readCards(entry.rootPath);
  const cardIdx = cards.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return null;

  const todoIdx = cards[cardIdx].todos.findIndex((t) => t.id === todoId);
  if (todoIdx === -1) return null;

  const nextTodos = [...cards[cardIdx].todos];
  nextTodos[todoIdx] = { ...nextTodos[todoIdx], ...patch };
  const card: Card = { ...cards[cardIdx], todos: nextTodos, updatedAt: now() };
  card.progress = computeProgress(card);
  cards[cardIdx] = card;

  await writeCards(entry.rootPath, cards);
  await touchProject(entry.rootPath);
  return card;
}

export async function deleteTodo(
  projectId: string,
  cardId: string,
  todoId: string,
): Promise<Card | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cards = await readCards(entry.rootPath);
  const cardIdx = cards.findIndex((c) => c.id === cardId);
  if (cardIdx === -1) return null;

  const nextTodos = cards[cardIdx].todos.filter((t) => t.id !== todoId);
  if (nextTodos.length === cards[cardIdx].todos.length) return null;

  const card: Card = { ...cards[cardIdx], todos: nextTodos, updatedAt: now() };
  card.progress = computeProgress(card);
  cards[cardIdx] = card;

  await writeCards(entry.rootPath, cards);
  await touchProject(entry.rootPath);
  return card;
}

// ---- connections.json ---------------------------------------------------

async function readConnections(rootPath: string): Promise<CardConnection[]> {
  return readJsonFile<CardConnection[]>(resolveProjectFile(rootPath, "connections.json"), []);
}

async function writeConnections(rootPath: string, connections: CardConnection[]): Promise<void> {
  await writeJsonFile(resolveProjectFile(rootPath, "connections.json"), connections);
}

export async function getConnections(projectId: string): Promise<CardConnection[] | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;
  return readConnections(entry.rootPath);
}

export async function createConnection(
  projectId: string,
  input: { sourceCardId: string; targetCardId: string; edgeType: ConnectionEdgeType },
): Promise<CardConnection | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cards = await readCards(entry.rootPath);
  const hasSource = cards.some((c) => c.id === input.sourceCardId);
  const hasTarget = cards.some((c) => c.id === input.targetCardId);
  if (!hasSource || !hasTarget) return null;

  const connections = await readConnections(entry.rootPath);
  const connection: CardConnection = { id: randomUUID(), ...input };
  connections.push(connection);

  await writeConnections(entry.rootPath, connections);
  await touchProject(entry.rootPath);
  return connection;
}

export async function deleteConnection(
  projectId: string,
  connectionId: string,
): Promise<boolean> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return false;

  const connections = await readConnections(entry.rootPath);
  const next = connections.filter((c) => c.id !== connectionId);
  if (next.length === connections.length) return false;

  await writeConnections(entry.rootPath, next);
  await touchProject(entry.rootPath);
  return true;
}
