import { spawn } from "node:child_process";

/**
 * Local Agent Bridge → Claude Code CLI 호출 (PRD 5, 12장 / local-bridge-security.md 기반).
 *
 * ThinkFlow는 Claude 계정 인증을 직접 다루지 않는다 — 사용자가 이미 로컬에 로그인해 둔
 * `claude` CLI 세션을 비대화형(`-p`)으로 호출할 뿐이다. 실행 범위는 `cwd`(프로젝트 루트)로
 * 제한되며, 그 밖의 경로는 이 함수가 아니라 Claude Code 자체의 파일 접근 규칙을 따른다.
 */

export type ClaudeCodePermissionMode = "plan" | "acceptEdits";

export interface RunClaudeCodeOptions {
  /** Claude Code 프로세스의 작업 디렉터리. 반드시 프로젝트 루트(rootPath)로 고정한다. */
  cwd: string;
  prompt: string;
  /** "plan" = 읽기 전용 계획 생성, "acceptEdits" = 승인된 파일 수정 실행. */
  permissionMode: ClaudeCodePermissionMode;
  /** ThinkFlow MCP 서버를 노출하는 설정 파일 경로 (--mcp-config). */
  mcpConfigPath?: string;
  /**
   * 승인 없이 호출을 허용할 도구 이름 목록 (--allowedTools). MCP 도구는
   * "mcp__<mcp-config의 서버 키>__<도구 이름>" 형식이다. permissionMode가
   * acceptEdits여도 MCP 도구 호출 자체는 별도 승인이 필요하므로, 실행 단계에서
   * ThinkFlow 자체 MCP 도구를 쓰게 하려면 여기에 명시해야 한다.
   */
  allowedTools?: string[];
  timeoutMs?: number;
}

export interface RunClaudeCodeResult {
  ok: boolean;
  resultText: string;
  sessionId: string | null;
  costUsd: number | null;
  exitCode: number | null;
  stderr: string;
  timedOut: boolean;
}

const DEFAULT_TIMEOUT_MS = 5 * 60_000;

export function runClaudeCode(options: RunClaudeCodeOptions): Promise<RunClaudeCodeResult> {
  // 프롬프트는 argv가 아니라 stdin으로 전달한다. Windows에서는 claude(.cmd)를 찾기 위해
  // shell:true가 필요한데, shell:true는 전체 명령을 cmd.exe 한 줄로 합치므로 여러 줄짜리
  // 프롬프트를 인자로 넘기면 줄바꿈에서 깨진다. stdin은 셸 파싱을 거치지 않으므로 안전하다.
  const args = ["-p", "--output-format", "json", "--permission-mode", options.permissionMode];
  if (options.mcpConfigPath) {
    args.push("--mcp-config", options.mcpConfigPath);
  }
  if (options.allowedTools && options.allowedTools.length > 0) {
    args.push("--allowedTools", ...options.allowedTools);
  }

  return new Promise((resolve) => {
    const child = spawn("claude", args, {
      cwd: options.cwd,
      // Windows npm 글로벌 설치본은 .cmd 셸 스크립트이므로 shell 경유가 필요하다.
      shell: process.platform === "win32",
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill();
    }, options.timeoutMs ?? DEFAULT_TIMEOUT_MS);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
    });

    child.stdin.write(options.prompt, "utf-8");
    child.stdin.end();

    child.on("error", (error) => {
      clearTimeout(timeout);
      resolve({
        ok: false,
        resultText: "",
        sessionId: null,
        costUsd: null,
        exitCode: null,
        stderr: error.message,
        timedOut,
      });
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      if (timedOut) {
        resolve({
          ok: false,
          resultText: "",
          sessionId: null,
          costUsd: null,
          exitCode: code,
          stderr: stderr || "시간 초과로 중단되었습니다.",
          timedOut: true,
        });
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as {
          result?: unknown;
          is_error?: boolean;
          session_id?: string;
          total_cost_usd?: number;
        };
        resolve({
          ok: code === 0 && parsed.is_error !== true,
          resultText: typeof parsed.result === "string" ? parsed.result : "",
          sessionId: parsed.session_id ?? null,
          costUsd: typeof parsed.total_cost_usd === "number" ? parsed.total_cost_usd : null,
          exitCode: code,
          stderr,
          timedOut: false,
        });
      } catch {
        resolve({
          ok: false,
          resultText: "",
          sessionId: null,
          costUsd: null,
          exitCode: code,
          stderr: stderr || stdout.slice(0, 2000),
          timedOut: false,
        });
      }
    });
  });
}
