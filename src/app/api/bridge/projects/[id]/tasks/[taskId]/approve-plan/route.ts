import { NextResponse } from "next/server";

import { approvePlanFiles } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

/**
 * Gate 1 승인: plan이 제안한(또는 사용자가 수정한) 파일 목록을 확정한다.
 * 이 호출 자체가 사용자 승인이다(local-bridge-security.md "쓰기 승인"에 준하는 처리).
 */
export async function POST(request: Request, { params }: Context) {
  const { id, taskId } = await params;
  const body = await request.json().catch(() => null);
  const allowedPaths = Array.isArray(body?.allowedPaths)
    ? body.allowedPaths.filter((p: unknown): p is string => typeof p === "string")
    : [];

  const task = await approvePlanFiles(id, taskId, allowedPaths);
  if (!task) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ task });
}
