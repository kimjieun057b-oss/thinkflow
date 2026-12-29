import { NextResponse } from "next/server";

import { checkGitStatus, commitFiles, hasRemote, isPlanningPath, pushCurrentBranch } from "@/lib/local-store/git-status";
import { getProjectRootPath } from "@/lib/local-store/project-data";

type Context = { params: Promise<{ id: string }> };

/**
 * Task(카드 자동화) 흐름과 무관하게, 기획만 수정한 날을 위한 수동 동기화 버튼.
 * project.json/cards.json/connections.json/docs 중 변경된 것만 커밋하고, 원격이 있으면 push한다.
 * 사용자가 버튼을 눌렀을 때만 호출된다 — 자동으로 실행되지 않는다.
 */
export async function POST(_request: Request, { params }: Context) {
  const { id } = await params;
  const rootPath = await getProjectRootPath(id);
  if (!rootPath) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  const status = await checkGitStatus(rootPath);
  if (!status.isRepo) {
    return NextResponse.json({ error: "git 저장소가 아닙니다." }, { status: 409 });
  }

  const files = status.changedFiles.filter(isPlanningPath);
  if (files.length === 0) {
    return NextResponse.json({ synced: false, message: "동기화할 변경 사항이 없습니다." });
  }

  try {
    await commitFiles(rootPath, files, "ThinkFlow: 기획 데이터 동기화");
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "커밋에 실패했습니다." },
      { status: 500 },
    );
  }

  let pushed = false;
  if (await hasRemote(rootPath)) {
    try {
      await pushCurrentBranch(rootPath);
      pushed = true;
    } catch (error) {
      return NextResponse.json({
        synced: true,
        pushed: false,
        files,
        pushError: error instanceof Error ? error.message : "push에 실패했습니다.",
      });
    }
  }

  return NextResponse.json({ synced: true, pushed, files });
}
