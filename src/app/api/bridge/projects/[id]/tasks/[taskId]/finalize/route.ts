import { NextResponse } from "next/server";

import { checkGitStatus } from "@/lib/local-store/git-status";
import { getProjectRootPath } from "@/lib/local-store/project-data";
import { finalizeTask } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

/**
 * Gate 3: 테스트 결과를 확인한 뒤 다음 단계로 넘어간다. 카드 상태 반영은 클라이언트가
 * 기존 카드 수정 경로(onUpdateCard)로 먼저 처리한 뒤 이 엔드포인트를 호출한다.
 * git 저장소면 Gate 4(커밋 승인 대기)로, 아니면(커밋할 대상이 없음) 바로 "done"으로 마감한다.
 */
export async function POST(_request: Request, { params }: Context) {
  const { id, taskId } = await params;
  const rootPath = await getProjectRootPath(id);
  const gitStatus = rootPath ? await checkGitStatus(rootPath) : null;

  const task = await finalizeTask(id, taskId, { skipCommitGate: !gitStatus?.isRepo });
  if (!task) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ task });
}
