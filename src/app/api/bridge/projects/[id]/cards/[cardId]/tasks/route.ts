import { NextResponse } from "next/server";

import { getTasksForCard } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; cardId: string }> };

/** 카드 패널이 다시 열렸을 때 진행 중/마지막 작업 상태를 복원하기 위해 호출한다. */
export async function GET(_request: Request, { params }: Context) {
  const { id, cardId } = await params;
  const tasks = await getTasksForCard(id, cardId);
  if (tasks === null) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ tasks });
}
