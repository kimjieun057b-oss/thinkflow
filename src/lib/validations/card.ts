import { z } from "zod";

export const cardStatusSchema = z.enum(["not_started", "in_progress", "done", "blocked"]);

export const positionSchema = z.object({
  x: z.number(),
  y: z.number(),
});

export const createCardSchema = z.object({
  title: z.string().trim().min(1, "카드 제목을 입력해 주세요.").max(200),
  description: z.string().trim().max(5000).default(""),
  position: positionSchema.default({ x: 0, y: 0 }),
});

export const createCardsBatchSchema = z.object({
  cards: z
    .array(
      z.object({
        title: z.string().trim().min(1, "카드 제목을 입력해 주세요.").max(200),
        description: z.string().trim().max(5000).default(""),
        completionCriteria: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
        todos: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
        position: positionSchema,
        relatedDocPaths: z.array(z.string().trim().min(1)).max(5).default([]),
      }),
    )
    .min(1, "생성할 카드가 1개 이상 필요합니다.")
    .max(40),
});

export const updateCardPositionsSchema = z.object({
  positions: z
    .array(z.object({ cardId: z.string().min(1), position: positionSchema }))
    .min(1, "변경할 카드 위치가 1개 이상 필요합니다.")
    .max(200),
});

export const updateCardSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(5000).optional(),
    completionCriteria: z.array(z.string().trim().min(1).max(300)).max(50).optional(),
    status: cardStatusSchema.optional(),
    position: positionSchema.optional(),
    retrospective: z.string().trim().max(5000).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "변경할 필드를 1개 이상 전달해야 합니다.",
  });

export const createTodoSchema = z.object({
  title: z.string().trim().min(1, "Todo 제목을 입력해 주세요.").max(300),
});

export const updateTodoSchema = z
  .object({
    title: z.string().trim().min(1).max(300).optional(),
    done: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "변경할 필드를 1개 이상 전달해야 합니다.",
  });
