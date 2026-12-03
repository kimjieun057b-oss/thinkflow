import { NextResponse } from "next/server";

import { TaskConflictError, runCardTask } from "@/lib/claude-code/task-runner";

type Context = { params: Promise<{ id: string; cardId: string }> };

export async function POST(_request: Request, { params }: Context) {
  const { id, cardId } = await params;
  try {
    const task = await runCardTask(id, cardId, "plan");
    if (!task) {
      return NextResponse.json(
        { error: "프로젝트 또는 카드를 찾을 수 없습니다." },
        { status: 404 },
      );
    }
    return NextResponse.json({ task }, { status: 202 });
  } catch (error) {
    if (error instanceof TaskConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    throw error;
  }
}
