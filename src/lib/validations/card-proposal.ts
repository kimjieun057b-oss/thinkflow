import { z } from "zod";

/**
 * Claude Code CLI가 문서 분석 결과로 반환한 JSON을 검증하는 스키마
 * (ai-integration.md "AI 입출력은 Zod로 검증한다"). 이 스키마를 통과하지
 * 못한 응답은 카드 제안으로 취급하지 않고 Task를 failed로 기록한다.
 */
export const cardProposalSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).default(""),
  completionCriteria: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  todos: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
});

export const cardProposalListSchema = z.array(cardProposalSchema).min(1).max(40);

export type CardProposal = z.infer<typeof cardProposalSchema>;
