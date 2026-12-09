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
export async function commitFiles(
  rootPath: string,
  files: string[],
  message = "WIP: AI 작업 전 커밋",
): Promise<void> {
  if (files.length === 0) return;
  await execFileAsync("git", ["add", "--", ...files], { cwd: rootPath });
  await execFileAsync("git", ["commit", "-m", message], { cwd: rootPath });
}

/** Gate 4에서 커밋한 뒤, push 승인(Gate 5)을 물어볼지 판단하는 데 쓴다 — 원격이 없으면 push할 수 없다. */
export async function hasRemote(rootPath: string, name = "origin"): Promise<boolean> {
  try {
    await execFileAsync("git", ["remote", "get-url", name], { cwd: rootPath });
    return true;
  } catch {
    return false;
  }
}

/**
 * 현재 체크아웃된 브랜치를 `origin`으로 push한다(업스트림이 없으면 설정까지 같이 한다).
 * 사용자가 Gate 5에서 명시적으로 승인했을 때만 호출한다 — 자동으로 push하지 않는다.
 */
export async function pushCurrentBranch(rootPath: string): Promise<void> {
  await execFileAsync("git", ["push", "-u", "origin", "HEAD"], { cwd: rootPath });
}

const MAX_DIFF_CHARS = 20_000;

/**
 * execute 완료 후 Gate 2에 보여줄 diff를 만든다 (docs/STAGE4_DEV_AUTOMATION.md 5절).
 * 추적 중인 파일의 변경은 `git diff`로, 새로 생긴 파일은 목록만(diff 본문 없이) 덧붙인다.
 * git 저장소가 아니면 null을 돌려준다 — Gate 1에서 이미 "git 없이 계속 진행"을 선택했을 수 있어서다.
 */
export async function buildDiffSummary(rootPath: string): Promise<string | null> {
  try {
    const { stdout: diff } = await execFileAsync("git", ["diff", "--no-color"], {
      cwd: rootPath,
      maxBuffer: 10 * 1024 * 1024,
    });
    const { stdout: statusOut } = await execFileAsync("git", ["status", "--porcelain"], {
      cwd: rootPath,
    });
    const untracked = statusOut
      .split("\n")
      .filter((line) => line.startsWith("??"))
      .map((line) => line.slice(3).trim())
      .filter(Boolean);

    const parts: string[] = [];
    if (diff.trim()) parts.push(diff.trim());
    if (untracked.length) {
      parts.push(
        `새로 생성된 파일 ${untracked.length}개(위 diff에는 나타나지 않음):\n${untracked
          .map((f) => `- ${f}`)
          .join("\n")}`,
      );
    }

    const summary = parts.length ? parts.join("\n\n---\n\n") : "(변경 없음)";
    return summary.length > MAX_DIFF_CHARS
      ? `${summary.slice(0, MAX_DIFF_CHARS)}\n...(너무 길어 생략됨)`
      : summary;
  } catch {
    return null;
  }
}
