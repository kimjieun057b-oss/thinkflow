import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface GitStatusResult {
  isRepo: boolean;
  isClean: boolean;
  /** `git status --porcelain` 각 줄에서 상태 코드를 뗀 파일 경로 목록. */
  changedFiles: string[];
}

/**
 * 프로젝트 루트의 git 상태를 확인한다 (docs/STAGE4_DEV_AUTOMATION.md 8절).
 * git이 없거나 이 폴더가 git 저장소가 아니면 isRepo: false로 돌아온다 — 호출부가
 * "git 없이도 계속 진행"을 사용자에게 물어볼 수 있게, 에러를 던지지 않는다.
 */
export async function checkGitStatus(rootPath: string): Promise<GitStatusResult> {
  try {
    const { stdout } = await execFileAsync("git", ["status", "--porcelain"], { cwd: rootPath });
    const changedFiles = stdout
      .split("\n")
      .map((line) => line.trimEnd())
      .filter(Boolean)
      .map((line) => line.slice(3).trim());
    return { isRepo: true, isClean: changedFiles.length === 0, changedFiles };
  } catch {
    return { isRepo: false, isClean: false, changedFiles: [] };
  }
}

/** 사용자가 명시적으로 요청했을 때만 호출한다 — 자동으로 git init하지 않는다. */
export async function initGitRepo(rootPath: string): Promise<void> {
  await execFileAsync("git", ["init"], { cwd: rootPath });
}

/**
 * 지정한 파일만 커밋한다 — Gate 1에서 승인하려는 파일과 겹치는 커밋 안 된 변경을
 * 사용자가 "지금 커밋하기"를 눌렀을 때 떼어내기 위한 것이다. 사용자 요청 없이 호출하지 않는다.
 */
export async function commitFiles(rootPath: string, files: string[]): Promise<void> {
  if (files.length === 0) return;
  await execFileAsync("git", ["add", "--", ...files], { cwd: rootPath });
  await execFileAsync("git", ["commit", "-m", "WIP: AI 작업 전 커밋"], { cwd: rootPath });
}
