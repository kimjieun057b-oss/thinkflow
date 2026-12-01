import { spawn } from "node:child_process";

import type { TestCommand } from "@/types/project";
import type { Task } from "@/types/task";

import { getProjectRootPath } from "./project-data";
import { completeTesting, startTesting } from "./task-store";

const MAX_OUTPUT_CHARS = 20_000;

function truncate(text: string): string {
  return text.length > MAX_OUTPUT_CHARS ? `${text.slice(0, MAX_OUTPUT_CHARS)}\n...(생략)` : text;
}

interface RunCommandResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

/**
 * 프로젝트 소유자가 미리 등록해둔(allowlist) 명령 1개만 실행한다 — 임의 셸 명령을 받지 않는다
 * (local-bridge-security.md "명령 실행 제한"). 타임아웃이 지나면 강제 종료한다.
 */
function runCommand(rootPath: string, command: string, timeoutMs: number): Promise<RunCommandResult> {
  return new Promise((resolve) => {
    const child = spawn(command, {
      cwd: rootPath,
      shell: true,
      stdio: ["ignore", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
    });

    child.on("error", (error) => {
      clearTimeout(timeout);
      resolve({ exitCode: null, stdout: truncate(stdout), stderr: truncate(stderr || error.message) });
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      const stderrWithNote = timedOut ? `${stderr}\n(시간 초과로 중단됨)` : stderr;
      resolve({ exitCode: code, stdout: truncate(stdout), stderr: truncate(stderrWithNote) });
    });
  });
}

/**
 * Gate 2 승인 후 허용 목록의 테스트 명령을 실행한다. 즉시 phase: "testing" Task를 반환하고,
 * 실제 명령 실행은 백그라운드에서 진행한다(Task 호출 패턴은 task-runner.ts의 runCardTask와 동일).
 */
export async function runProjectTestTask(
  projectId: string,
  taskId: string,
  testCommand: TestCommand,
): Promise<Task | null> {
  const rootPath = await getProjectRootPath(projectId);
  if (!rootPath) return null;

  const started = await startTesting(projectId, taskId, testCommand.command);
  if (!started) return null;

  void (async () => {
    const result = await runCommand(rootPath, testCommand.command, testCommand.timeoutMs);
    await completeTesting(projectId, taskId, {
      exitCode: result.exitCode ?? -1,
      stdout: result.stdout,
      stderr: result.stderr,
    });
  })();

  return started;
}
