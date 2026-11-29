import { NextResponse } from "next/server";

import { runCardTask } from "@/lib/claude-code/task-runner";

type Context = { params: Promise<{ id: string; cardId: string }> };

/**
 * 실제 파일 수정을 승인하는 엔드포인트. 이 호출 자체가 "사용자 승인"이다
 * (local-bridge-security.md 권한 등급 중 "파일 수정 승인").
 */
export async function POST(_request: Request, { params }: Context) {
  const { id, cardId } = await params;
  const task = await runCardTask(id, cardId, "execute");
  if (!task) {
    return NextResponse.json(
      { error: "프로젝트 또는 카드를 찾을 수 없습니다." },
      { status: 404 },
    );
  }
  return NextResponse.json({ task }, { status: 202 });
}
