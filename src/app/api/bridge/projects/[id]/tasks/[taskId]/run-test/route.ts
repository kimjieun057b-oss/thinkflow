import { NextResponse } from "next/server";

import { getProject } from "@/lib/local-store/project-data";
import { runProjectTestTask } from "@/lib/local-store/run-tests";
import { getTask } from "@/lib/local-store/task-store";

type Context = { params: Promise<{ id: string; taskId: string }> };

/**
 * Gate 2 승인: 사용자가 프로젝트의 테스트 명령 허용 목록 중 하나를 선택해 실행을 요청한다.
 * 클라이언트가 보낸 명령 문자열을 그대로 쓰지 않고, 서버에서 commandId로 allowlist를 다시
 * 조회해 실제 명령을 찾는다 — 임의 셸 명령이 끼어들 여지를 차단한다(규칙 5).
 */
export async function POST(request: Request, { params }: Context) {
  const { id, taskId } = await params;

  const body = await request.json().catch(() => null);
  const commandId = typeof body?.commandId === "string" ? body.commandId : null;
  if (!commandId) {
    return NextResponse.json({ error: "commandId가 필요합니다." }, { status: 400 });
  }

  const project = await getProject(id);
  if (!project) {
    return NextResponse.json({ error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }
  const testCommand = project.testCommands.find((tc) => tc.id === commandId);
  if (!testCommand) {
    return NextResponse.json({ error: "등록되지 않은 테스트 명령입니다." }, { status: 400 });
  }

  const task = await getTask(id, taskId);
  if (!task || task.phase !== "awaiting_test_approval") {
    return NextResponse.json({ error: "지금은 테스트를 실행할 수 없습니다." }, { status: 409 });
  }

  const started = await runProjectTestTask(id, taskId, testCommand);
  if (!started) {
    return NextResponse.json({ error: "테스트 실행을 시작하지 못했습니다." }, { status: 500 });
  }
  return NextResponse.json({ task: started }, { status: 202 });
}
