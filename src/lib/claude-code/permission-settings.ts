import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";

/**
 * Gate 1에서 승인된 파일 목록만 수정 가능하도록 강제하는 임시 --settings 파일을 만든다.
 *
 * 검증된 동작(2026-12-01 PoC, docs/STAGE4_DEV_AUTOMATION.md 7절):
 * - "허용 목록 밖은 전부 금지 + 특정 경로만 예외 허용"(deny-all + allow-specific)은 안 된다 —
 *   Claude Code는 deny를 allow보다 먼저 평가해서, 더 구체적인 allow가 있어도 deny가 이긴다.
 * - 대신 `--permission-mode dontAsk`(명시적으로 허용하지 않은 호출은 전부 거부)와 함께
 *   `permissions.allow`에 허용 경로만 등록하면, 그 목록 밖의 Edit은 실제로 차단된다.
 * - 이 설정은 사용자의 기존 settings.json과 병합되며, 이 Task 호출 1회에만 쓰고 지운다.
 */
export async function writePermissionSettings(allowedPaths: string[]): Promise<string> {
  const config = {
    permissions: {
      // Write/NotebookEdit도 Edit 규칙으로 매칭된다(Claude Code 문서 기준).
      allow: allowedPaths.map((p) => `Edit(${p})`),
    },
  };

  const file = path.join(os.tmpdir(), `thinkflow-permissions-${randomUUID()}.json`);
  await fs.writeFile(file, JSON.stringify(config, null, 2), "utf-8");
  return file;
}

export async function removePermissionSettings(filePath: string): Promise<void> {
  await fs.rm(filePath, { force: true });
}
