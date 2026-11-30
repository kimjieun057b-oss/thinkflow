import { z } from "zod";

export const edgeTypeSchema = z.enum(["data", "control", "dependency"]);

export const createConnectionSchema = z.object({
  sourceCardId: z.string().min(1),
  targetCardId: z.string().min(1),
  edgeType: edgeTypeSchema.default("dependency"),
});

export const createConnectionsBatchSchema = z.object({
  connections: z.array(createConnectionSchema).min(1, "생성할 연결이 1개 이상 필요합니다.").max(200),
});
