import { z } from "zod";

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, "프로젝트명을 입력해 주세요.").max(200),
  goal: z.string().trim().max(2000).default(""),
  // 비워두면 서버가 홈 디렉터리 기준 기본 경로를 사용한다 (프로젝트명 기반 슬러그).
  rootPath: z.string().trim().max(1000).optional(),
});

export const importProjectSchema = z.object({
  rootPath: z.string().trim().min(1, "폴더 경로를 입력해 주세요.").max(1000),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  goal: z.string().trim().max(2000).optional(),
});
