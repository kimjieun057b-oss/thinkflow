import { NextResponse } from "next/server";

import { runCardTask } from "@/lib/claude-code/task-runner";

type Context = { params: Promise<{ id: string; cardId: string }> };

export async function POST(_request: Request, { params }: Context) {
  const { id, cardId } = await params;
  const task = await runCardTask(id, cardId, "plan");
  if (!task) {
    return NextResponse.json(
      { error: "프로젝트 또는 카드를 찾을 수 없습니다." },
      { status: 404 },
    );
  }
  return NextResponse.json({ task }, { status: 202 });
}
