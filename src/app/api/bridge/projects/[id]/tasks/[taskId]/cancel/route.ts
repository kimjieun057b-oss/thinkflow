import { NextResponse } from "next/server";

import { abortTask } from "@/lib/claude-code/task-controllers";
import { cancelTask } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

export async function POST(_request: Request, { params }: Context) {
  const { id, taskId } = await params;

  const task = await cancelTask(id, taskId);
  if (!task) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }

  // 실행 중인 Claude Code 프로세스가 있으면 중단시킨다. 이미 끝난 작업이면 조용히 무시된다.
  abortTask(taskId);

  return NextResponse.json({ task });
}
