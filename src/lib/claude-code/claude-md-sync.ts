import { promises as fs } from "node:fs";

import { readCommonRules } from "@/lib/local-store/common-rules";
import { resolveClaudeMdFile } from "@/lib/local-store/paths";
import type { ProjectMeta } from "@/types/project";

/**
 * 프로젝트 루트에 생성/동기화하는 CLAUDE.md 중 ThinkFlow가 관리하는 구간을 감싸는 마커.
 * Claude Code CLI는 cwd(프로젝트 루트)에서 이 파일을 스스로 읽으므로, 이 블록을 심어두면
 * 매 plan/execute 호출 프롬프트에 공통 규칙·기술 스택·디자인 시스템을 반복해서 넣지 않아도 된다.
 */
const MANAGED_START = "<!-- thinkflow:managed:start -->";
const MANAGED_END = "<!-- thinkflow:managed:end -->";

function section(title: string, content: string): string {
  return `## ${title}\n\n${content.trim() || "(설정 없음)"}`;
}

export function buildManagedBlock(
  meta: Pick<ProjectMeta, "techStack" | "designSystem">,
  commonRules: string,
): string {
  return [
    MANAGED_START,
    "# ThinkFlow 프로젝트 설정 (자동 생성 — 이 블록 안은 ThinkFlow가 관리합니다)",
    "",
    section("공통 규칙 · 제약사항", commonRules),
    "",
    section("기술 스택", meta.techStack),
    "",
    section("디자인 시스템", meta.designSystem),
    MANAGED_END,
  ].join("\n");
}

/**
 * 기존 CLAUDE.md가 있으면 마커 사이만 교체(바깥 내용 보존), 마커가 없으면 파일 맨 위에
 * 블록을 추가, 파일이 없으면 블록만으로 새로 만든다. 실패해도 호출자가 흡수할 수 있도록
 * 여기서는 그대로 던진다 — 이 함수는 부가 효과이지 트랜잭션의 일부가 아니다.
 */
export async function syncProjectClaudeMd(
  rootPath: string,
  meta: Pick<ProjectMeta, "techStack" | "designSystem">,
): Promise<void> {
  const commonRules = await readCommonRules();
  const block = buildManagedBlock(meta, commonRules);
  const filePath = resolveClaudeMdFile(rootPath);

  let existing: string | null = null;
  try {
    existing = await fs.readFile(filePath, "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  if (existing === null) {
    await fs.writeFile(filePath, `${block}\n`, "utf-8");
    return;
  }

  const startIdx = existing.indexOf(MANAGED_START);
  const endIdx = existing.indexOf(MANAGED_END);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    const before = existing.slice(0, startIdx);
    const after = existing.slice(endIdx + MANAGED_END.length);
    await fs.writeFile(filePath, `${before}${block}${after}`, "utf-8");
    return;
  }

  // 마커가 없는 기존 CLAUDE.md — 바깥 내용을 지우지 않고 맨 위에 블록을 추가한다.
  await fs.writeFile(filePath, `${block}\n\n${existing}`, "utf-8");
}
