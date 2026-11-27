import { z } from "zod";

export const edgeTypeSchema = z.enum(["data", "control", "dependency"]);

export const createConnectionSchema = z.object({
  sourceCardId: z.string().min(1),
  targetCardId: z.string().min(1),
  edgeType: edgeTypeSchema.default("dependency"),
});
