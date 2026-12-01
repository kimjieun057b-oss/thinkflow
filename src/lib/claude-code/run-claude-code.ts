import { spawn } from "node:child_process";

/** Local Agent Bridge → Claude Code CLI 호출. 로컬에 로그인된 `claude` CLI를 비대화형(`-p`)으로 실행 범위(cwd=프로젝트 루트) 안에서 호출한다. */

/**
 * "plan" = 읽기 전용 계획 생성, "acceptEdits" = 범위 제한 없이 승인된 파일 수정 실행,
 * "dontAsk" = settingsPath의 permissions.allow에 없는 호출은 전부 거부(Gate 1 파일 범위 강제용).
 */
export type ClaudeCodePermissionMode = "plan" | "acceptEdits" | "dontAsk";

export interface PermissionDenial {
  toolName: string;
  toolInput: unknown;
}

export interface RunClaudeCodeOptions {
  /** Claude Code 프로세스의 작업 디렉터리. 반드시 프로젝트 루트(rootPath)로 고정한다. */
  cwd: string;
  prompt: string;
  permissionMode: ClaudeCodePermissionMode;
  /** ThinkFlow MCP 서버를 노출하는 설정 파일 경로 (--mcp-config). */
  mcpConfigPath?: string;
  /** 1회성 권한 설정 파일 경로 (--settings). "dontAsk"와 함께 allowedPaths 강제에 쓴다. */
  settingsPath?: string;
  /** 승인 없이 호출을 허용할 도구 이름 목록 (--allowedTools). MCP 도구는 "mcp__<서버 키>__<도구명>" 형식이다. */
  allowedTools?: string[];
  timeoutMs?: number;
  /** 사용자가 작업을 취소했을 때 프로세스를 중단시키기 위한 신호. */
  signal?: AbortSignal;
}

export interface RunClaudeCodeResult {
  ok: boolean;
  resultText: string;
  sessionId: string | null;
  costUsd: number | null;
  exitCode: number | null;
  stderr: string;
  timedOut: boolean;
  /** "dontAsk" 등으로 거부된 도구 호출 목록(있었다면). 범위 밖 수정 시도를 사용자에게 보여줄 때 쓴다. */
  permissionDenials: PermissionDenial[];
}

const DEFAULT_TIMEOUT_MS = 5 * 60_000;

export function runClaudeCode(options: RunClaudeCodeOptions): Promise<RunClaudeCodeResult> {
  // 프롬프트는 argv가 아니라 stdin으로 전달한다 (shell:true에서 줄바꿈이 깨지는 것을 피함).
  const args = ["-p", "--output-format", "json", "--permission-mode", options.permissionMode];
  if (options.mcpConfigPath) {
    args.push("--mcp-config", options.mcpConfigPath);
  }
  if (options.settingsPath) {
    args.push("--settings", options.settingsPath);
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
      signal: options.signal,
    });

    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let aborted = false;
    options.signal?.addEventListener("abort", () => {
      aborted = true;
    });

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
        stderr: aborted ? "사용자가 취소했습니다." : error.message,
        timedOut,
        permissionDenials: [],
      });
    });

    child.on("close", (code) => {
      clearTimeout(timeout);
      if (aborted) {
        resolve({
          ok: false,
          resultText: "",
          sessionId: null,
          costUsd: null,
          exitCode: code,
          stderr: "사용자가 취소했습니다.",
          timedOut: false,
          permissionDenials: [],
        });
        return;
      }
      if (timedOut) {
        resolve({
          ok: false,
          resultText: "",
          sessionId: null,
          costUsd: null,
          exitCode: code,
          stderr: stderr || "시간 초과로 중단되었습니다.",
          timedOut: true,
          permissionDenials: [],
        });
        return;
      }

      try {
        const parsed = JSON.parse(stdout) as {
          result?: unknown;
          is_error?: boolean;
          session_id?: string;
          total_cost_usd?: number;
          permission_denials?: { tool_name?: string; tool_input?: unknown }[];
        };
        const permissionDenials: PermissionDenial[] = Array.isArray(parsed.permission_denials)
          ? parsed.permission_denials.map((d) => ({
              toolName: typeof d.tool_name === "string" ? d.tool_name : "unknown",
              toolInput: d.tool_input,
            }))
          : [];
        resolve({
          ok: code === 0 && parsed.is_error !== true,
          resultText: typeof parsed.result === "string" ? parsed.result : "",
          sessionId: parsed.session_id ?? null,
          costUsd: typeof parsed.total_cost_usd === "number" ? parsed.total_cost_usd : null,
          exitCode: code,
          stderr,
          timedOut: false,
          permissionDenials,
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
          permissionDenials: [],
        });
      }
    });
  });
}
