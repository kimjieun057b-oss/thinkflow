import { NextResponse } from "next/server";

import { TaskConflictError, runCardTask } from "@/lib/claude-code/task-runner";

type Context = { params: Promise<{ id: string; cardId: string }> };

/**
 * 실제 파일 수정을 승인하는 엔드포인트. 이 호출 자체가 "사용자 승인"이다
 * (local-bridge-security.md 권한 등급 중 "파일 수정 승인").
 *
 * body.allowedPaths가 있으면(Gate 1을 거친 plan의 승인된 파일 목록) `dontAsk`+허용 목록으로
 * 실제 쓰기 범위를 강제한다(docs/STAGE4_DEV_AUTOMATION.md 7절). body.previousFailure가 있으면
 * (Gate 3 "재시도") 이전 테스트 실패 내용을 프롬프트에 포함해 같은 범위에서 다시 시도한다.
 */
export async function POST(request: Request, { params }: Context) {
  const { id, cardId } = await params;
  const body = await request.json().catch(() => null);
  const allowedPaths = Array.isArray(body?.allowedPaths)
    ? body.allowedPaths.filter((p: unknown): p is string => typeof p === "string")
    : undefined;

  const autoRun = body?.autoRun === true;

  const rawFailure = body?.previousFailure;
  const previousFailure =
    rawFailure &&
    typeof rawFailure === "object" &&
    typeof rawFailure.command === "string" &&
    typeof rawFailure.exitCode === "number" &&
    typeof rawFailure.stdout === "string" &&
    typeof rawFailure.stderr === "string"
      ? {
          command: rawFailure.command,
          exitCode: rawFailure.exitCode,
          stdout: rawFailure.stdout,
          stderr: rawFailure.stderr,
        }
      : undefined;

  try {
    const task = await runCardTask(id, cardId, "execute", { allowedPaths, previousFailure, autoRun });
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
