#!/usr/bin/env node
/**
 * ThinkFlow MCP 서버. Claude Code CLI가 `--mcp-config`로 stdio 서버로 띄워 호출하며,
 * 카드 조회(get_card_context)와 상태 변경(update_card_status) 두 도구를 제공한다.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { getCard, updateCard } from "../lib/local-store/project-data";

const server = new McpServer({ name: "thinkflow-bridge", version: "0.1.0" });

server.registerTool(
  "get_card_context",
  {
    title: "Get card context",
    description:
      "선택한 기능 카드의 제목·설명·완료 조건·Todo·상태·진행도를 조회한다 (읽기 전용).",
    inputSchema: {
      projectId: z.string().describe("ThinkFlow 프로젝트 ID"),
      cardId: z.string().describe("조회할 카드 ID"),
    },
  },
  async ({ projectId, cardId }) => {
    const card = await getCard(projectId, cardId);
    if (!card) {
      return {
        isError: true,
        content: [{ type: "text", text: `카드를 찾을 수 없습니다: ${cardId}` }],
      };
    }
    return { content: [{ type: "text", text: JSON.stringify(card, null, 2) }] };
  },
);

server.registerTool(
  "update_card_status",
  {
    title: "Update card status",
    description:
      "카드의 진행 상태를 변경한다. 완료(done)로 바꾸는 것은 테스트/검증 결과가 실제로 확인된 경우에만 하고, 그렇지 않으면 in_progress 또는 blocked를 사용한다.",
    inputSchema: {
      projectId: z.string().describe("ThinkFlow 프로젝트 ID"),
      cardId: z.string().describe("변경할 카드 ID"),
      status: z.enum(["not_started", "in_progress", "done", "blocked"]),
    },
  },
  async ({ projectId, cardId, status }) => {
    const card = await updateCard(projectId, cardId, { status });
    if (!card) {
      return {
        isError: true,
        content: [{ type: "text", text: `카드를 찾을 수 없습니다: ${cardId}` }],
      };
    }
    return { content: [{ type: "text", text: JSON.stringify(card, null, 2) }] };
  },
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

void main();
