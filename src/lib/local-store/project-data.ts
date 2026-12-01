import { promises as fs, type Dirent } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

import {
  assertAbsoluteRootPath,
  PROJECTS_BASE_DIR,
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
  ProjectScanCandidate,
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
  const meta = await readJsonFile<Partial<ProjectMeta> | null>(
    resolveProjectFile(rootPath, "project.json"),
    null,
  );
  if (!meta) return null;
  // testCommands 필드 도입 전에 저장된 project.json에는 이 필드가 없을 수 있다.
  return { ...meta, testCommands: meta.testCommands ?? [] } as ProjectMeta;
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
    testCommands: [],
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

// git clone 등으로 받아온 프로젝트 폴더를 registry에 등록한다. project.json의 id를
// 그대로 registry id로 사용해야 둘이 어긋나지 않는다.
export async function importProject(rawRootPath: string): Promise<ProjectMeta> {
  assertAbsoluteRootPath(rawRootPath);
  const rootPath = path.resolve(rawRootPath);

  const meta = await readProjectMeta(rootPath);
  if (!meta) {
    throw new Error(
      "해당 폴더에서 project.json을 찾을 수 없습니다. ThinkFlow 프로젝트 폴더 경로가 맞는지 확인해 주세요.",
    );
  }

  const entries = await readRegistry();
  if (entries.some((entry) => entry.rootPath === rootPath)) {
    throw new Error("이미 등록된 프로젝트 경로입니다.");
  }
  if (entries.some((entry) => entry.id === meta.id)) {
    throw new Error("이미 등록된 프로젝트입니다. (같은 프로젝트가 다른 경로로 이미 등록되어 있어요)");
  }

  // 폴더가 다른 컴퓨터로 옮겨졌다면 project.json의 rootPath를 현재 위치로 맞춰 다시 쓴다.
  const synced: ProjectMeta = meta.rootPath === rootPath ? meta : { ...meta, rootPath };
  if (synced !== meta) {
    await writeProjectMeta(rootPath, synced);
  }

  await addRegistryEntry({ id: meta.id, rootPath, createdAt: now() });
  return synced;
}

// 기준 폴더 바로 아래의 하위 폴더들을 훑어 project.json이 있는 폴더를 찾는다.
// 이미 등록된 폴더도 alreadyRegistered로 표시해 목록에 포함한다.
export async function scanForProjects(rawBaseDir?: string): Promise<{
  baseDir: string;
  candidates: ProjectScanCandidate[];
}> {
  const trimmed = rawBaseDir?.trim();
  if (trimmed) assertAbsoluteRootPath(trimmed);
  const baseDir = path.resolve(trimmed || PROJECTS_BASE_DIR);

  let entries: Dirent[];
  try {
    entries = await fs.readdir(baseDir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return { baseDir, candidates: [] };
    }
    throw error;
  }

  const registry = await readRegistry();
  const registeredPaths = new Set(registry.map((entry) => entry.rootPath));
  const registeredIds = new Set(registry.map((entry) => entry.id));

  const candidates: ProjectScanCandidate[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const rootPath = path.join(baseDir, entry.name);
    const meta = await readProjectMeta(rootPath);
    if (!meta) continue;
    candidates.push({
      rootPath,
      meta,
      alreadyRegistered: registeredPaths.has(rootPath) || registeredIds.has(meta.id),
    });
  }

  candidates.sort((a, b) => b.meta.updatedAt.localeCompare(a.meta.updatedAt));
  return { baseDir, candidates };
}

export async function updateProject(
  projectId: string,
  patch: Partial<Pick<ProjectMeta, "name" | "goal" | "testCommands">>,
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

// 내보내기 파일(.json)에서 읽은 카드/연결을 새 프로젝트에 그대로 옮겨 쓴다. 이미 만들어진
// 빈 프로젝트(cards.json=[], connections.json=[])에만 쓰는 함수라 기존 데이터를 읽어
// 합치지 않고 통째로 덮어쓴다 — createCards와 달리 id·status·progress 등을 보존한다.
export async function restoreProjectCardsAndConnections(
  projectId: string,
  cards: Card[],
  connections: CardConnection[],
): Promise<{ cards: Card[]; connections: CardConnection[] } | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cardIds = new Set(cards.map((card) => card.id));
  const validConnections = connections.filter(
    (conn) =>
      conn.sourceCardId !== conn.targetCardId &&
      cardIds.has(conn.sourceCardId) &&
      cardIds.has(conn.targetCardId),
  );

  await writeCards(entry.rootPath, cards);
  await writeConnections(entry.rootPath, validConnections);
  await touchProject(entry.rootPath);
  return { cards, connections: validConnections };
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

export async function getCard(projectId: string, cardId: string): Promise<Card | null> {
  const cards = await getCards(projectId);
  if (!cards) return null;
  return cards.find((c) => c.id === cardId) ?? null;
}

/** Resolves a project's local root folder. Used by the Claude Code bridge to scope CLI execution. */
export async function getProjectRootPath(projectId: string): Promise<string | null> {
  const entry = await getRegistryEntry(projectId);
  return entry?.rootPath ?? null;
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

// 여러 카드를 한 번의 read-modify-write로 생성해 동시 저장 시 덮어쓰기를 방지한다.
export async function createCards(
  projectId: string,
  inputs: {
    title: string;
    description: string;
    completionCriteria: string[];
    todos: string[];
    position: { x: number; y: number };
    relatedDocPaths: string[];
  }[],
): Promise<Card[] | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cards = await readCards(entry.rootPath);
  const timestamp = now();
  const created: Card[] = inputs.map((input) => ({
    id: randomUUID(),
    title: input.title,
    description: input.description,
    completionCriteria: input.completionCriteria,
    todos: input.todos.map((title) => ({ id: randomUUID(), title, done: false })),
    status: "not_started",
    progress: 0,
    relatedDocPaths: input.relatedDocPaths,
    retrospective: null,
    position: input.position,
    createdAt: timestamp,
    updatedAt: timestamp,
  }));

  await writeCards(entry.rootPath, [...cards, ...created]);
  await touchProject(entry.rootPath);
  return created;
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

/**
 * 여러 카드의 위치를 한 번의 read-modify-write로 갱신한다 (자동 정렬 등으로 다수의
 * 카드를 한꺼번에 옮길 때). createCards/createConnections와 같은 이유로 batch 전용
 * 함수를 둔다.
 */
export async function updateCardPositions(
  projectId: string,
  positions: { cardId: string; position: { x: number; y: number } }[],
): Promise<Card[] | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cards = await readCards(entry.rootPath);
  const positionByCardId = new Map(positions.map((p) => [p.cardId, p.position]));
  const timestamp = now();

  const updatedCards = cards.map((card) => {
    const position = positionByCardId.get(card.id);
    if (!position) return card;
    return { ...card, position, updatedAt: timestamp };
  });

  await writeCards(entry.rootPath, updatedCards);
  await touchProject(entry.rootPath);
  return updatedCards.filter((card) => positionByCardId.has(card.id));
}

/** 프로젝트의 카드와 연결을 모두 비운다 (예: AI 분석으로 다시 생성하기 전 전체 초기화). */
export async function deleteAllCards(projectId: string): Promise<boolean> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return false;

  await writeCards(entry.rootPath, []);
  await writeConnections(entry.rootPath, []);
  await touchProject(entry.rootPath);
  return true;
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

/**
 * 여러 연결을 한 번의 read-modify-write로 생성한다 (문서 분석이 제안한 연결을 일괄
 * 승인할 때 등). createCards와 같은 이유로 batch 전용 함수를 둔다 — 단일
 * createConnection을 반복 호출하면 각 호출이 connections.json을 독립적으로
 * 읽고 쓰기 때문에 동시 요청 시 먼저 쓴 연결이 덮어써질 수 있다.
 * 존재하지 않는 카드를 가리키거나 자기 자신을 가리키는 입력은 조용히 걸러낸다.
 */
export async function createConnections(
  projectId: string,
  inputs: { sourceCardId: string; targetCardId: string; edgeType: ConnectionEdgeType }[],
): Promise<CardConnection[] | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const cards = await readCards(entry.rootPath);
  const cardIds = new Set(cards.map((c) => c.id));

  const valid = inputs.filter(
    (input) =>
      input.sourceCardId !== input.targetCardId &&
      cardIds.has(input.sourceCardId) &&
      cardIds.has(input.targetCardId),
  );
  if (valid.length === 0) return [];

  const connections = await readConnections(entry.rootPath);
  const created: CardConnection[] = valid.map((input) => ({ id: randomUUID(), ...input }));

  await writeConnections(entry.rootPath, [...connections, ...created]);
  await touchProject(entry.rootPath);
  return created;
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
