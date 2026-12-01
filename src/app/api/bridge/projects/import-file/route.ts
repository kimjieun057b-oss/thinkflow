import { NextResponse } from "next/server";

import { UnsafeProjectPathError } from "@/lib/local-store/paths";
import {
  createProject,
  ProjectRootNotFoundError,
  restoreProjectCardsAndConnections,
} from "@/lib/local-store/project-data";
import { importProjectFileSchema } from "@/lib/validations/project";

// 다른 컴퓨터(또는 같은 컴퓨터)에서 내보낸 ThinkFlow 프로젝트 파일(.json)을 업로드해
// 새 프로젝트와 카드/연결을 한 번에 만든다. git 동기화 없이 파일 하나로 프로젝트를
// 옮기는 용도이며, 업로드된 내용을 그대로 신뢰하지 않고 Zod로 검증한 뒤에만 사용한다.
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = importProjectFileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const project = await createProject({
      name: parsed.data.name,
      goal: parsed.data.goal,
      rootPath: parsed.data.rootPath,
      requireExistingRoot: !!parsed.data.rootPath,
    });
    const restored = await restoreProjectCardsAndConnections(
      project.id,
      parsed.data.cards,
      parsed.data.connections,
    );

    return NextResponse.json(
      { project, cards: restored?.cards ?? [], connections: restored?.connections ?? [] },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof UnsafeProjectPathError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    if (error instanceof ProjectRootNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    const message = error instanceof Error ? error.message : "파일로 프로젝트를 만들지 못했습니다.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
