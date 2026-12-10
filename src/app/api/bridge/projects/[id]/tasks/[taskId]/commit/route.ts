import { NextResponse } from "next/server";

import { checkGitStatus, commitFiles, hasRemote } from "@/lib/local-store/git-status";
import { getProjectRootPath } from "@/lib/local-store/project-data";
import { approveCommit, getTask } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

/**
 * Gate 4 승인: 사용자가 (미리 작성된) 커밋 메시지를 확인/수정한 뒤 커밋을 요청한다.
 * 이 Task가 승인받은 파일 범위(allowedPaths)만 커밋한다. push는 여기서 하지 않고,
 * 원격(origin)이 있으면 별도의 Gate 5(push 승인)로 넘겨 거기서 다시 명시적으로 승인받는다
 * (LOCAL-BRIDGE-SECURITY.md — 원격 전송은 별도 승인 없이 실행하지 않는다).
 */
export async function POST(request: Request, { params }: Context) {
  const { id, taskId } = await params;
  const body = await request.json().catch(() => null);
  const message = typeof body?.message === "string" ? body.message.trim() : "";
  if (!message) {
    return NextResponse.json({ error: "커밋 메시지가 필요합니다." }, { status: 400 });
  }

  const task = await getTask(id, taskId);
  if (!task || task.phase !== "awaiting_commit_approval") {
    return NextResponse.json({ error: "지금은 커밋할 수 없습니다." }, { status: 409 });
  }

  const rootPath = await getProjectRootPath(id);
  if (!rootPath) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  // allowedPaths가 비어 있으면 범위 제한 없이 실행된 작업이다(Gate 1에서 파일 목록을
  // 지정하지 않고 승인한 경우) — 이때는 실제로 git에 남은 변경 파일 전부를 커밋 대상으로 본다.
  let files = task.allowedPaths ?? [];
  if (files.length === 0) {
    const status = await checkGitStatus(rootPath);
    files = status.changedFiles;
  }
  if (files.length === 0) {
    return NextResponse.json({ error: "커밋할 변경 파일이 없습니다." }, { status: 400 });
  }

  try {
    await commitFiles(rootPath, files, message);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "커밋에 실패했습니다." },
      { status: 500 },
    );
  }

  const remoteExists = await hasRemote(rootPath);
  const updated = await approveCommit(id, taskId, message, { skipPushGate: !remoteExists });
  if (!updated) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ task: updated });
}
