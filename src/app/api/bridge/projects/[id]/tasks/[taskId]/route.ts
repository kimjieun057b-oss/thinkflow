import { NextResponse } from "next/server";

import { getTask } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

export async function GET(_request: Request, { params }: Context) {
  const { id, taskId } = await params;
  const task = await getTask(id, taskId);
  if (!task) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ task });
}
