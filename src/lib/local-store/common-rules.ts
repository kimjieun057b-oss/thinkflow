import { promises as fs } from "node:fs";

import { COMMON_RULES_FILE, REGISTRY_DIR } from "./paths";

/** 모든 프로젝트에 공통으로 적용되는 규칙/제약사항(마크다운). 프로젝트별 데이터가 아니다. */
export async function readCommonRules(): Promise<string> {
  try {
    return await fs.readFile(COMMON_RULES_FILE, "utf-8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw error;
  }
}

export async function writeCommonRules(content: string): Promise<void> {
  await fs.mkdir(REGISTRY_DIR, { recursive: true });
  await fs.writeFile(COMMON_RULES_FILE, content, "utf-8");
}
