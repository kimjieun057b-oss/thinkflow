import { NextResponse } from "next/server";

import { skipCommit } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

/** Gate 4 건너뛰기: 지금은 커밋하지 않고 파이프라인만 마감한다. */
export async function POST(_request: Request, { params }: Context) {
  const { id, taskId } = await params;
  const task = await skipCommit(id, taskId);
  if (!task) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ task });
}
