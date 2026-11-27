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

export function resolveThinkflowDir(rootPath: string): string {
  return path.join(path.resolve(rootPath), ".thinkflow");
}
