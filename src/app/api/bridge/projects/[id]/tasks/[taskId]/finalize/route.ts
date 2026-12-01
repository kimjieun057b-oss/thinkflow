import { NextResponse } from "next/server";

import { finalizeTask } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

/**
 * Gate 3: 테스트 결과를 확인한 뒤 파이프라인을 마감한다. 카드 상태 반영은 클라이언트가
 * 기존 카드 수정 경로(onUpdateCard)로 먼저 처리한 뒤 이 엔드포인트를 호출한다.
 */
export async function POST(_request: Request, { params }: Context) {
  const { id, taskId } = await params;
  const task = await finalizeTask(id, taskId);
  if (!task) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ task });
}
