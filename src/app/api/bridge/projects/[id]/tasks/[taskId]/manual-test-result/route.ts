import { NextResponse } from "next/server";

import { getTask, recordManualTestResult } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

/**
 * Gate 2: ThinkFlow가 명령을 대신 실행하는 대신, 사용자가 자기 터미널에서 직접 실행해본
 * 결과를 그대로 기록한다. 명령 문자열을 실행하지 않고 기록만 하므로 허용 목록(allowlist)
 * 제한을 받지 않는다 — 실행 자체가 없기 때문이다.
 */
export async function POST(request: Request, { params }: Context) {
  const { id, taskId } = await params;

  const body = await request.json().catch(() => null);
  const command = typeof body?.command === "string" ? body.command.trim() : "";
  const passed = typeof body?.passed === "boolean" ? body.passed : null;
  const note = typeof body?.note === "string" ? body.note : undefined;

  if (!command) {
    return NextResponse.json({ error: "직접 실행한 명령을 입력하세요." }, { status: 400 });
  }
  if (passed === null) {
    return NextResponse.json({ error: "통과/실패 여부가 필요합니다." }, { status: 400 });
  }

  const existing = await getTask(id, taskId);
  if (!existing) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  if (existing.phase !== "awaiting_test_approval") {
    return NextResponse.json({ error: "지금은 결과를 기록할 수 없습니다." }, { status: 409 });
  }

  const task = await recordManualTestResult(id, taskId, { command, passed, note });
  if (!task) {
    return NextResponse.json({ error: "Task를 찾을 수 없습니다." }, { status: 404 });
  }
  return NextResponse.json({ task });
}
