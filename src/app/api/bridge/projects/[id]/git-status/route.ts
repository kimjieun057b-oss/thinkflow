import { NextResponse } from "next/server";

import { checkGitStatus } from "@/lib/local-store/git-status";
import { getProjectRootPath } from "@/lib/local-store/project-data";

type Context = { params: Promise<{ id: string }> };

/** 읽기 전용 조회 — 파일 수정 승인(Gate 1) 전에 커밋되지 않은 변경이 있는지 보여준다. */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const rootPath = await getProjectRootPath(id);
  if (!rootPath) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  const status = await checkGitStatus(rootPath);
  return NextResponse.json({ status });
}
