import { NextResponse } from "next/server";

import { getAllTasks } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string }> };

/** 상단 헤더의 "실행 기록" 드롭다운 — 카드 구분 없이 이 프로젝트의 모든 Task를 보여준다. */
export async function GET(_request: Request, { params }: Context) {
  const { id } = await params;
  const tasks = await getAllTasks(id);
  if (tasks === null) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ tasks });
}
