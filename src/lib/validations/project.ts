import { z } from "zod";

import { cardStatusSchema, positionSchema } from "./card";
import { edgeTypeSchema } from "./connection";

export const createProjectSchema = z.object({
  name: z.string().trim().min(1, "프로젝트명을 입력해 주세요.").max(200),
  goal: z.string().trim().max(2000).default(""),
  // 비워두면 서버가 홈 디렉터리 기준 기본 경로를 사용한다 (프로젝트명 기반 슬러그).
  rootPath: z.string().trim().max(1000).optional(),
});

export const importProjectSchema = z.object({
  rootPath: z.string().trim().min(1, "폴더 경로를 입력해 주세요.").max(1000),
});

export const scanProjectsSchema = z.object({
  // 비워두면 서버가 기본 기준 폴더(PROJECTS_BASE_DIR)를 스캔한다.
  baseDir: z.string().trim().max(1000).optional(),
});

// Gate 2 테스트 allowlist 항목. command는 그대로 실행될 수 있는 셸 명령이므로, 프로젝트
// 소유자 본인만 등록/수정할 수 있고(쓰기 승인), 실행 시점에는 이 목록에 있는 것만 고를 수 있다.
export const testCommandSchema = z.object({
  id: z.string().min(1),
  label: z.string().trim().min(1, "이름을 입력해 주세요.").max(50),
  command: z.string().trim().min(1, "명령을 입력해 주세요.").max(300),
  timeoutMs: z.number().int().min(1000).max(10 * 60_000),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  goal: z.string().trim().max(2000).optional(),
  testCommands: z.array(testCommandSchema).max(10).optional(),
  techStack: z.string().trim().max(5000).optional(),
  designSystem: z.string().trim().max(5000).optional(),
  // 있으면 프로젝트 폴더 자체를 이 경로로 옮긴다(moveProjectRoot).
  rootPath: z.string().trim().min(1).max(1000).optional(),
});

// 프로젝트를 파일로 내보내고(export) 다시 불러올(import) 때 쓰는 스키마.
// cards.json/connections.json을 그대로 옮기는 용도라 id·status·progress 등 전체 필드를 보존한다.
const exportTodoSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(300),
  done: z.boolean(),
});

const exportCardSchema = z.object({
  id: z.string().min(1),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).default(""),
  completionCriteria: z.array(z.string().max(300)).max(50).default([]),
  todos: z.array(exportTodoSchema).max(100).default([]),
  status: cardStatusSchema,
  progress: z.number().min(0).max(100),
  relatedDocPaths: z.array(z.string()).max(20).default([]),
  retrospective: z.string().max(5000).nullable().default(null),
  position: positionSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});

const exportConnectionSchema = z.object({
  id: z.string().min(1),
  sourceCardId: z.string().min(1),
  targetCardId: z.string().min(1),
  edgeType: edgeTypeSchema,
});

export const projectExportSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  project: z.object({
    name: z.string(),
    goal: z.string(),
  }),
  cards: z.array(exportCardSchema),
  connections: z.array(exportConnectionSchema),
});

export type ProjectExportFile = z.infer<typeof projectExportSchema>;

export const importProjectFileSchema = z.object({
  name: z.string().trim().min(1, "프로젝트명을 입력해 주세요.").max(200),
  goal: z.string().trim().max(2000).default(""),
  cards: z.array(exportCardSchema).max(500).default([]),
  connections: z.array(exportConnectionSchema).max(1000).default([]),
  // 비워두면 createProject가 홈 디렉터리 기준 기본 경로를 사용한다 (createProjectSchema와 동일).
  rootPath: z.string().trim().max(1000).optional(),
});
