import { NextResponse } from "next/server";

import { checkGitStatus, initGitRepo } from "@/lib/local-store/git-status";
import { getProjectRootPath } from "@/lib/local-store/project-data";

type Context = { params: Promise<{ id: string }> };

/**
 * 사용자가 명시적으로 요청했을 때만 git init을 실행한다 — 자동으로 하지 않는다
 * (local-bridge-security.md "파일 변경 전 확인").
 */
export async function POST(_request: Request, { params }: Context) {
  const { id } = await params;
  const rootPath = await getProjectRootPath(id);
  if (!rootPath) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  await initGitRepo(rootPath);
  const status = await checkGitStatus(rootPath);
  return NextResponse.json({ status });
}
