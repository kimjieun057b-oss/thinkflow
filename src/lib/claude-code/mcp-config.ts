import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

/** --mcp-config의 서버 키. MCP 도구는 Claude Code 권한 시스템에 `mcp__<이 값>__<도구명>`으로 노출된다. */
export const MCP_SERVER_KEY = "thinkflow";

/**
 * Claude Code CLI에 넘길 --mcp-config 파일을 매 실행마다 임시로 만들어, 동시에
 * 실행되는 여러 Task가 설정 파일을 공유/덮어쓰지 않게 한다. Claude Code는 사용자
 * 프로젝트 루트에서 실행되므로 command/args는 절대 경로로 고정한다.
 */
export async function writeMcpConfig(): Promise<string> {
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
