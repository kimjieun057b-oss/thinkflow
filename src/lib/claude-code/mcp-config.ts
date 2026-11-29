import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

/** --mcp-config의 서버 키. MCP 도구는 Claude Code 권한 시스템에 `mcp__<이 값>__<도구명>`으로 노출된다. */
export const MCP_SERVER_KEY = "thinkflow";

/**
 * Claude Code CLI에 넘길 --mcp-config 파일을 매 실행마다 임시로 만든다.
 * 매번 새 파일을 쓰는 이유: 동시에 여러 Task가 실행되어도 서로의 설정 파일을
 * 덮어쓰지 않게 하기 위함이다 (멱등성/격리).
 *
 * command/args는 전부 절대 경로로 고정한다 — Claude Code가 실행될 cwd는
 * ThinkFlow 저장소가 아니라 사용자 프로젝트 루트(rootPath)이므로, 상대 경로나
 * `npx` 같은 cwd 의존적 경로 해석에 기대면 깨진다.
 */
export async function writeMcpConfig(): Promise<string> {
  // 이 모듈은 Next.js 서버 프로세스 안에서만 호출되며, 그 프로세스의 cwd는
  // 항상 thinkflow 저장소 루트다 (`npm run dev`/`npm start`를 그 디렉터리에서 실행).
  const thinkflowRoot = process.cwd();
  const tsxCli = path.resolve(thinkflowRoot, "node_modules/tsx/dist/cli.mjs");
  const mcpServerEntry = path.resolve(thinkflowRoot, "src/mcp/server.ts");

  const config = {
    mcpServers: {
      [MCP_SERVER_KEY]: {
        command: process.execPath,
        args: [tsxCli, mcpServerEntry],
      },
    },
  };

  const file = path.join(os.tmpdir(), `thinkflow-mcp-${randomUUID()}.json`);
  await fs.writeFile(file, JSON.stringify(config, null, 2), "utf-8");
  return file;
}

export async function removeMcpConfig(filePath: string): Promise<void> {
  await fs.rm(filePath, { force: true });
}
