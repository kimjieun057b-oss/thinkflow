import os from "node:os";
import path from "node:path";

/**
 * Local Agent Bridge path rules (see .claude/rules/local-bridge-security.md).
 * Project data never leaves the project's own root folder, and the registry
 * that maps project ids to root folders lives outside any single project
 * (in the user's home directory), never inside the ThinkFlow app repo.
 */

export const REGISTRY_DIR = path.join(os.homedir(), ".thinkflow");
export const REGISTRY_FILE = path.join(REGISTRY_DIR, "registry.json");

export type ProjectFileName = "project.json" | "cards.json" | "connections.json";

export class UnsafeProjectPathError extends Error {
  constructor(message = "허용되지 않은 경로입니다.") {
    super(message);
    this.name = "UnsafeProjectPathError";
  }
}

export function assertAbsoluteRootPath(rootPath: string): void {
  if (!path.isAbsolute(rootPath)) {
    throw new UnsafeProjectPathError("프로젝트 경로는 절대 경로여야 합니다.");
  }
}

/**
 * Resolves one of the known per-project data files. The file name is always
 * one of PROJECT_FILE_NAMES (never client-supplied), and we still verify the
 * resolved path stays inside the project root to guard against the root
 * itself being a crafted path (e.g. containing "..").
 */
export function resolveProjectFile(rootPath: string, fileName: ProjectFileName): string {
  const root = path.resolve(rootPath);
  const target = path.resolve(root, fileName);
  const relative = path.relative(root, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new UnsafeProjectPathError();
  }
  return target;
}

export function resolveDocsDir(rootPath: string): string {
  return path.join(path.resolve(rootPath), "docs");
}

/**
 * 업로드된 문서 파일명을 `docs/` 하위의 안전한 경로로 해석한다. 경로 구분자가
 * 섞인 파일명(예: "../../etc/passwd")은 베이스네임만 남기고, 그래도 docsDir을
 * 벗어나면 거부한다 (resolveProjectFile과 동일한 이탈 차단 패턴).
 */
export function resolveDocFile(rootPath: string, fileName: string): string {
  const docsDir = resolveDocsDir(rootPath);
  const safeName = path.basename(fileName);
  const target = path.resolve(docsDir, safeName);
  const relative = path.relative(docsDir, target);
  if (!safeName || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new UnsafeProjectPathError();
  }
  return target;
}

export function resolveThinkflowDir(rootPath: string): string {
  return path.join(path.resolve(rootPath), ".thinkflow");
}

export function resolveTasksFile(rootPath: string): string {
  return path.join(resolveThinkflowDir(rootPath), "logs", "tasks.json");
}
