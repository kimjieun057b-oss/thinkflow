import os from "node:os";
import path from "node:path";

// 프로젝트 데이터는 각자의 루트 폴더 밖으로 나가지 않고, 레지스트리는 홈 디렉터리에 별도 보관한다.
export const REGISTRY_DIR = path.join(os.homedir(), ".thinkflow");
export const REGISTRY_FILE = path.join(REGISTRY_DIR, "registry.json");
// 모든 프로젝트에 공통으로 적용되는 규칙/제약사항(마크다운). 프로젝트별 데이터가 아니라
// 레지스트리처럼 홈 디렉터리에 둔다.
export const COMMON_RULES_FILE = path.join(REGISTRY_DIR, "common-claude.md");

// 루트 경로를 지정하지 않았을 때 쓰는 기본 프로젝트 폴더.
export const PROJECTS_BASE_DIR = path.join(os.homedir(), "ThinkFlowProjects");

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

// 프로젝트 루트 하위의 데이터 파일 경로를 해석하고, 경로 이탈을 차단한다.
export function resolveProjectFile(rootPath: string, fileName: ProjectFileName): string {
  const root = path.resolve(rootPath);
  const target = path.resolve(root, fileName);
  const relative = path.relative(root, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new UnsafeProjectPathError();
  }
  return target;
}

// plan 단계에서 AI가 제안한 임의의(하위 폴더 포함) 상대경로를 프로젝트 루트 하위로
// 제한해 해석한다. resolveDocFile과 달리 basename으로 깎지 않고 하위 경로를 보존한다 —
// 소스 파일은 디렉터리 구조가 의미를 가지기 때문이다.
export function resolveWithinRoot(rootPath: string, relativePath: string): string {
  if (path.isAbsolute(relativePath)) {
    throw new UnsafeProjectPathError();
  }
  const root = path.resolve(rootPath);
  const target = path.resolve(root, relativePath);
  const relative = path.relative(root, target);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new UnsafeProjectPathError();
  }
  return target;
}

export function resolveDocsDir(rootPath: string): string {
  return path.join(path.resolve(rootPath), "docs");
}

// 업로드된 문서 파일명을 docs/ 하위의 안전한 경로로 해석하고, 경로 이탈을 차단한다.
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

// 프로젝트 루트에 ThinkFlow가 생성/동기화하는 CLAUDE.md. 고정된 파일명이라 경로 이탈
// 걱정이 없으므로 resolveProjectFile처럼 별도 검증 없이 단순 join만 한다.
export function resolveClaudeMdFile(rootPath: string): string {
  return path.join(path.resolve(rootPath), "CLAUDE.md");
}

export function resolveTasksFile(rootPath: string): string {
  return path.join(resolveThinkflowDir(rootPath), "logs", "tasks.json");
}

// 전역 챗봇 패널의 로그/인용 기록 — Task(tasks.json)와는 별도 저장소다. 자동화가 만드는
// Task 이벤트는 여기 복제하지 않고 화면에서 getAllTasks 결과와 합쳐서 보여준다(원본 중복 방지).
export function resolveChatFile(rootPath: string): string {
  return path.join(resolveThinkflowDir(rootPath), "logs", "chat.json");
}
