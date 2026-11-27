import { NextResponse } from "next/server";

import { UnsafeProjectPathError } from "@/lib/local-store/paths";
import { createProject, listProjects } from "@/lib/local-store/project-data";
import { createProjectSchema } from "@/lib/validations/project";

export async function GET() {
  const projects = await listProjects();
  return NextResponse.json({ projects });
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const project = await createProject(parsed.data);
    return NextResponse.json({ project }, { status: 201 });
  } catch (error) {
    if (error instanceof UnsafeProjectPathError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    const message = error instanceof Error ? error.message : "프로젝트 생성에 실패했습니다.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
