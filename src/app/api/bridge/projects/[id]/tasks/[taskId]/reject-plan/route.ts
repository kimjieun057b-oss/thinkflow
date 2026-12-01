import { NextResponse } from "next/server";

import { rejectPlan } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

/** Gate 1 거부: 승인 대기 중인 계획을 취소하고 파이프라인 진행 상태를 비운다. */
export async function POST(_request: Request, { params }: Context) {
  const { id, taskId } = await params;

  const task = await rejectPlan(id, taskId);
  if (!task) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ task });
}
