import { NextResponse } from "next/server";

import { filterPathsWithinRoot } from "@/lib/claude-code/plan-files";
import { checkGitStatus, commitFiles } from "@/lib/local-store/git-status";
import { getProjectRootPath } from "@/lib/local-store/project-data";

type Context = { params: Promise<{ id: string }> };

/**
 * 사용자가 Gate 1 화면에서 "지금 커밋하기"를 눌렀을 때만 호출된다 — 승인하려는 파일
 * 목록과 겹치는, 커밋되지 않은 변경을 떼어내기 위한 것으로 그 파일만 커밋한다.
 */
export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const rootPath = await getProjectRootPath(id);
  if (!rootPath) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  const body = await request.json().catch(() => null);
  const files = Array.isArray(body?.files)
    ? body.files.filter((f: unknown): f is string => typeof f === "string")
    : [];
  const safeFiles = filterPathsWithinRoot(rootPath, files);
  if (safeFiles.length === 0) {
    return NextResponse.json({ error: "커밋할 파일이 없습니다." }, { status: 400 });
  }

  try {
    await commitFiles(rootPath, safeFiles);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "커밋에 실패했습니다." },
      { status: 500 },
    );
  }

  const status = await checkGitStatus(rootPath);
  return NextResponse.json({ status });
}
