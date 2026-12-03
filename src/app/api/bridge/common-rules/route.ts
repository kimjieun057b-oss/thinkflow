import { NextResponse } from "next/server";

import { syncProjectClaudeMd } from "@/lib/claude-code/claude-md-sync";
import { readCommonRules, writeCommonRules } from "@/lib/local-store/common-rules";
import { listProjects } from "@/lib/local-store/project-data";
import { commonRulesSchema } from "@/lib/validations/common-rules";

export async function GET() {
  const content = await readCommonRules();
  return NextResponse.json({ content });
}

export async function PUT(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = commonRulesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  await writeCommonRules(parsed.data.content);

  // 모든 등록된 프로젝트의 CLAUDE.md에 즉시 반영한다. 한 프로젝트에서 실패해도 나머지는
  // 계속 진행한다 — 공통 규칙 저장 자체는 이미 끝났으므로 여기서 전부 멈출 이유가 없다.
  const projects = await listProjects();
  await Promise.all(
    projects.map((project) =>
      syncProjectClaudeMd(project.rootPath, project).catch(() => {
        // ignore — 개별 프로젝트 동기화 실패는 조용히 넘어간다.
      }),
    ),
  );

  return NextResponse.json({ content: parsed.data.content });
}
