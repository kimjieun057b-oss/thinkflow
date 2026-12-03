import { z } from "zod";

/** Claude Code CLI가 문서 분석 결과로 반환한 JSON을 검증하는 스키마. */
export const cardProposalSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).default(""),
  completionCriteria: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  todos: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
});

export const cardProposalListSchema = z.array(cardProposalSchema).min(1).max(40);

export type CardProposal = z.infer<typeof cardProposalSchema>;

/**
 * "cards" 배열의 0-based 인덱스로 두 카드 제안을 가리키는 연결 제안 (카드 제목이 아니라
 * 인덱스를 쓰는 이유: 제목은 중복/유사할 수 있어 AI 응답을 정확히 역참조하기 어렵다).
 */
export const cardConnectionProposalSchema = z.object({
  from: z.number().int().min(0),
  to: z.number().int().min(0),
  edgeType: z.enum(["data", "control", "dependency"]).default("dependency"),
});

export type CardConnectionProposal = z.infer<typeof cardConnectionProposalSchema>;

/**
 * 문서 분석 결과 전체. `connections`의 인덱스가 `cards` 범위를 벗어나거나 자기 자신을
 * 가리키면, 그 연결 하나만 조용히 버린다 — AI가 연결 하나를 잘못 참조했다고 해서
 * 카드 17개 전체를 "분석 실패"로 되돌릴 이유는 없다.
 */
export const docAnalysisResultSchema = z
  .object({
    cards: cardProposalListSchema,
    connections: z.array(cardConnectionProposalSchema).max(200).default([]),
    // 문서에 명시적으로 드러나지 않으면 추측하지 않고 빈 문자열로 둔다.
    techStack: z.string().trim().max(3000).default(""),
    designSystem: z.string().trim().max(3000).default(""),
  })
  .transform((data) => ({
    ...data,
    connections: data.connections.filter(
      (c) => c.from !== c.to && c.from < data.cards.length && c.to < data.cards.length,
    ),
  }));

export type DocAnalysisResult = z.infer<typeof docAnalysisResultSchema>;
