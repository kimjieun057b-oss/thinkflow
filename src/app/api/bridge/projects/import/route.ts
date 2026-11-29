import { NextResponse } from "next/server";

import { UnsafeProjectPathError } from "@/lib/local-store/paths";
import { importProject } from "@/lib/local-store/project-data";
import { importProjectSchema } from "@/lib/validations/project";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const parsed = importProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  }

  try {
    const project = await importProject(parsed.data.rootPath);
    return NextResponse.json({ project }, { status: 201 });
  } catch (error) {
    if (error instanceof UnsafeProjectPathError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    const message = error instanceof Error ? error.message : "프로젝트를 불러오지 못했습니다.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
