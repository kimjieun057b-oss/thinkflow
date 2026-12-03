import { z } from "zod";

export const commonRulesSchema = z.object({
  content: z.string().max(20000),
});
