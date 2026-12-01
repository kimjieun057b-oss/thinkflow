import { NextResponse } from "next/server";

import { runCardTask } from "@/lib/claude-code/task-runner";

type Context = { params: Promise<{ id: string; cardId: string }> };

/**
 * 실제 파일 수정을 승인하는 엔드포인트. 이 호출 자체가 "사용자 승인"이다
 * (local-bridge-security.md 권한 등급 중 "파일 수정 승인").
 *
 * body.allowedPaths가 있으면(Gate 1을 거친 plan의 승인된 파일 목록) 프롬프트에 범위로
 * 안내한다. 아직 실제 쓰기 권한을 강제하지는 않는다(docs/STAGE4_DEV_AUTOMATION.md 7절).
 */
export async function POST(request: Request, { params }: Context) {
  const { id, cardId } = await params;
  const body = await request.json().catch(() => null);
  const allowedPaths = Array.isArray(body?.allowedPaths)
    ? body.allowedPaths.filter((p: unknown): p is string => typeof p === "string")
    : undefined;

  const task = await runCardTask(id, cardId, "execute", { allowedPaths });
  if (!task) {
    return NextResponse.json(
      { error: "프로젝트 또는 카드를 찾을 수 없습니다." },
      { status: 404 },
    );
  }
  return NextResponse.json({ task }, { status: 202 });
}
