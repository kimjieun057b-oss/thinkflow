import { NextResponse } from "next/server";

import { TaskConflictError, runCardTask } from "@/lib/claude-code/task-runner";

type Context = { params: Promise<{ id: string; cardId: string }> };

/**
 * body.feedback이 있으면 "이 요청으로 계획 다시 만들기"(Gate 1에서 승인/거부 대신 직접 입력한
 * 요청으로 재생성)다. 이 경우 이전 제안(body.previousPlanText)도 같이 프롬프트에 포함해
 * AI가 무엇을 바꿔야 하는지 맥락을 갖게 한다. 클라이언트는 이 호출 전에 기존 승인 대기 중인
 * plan Task를 reject-plan으로 먼저 정리해 둔다(그래야 "이미 진행 중" 가드에 걸리지 않는다).
 */
export async function POST(request: Request, { params }: Context) {
  const { id, cardId } = await params;
  const body = await request.json().catch(() => null);
  const feedback = typeof body?.feedback === "string" ? body.feedback.trim() : "";
  const previousPlanText =
    typeof body?.previousPlanText === "string" ? body.previousPlanText : null;
  const autoRun = body?.autoRun === true;

  try {
    const task = await runCardTask(id, cardId, "plan", {
      planFeedback: feedback ? { feedback, previousPlanText } : undefined,
      autoRun,
    });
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
