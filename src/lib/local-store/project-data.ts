import { promises as fs, type Dirent } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

import { syncProjectClaudeMd } from "@/lib/claude-code/claude-md-sync";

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
  updateRegistryEntryRootPath,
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

export class ProjectRootNotFoundError extends Error {
  constructor(rootPath: string) {
    super(`지정한 경로를 찾을 수 없습니다: ${rootPath}`);
    this.name = "ProjectRootNotFoundError";
  }
}

export class ProjectPathConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProjectPathConflictError";
  }
}

async function isExistingDirectory(targetPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

async function isEmptyDirectory(targetPath: string): Promise<boolean> {
  try {
    const entries = await fs.readdir(targetPath);
    return entries.length === 0;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
    throw error;
  }
}

// 프로젝트 폴더(실제 코드 + .thinkflow 메타데이터) 전체를 새 위치로 옮긴다. 같은 드라이브면
// rename 한 번으로 끝나지만, 드라이브가 다르면 rename이 EXDEV로 실패하므로 복사 후 원본을
// 지우는 방식으로 대체한다.
async function moveDirectory(from: string, to: string): Promise<void> {
  await fs.mkdir(path.dirname(to), { recursive: true });
  // 대상이 이미 존재하면(비어있음은 호출자가 보장) rename 전에 지워야 OS별 동작 차이를 피할 수 있다.
  try {
    await fs.rmdir(to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  try {
    await fs.rename(from, to);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
    await fs.cp(from, to, { recursive: true });
    await fs.rm(from, { recursive: true, force: true });
  }
}

// ThinkFlow가 프로젝트 루트 아래에 직접 만드는 항목들. 코드 폴더에 ThinkFlow 데이터만
// 옮겨 붙일 때(moveProjectRoot의 "이미 코드가 있는 폴더" 경우) 이 목록만 건드린다.
const PROJECT_MANAGED_ENTRIES = [
  "project.json",
  "cards.json",
  "connections.json",
  "docs",
  ".thinkflow",
] as const;

// target이 "실질적인 내용이 없다"고 볼 수 있는지 — 아예 없거나, 빈 폴더인 경우만 그렇다.
// 파일이 이미 있으면(설령 내용이 비슷해 보여도) 절대 무시하지 않는다.
async function isNegligiblePath(target: string): Promise<boolean> {
  let stat;
  try {
    stat = await fs.stat(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
    throw error;
  }
  if (!stat.isDirectory()) return false;
  const entries = await fs.readdir(target);
  return entries.length === 0;
}

// 관리 항목별로 "옮길지/충돌인지"를 미리 판단한다. 옮길 내용이 없는 항목(원본이 없거나
// 빈 폴더, 예: 한 번도 안 쓴 docs/)은 대상에 실제 코드(예: 이미 있는 docs/API.md)가 있어도
// 충돌로 보지 않는다 — 어차피 옮길 게 없으니 그 폴더를 그냥 그대로 둔다.
async function planManagedEntryMoves(
  from: string,
  to: string,
): Promise<{ toMove: string[]; conflicts: string[] }> {
  const toMove: string[] = [];
  const conflicts: string[] = [];
  for (const name of PROJECT_MANAGED_ENTRIES) {
    const srcNegligible = await isNegligiblePath(path.join(from, name));
    if (srcNegligible) continue;
    const destNegligible = await isNegligiblePath(path.join(to, name));
    if (destNegligible) {
      toMove.push(name);
    } else {
      conflicts.push(name);
    }
  }
  return { toMove, conflicts };
}

// 코드는 이미 있는 폴더에 ThinkFlow가 관리하는 파일(project.json 등)만 옮겨 붙인다.
// 실제 코드(src/, package.json 등)는 전혀 건드리지 않는다. names는 planManagedEntryMoves가
// 충돌 없다고 판단한 것만 들어온다.
async function moveManagedEntries(from: string, to: string, names: readonly string[]): Promise<void> {
  await fs.mkdir(to, { recursive: true });
  for (const name of names) {
    const src = path.join(from, name);
    const dest = path.join(to, name);
    // 대상에 같은 이름의 빈 폴더가 있으면 rename 전에 비워야 OS별 동작 차이를 피할 수 있다
    // — moveDirectory와 같은 이유.
    try {
      await fs.rmdir(dest);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    try {
      await fs.rename(src, dest);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EXDEV") throw error;
      await fs.cp(src, dest, { recursive: true });
      await fs.rm(src, { recursive: true, force: true });
    }
  }
  // 옮기지 않고 건너뛴 항목(예: 대상 docs/에 이미 실제 문서가 있어 그냥 둔 빈 docs/)은
  // 원본 쪽에 비어있는 채로 남는다 — 비어있는 것만 정리하고, 실제 내용이 있는 건 절대
  // 건드리지 않는다.
  for (const name of PROJECT_MANAGED_ENTRIES) {
    const leftover = path.join(from, name);
    if (await isNegligiblePath(leftover)) {
      await fs.rm(leftover, { recursive: true, force: true });
    }
  }
  try {
    const remaining = await fs.readdir(from);
    if (remaining.length === 0) await fs.rmdir(from);
  } catch {
    // 이미 없어졌거나 접근할 수 없으면 무시한다 — 치명적이지 않다.
  }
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

// CLAUDE.md 동기화는 project.json 저장의 부가 효과일 뿐, 실패해도 프로젝트 데이터 저장
// 자체를 막지 않는다 (트랜잭션의 일부가 아님).
async function syncClaudeMdBestEffort(rootPath: string, meta: ProjectMeta): Promise<void> {
  try {
    await syncProjectClaudeMd(rootPath, meta);
  } catch {
    // ignore — CLAUDE.md 동기화 실패는 조용히 무시한다.
  }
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
  // testCommands/techStack/designSystem 필드 도입 전에 저장된 project.json에는 이 필드들이 없을 수 있다.
  return {
    ...meta,
    testCommands: meta.testCommands ?? [],
    techStack: meta.techStack ?? "",
    designSystem: meta.designSystem ?? "",
  } as ProjectMeta;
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
  // 파일 가져오기처럼 "이미 존재하는 코드 폴더를 가리켜야 하는" 경우에 쓴다. true인데
  // 경로가 없으면 조용히 새 폴더를 만드는 대신 에러를 낸다(오타로 빈 폴더가 생기는 것을 방지).
  requireExistingRoot?: boolean;
}): Promise<ProjectMeta> {
  const rootPath = input.rootPath?.trim()
    ? input.rootPath.trim()
    : path.join(os.homedir(), "ThinkFlowProjects", slugify(input.name));

  assertAbsoluteRootPath(rootPath);
  const normalizedRoot = path.resolve(rootPath);

  if (input.requireExistingRoot && !(await isExistingDirectory(normalizedRoot))) {
    throw new ProjectRootNotFoundError(normalizedRoot);
  }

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
    techStack: "",
    designSystem: "",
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
  await syncClaudeMdBestEffort(normalizedRoot, meta);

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
  patch: Partial<Pick<ProjectMeta, "name" | "goal" | "testCommands" | "techStack" | "designSystem">>,
): Promise<ProjectMeta | null> {
  const entry = await getRegistryEntry(projectId);
  if (!entry) return null;

  const meta = await readProjectMeta(entry.rootPath);
  if (!meta) return null;

  const updated: ProjectMeta = { ...meta, ...patch, updatedAt: now() };
  await writeProjectMeta(entry.rootPath, updated);
  await syncClaudeMdBestEffort(entry.rootPath, updated);
  return updated;
}

/**
 * 프로젝트의 로컬 경로를 바꾼다. 세 가지 경우를 구분한다:
 * 1. 새 경로에 이미 이 프로젝트의 project.json(같은 id)이 있으면: 사용자가 폴더를 직접
 *    옮겼거나(다른 컴퓨터 등) 이미 그 자리에 있다는 뜻이므로, 포인터만 그 경로로 맞춘다.
 * 2. 새 경로가 비어 있으면(또는 아직 없으면): 기존 루트 폴더 전체(코드 + .thinkflow)를
 *    통째로 옮긴다.
 * 3. 새 경로에 이미 다른(ThinkFlow와 무관한) 코드가 있으면: 이미 만들어 둔 코드 폴더에
 *    ThinkFlow를 나중에 연결하는 경우다. project.json/cards.json/connections.json/docs/
 *    .thinkflow만 옮겨 붙이고, 그 폴더의 코드(src/, package.json 등)는 손대지 않는다.
 *    단, 옮길 대상 이름이 그 폴더에 이미 있으면(다른 프로젝트와 겹칠 수 있어) 거부한다.
 */
export async function moveProjectRoot(
  projectId: string,
  rawNewRootPath: string,
): Promise<ProjectMeta> {
  assertAbsoluteRootPath(rawNewRootPath);
  const newRoot = path.resolve(rawNewRootPath);

  const entry = await getRegistryEntry(projectId);
  if (!entry) throw new Error("프로젝트를 찾을 수 없습니다.");
  const oldRoot = path.resolve(entry.rootPath);

  if (newRoot === oldRoot) {
    const meta = await readProjectMeta(oldRoot);
    if (!meta) throw new Error("프로젝트를 찾을 수 없습니다.");
    return meta;
  }

  const existingMetaAtNewRoot = await readProjectMeta(newRoot);
  if (existingMetaAtNewRoot) {
    if (existingMetaAtNewRoot.id !== projectId) {
      throw new ProjectPathConflictError("해당 경로에는 이미 다른 프로젝트가 있습니다.");
    }
    const synced: ProjectMeta = { ...existingMetaAtNewRoot, rootPath: newRoot, updatedAt: now() };
    await writeProjectMeta(newRoot, synced);
    await updateRegistryEntryRootPath(projectId, newRoot);
    return synced;
  }

  const currentMeta = await readProjectMeta(oldRoot);
  if (!currentMeta) throw new Error("프로젝트를 찾을 수 없습니다.");

  if (await isEmptyDirectory(newRoot)) {
    // 경우 2: 비어 있음(또는 아직 없음) — 폴더 전체를 그대로 옮긴다.
    await moveDirectory(oldRoot, newRoot);
  } else {
    // 경우 3: 코드는 이미 있지만 ThinkFlow 데이터는 없음 — 관리 파일만 옮겨 붙인다.
    const { toMove, conflicts } = await planManagedEntryMoves(oldRoot, newRoot);
    if (conflicts.length > 0) {
      throw new ProjectPathConflictError(
        `대상 폴더에 이미 ${conflicts.join(", ")}이(가) 있어서 옮길 수 없습니다. 실제 내용이 있는 같은 이름이 있으면 겹칠 위험이 있어 진행하지 않습니다.`,
      );
    }
    await moveManagedEntries(oldRoot, newRoot, toMove);
  }

  const updated: ProjectMeta = { ...currentMeta, rootPath: newRoot, updatedAt: now() };
  await writeProjectMeta(newRoot, updated);
  await updateRegistryEntryRootPath(projectId, newRoot);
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
      | "title"
      | "description"
      | "completionCriteria"
      | "status"
      | "position"
      | "retrospective"
      | "todos"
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
