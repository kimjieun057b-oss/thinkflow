import { NextResponse } from "next/server";

import { pushCurrentBranch } from "@/lib/local-store/git-status";
import { getProjectRootPath } from "@/lib/local-store/project-data";
import { approvePush, getTask } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

/**
 * Gate 5 승인: 사용자가 push를 명시적으로 승인했을 때만 호출된다. 현재 브랜치를 origin으로
 * push한다(업스트림 미설정이면 같이 설정한다). 이 호출 전에는 push가 전혀 일어나지 않는다.
 */
export async function POST(_request: Request, { params }: Context) {
  const { id, taskId } = await params;

  const task = await getTask(id, taskId);
  if (!task || task.phase !== "awaiting_push_approval") {
    return NextResponse.json({ error: "지금은 push할 수 없습니다." }, { status: 409 });
  }

  const rootPath = await getProjectRootPath(id);
  if (!rootPath) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  try {
    await pushCurrentBranch(rootPath);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "push에 실패했습니다." },
      { status: 500 },
    );
  }

  const updated = await approvePush(id, taskId);
  if (!updated) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ task: updated });
}
