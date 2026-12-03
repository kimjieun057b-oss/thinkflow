import { z } from "zod";

export const browseDirectorySchema = z.object({
  // 비워두면 서버가 홈 디렉터리부터 보여준다.
  path: z.string().trim().max(1000).optional(),
});
